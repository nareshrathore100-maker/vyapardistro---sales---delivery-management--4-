import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Express, Request, Response, NextFunction } from 'express';
import {
  db,
  loadState,
  saveState,
  buildBootstrapForUser,
  syncBillRegisterForState,
  insertStockAdjustmentRow,
  insertAccountAdjustmentRow,
  listStockAdjustments,
  syncRetailerOutstandingFromLedger,
  createDatabaseBackup,
  getDbHealthStats,
  generateNextSeriesNumber,
  type DbState,
} from './db.ts';
import { isAdminRole } from './rbac.ts';
import { recalcProductStockFields } from './stockPnlDaybookRoutes.ts';
import type { StoredUser } from './seedData.ts';
import type {
  UserRole,
  AuditLogEntry,
  AppNotification,
  BillerPermissionKey,
  BillerReportKey,
  ExceptionAlertThresholdConfig,
  ExceptionAlertItem,
  RecoveryFollowUpRecord,
  StockAuditRecord,
  DeliveryRoutePlanRecord,
  RateChangeAuditRecord,
  CreditLimitActionRequest,
  DuplicateOrderReviewDecision,
  DocumentExpiryRecord,
  BackupScheduleSettings,
  ReturnIssueType,
  ComplaintStatus,
} from '../src/types/index.ts';

type AuthedRequest = Request & { authUser?: StoredUser };

export interface BillerPhase2RouteContext {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  requireRoles: (...roles: UserRole[]) => (req: AuthedRequest, res: Response, next: NextFunction) => void;
  pushAudit: (
    state: DbState,
    actor: { id?: string; employeeId?: string; name: string; role: UserRole },
    actionType: AuditLogEntry['actionType'],
    targetTitle: string,
    description: string,
    extra?: Record<string, unknown>
  ) => void;
  pushNotif: (state: DbState, notif: Omit<AppNotification, 'id' | 'timestamp' | 'isRead'>) => void;
  hasBillerWorkPerm: (user: StoredUser, key: BillerPermissionKey) => { allowed: boolean; reason?: string };
}

const DEFAULT_ALERT_THRESHOLDS: ExceptionAlertThresholdConfig = {
  newOrderPendingMinutes: 30,
  packingNotStartedMinutes: 45,
  packingOnHoldMinutes: 60,
  packingDelayedMinutes: 120,
  billingPendingMinutes: 60,
  deliveryAssignPendingMinutes: 90,
  deliveryDelayedHours: 24,
  paymentVerifyPendingHours: 12,
  kycPendingHours: 24,
};

const DEFAULT_BACKUP_SCHEDULE: BackupScheduleSettings = {
  enabled: true,
  frequency: 'DAILY',
  scheduledTime: '22:00',
  retentionCount: 14,
  includeMediaManifest: true,
  lastScheduledStatus: 'NEVER_RUN',
  lastRecoveryTestStatus: 'NOT_TESTED',
};

function round2(n: number): number {
  return Number((Number(n) || 0).toFixed(2));
}

function getPhase2Config<T>(key: string, fallback: T): T {
  const row = db
    .prepare('SELECT payload_json FROM phase2_configs WHERE config_key = ?')
    .get(key) as { payload_json: string } | undefined;
  if (!row) return fallback;
  try {
    return { ...fallback, ...(JSON.parse(row.payload_json) as Partial<T>) };
  } catch {
    return fallback;
  }
}

function setPhase2Config<T>(key: string, value: T, actorName: string): void {
  db.prepare(
    `INSERT INTO phase2_configs (config_key, payload_json, updated_by, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(config_key) DO UPDATE SET
       payload_json = excluded.payload_json,
       updated_by = excluded.updated_by,
       updated_at = excluded.updated_at`
  ).run(key, JSON.stringify(value), actorName, new Date().toISOString());
}

export function insertRateChangeHistoryRow(rec: RateChangeAuditRecord): void {
  db.prepare(
    `INSERT INTO rate_change_history (
      id, product_id, product_name, company, field_changed,
      previous_value, new_value, changed_by_id, changed_by_name, changed_by_role,
      reason, approval_status, approved_by_name, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    rec.id,
    rec.productId,
    rec.productName,
    rec.company || '',
    rec.fieldChanged,
    round2(rec.previousValue),
    round2(rec.newValue),
    rec.changedById,
    rec.changedByName,
    rec.changedByRole,
    rec.reason,
    rec.approvalStatus,
    rec.approvedByName || null,
    rec.createdAt
  );
}

export function listRateChangeHistory(limit = 300): RateChangeAuditRecord[] {
  const rows = db
    .prepare('SELECT * FROM rate_change_history ORDER BY created_at DESC LIMIT ?')
    .all(limit) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    productId: String(r.product_id),
    productName: String(r.product_name),
    company: String(r.company || ''),
    fieldChanged: String(r.field_changed) as RateChangeAuditRecord['fieldChanged'],
    previousValue: Number(r.previous_value || 0),
    newValue: Number(r.new_value || 0),
    changedById: String(r.changed_by_id),
    changedByName: String(r.changed_by_name),
    changedByRole: String(r.changed_by_role) as UserRole,
    reason: String(r.reason || ''),
    approvalStatus: String(r.approval_status || 'APPROVED') as RateChangeAuditRecord['approvalStatus'],
    approvedByName: r.approved_by_name ? String(r.approved_by_name) : undefined,
    createdAt: String(r.created_at),
  }));
}

function listRecoveryFollowUps(limit = 300): RecoveryFollowUpRecord[] {
  const rows = db
    .prepare('SELECT * FROM recovery_followups ORDER BY created_at DESC LIMIT ?')
    .all(limit) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    retailerId: String(r.retailer_id),
    shopName: String(r.shop_name),
    village: String(r.village || ''),
    spokeWithShopkeeper: Boolean(r.spoke_with_shopkeeper),
    promiseDate: r.promise_date ? String(r.promise_date) : undefined,
    promiseAmount: Number(r.promise_amount || 0),
    actualReceivedAmount: Number(r.actual_received_amount || 0),
    remarks: String(r.remarks || ''),
    nextFollowUpDate: r.next_follow_up_date ? String(r.next_follow_up_date) : undefined,
    assignedSalesmanId: r.assigned_salesman_id ? String(r.assigned_salesman_id) : undefined,
    assignedSalesmanName: r.assigned_salesman_name ? String(r.assigned_salesman_name) : undefined,
    status: String(r.status || 'OPEN') as RecoveryFollowUpRecord['status'],
    createdById: String(r.created_by_id),
    createdByName: String(r.created_by_name),
    createdAt: String(r.created_at),
    updatedAt: r.updated_at ? String(r.updated_at) : undefined,
  }));
}

function listStockAudits(limit = 300): StockAuditRecord[] {
  const rows = db
    .prepare('SELECT * FROM stock_audits ORDER BY created_at DESC LIMIT ?')
    .all(limit) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    auditNumber: String(r.audit_number),
    productId: String(r.product_id),
    productName: String(r.product_name),
    company: String(r.company || ''),
    unit: String(r.unit || 'Pcs'),
    systemStock: Number(r.system_stock || 0),
    physicalStock: Number(r.physical_stock || 0),
    difference: Number(r.difference || 0),
    category: String(r.category) as StockAuditRecord['category'],
    reason: String(r.reason || ''),
    photoUrl: r.photo_url ? String(r.photo_url) : undefined,
    batchNumber: r.batch_number ? String(r.batch_number) : undefined,
    expiryDate: r.expiry_date ? String(r.expiry_date) : undefined,
    status: String(r.status || 'PENDING_APPROVAL') as StockAuditRecord['status'],
    appliedAdjustmentId: r.applied_adjustment_id ? String(r.applied_adjustment_id) : undefined,
    createdById: String(r.created_by_id),
    createdByName: String(r.created_by_name),
    createdByRole: String(r.created_by_role) as UserRole,
    createdAt: String(r.created_at),
    reviewedById: r.reviewed_by_id ? String(r.reviewed_by_id) : undefined,
    reviewedByName: r.reviewed_by_name ? String(r.reviewed_by_name) : undefined,
    reviewedAt: r.reviewed_at ? String(r.reviewed_at) : undefined,
    reviewRemarks: r.review_remarks ? String(r.review_remarks) : undefined,
  }));
}

function listDeliveryRoutePlans(limit = 200): DeliveryRoutePlanRecord[] {
  const rows = db
    .prepare('SELECT * FROM delivery_route_plans ORDER BY delivery_date DESC, created_at DESC LIMIT ?')
    .all(limit) as Array<Record<string, unknown>>;
  return rows.map((r) => {
    let orderIds: string[] = [];
    let stops: DeliveryRoutePlanRecord['stops'] = [];
    try {
      orderIds = JSON.parse(String(r.order_ids_json || '[]'));
    } catch {
      orderIds = [];
    }
    try {
      stops = JSON.parse(String(r.stops_json || '[]'));
    } catch {
      stops = [];
    }
    return {
      id: String(r.id),
      routeCode: String(r.route_code),
      deliveryDate: String(r.delivery_date),
      village: String(r.village),
      deliveryBoyId: String(r.delivery_boy_id),
      deliveryBoyName: String(r.delivery_boy_name),
      priority: String(r.priority || 'NORMAL') as DeliveryRoutePlanRecord['priority'],
      orderIds,
      stops,
      totalOrders: Number(r.total_orders || 0),
      totalPackages: Number(r.total_packages || 0),
      totalInvoiceAmount: Number(r.total_invoice_amount || 0),
      notes: r.notes ? String(r.notes) : undefined,
      status: String(r.status || 'PLANNED') as DeliveryRoutePlanRecord['status'],
      createdById: String(r.created_by_id),
      createdByName: String(r.created_by_name),
      createdAt: String(r.created_at),
    };
  });
}

function listCreditLimitRequests(limit = 200): CreditLimitActionRequest[] {
  const rows = db
    .prepare('SELECT * FROM credit_limit_requests ORDER BY created_at DESC LIMIT ?')
    .all(limit) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    requestNumber: String(r.request_number),
    retailerId: String(r.retailer_id),
    shopName: String(r.shop_name),
    village: String(r.village || ''),
    actionType: String(r.action_type) as CreditLimitActionRequest['actionType'],
    currentLimit: Number(r.current_limit || 0),
    requestedLimit: r.requested_limit !== null && r.requested_limit !== undefined ? Number(r.requested_limit) : undefined,
    extensionAmount: r.extension_amount !== null && r.extension_amount !== undefined ? Number(r.extension_amount) : undefined,
    extensionValidUntil: r.extension_valid_until ? String(r.extension_valid_until) : undefined,
    reason: String(r.reason || ''),
    status: String(r.status || 'PENDING_ADMIN') as CreditLimitActionRequest['status'],
    requestedById: String(r.requested_by_id),
    requestedByName: String(r.requested_by_name),
    requestedByRole: String(r.requested_by_role) as UserRole,
    reviewedById: r.reviewed_by_id ? String(r.reviewed_by_id) : undefined,
    reviewedByName: r.reviewed_by_name ? String(r.reviewed_by_name) : undefined,
    reviewedAt: r.reviewed_at ? String(r.reviewed_at) : undefined,
    reviewRemarks: r.review_remarks ? String(r.review_remarks) : undefined,
    createdAt: String(r.created_at),
  }));
}

function listDuplicateReviews(): Record<string, DuplicateOrderReviewDecision> {
  const rows = db
    .prepare('SELECT * FROM duplicate_order_reviews')
    .all() as Array<Record<string, unknown>>;
  const map: Record<string, DuplicateOrderReviewDecision> = {};
  for (const r of rows) {
    map[String(r.pair_key)] = {
      pairKey: String(r.pair_key),
      orderAId: String(r.order_a_id),
      orderBId: String(r.order_b_id),
      decision: String(r.decision) as DuplicateOrderReviewDecision['decision'],
      reason: r.reason ? String(r.reason) : undefined,
      actorId: String(r.actor_id),
      actorName: String(r.actor_name),
      updatedAt: String(r.updated_at),
    };
  }
  return map;
}

function computeDocExpiryStatus(expiryDate: string, reminderDays: number, existingStatus?: string): DocumentExpiryRecord['status'] {
  if (existingStatus === 'REKYC_REQUESTED') return 'REKYC_REQUESTED';
  const todayMs = new Date(new Date().toISOString().slice(0, 10)).getTime();
  const expMs = new Date(expiryDate.slice(0, 10)).getTime();
  if (Number.isNaN(expMs)) return 'VALID';
  const daysLeft = Math.ceil((expMs - todayMs) / 86400000);
  if (daysLeft < 0) return 'EXPIRED';
  if (daysLeft <= reminderDays) return 'EXPIRING_SOON';
  return 'VALID';
}

function listDocumentExpiryRecords(): DocumentExpiryRecord[] {
  const rows = db
    .prepare('SELECT * FROM document_expiry_records ORDER BY expiry_date ASC')
    .all() as Array<Record<string, unknown>>;
  return rows.map((r) => {
    let history: DocumentExpiryRecord['history'] = [];
    try {
      history = JSON.parse(String(r.history_json || '[]'));
    } catch {
      history = [];
    }
    const expiryDate = String(r.expiry_date);
    const reminderDaysBefore = Number(r.reminder_days_before || 30);
    const storedStatus = String(r.status || 'VALID');
    return {
      id: String(r.id),
      entityType: String(r.entity_type) as DocumentExpiryRecord['entityType'],
      entityId: String(r.entity_id),
      entityName: String(r.entity_name),
      villageOrRole: String(r.village_or_role || ''),
      documentType: String(r.document_type) as DocumentExpiryRecord['documentType'],
      documentNumber: r.document_number ? String(r.document_number) : undefined,
      expiryDate,
      reminderDaysBefore,
      status: computeDocExpiryStatus(expiryDate, reminderDaysBefore, storedStatus === 'REKYC_REQUESTED' ? storedStatus : undefined),
      reKycRequestedAt: r.re_kyc_requested_at ? String(r.re_kyc_requested_at) : undefined,
      reKycRequestedBy: r.re_kyc_requested_by ? String(r.re_kyc_requested_by) : undefined,
      updatedDocUrl: r.updated_doc_url ? String(r.updated_doc_url) : undefined,
      history,
      updatedAt: String(r.updated_at),
    };
  });
}

// ============================================================================
// CORE COMPUTATION ENGINES (USED BY BOTH REST APIs AND PHASE 2 REPORTS)
// ============================================================================

export function computeExceptionAlerts(state: DbState): {
  config: ExceptionAlertThresholdConfig;
  alerts: ExceptionAlertItem[];
  countsByCategory: Record<string, number>;
} {
  const config = getPhase2Config<ExceptionAlertThresholdConfig>('alert_thresholds', DEFAULT_ALERT_THRESHOLDS);
  const nowMs = Date.now();
  const alerts: ExceptionAlertItem[] = [];
  const seenKey = new Set<string>();

  const pushUnique = (item: ExceptionAlertItem) => {
    const key = `${item.category}:${item.relatedId}`;
    if (seenKey.has(key)) return;
    seenKey.add(key);
    alerts.push(item);
  };

  const minsSince = (iso?: string) => {
    if (!iso) return 0;
    const ms = new Date(iso).getTime();
    if (Number.isNaN(ms)) return 0;
    return Math.max(0, Math.floor((nowMs - ms) / 60000));
  };

  // 1–9. Order pipeline exceptions (smart deduplicated per order)
  for (const o of state.orders) {
    if (['DELIVERED', 'CANCELLED', 'REJECTED'].includes(o.status)) continue;

    const createdMins = minsSince(o.createdAt);
    const packingStartMins = minsSince(o.packingStartedAt || o.createdAt);
    const packedMins = minsSince(o.packingCompletedAt || o.packedAt || o.createdAt);

    if (o.status === 'PENDING_APPROVAL') {
      if (createdMins >= config.newOrderPendingMinutes) {
        pushUnique({
          id: `alt-new-${o.id}`,
          category: 'NEW_ORDER_PENDING',
          priority: createdMins >= config.newOrderPendingMinutes * 2 ? 'CRITICAL' : 'HIGH',
          orderId: o.id,
          orderNumber: o.orderNumber,
          relatedId: o.id,
          relatedType: 'ORDER',
          shopName: o.retailerName,
          village: o.village,
          responsibleEmployee: o.salesmanName || 'Biller Desk',
          responsibleEmployeeId: o.salesmanId,
          status: o.status,
          pendingSince: o.createdAt,
          pendingMinutes: createdMins,
          lastActivity: `Order created (${o.orderSourceLabel || o.placedByRole || 'Salesman'})`,
          summary: `New order pending for ${createdMins}m`,
          targetMenuKey: 'BL_ORDERS',
        });
      }
      continue;
    }

    if (o.status === 'PENDING_PACKING' || o.status === 'APPROVED') {
      if (createdMins >= config.packingNotStartedMinutes) {
        pushUnique({
          id: `alt-pns-${o.id}`,
          category: 'PACKING_NOT_STARTED',
          priority: createdMins >= config.packingNotStartedMinutes * 2 ? 'CRITICAL' : 'HIGH',
          orderId: o.id,
          orderNumber: o.orderNumber,
          relatedId: o.id,
          relatedType: 'ORDER',
          shopName: o.retailerName,
          village: o.village,
          responsibleEmployee: o.assignedPackerName || o.packerName || 'Common Packer Queue',
          responsibleEmployeeId: o.assignedPackerId || o.packerId,
          status: o.status,
          pendingSince: o.createdAt,
          pendingMinutes: createdMins,
          lastActivity: 'Waiting for packer pick-up',
          summary: `Packing not started (${createdMins}m elapsed)`,
          targetMenuKey: 'BL_PACKING',
        });
      }
      continue;
    }

    const isPackingHeldNow =
      o.packingPriority === 'HOLD' || Boolean(o.packingHoldInfo && !o.packingHoldInfo.resumedAt);
    if (isPackingHeldNow) {
      const holdStart = o.packingHoldInfo?.heldAt || o.packingStartedAt || o.createdAt;
      const holdReasonText = o.packingHoldInfo?.holdReason || o.holdReason || 'Packing placed on hold';
      const holdMins = minsSince(holdStart);
      if (holdMins >= config.packingOnHoldMinutes || isPackingHeldNow) {
        pushUnique({
          id: `alt-poh-${o.id}`,
          category: 'PACKING_ON_HOLD',
          priority: 'HIGH',
          orderId: o.id,
          orderNumber: o.orderNumber,
          relatedId: o.id,
          relatedType: 'ORDER',
          shopName: o.retailerName,
          village: o.village,
          responsibleEmployee: o.packerName || o.assignedPackerName || 'Packer',
          responsibleEmployeeId: o.packerId || o.assignedPackerId,
          status: o.status,
          pendingSince: holdStart,
          pendingMinutes: holdMins,
          lastActivity: holdReasonText,
          summary: `Packing on hold (${holdMins}m): ${holdReasonText}`,
          targetMenuKey: 'BL_PACKING',
        });
      }
      continue;
    }

    if (o.status === 'PACKING_CORRECTION_PENDING' || o.correctionRequired) {
      pushUnique({
        id: `alt-pcp-${o.id}`,
        category: 'PACKING_CORRECTION_PENDING',
        priority: 'CRITICAL',
        orderId: o.id,
        orderNumber: o.orderNumber,
        relatedId: o.id,
        relatedType: 'ORDER',
        shopName: o.retailerName,
        village: o.village,
        responsibleEmployee: o.packerName || o.assignedPackerName || 'Packer / Biller',
        responsibleEmployeeId: o.packerId || o.assignedPackerId,
        status: o.status,
        pendingSince: o.packingCompletedAt || o.createdAt,
        pendingMinutes: packedMins,
        lastActivity: o.packingCorrections?.[0]?.reason || o.correctionQueryHistory?.[0]?.message || o.correctionQueryHistory?.[0]?.reason || 'Packing correction requested',
        summary: 'Packing correction pending review',
        targetMenuKey: 'BL_PACKING',
      });
      continue;
    }

    if (o.status === 'PACKING_IN_PROGRESS') {
      if (packingStartMins >= config.packingDelayedMinutes) {
        pushUnique({
          id: `alt-pd-${o.id}`,
          category: 'PACKING_DELAYED',
          priority: 'HIGH',
          orderId: o.id,
          orderNumber: o.orderNumber,
          relatedId: o.id,
          relatedType: 'ORDER',
          shopName: o.retailerName,
          village: o.village,
          responsibleEmployee: o.packerName || o.assignedPackerName || 'Packer',
          responsibleEmployeeId: o.packerId || o.assignedPackerId,
          status: o.status,
          pendingSince: o.packingStartedAt || o.createdAt,
          pendingMinutes: packingStartMins,
          lastActivity: 'Packing in progress beyond SLA',
          summary: `Packing delayed (${packingStartMins}m in progress)`,
          targetMenuKey: 'BL_PACKING',
        });
      }
      continue;
    }

    if (o.status === 'PACKED' || o.status === 'PENDING_BILLING') {
      if (packedMins >= config.billingPendingMinutes) {
        pushUnique({
          id: `alt-bp-${o.id}`,
          category: 'BILLING_PENDING',
          priority: packedMins >= config.billingPendingMinutes * 2 ? 'CRITICAL' : 'HIGH',
          orderId: o.id,
          orderNumber: o.orderNumber,
          relatedId: o.id,
          relatedType: 'ORDER',
          shopName: o.retailerName,
          village: o.village,
          responsibleEmployee: o.billerName || 'Billing Desk',
          responsibleEmployeeId: o.billerId,
          status: o.status,
          pendingSince: o.packingCompletedAt || o.packedAt || o.createdAt,
          pendingMinutes: packedMins,
          lastActivity: 'Packed & awaiting BUSY invoice link',
          summary: `Billing pending for ${packedMins}m after packing`,
          targetMenuKey: 'BL_BILLING',
        });
      }
      continue;
    }

    if (o.busyInvoiceNumber && !o.deliveryBoyId && !['FAILED_DELIVERY', 'PARTIALLY_DELIVERED'].includes(o.status)) {
      const billedMins = minsSince(o.busyInvoiceDate || o.packingCompletedAt || o.createdAt);
      if (billedMins >= config.deliveryAssignPendingMinutes) {
        pushUnique({
          id: `alt-dap-${o.id}`,
          category: 'DELIVERY_ASSIGNMENT_PENDING',
          priority: 'HIGH',
          orderId: o.id,
          orderNumber: o.orderNumber,
          relatedId: o.id,
          relatedType: 'ORDER',
          shopName: o.retailerName,
          village: o.village,
          responsibleEmployee: o.billerName || 'Dispatch Desk',
          responsibleEmployeeId: o.billerId,
          status: o.status,
          pendingSince: o.busyInvoiceDate || o.createdAt,
          pendingMinutes: billedMins,
          lastActivity: `Invoice ${o.busyInvoiceNumber} awaiting delivery assignment`,
          summary: `Delivery assignment pending (${billedMins}m)`,
          targetMenuKey: 'BL_DELIVERY',
        });
      }
      continue;
    }

    if (o.status === 'FAILED_DELIVERY' || o.status === 'PARTIALLY_DELIVERED') {
      pushUnique({
        id: `alt-df-${o.id}`,
        category: 'DELIVERY_FAILED',
        priority: 'CRITICAL',
        orderId: o.id,
        orderNumber: o.orderNumber,
        relatedId: o.id,
        relatedType: 'ORDER',
        shopName: o.retailerName,
        village: o.village,
        responsibleEmployee: o.deliveryBoyName || 'Delivery Team',
        responsibleEmployeeId: o.deliveryBoyId,
        status: o.status,
        pendingSince: o.deliveryProofCompletedAt || o.createdAt,
        pendingMinutes: minsSince(o.deliveryProofCompletedAt || o.createdAt),
        lastActivity: o.failedDeliveryReason || o.partialDeliveredReason || 'Delivery failed / partial',
        summary: `${o.status.replace(/_/g, ' ')}: ${o.failedDeliveryReason || o.partialDeliveredReason || 'Action required'}`,
        targetMenuKey: 'BL_DELIVERY',
      });
      continue;
    }

    if (['BILLED_DISPATCHED', 'DELIVERY_SCHEDULED', 'OUT_FOR_DELIVERY'].includes(o.status)) {
      const refIso = o.expectedDeliveryDate ? `${o.expectedDeliveryDate}T23:59:59Z` : o.busyInvoiceDate || o.createdAt;
      const delayMins = minsSince(refIso);
      if (delayMins >= config.deliveryDelayedHours * 60) {
        pushUnique({
          id: `alt-dd-${o.id}`,
          category: 'DELIVERY_DELAYED',
          priority: 'HIGH',
          orderId: o.id,
          orderNumber: o.orderNumber,
          relatedId: o.id,
          relatedType: 'ORDER',
          shopName: o.retailerName,
          village: o.village,
          responsibleEmployee: o.deliveryBoyName || 'Delivery Boy',
          responsibleEmployeeId: o.deliveryBoyId,
          status: o.status,
          pendingSince: refIso,
          pendingMinutes: delayMins,
          lastActivity: `Expected delivery ${o.expectedDeliveryDate || 'date'} crossed`,
          summary: `Delivery delayed (${Math.floor(delayMins / 60)}h overdue)`,
          targetMenuKey: 'BL_DELIVERY',
        });
      }
    }
  }

  // 10. Payment Verification Pending
  for (const p of state.payments) {
    if (p.status !== 'PENDING_APPROVAL') continue;
    const mins = minsSince(p.timestamp || p.paymentDate);
    if (mins >= config.paymentVerifyPendingHours * 60 || mins >= 0) {
      pushUnique({
        id: `alt-pay-${p.id}`,
        category: 'PAYMENT_VERIFICATION_PENDING',
        priority: mins >= config.paymentVerifyPendingHours * 60 ? 'HIGH' : 'MEDIUM',
        relatedId: p.id,
        relatedType: 'PAYMENT',
        shopName: p.retailerName,
        village: state.retailers.find((r) => r.id === p.retailerId)?.village || '-',
        responsibleEmployee: p.collectorName || 'Collector',
        responsibleEmployeeId: p.collectorId,
        status: p.status,
        pendingSince: p.timestamp || p.paymentDate || new Date().toISOString(),
        pendingMinutes: mins,
        lastActivity: `${p.mode} ₹${Number(p.amount || 0).toLocaleString('en-IN')} (${p.receiptNumber || p.id})`,
        summary: `Payment ₹${Number(p.amount || 0).toLocaleString('en-IN')} pending verification`,
        targetMenuKey: 'BL_PAYMENT_CONTROL',
      });
    }
  }

  // 11. KYC Pending
  for (const r of state.retailers) {
    if (
      r.status === 'PENDING_APPROVAL' ||
      r.kycStatus === 'PENDING_KYC' ||
      r.kycStatus === 'UNDER_VERIFICATION' ||
      r.kycStatus === 'NEW_REGISTRATION' ||
      r.kycStatus === 'INCOMPLETE_DOCUMENTS'
    ) {
      const mins = minsSince(r.createdAt);
      const salesman = state.users.find((u) => u.id === r.assignedSalesmanId);
      pushUnique({
        id: `alt-kyc-${r.id}`,
        category: 'KYC_PENDING',
        priority: mins >= config.kycPendingHours * 60 ? 'HIGH' : 'MEDIUM',
        relatedId: r.id,
        relatedType: 'KYC',
        shopName: r.shopName,
        village: r.village || '-',
        responsibleEmployee: salesman?.name || 'KYC Desk',
        responsibleEmployeeId: r.assignedSalesmanId,
        status: r.kycStatus || r.status,
        pendingSince: r.createdAt || new Date().toISOString(),
        pendingMinutes: mins,
        lastActivity: 'Shopkeeper KYC / Registration awaiting review',
        summary: `KYC verification pending (${Math.floor(mins / 60)}h)`,
        targetMenuKey: 'BL_KYC_VERIFICATION',
      });
    }
  }

  // 12. Other Pending Tasks (Open Complaints, Pending Returns, Pending Credit Requests)
  for (const c of state.complaints) {
    if (['RESOLVED', 'CLOSED', 'REJECTED'].includes(c.status)) continue;
    const mins = minsSince(c.createdAt);
    pushUnique({
      id: `alt-cmp-${c.id}`,
      category: 'OTHER_PENDING',
      priority: c.priority === 'URGENT' || c.priority === 'HIGH' ? 'HIGH' : 'MEDIUM',
      relatedId: c.id,
      relatedType: 'COMPLAINT',
      shopName: c.retailerName,
      village: state.retailers.find((r) => r.id === c.retailerId)?.village || '-',
      responsibleEmployee: c.assignedToName || 'Support Desk',
      responsibleEmployeeId: c.assignedToUserId,
      status: c.status,
      pendingSince: c.createdAt,
      pendingMinutes: mins,
      lastActivity: `Complaint ${c.complaintNumber} (${c.category})`,
      summary: `Open complaint ${c.complaintNumber}`,
      targetMenuKey: 'BL_SUPPORT',
    });
  }
  for (const ret of state.returns) {
    if (['REJECTED', 'CREDIT_NOTE_COMPLETED', 'REPLACEMENT_ISSUED'].includes(ret.status)) continue;
    const mins = minsSince(ret.timestamp);
    pushUnique({
      id: `alt-ret-${ret.id}`,
      category: 'OTHER_PENDING',
      priority: 'HIGH',
      orderId: ret.orderId,
      orderNumber: ret.orderNumber,
      relatedId: ret.id,
      relatedType: 'RETURN',
      shopName: ret.retailerName,
      village: ret.village || '-',
      responsibleEmployee: ret.reporterName || 'Biller Desk',
      status: ret.status,
      pendingSince: ret.timestamp,
      pendingMinutes: mins,
      lastActivity: `Return/Damage request: ${ret.productName} x ${ret.quantity}`,
      summary: `Return review pending (${ret.issueType || ret.reason})`,
      targetMenuKey: 'BL_SUPPORT',
    });
  }

  // 13. Cash Mismatch in Handovers
  for (const h of state.cashHandoverRecords || []) {
    const receivedCash = h.receivedCashAmount ?? h.submittedCashAmount ?? 0;
    const diff = Number(h.discrepancyAmount ?? (Number(h.expectedCashAmount || 0) - Number(receivedCash || 0)));
    if (Math.abs(diff) > 0.01 && h.status !== 'VERIFIED' && h.status !== 'CLOSED') {
      pushUnique({
        id: `alt-cash-mis-${h.id}`,
        category: 'CASH_MISMATCH',
        priority: 'CRITICAL',
        relatedId: h.id,
        relatedType: 'HANDOVER',
        shopName: h.employeeName || 'Staff Handover',
        village: '-',
        responsibleEmployee: h.employeeName || 'Employee',
        responsibleEmployeeId: h.employeeId,
        status: h.status || 'DIFFERENCE_FOUND',
        pendingSince: h.submittedAt || h.handoverDate || h.date || new Date().toISOString(),
        pendingMinutes: minsSince(h.submittedAt || h.handoverDate || h.date),
        lastActivity: `Cash handover discrepancy ₹${round2(Math.abs(diff)).toLocaleString('en-IN')}`,
        summary: `Cash mismatch ₹${round2(diff).toLocaleString('en-IN')} (${h.employeeName || 'Staff'})`,
        targetMenuKey: 'BL_CASH_HANDOVER',
      });
    }
  }

  // 14. Cheque Not Cleared
  for (const p of state.payments) {
    if (String(p.mode || '').toUpperCase() === 'CHEQUE' && String(p.chequeStatus || '').toUpperCase() !== 'CLEARED' && !['REJECTED', 'FAILED', 'REVERSED'].includes(p.status)) {
      pushUnique({
        id: `alt-chq-${p.id}`,
        category: 'CHEQUE_NOT_CLEARED',
        priority: 'HIGH',
        relatedId: p.id,
        relatedType: 'PAYMENT',
        shopName: p.retailerName,
        village: state.retailers.find((r) => r.id === p.retailerId)?.village || '-',
        responsibleEmployee: p.collectorName || 'Billing Desk',
        responsibleEmployeeId: p.collectorId,
        status: p.chequeStatus || 'RECEIVED',
        pendingSince: p.timestamp || p.paymentDate || new Date().toISOString(),
        pendingMinutes: minsSince(p.timestamp || p.paymentDate),
        lastActivity: `Cheque #${p.chequeNumber || p.receiptNumber} ₹${Number(p.amount || 0).toLocaleString('en-IN')} awaiting bank clearance`,
        summary: `Uncleared Cheque ₹${Number(p.amount || 0).toLocaleString('en-IN')} (${p.chequeStatus || 'RECEIVED'})`,
        targetMenuKey: 'BL_PAYMENT_CONTROL',
      });
    }
  }

  // 15. Expense Approval Pending
  for (const exp of state.staffExpenses || []) {
    if (exp.status === 'PENDING_APPROVAL' || exp.status === 'REVISION_REQUIRED') {
      pushUnique({
        id: `alt-exp-${exp.id}`,
        category: 'EXPENSE_APPROVAL_PENDING',
        priority: 'MEDIUM',
        relatedId: exp.id,
        relatedType: 'EXPENSE',
        shopName: exp.userName || 'Staff Expense',
        village: '-',
        responsibleEmployee: exp.userName || 'Employee',
        responsibleEmployeeId: exp.userId,
        status: exp.status,
        pendingSince: exp.submittedAt || exp.createdAt || exp.date || new Date().toISOString(),
        pendingMinutes: minsSince(exp.submittedAt || exp.createdAt || exp.date),
        lastActivity: `${exp.category} expense ₹${Number(exp.amount || 0).toLocaleString('en-IN')}`,
        summary: `Expense ₹${Number(exp.amount || 0).toLocaleString('en-IN')} awaiting approval`,
        targetMenuKey: 'BL_EXPENSE_APPROVALS',
      });
    }
  }

  // 16. Daily Closing Pending
  for (const dc of state.employeeCollectionClosings || []) {
    if (['SUBMITTED_BY_SALESMAN', 'PENDING_BILLER_VERIFICATION', 'PARTIALLY_VERIFIED', 'DISCREPANCY_FOUND', 'RECONCILIATION_PENDING'].includes(dc.status)) {
      pushUnique({
        id: `alt-dc-${dc.id}`,
        category: 'DAILY_CLOSING_PENDING',
        priority: dc.status === 'DISCREPANCY_FOUND' ? 'CRITICAL' : 'MEDIUM',
        relatedId: dc.id,
        relatedType: 'CLOSING',
        shopName: dc.employeeName || 'Employee Closing',
        village: '-',
        responsibleEmployee: dc.employeeName || 'Staff',
        responsibleEmployeeId: dc.employeeId,
        status: dc.status,
        pendingSince: dc.submittedAt || dc.closingDate || new Date().toISOString(),
        pendingMinutes: minsSince(dc.submittedAt || dc.closingDate),
        lastActivity: `Daily closing ${dc.closingDate} (${dc.status})`,
        summary: `Daily closing verification pending (${dc.employeeName})`,
        targetMenuKey: 'BL_DAILY_CLOSING',
      });
    }
  }

  // 17. Shop Restriction Applied & Unlock Condition Met
  try {
    const activeLocks = db
      .prepare("SELECT * FROM shopkeeper_restrictions WHERE status = 'ACTIVE' ORDER BY applied_at DESC LIMIT 200")
      .all() as Array<Record<string, unknown>>;
    for (const lk of activeLocks) {
      const retId = String(lk.retailer_id || '');
      const ret = state.retailers.find((r) => r.id === retId);
      const currentDue = Number(ret?.currentDue || 0);
      const rType = String(lk.restriction_type || '');
      const maxDue = rType === 'CREDIT_LIMIT_LOCK' ? Math.max(Number(lk.auto_unlock_max_due || 0), Number(ret?.creditLimit || 0)) : Number(lk.auto_unlock_max_due || 0);
      const unlockMet = ['PAYMENT_DUE_CREDIT_LOCK', 'CREDIT_LIMIT_LOCK', 'FULL_NEW_ORDER_LOCK'].includes(rType) && currentDue <= maxDue;

      pushUnique({
        id: `alt-rst-${lk.id}`,
        category: unlockMet ? 'UNLOCK_CONDITION_MET' : 'SHOP_RESTRICTION_APPLIED',
        priority: unlockMet ? 'HIGH' : 'MEDIUM',
        relatedId: String(lk.id),
        relatedType: 'RESTRICTION',
        shopName: String(lk.shop_name || ret?.shopName || 'Shop'),
        village: String(lk.village || ret?.village || '-'),
        responsibleEmployee: String(lk.applied_by_name || 'Billing Desk'),
        responsibleEmployeeId: String(lk.applied_by_id || ''),
        status: unlockMet ? 'ELIGIBLE_FOR_UNLOCK' : 'ACTIVE',
        pendingSince: String(lk.applied_at || new Date().toISOString()),
        pendingMinutes: minsSince(String(lk.applied_at || '')),
        lastActivity: `${rType.replace(/_/g, ' ')} · ${String(lk.reason_details || '')}`,
        summary: unlockMet
          ? `Unlock condition met (Due ₹${round2(currentDue).toLocaleString('en-IN')}) — Review unlock`
          : `Active Lock: ${rType.replace(/_/g, ' ')}`,
        targetMenuKey: 'BL_SHOPKEEPERS',
      });
    }
  } catch {
    // ignore if table not initialized yet
  }

  // 18. Credit Limit Exceeded
  for (const r of state.retailers) {
    if (r.status !== 'APPROVED') continue;
    const limit = Number(r.creditLimit || 0);
    const due = Number(r.currentDue || 0);
    if (limit > 0 && due > limit) {
      pushUnique({
        id: `alt-cred-${r.id}`,
        category: 'CREDIT_LIMIT_EXCEEDED',
        priority: 'HIGH',
        relatedId: r.id,
        relatedType: 'CREDIT',
        shopName: r.shopName,
        village: r.village || '-',
        responsibleEmployee: state.users.find((u) => u.id === r.assignedSalesmanId)?.name || 'Billing Desk',
        responsibleEmployeeId: r.assignedSalesmanId,
        status: 'OVER_LIMIT',
        pendingSince: r.createdAt || new Date().toISOString(),
        pendingMinutes: 0,
        lastActivity: `Due ₹${round2(due).toLocaleString('en-IN')} exceeds Credit Limit ₹${round2(limit).toLocaleString('en-IN')}`,
        summary: `Credit limit exceeded by ₹${round2(due - limit).toLocaleString('en-IN')}`,
        targetMenuKey: 'BL_SHOPKEEPERS',
      });
    }
  }

  const priorityRank = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 };
  alerts.sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority] || b.pendingMinutes - a.pendingMinutes);

  const countsByCategory: Record<string, number> = {};
  for (const a of alerts) {
    countsByCategory[a.category] = (countsByCategory[a.category] || 0) + 1;
  }

  return { config, alerts, countsByCategory };
}

export function computeOutstandingRecovery(state: DbState) {
  const bills = syncBillRegisterForState(state);
  const followUps = listRecoveryFollowUps(500);
  const todayMs = new Date(new Date().toISOString().slice(0, 10)).getTime();

  const shops = state.retailers.map((r) => {
    const allowedDays = Math.max(0, Number(r.allowedCreditDays ?? 15));
    const shopBills = bills.filter((b) => b.retailerId === r.id && b.outstandingAmount > 0);
    const shopPayments = state.payments
      .filter((p) => p.retailerId === r.id && p.status === 'VERIFIED')
      .sort((a, b) => (b.paymentDate || b.timestamp).localeCompare(a.paymentDate || a.timestamp));
    const shopFollowUps = followUps.filter((f) => f.retailerId === r.id);
    const latestFollowUp = shopFollowUps[0];

    const buckets = {
      notDue: 0,
      d0_7: 0,
      d8_15: 0,
      d16_30: 0,
      d31_60: 0,
      d60Plus: 0,
    };

    let oldestPendingBillDate: string | undefined;
    let oldestPendingBillNo: string | undefined;
    let nextDueDate: string | undefined;
    let overdueAmount = 0;

    for (const b of shopBills) {
      const invDate = (b.invoiceDate || '').slice(0, 10);
      if (!oldestPendingBillDate || invDate < oldestPendingBillDate) {
        oldestPendingBillDate = invDate;
        oldestPendingBillNo = b.invoiceNumber;
      }
      const invMs = new Date(invDate).getTime();
      const dueMs = invMs + allowedDays * 86400000;
      const dueIso = new Date(dueMs).toISOString().slice(0, 10);
      if (!nextDueDate || dueIso < nextDueDate) nextDueDate = dueIso;

      const overdueDays = Math.floor((todayMs - dueMs) / 86400000);
      const amt = round2(b.outstandingAmount);
      if (overdueDays <= 0) {
        buckets.notDue = round2(buckets.notDue + amt);
      } else {
        overdueAmount = round2(overdueAmount + amt);
        if (overdueDays <= 7) buckets.d0_7 = round2(buckets.d0_7 + amt);
        else if (overdueDays <= 15) buckets.d8_15 = round2(buckets.d8_15 + amt);
        else if (overdueDays <= 30) buckets.d16_30 = round2(buckets.d16_30 + amt);
        else if (overdueDays <= 60) buckets.d31_60 = round2(buckets.d31_60 + amt);
        else buckets.d60Plus = round2(buckets.d60Plus + amt);
      }
    }

    // Include opening/unallocated due if total currentDue > bill sum
    const billSum = round2(shopBills.reduce((s, b) => s + b.outstandingAmount, 0));
    const totalOutstanding = round2(Math.max(Number(r.currentDue || 0), billSum));
    const unallocatedDue = round2(Math.max(0, totalOutstanding - billSum));
    if (unallocatedDue > 0) {
      buckets.d31_60 = round2(buckets.d31_60 + unallocatedDue);
      overdueAmount = round2(overdueAmount + unallocatedDue);
    }

    const salesman = state.users.find((u) => u.id === r.assignedSalesmanId);
    const totalPromised = round2(shopFollowUps.reduce((s, f) => s + Number(f.promiseAmount || 0), 0));
    const totalActualOnPromises = round2(shopFollowUps.reduce((s, f) => s + Number(f.actualReceivedAmount || 0), 0));

    return {
      retailerId: r.id,
      shopName: r.shopName,
      ownerName: r.ownerName,
      phone: r.phone,
      village: r.village || 'Unassigned',
      assignedSalesmanId: r.assignedSalesmanId || '',
      assignedSalesmanName: salesman?.name || 'Unassigned',
      creditLimit: round2(r.creditLimit || 0),
      allowedCreditDays: allowedDays,
      totalOutstanding,
      overdueAmount,
      availableCredit: round2(Math.max(0, Number(r.creditLimit || 0) - totalOutstanding)),
      lastPaymentDate: shopPayments[0] ? (shopPayments[0].paymentDate || shopPayments[0].timestamp).slice(0, 10) : undefined,
      lastPaymentAmount: shopPayments[0] ? round2(shopPayments[0].amount) : 0,
      oldestPendingBillDate,
      oldestPendingBillNo,
      nextDueDate,
      buckets,
      followUpCount: shopFollowUps.length,
      latestFollowUp,
      totalPromised,
      totalActualOnPromises,
      creditStatus:
        r.temporaryCreditHold || r.orderLocked
          ? 'ON_HOLD'
          : totalOutstanding > Number(r.creditLimit || 0) && Number(r.creditLimit || 0) > 0
          ? 'OVER_LIMIT'
          : overdueAmount > 0
          ? 'OVERDUE'
          : 'HEALTHY',
    };
  });

  const totals = {
    totalOutstanding: round2(shops.reduce((s, x) => s + x.totalOutstanding, 0)),
    totalOverdue: round2(shops.reduce((s, x) => s + x.overdueAmount, 0)),
    notDue: round2(shops.reduce((s, x) => s + x.buckets.notDue, 0)),
    d0_7: round2(shops.reduce((s, x) => s + x.buckets.d0_7, 0)),
    d8_15: round2(shops.reduce((s, x) => s + x.buckets.d8_15, 0)),
    d16_30: round2(shops.reduce((s, x) => s + x.buckets.d16_30, 0)),
    d31_60: round2(shops.reduce((s, x) => s + x.buckets.d31_60, 0)),
    d60Plus: round2(shops.reduce((s, x) => s + x.buckets.d60Plus, 0)),
  };

  return { shops, totals, followUps };
}

export function computeDuplicateOrderWarnings(state: DbState) {
  const reviews = listDuplicateReviews();
  const activeOrders = state.orders
    .filter((o) => !['CANCELLED', 'REJECTED'].includes(o.status))
    .slice(0, 250);

  const warnings: Array<{
    pairKey: string;
    retailerId: string;
    shopName: string;
    village: string;
    orderA: { id: string; orderNumber: string; createdAt: string; status: string; itemCount: number; totalQty: number; totalAmount: number; source: string };
    orderB: { id: string; orderNumber: string; createdAt: string; status: string; itemCount: number; totalQty: number; totalAmount: number; source: string };
    overlapPercent: number;
    sharedProducts: string[];
    hoursApart: number;
    canMerge: boolean;
    reviewDecision?: DuplicateOrderReviewDecision;
  }> = [];

  for (let i = 0; i < activeOrders.length; i++) {
    const a = activeOrders[i];
    if (!a.items || a.items.length === 0) continue;
    const aMs = new Date(a.createdAt).getTime();
    if (Number.isNaN(aMs)) continue;

    for (let j = i + 1; j < activeOrders.length; j++) {
      if (warnings.length >= 100) break;
      const b = activeOrders[j];
      if (a.retailerId !== b.retailerId) continue;
      if (!b.items || b.items.length === 0) continue;

      const bMs = new Date(b.createdAt).getTime();
      if (Number.isNaN(bMs)) continue;
      const hoursApart = Math.abs(aMs - bMs) / 3600000;
      if (hoursApart > 48) continue; // Same day or within 48 hours recent window

      const mapA = new Map<string, { name: string; qty: number }>();
      a.items.forEach((it) => mapA.set(it.productId, { name: it.productName, qty: Number(it.quantity || 0) }));
      const sharedProducts: string[] = [];
      let qtyMatches = 0;

      for (const it of b.items) {
        const match = mapA.get(it.productId);
        if (match) {
          sharedProducts.push(it.productName);
          const diffRatio = Math.abs(match.qty - Number(it.quantity || 0)) / Math.max(1, match.qty);
          if (diffRatio <= 0.25) qtyMatches += 1;
        }
      }

      if (sharedProducts.length === 0) continue;
      const denom = Math.max(a.items.length, b.items.length);
      const overlapPercent = Math.round((sharedProducts.length / denom) * 100);
      if (overlapPercent < 50 && qtyMatches === 0) continue;

      const pairKey = [a.id, b.id].sort().join('::');
      const mergeEligibleStatuses = new Set(['PENDING_APPROVAL', 'APPROVED', 'PENDING_PACKING']);
      const canMerge =
        mergeEligibleStatuses.has(a.status) &&
        mergeEligibleStatuses.has(b.status) &&
        !a.busyInvoiceNumber &&
        !b.busyInvoiceNumber;

      warnings.push({
        pairKey,
        retailerId: a.retailerId,
        shopName: a.retailerName,
        village: a.village,
        orderA: {
          id: a.id,
          orderNumber: a.orderNumber,
          createdAt: a.createdAt,
          status: a.status,
          itemCount: a.items.length,
          totalQty: a.items.reduce((s, it) => s + Number(it.quantity || 0), 0),
          totalAmount: round2(a.busyInvoiceAmount ?? a.totalAmount),
          source: a.orderSourceLabel || a.placedByRole || 'SALESMAN',
        },
        orderB: {
          id: b.id,
          orderNumber: b.orderNumber,
          createdAt: b.createdAt,
          status: b.status,
          itemCount: b.items.length,
          totalQty: b.items.reduce((s, it) => s + Number(it.quantity || 0), 0),
          totalAmount: round2(b.busyInvoiceAmount ?? b.totalAmount),
          source: b.orderSourceLabel || b.placedByRole || 'SALESMAN',
        },
        overlapPercent,
        sharedProducts,
        hoursApart: round2(hoursApart),
        canMerge,
        reviewDecision: reviews[pairKey],
      });
    }
  }

  return warnings;
}

export function computeStockAlerts(state: DbState) {
  const todayMs = new Date(new Date().toISOString().slice(0, 10)).getTime();
  const stockAdj = listStockAdjustments(200);
  const alerts: Array<{
    id: string;
    alertType: 'LOW_STOCK' | 'OUT_OF_STOCK' | 'NEAR_EXPIRY' | 'EXPIRED' | 'UNUSUAL_ADJUSTMENT';
    severity: 'CRITICAL' | 'HIGH' | 'MEDIUM';
    productId: string;
    productName: string;
    company: string;
    currentUnits: number;
    thresholdOrExpiry: string;
    message: string;
  }> = [];

  for (const p of state.products) {
    if (p.isArchived || p.isActive === false) continue;
    const avail = Number(p.currentAvailableUnits ?? (p.stockCases || 0) * (p.casePack || 1));
    const lowThreshold = Number(p.lowStockThreshold || Math.max(Number(p.casePack || 1), 10));

    if (avail <= 0 || p.availability === 'TEMPORARILY_UNAVAILABLE') {
      alerts.push({
        id: `stk-oos-${p.id}`,
        alertType: 'OUT_OF_STOCK',
        severity: 'CRITICAL',
        productId: p.id,
        productName: p.name,
        company: p.company || p.brand || 'Monika Industries',
        currentUnits: avail,
        thresholdOrExpiry: '0',
        message: `Out of stock (${avail} ${p.unit})`,
      });
    } else if (avail <= lowThreshold) {
      alerts.push({
        id: `stk-low-${p.id}`,
        alertType: 'LOW_STOCK',
        severity: 'HIGH',
        productId: p.id,
        productName: p.name,
        company: p.company || p.brand || 'Monika Industries',
        currentUnits: avail,
        thresholdOrExpiry: `<= ${lowThreshold} ${p.unit}`,
        message: `Low stock: ${avail} ${p.unit} remaining (threshold ${lowThreshold})`,
      });
    }

    if (p.expiryDate) {
      const expMs = new Date(p.expiryDate.slice(0, 10)).getTime();
      if (!Number.isNaN(expMs)) {
        const daysLeft = Math.ceil((expMs - todayMs) / 86400000);
        if (daysLeft < 0) {
          alerts.push({
            id: `stk-exp-${p.id}`,
            alertType: 'EXPIRED',
            severity: 'CRITICAL',
            productId: p.id,
            productName: p.name,
            company: p.company || p.brand || 'Monika Industries',
            currentUnits: avail,
            thresholdOrExpiry: p.expiryDate.slice(0, 10),
            message: `Expired ${Math.abs(daysLeft)} days ago (${p.expiryDate.slice(0, 10)})`,
          });
        } else if (daysLeft <= 45) {
          alerts.push({
            id: `stk-nexp-${p.id}`,
            alertType: 'NEAR_EXPIRY',
            severity: 'HIGH',
            productId: p.id,
            productName: p.name,
            company: p.company || p.brand || 'Monika Industries',
            currentUnits: avail,
            thresholdOrExpiry: p.expiryDate.slice(0, 10),
            message: `Near expiry in ${daysLeft} days (${p.expiryDate.slice(0, 10)})`,
          });
        }
      }
    }
  }

  for (const adj of stockAdj.slice(0, 50)) {
    const pct = adj.previousUnits > 0 ? Math.abs(adj.quantityUnits) / adj.previousUnits : 0;
    if (Math.abs(adj.quantityUnits) >= 50 || pct >= 0.35) {
      const prodRef = state.products.find((p) => p.id === adj.productId);
      alerts.push({
        id: `stk-unusual-${adj.id}`,
        alertType: 'UNUSUAL_ADJUSTMENT',
        severity: 'MEDIUM',
        productId: adj.productId,
        productName: adj.productName,
        company: prodRef?.company || prodRef?.brand || '',
        currentUnits: adj.newUnits,
        thresholdOrExpiry: `${adj.adjustmentType} ${adj.quantityUnits}`,
        message: `Unusual stock adjustment (${adj.adjustmentNumber}): ${adj.adjustmentType} ${adj.quantityUnits} by ${adj.actorName} (${adj.reason})`,
      });
    }
  }

  return alerts;
}

export function computeEmployeePerformance(
  state: DbState,
  filters: { dateFrom?: string; dateTo?: string; employeeId?: string; village?: string }
) {
  const from = (filters.dateFrom || '').trim();
  const to = (filters.dateTo || '').trim();
  const empId = (filters.employeeId || '').trim();
  const vil = (filters.village || '').trim().toLowerCase();

  const inRange = (iso?: string) => {
    if (!iso) return true;
    const d = iso.slice(0, 10);
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  };
  const matchVil = (v?: string) => !vil || (v || '').toLowerCase().includes(vil);

  // Salesman Performance
  const salesmen = state.users.filter((u) => u.role === 'SALESMAN' && (!empId || u.id === empId));
  const salesmanPerf = salesmen.map((u) => {
    const orders = state.orders.filter(
      (o) => o.salesmanId === u.id && inRange(o.createdAt) && matchVil(o.village)
    );
    const visits = state.shopVisits.filter(
      (v) => v.salesmanId === u.id && inRange(v.visitDate) && matchVil(v.village)
    );
    const collections = state.salesmanCollectionEntries.filter(
      (c) => c.salesmanId === u.id && inRange(c.collectedAt) && matchVil(c.village)
    );
    const newShops = state.retailers.filter(
      (r) => r.assignedSalesmanId === u.id && inRange(r.createdAt) && matchVil(r.village)
    );
    const verifiedCol = round2(
      collections.filter((c) => c.verificationStatus === 'VERIFIED').reduce((s, c) => s + Number(c.amount || 0), 0)
    );
    const totalCol = round2(collections.reduce((s, c) => s + Number(c.amount || 0), 0));
    return {
      employeeId: u.id,
      employeeCode: u.employeeId || u.id,
      name: u.name,
      totalVisits: visits.length,
      totalOrders: orders.length,
      billedOrders: orders.filter((o) => Boolean(o.busyInvoiceNumber)).length,
      totalOrderValue: round2(orders.reduce((s, o) => s + Number(o.busyInvoiceAmount ?? o.totalAmount ?? 0), 0)),
      totalCollection: totalCol,
      verifiedCollection: verifiedCol,
      newShopsAdded: newShops.length,
      conversionRate: visits.length > 0 ? Math.round((orders.length / visits.length) * 100) : orders.length > 0 ? 100 : 0,
    };
  });

  // Packer Performance
  const packers = state.users.filter((u) => u.role === 'PACKER' && (!empId || u.id === empId));
  const packerPerf = packers.map((u) => {
    const orders = state.orders.filter(
      (o) =>
        (o.packerId === u.id || o.assignedPackerId === u.id) &&
        inRange(o.packingCompletedAt || o.packingStartedAt || o.createdAt) &&
        matchVil(o.village)
    );
    const packed = orders.filter((o) => Boolean(o.packingCompletedAt || o.packedAt));
    const corrections = orders.filter((o) => Boolean(o.correctionRequired || o.status === 'PACKING_CORRECTION_PENDING'));
    const holds = orders.filter((o) => Boolean(o.packingHoldInfo || o.holdReason || o.packingPriority === 'HOLD'));
    let totalMins = 0;
    let timedCount = 0;
    for (const o of packed) {
      if (o.packingStartedAt && (o.packingCompletedAt || o.packedAt)) {
        const diff = (new Date(o.packingCompletedAt || o.packedAt!).getTime() - new Date(o.packingStartedAt).getTime()) / 60000;
        if (diff >= 0 && diff < 24 * 60) {
          totalMins += diff;
          timedCount += 1;
        }
      }
    }
    return {
      employeeId: u.id,
      employeeCode: u.employeeId || u.id,
      name: u.name,
      totalAssigned: orders.length,
      packedOrders: packed.length,
      totalItemsPacked: packed.reduce((s, o) => s + (o.items?.length || 0), 0),
      avgPackingMinutes: timedCount > 0 ? Math.round(totalMins / timedCount) : 0,
      correctionsCount: corrections.length,
      holdsCount: holds.length,
      accuracyRate: packed.length > 0 ? Math.max(0, Math.round(((packed.length - corrections.length) / packed.length) * 100)) : 100,
    };
  });

  // Delivery Boy Performance
  const deliveryBoys = state.users.filter((u) => u.role === 'DELIVERY_BOY' && (!empId || u.id === empId));
  const deliveryPerf = deliveryBoys.map((u) => {
    const orders = state.orders.filter(
      (o) => o.deliveryBoyId === u.id && inRange(o.deliveredAt || o.expectedDeliveryDate || o.createdAt) && matchVil(o.village)
    );
    const delivered = orders.filter((o) => o.status === 'DELIVERED');
    const partial = orders.filter((o) => o.status === 'PARTIALLY_DELIVERED');
    const failed = orders.filter((o) => o.status === 'FAILED_DELIVERY');
    const collections = state.deliveryCollectionEntries.filter(
      (c) => c.deliveryBoyId === u.id && inRange(c.collectedAt) && matchVil(c.village)
    );
    return {
      employeeId: u.id,
      employeeCode: u.employeeId || u.id,
      name: u.name,
      assignedOrders: orders.length,
      deliveredOrders: delivered.length,
      partialOrders: partial.length,
      failedOrders: failed.length,
      successRate: orders.length > 0 ? Math.round((delivered.length / orders.length) * 100) : 0,
      totalCollection: round2(collections.reduce((s, c) => s + Number(c.amountCollected || 0), 0)),
      verifiedCollection: round2(
        collections.filter((c) => c.verificationStatus === 'VERIFIED').reduce((s, c) => s + Number(c.amountCollected || 0), 0)
      ),
    };
  });

  return { salesmanPerf, packerPerf, deliveryPerf };
}

// ============================================================================
// PHASE 2 ADVANCED REPORT BUILDER (17 NEW REPORTS FOR BILLER REPORTS SUITE)
// ============================================================================

export function buildPhase2ReportData(
  state: DbState,
  params: {
    reportKey: BillerReportKey;
    date?: string;
    dateFrom?: string;
    dateTo?: string;
    employeeId?: string;
    village?: string;
    shopkeeperQuery?: string;
    orderNumber?: string;
    status?: string;
  }
): {
  title: string;
  summaryCards: Array<{ label: string; value: string | number }>;
  columns: Array<{ key: string; label: string; align?: 'left' | 'right' }>;
  rows: Array<Record<string, string | number>>;
} | null {
  const from = (params.dateFrom || params.date || '').trim();
  const to = (params.dateTo || params.date || '').trim();
  const empFilter = (params.employeeId || '').trim();
  const villageFilter = (params.village || '').trim().toLowerCase();
  const shopFilter = (params.shopkeeperQuery || '').trim().toLowerCase();
  const statusFilter = (params.status || '').trim().toUpperCase();

  const inRange = (iso?: string) => {
    if (!iso) return true;
    const d = iso.slice(0, 10);
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  };
  const matchShopVil = (shop?: string, village?: string) => {
    if (villageFilter && !(village || '').toLowerCase().includes(villageFilter)) return false;
    if (shopFilter && !(shop || '').toLowerCase().includes(shopFilter)) return false;
    return true;
  };

  switch (params.reportKey) {
    case 'OUTSTANDING_AGEING': {
      const rec = computeOutstandingRecovery(state);
      const shops = rec.shops.filter(
        (s) =>
          matchShopVil(s.shopName, s.village) &&
          (!empFilter || s.assignedSalesmanId === empFilter) &&
          (!statusFilter || statusFilter === 'ALL' || s.creditStatus === statusFilter)
      );
      return {
        title: 'Outstanding Ageing Report (6 Buckets)',
        summaryCards: [
          { label: 'Total Outstanding', value: `₹${round2(shops.reduce((a, b) => a + b.totalOutstanding, 0)).toLocaleString('en-IN')}` },
          { label: 'Total Overdue', value: `₹${round2(shops.reduce((a, b) => a + b.overdueAmount, 0)).toLocaleString('en-IN')}` },
          { label: '31-60 Days', value: `₹${round2(shops.reduce((a, b) => a + b.buckets.d31_60, 0)).toLocaleString('en-IN')}` },
          { label: '60+ Days Critical', value: `₹${round2(shops.reduce((a, b) => a + b.buckets.d60Plus, 0)).toLocaleString('en-IN')}` },
        ],
        columns: [
          { key: 'shopName', label: 'Shopkeeper' },
          { key: 'village', label: 'Village' },
          { key: 'salesman', label: 'Salesman' },
          { key: 'totalOutstanding', label: 'Total Due (₹)', align: 'right' },
          { key: 'notDue', label: 'Not Due', align: 'right' },
          { key: 'd0_7', label: '0-7d', align: 'right' },
          { key: 'd8_15', label: '8-15d', align: 'right' },
          { key: 'd16_30', label: '16-30d', align: 'right' },
          { key: 'd31_60', label: '31-60d', align: 'right' },
          { key: 'd60Plus', label: '60+d', align: 'right' },
        ],
        rows: shops.map((s) => ({
          shopName: s.shopName,
          village: s.village,
          salesman: s.assignedSalesmanName,
          totalOutstanding: s.totalOutstanding,
          notDue: s.buckets.notDue,
          d0_7: s.buckets.d0_7,
          d8_15: s.buckets.d8_15,
          d16_30: s.buckets.d16_30,
          d31_60: s.buckets.d31_60,
          d60Plus: s.buckets.d60Plus,
        })),
      };
    }

    case 'VILLAGE_WISE_RECOVERY': {
      const rec = computeOutstandingRecovery(state);
      const map = new Map<string, { village: string; shops: number; outstanding: number; overdue: number; recovered: number; promised: number }>();
      for (const s of rec.shops) {
        if (!matchShopVil(s.shopName, s.village)) continue;
        const cur = map.get(s.village) || { village: s.village, shops: 0, outstanding: 0, overdue: 0, recovered: 0, promised: 0 };
        cur.shops += 1;
        cur.outstanding = round2(cur.outstanding + s.totalOutstanding);
        cur.overdue = round2(cur.overdue + s.overdueAmount);
        cur.promised = round2(cur.promised + s.totalPromised);
        map.set(s.village, cur);
      }
      for (const p of state.payments) {
        if (p.status !== 'VERIFIED' || !inRange(p.paymentDate || p.timestamp)) continue;
        const ret = state.retailers.find((r) => r.id === p.retailerId);
        const vil = ret?.village || 'Unassigned';
        if (!matchShopVil(ret?.shopName, vil)) continue;
        const cur = map.get(vil) || { village: vil, shops: 0, outstanding: 0, overdue: 0, recovered: 0, promised: 0 };
        cur.recovered = round2(cur.recovered + Number(p.amount || 0));
        map.set(vil, cur);
      }
      const rows = Array.from(map.values());
      return {
        title: 'Village-wise Recovery & Outstanding Report',
        summaryCards: [
          { label: 'Villages', value: rows.length },
          { label: 'Verified Recovery', value: `₹${round2(rows.reduce((s, r) => s + r.recovered, 0)).toLocaleString('en-IN')}` },
          { label: 'Pending Overdue', value: `₹${round2(rows.reduce((s, r) => s + r.overdue, 0)).toLocaleString('en-IN')}` },
        ],
        columns: [
          { key: 'village', label: 'Village' },
          { key: 'shops', label: 'Shops', align: 'right' },
          { key: 'outstanding', label: 'Outstanding (₹)', align: 'right' },
          { key: 'overdue', label: 'Overdue (₹)', align: 'right' },
          { key: 'recovered', label: 'Recovered (₹)', align: 'right' },
          { key: 'promised', label: 'Promised (₹)', align: 'right' },
        ],
        rows,
      };
    }

    case 'PAYMENT_PROMISE_REPORT': {
      const followUps = listRecoveryFollowUps(500).filter(
        (f) =>
          inRange(f.promiseDate || f.createdAt) &&
          matchShopVil(f.shopName, f.village) &&
          (!empFilter || f.assignedSalesmanId === empFilter || f.createdById === empFilter) &&
          (!statusFilter || statusFilter === 'ALL' || f.status === statusFilter)
      );
      return {
        title: 'Payment Promise vs Actual Recovery Report',
        summaryCards: [
          { label: 'Follow-ups Logged', value: followUps.length },
          { label: 'Total Promised', value: `₹${round2(followUps.reduce((s, f) => s + (f.promiseAmount || 0), 0)).toLocaleString('en-IN')}` },
          { label: 'Actual Received', value: `₹${round2(followUps.reduce((s, f) => s + (f.actualReceivedAmount || 0), 0)).toLocaleString('en-IN')}` },
        ],
        columns: [
          { key: 'createdAt', label: 'Date' },
          { key: 'shopName', label: 'Shopkeeper' },
          { key: 'village', label: 'Village' },
          { key: 'spoke', label: 'Spoke?' },
          { key: 'promiseDate', label: 'Promise Date' },
          { key: 'promiseAmount', label: 'Promised (₹)', align: 'right' },
          { key: 'actualReceived', label: 'Actual (₹)', align: 'right' },
          { key: 'status', label: 'Status' },
          { key: 'remarks', label: 'Remarks' },
        ],
        rows: followUps.map((f) => ({
          createdAt: f.createdAt.slice(0, 10),
          shopName: f.shopName,
          village: f.village,
          spoke: f.spokeWithShopkeeper ? 'Yes' : 'No',
          promiseDate: f.promiseDate || '-',
          promiseAmount: round2(f.promiseAmount || 0),
          actualReceived: round2(f.actualReceivedAmount || 0),
          status: f.status,
          remarks: f.remarks,
        })),
      };
    }

    case 'STOCK_DIFFERENCE_AUDIT': {
      const audits = listStockAudits(500).filter(
        (a) =>
          inRange(a.createdAt) &&
          (!empFilter || a.createdById === empFilter) &&
          (!statusFilter || statusFilter === 'ALL' || a.status === statusFilter || a.category === statusFilter)
      );
      return {
        title: 'Stock Difference & Physical Audit Report',
        summaryCards: [
          { label: 'Total Audits', value: audits.length },
          { label: 'Pending Approval', value: audits.filter((a) => a.status === 'PENDING_APPROVAL').length },
          { label: 'Net Difference', value: round2(audits.reduce((s, a) => s + a.difference, 0)) },
        ],
        columns: [
          { key: 'date', label: 'Date' },
          { key: 'auditNumber', label: 'Audit #' },
          { key: 'productName', label: 'Product' },
          { key: 'category', label: 'Category' },
          { key: 'systemStock', label: 'System', align: 'right' },
          { key: 'physicalStock', label: 'Physical', align: 'right' },
          { key: 'difference', label: 'Diff', align: 'right' },
          { key: 'status', label: 'Approval' },
          { key: 'createdBy', label: 'Updated By' },
        ],
        rows: audits.map((a) => ({
          date: a.createdAt.slice(0, 10),
          auditNumber: a.auditNumber,
          productName: a.productName,
          category: a.category,
          systemStock: a.systemStock,
          physicalStock: a.physicalStock,
          difference: a.difference,
          status: a.status,
          createdBy: a.createdByName,
        })),
      };
    }

    case 'STOCK_ADJUSTMENT_HISTORY': {
      const adjs = listStockAdjustments(500).filter(
        (a) => inRange(a.createdAt) && (!empFilter || a.actorId === empFilter)
      );
      return {
        title: 'Stock Adjustment History Report',
        summaryCards: [
          { label: 'Adjustments', value: adjs.length },
          { label: 'Total Added Units', value: round2(adjs.filter((a) => a.adjustmentType === 'ADD').reduce((s, a) => s + a.quantityUnits, 0)) },
          { label: 'Total Reduced Units', value: round2(adjs.filter((a) => a.adjustmentType === 'LESS').reduce((s, a) => s + a.quantityUnits, 0)) },
        ],
        columns: [
          { key: 'date', label: 'Date' },
          { key: 'adjustmentNumber', label: 'Adj #' },
          { key: 'productName', label: 'Product' },
          { key: 'type', label: 'Type' },
          { key: 'prev', label: 'Prev', align: 'right' },
          { key: 'qty', label: 'Qty', align: 'right' },
          { key: 'next', label: 'New', align: 'right' },
          { key: 'by', label: 'By' },
          { key: 'reason', label: 'Reason' },
        ],
        rows: adjs.map((a) => ({
          date: a.createdAt.slice(0, 10),
          adjustmentNumber: a.adjustmentNumber,
          productName: a.productName,
          type: a.adjustmentType,
          prev: a.previousUnits,
          qty: a.quantityUnits,
          next: a.newUnits,
          by: a.actorName,
          reason: a.reason,
        })),
      };
    }

    case 'LOW_STOCK_REPORT': {
      const alerts = computeStockAlerts(state).filter((a) => a.alertType === 'LOW_STOCK' || a.alertType === 'OUT_OF_STOCK');
      return {
        title: 'Low Stock & Out of Stock Report',
        summaryCards: [
          { label: 'Out of Stock', value: alerts.filter((a) => a.alertType === 'OUT_OF_STOCK').length },
          { label: 'Low Stock', value: alerts.filter((a) => a.alertType === 'LOW_STOCK').length },
        ],
        columns: [
          { key: 'alertType', label: 'Alert' },
          { key: 'productName', label: 'Product' },
          { key: 'company', label: 'Company' },
          { key: 'currentUnits', label: 'Available', align: 'right' },
          { key: 'threshold', label: 'Threshold' },
          { key: 'message', label: 'Details' },
        ],
        rows: alerts.map((a) => ({
          alertType: a.alertType,
          productName: a.productName,
          company: a.company,
          currentUnits: a.currentUnits,
          threshold: a.thresholdOrExpiry,
          message: a.message,
        })),
      };
    }

    case 'EXPIRY_STOCK_REPORT': {
      const alerts = computeStockAlerts(state).filter((a) => a.alertType === 'EXPIRED' || a.alertType === 'NEAR_EXPIRY');
      return {
        title: 'Product Expiry & Near-Expiry Stock Report',
        summaryCards: [
          { label: 'Expired Items', value: alerts.filter((a) => a.alertType === 'EXPIRED').length },
          { label: 'Near Expiry (<=45d)', value: alerts.filter((a) => a.alertType === 'NEAR_EXPIRY').length },
        ],
        columns: [
          { key: 'alertType', label: 'Status' },
          { key: 'productName', label: 'Product' },
          { key: 'company', label: 'Company' },
          { key: 'expiryDate', label: 'Expiry Date' },
          { key: 'currentUnits', label: 'Stock Units', align: 'right' },
          { key: 'message', label: 'Alert Details' },
        ],
        rows: alerts.map((a) => ({
          alertType: a.alertType,
          productName: a.productName,
          company: a.company,
          expiryDate: a.thresholdOrExpiry,
          currentUnits: a.currentUnits,
          message: a.message,
        })),
      };
    }

    case 'RETURN_DAMAGE_REPORT': {
      const items = state.returns.filter(
        (r) =>
          inRange(r.timestamp) &&
          matchShopVil(r.retailerName, r.village) &&
          (!statusFilter || statusFilter === 'ALL' || r.status === statusFilter)
      );
      return {
        title: 'Return, Damage & Short Supply Report',
        summaryCards: [
          { label: 'Total Requests', value: items.length },
          { label: 'Total Qty', value: items.reduce((s, r) => s + Number(r.quantity || 0), 0) },
          { label: 'Total Credit Value', value: `₹${round2(items.reduce((s, r) => s + Number(r.creditAmount || 0), 0)).toLocaleString('en-IN')}` },
        ],
        columns: [
          { key: 'date', label: 'Date' },
          { key: 'returnNo', label: 'Return #' },
          { key: 'shopName', label: 'Shopkeeper' },
          { key: 'village', label: 'Village' },
          { key: 'productName', label: 'Product' },
          { key: 'issueType', label: 'Issue Type' },
          { key: 'qty', label: 'Return Qty', align: 'right' },
          { key: 'creditAmount', label: 'Credit (₹)', align: 'right' },
          { key: 'status', label: 'Status' },
        ],
        rows: items.map((r) => ({
          date: r.timestamp.slice(0, 10),
          returnNo: r.returnNumber || r.id,
          shopName: r.retailerName,
          village: r.village,
          productName: r.productName,
          issueType: r.issueType || r.reason,
          qty: r.quantity,
          creditAmount: round2(r.creditAmount || 0),
          status: r.status,
        })),
      };
    }

    case 'EMPLOYEE_ACTIVITY_REPORT': {
      const logs = state.auditLogs
        .filter(
          (l) =>
            inRange(l.timestamp) &&
            (!empFilter || l.actorId === empFilter) &&
            (!statusFilter || statusFilter === 'ALL' || l.actionType === statusFilter)
        )
        .slice(0, 300);
      return {
        title: 'Employee Activity & Audit Log Report',
        summaryCards: [{ label: 'Audit Entries', value: logs.length }],
        columns: [
          { key: 'timestamp', label: 'Date / Time' },
          { key: 'actorName', label: 'Employee' },
          { key: 'actorRole', label: 'Role' },
          { key: 'actionType', label: 'Action' },
          { key: 'targetTitle', label: 'Target / Ref' },
          { key: 'description', label: 'Details' },
        ],
        rows: logs.map((l) => ({
          timestamp: l.timestamp.slice(0, 16).replace('T', ' '),
          actorName: l.actorName,
          actorRole: l.actorRole,
          actionType: l.actionType,
          targetTitle: l.targetTitle,
          description: l.description,
        })),
      };
    }

    case 'PACKER_PERFORMANCE_REPORT': {
      const { packerPerf } = computeEmployeePerformance(state, { dateFrom: from, dateTo: to, employeeId: empFilter, village: villageFilter });
      return {
        title: 'Packer Performance Report',
        summaryCards: [
          { label: 'Active Packers', value: packerPerf.length },
          { label: 'Total Orders Packed', value: packerPerf.reduce((s, p) => s + p.packedOrders, 0) },
        ],
        columns: [
          { key: 'name', label: 'Packer' },
          { key: 'totalAssigned', label: 'Assigned', align: 'right' },
          { key: 'packedOrders', label: 'Packed', align: 'right' },
          { key: 'totalItemsPacked', label: 'Items', align: 'right' },
          { key: 'avgPackingMinutes', label: 'Avg Mins', align: 'right' },
          { key: 'correctionsCount', label: 'Corrections', align: 'right' },
          { key: 'accuracyRate', label: 'Accuracy %', align: 'right' },
        ],
        rows: packerPerf,
      };
    }

    case 'DELIVERY_BOY_PERFORMANCE_REPORT': {
      const { deliveryPerf } = computeEmployeePerformance(state, { dateFrom: from, dateTo: to, employeeId: empFilter, village: villageFilter });
      return {
        title: 'Delivery Boy Performance Report',
        summaryCards: [
          { label: 'Delivery Boys', value: deliveryPerf.length },
          { label: 'Delivered Orders', value: deliveryPerf.reduce((s, d) => s + d.deliveredOrders, 0) },
          { label: 'Verified Collection', value: `₹${round2(deliveryPerf.reduce((s, d) => s + d.verifiedCollection, 0)).toLocaleString('en-IN')}` },
        ],
        columns: [
          { key: 'name', label: 'Delivery Boy' },
          { key: 'assignedOrders', label: 'Assigned', align: 'right' },
          { key: 'deliveredOrders', label: 'Delivered', align: 'right' },
          { key: 'partialOrders', label: 'Partial', align: 'right' },
          { key: 'failedOrders', label: 'Failed', align: 'right' },
          { key: 'successRate', label: 'Success %', align: 'right' },
          { key: 'totalCollection', label: 'Collection (₹)', align: 'right' },
        ],
        rows: deliveryPerf,
      };
    }

    case 'SALESMAN_PERFORMANCE_REPORT': {
      const { salesmanPerf } = computeEmployeePerformance(state, { dateFrom: from, dateTo: to, employeeId: empFilter, village: villageFilter });
      return {
        title: 'Salesman Performance Report',
        summaryCards: [
          { label: 'Salesmen', value: salesmanPerf.length },
          { label: 'Total Orders', value: salesmanPerf.reduce((s, x) => s + x.totalOrders, 0) },
          { label: 'Verified Collection', value: `₹${round2(salesmanPerf.reduce((s, x) => s + x.verifiedCollection, 0)).toLocaleString('en-IN')}` },
        ],
        columns: [
          { key: 'name', label: 'Salesman' },
          { key: 'totalVisits', label: 'Visits', align: 'right' },
          { key: 'totalOrders', label: 'Orders', align: 'right' },
          { key: 'totalOrderValue', label: 'Order Value (₹)', align: 'right' },
          { key: 'totalCollection', label: 'Collection (₹)', align: 'right' },
          { key: 'newShopsAdded', label: 'New Shops', align: 'right' },
          { key: 'conversionRate', label: 'Conv %', align: 'right' },
        ],
        rows: salesmanPerf,
      };
    }

    case 'RATE_CHANGE_HISTORY_REPORT': {
      const rows = listRateChangeHistory(500).filter(
        (r) => inRange(r.createdAt) && (!empFilter || r.changedById === empFilter)
      );
      return {
        title: 'Rate Change History Report',
        summaryCards: [{ label: 'Total Rate Changes', value: rows.length }],
        columns: [
          { key: 'date', label: 'Date' },
          { key: 'productName', label: 'Product' },
          { key: 'fieldChanged', label: 'Field' },
          { key: 'previousValue', label: 'Previous (₹)', align: 'right' },
          { key: 'newValue', label: 'New (₹)', align: 'right' },
          { key: 'changedByName', label: 'Changed By' },
          { key: 'approvalStatus', label: 'Status' },
          { key: 'reason', label: 'Reason' },
        ],
        rows: rows.map((r) => ({
          date: r.createdAt.slice(0, 10),
          productName: r.productName,
          fieldChanged: r.fieldChanged,
          previousValue: r.previousValue,
          newValue: r.newValue,
          changedByName: r.changedByName,
          approvalStatus: r.approvalStatus,
          reason: r.reason,
        })),
      };
    }

    case 'CREDIT_LIMIT_REPORT': {
      const rec = computeOutstandingRecovery(state);
      const shops = rec.shops.filter(
        (s) =>
          matchShopVil(s.shopName, s.village) &&
          (!statusFilter || statusFilter === 'ALL' || s.creditStatus === statusFilter)
      );
      return {
        title: 'Shopkeeper Credit Limit Control Report',
        summaryCards: [
          { label: 'Total Shops', value: shops.length },
          { label: 'Over Credit Limit', value: shops.filter((s) => s.creditStatus === 'OVER_LIMIT').length },
          { label: 'On Credit Hold', value: shops.filter((s) => s.creditStatus === 'ON_HOLD').length },
        ],
        columns: [
          { key: 'shopName', label: 'Shopkeeper' },
          { key: 'village', label: 'Village' },
          { key: 'creditLimit', label: 'Credit Limit (₹)', align: 'right' },
          { key: 'totalOutstanding', label: 'Outstanding (₹)', align: 'right' },
          { key: 'availableCredit', label: 'Available (₹)', align: 'right' },
          { key: 'overdueAmount', label: 'Overdue (₹)', align: 'right' },
          { key: 'creditStatus', label: 'Credit Status' },
        ],
        rows: shops.map((s) => ({
          shopName: s.shopName,
          village: s.village,
          creditLimit: s.creditLimit,
          totalOutstanding: s.totalOutstanding,
          availableCredit: s.availableCredit,
          overdueAmount: s.overdueAmount,
          creditStatus: s.creditStatus,
        })),
      };
    }

    case 'DUPLICATE_ORDER_WARNING_REPORT': {
      const warnings = computeDuplicateOrderWarnings(state).filter((w) => matchShopVil(w.shopName, w.village));
      return {
        title: 'Duplicate Order Warning & Review History Report',
        summaryCards: [
          { label: 'Warnings Detected', value: warnings.length },
          { label: 'Pending Review', value: warnings.filter((w) => !w.reviewDecision).length },
        ],
        columns: [
          { key: 'shopName', label: 'Shopkeeper' },
          { key: 'village', label: 'Village' },
          { key: 'orderA', label: 'Order A' },
          { key: 'orderB', label: 'Order B' },
          { key: 'overlapPercent', label: 'Match %', align: 'right' },
          { key: 'hoursApart', label: 'Hrs Apart', align: 'right' },
          { key: 'decision', label: 'Biller Decision' },
        ],
        rows: warnings.map((w) => ({
          shopName: w.shopName,
          village: w.village,
          orderA: `${w.orderA.orderNumber} (${w.orderA.status})`,
          orderB: `${w.orderB.orderNumber} (${w.orderB.status})`,
          overlapPercent: w.overlapPercent,
          hoursApart: w.hoursApart,
          decision: w.reviewDecision?.decision || 'PENDING_REVIEW',
        })),
      };
    }

    case 'COMPLAINT_RESOLUTION_REPORT': {
      const list = state.complaints.filter(
        (c) =>
          inRange(c.createdAt) &&
          matchShopVil(c.retailerName, '') &&
          (!statusFilter || statusFilter === 'ALL' || c.status === statusFilter)
      );
      return {
        title: 'Customer Complaint Resolution Report',
        summaryCards: [
          { label: 'Total Complaints', value: list.length },
          { label: 'Resolved / Closed', value: list.filter((c) => c.status === 'RESOLVED' || c.status === 'CLOSED').length },
          { label: 'Open / Pending', value: list.filter((c) => !['RESOLVED', 'CLOSED', 'REJECTED'].includes(c.status)).length },
        ],
        columns: [
          { key: 'date', label: 'Submitted' },
          { key: 'complaintNumber', label: 'Complaint #' },
          { key: 'retailerName', label: 'Shopkeeper' },
          { key: 'category', label: 'Type' },
          { key: 'assignedTo', label: 'Assigned' },
          { key: 'status', label: 'Status' },
          { key: 'resolvedAt', label: 'Resolved Date' },
          { key: 'remarks', label: 'Resolution Remarks' },
        ],
        rows: list.map((c) => ({
          date: c.createdAt.slice(0, 10),
          complaintNumber: c.complaintNumber,
          retailerName: c.retailerName,
          category: c.category,
          assignedTo: c.assignedToName || c.forwardedDepartment || '-',
          status: c.status,
          resolvedAt: c.resolvedAt ? c.resolvedAt.slice(0, 10) : '-',
          remarks: c.resolutionRemarks || '-',
        })),
      };
    }

    case 'DOCUMENT_EXPIRY_REPORT': {
      const docs = listDocumentExpiryRecords().filter(
        (d) =>
          matchShopVil(d.entityName, d.villageOrRole) &&
          (!statusFilter || statusFilter === 'ALL' || d.status === statusFilter)
      );
      return {
        title: 'KYC & Document Expiry Alert Report',
        summaryCards: [
          { label: 'Tracked Documents', value: docs.length },
          { label: 'Expired', value: docs.filter((d) => d.status === 'EXPIRED').length },
          { label: 'Expiring Soon', value: docs.filter((d) => d.status === 'EXPIRING_SOON').length },
        ],
        columns: [
          { key: 'entityType', label: 'Type' },
          { key: 'entityName', label: 'Shop / Employee' },
          { key: 'villageOrRole', label: 'Village / Role' },
          { key: 'documentType', label: 'Document' },
          { key: 'documentNumber', label: 'Doc #' },
          { key: 'expiryDate', label: 'Expiry Date' },
          { key: 'status', label: 'Status' },
        ],
        rows: docs.map((d) => ({
          entityType: d.entityType,
          entityName: d.entityName,
          villageOrRole: d.villageOrRole,
          documentType: d.documentType,
          documentNumber: d.documentNumber || '-',
          expiryDate: d.expiryDate,
          status: d.status,
        })),
      };
    }

    default:
      return null;
  }
}

// ============================================================================
// EXPRESS ROUTE REGISTRATION
// ============================================================================

export function registerBillerPhase2Routes(app: Express, ctx: BillerPhase2RouteContext): void {
  const { requireAuth, requireRoles, pushAudit, pushNotif, hasBillerWorkPerm } = ctx;

  // --------------------------------------------------------------------------
  // 1. ORDER EXCEPTION & ALERT CENTER
  // --------------------------------------------------------------------------
  app.get('/api/biller/exception-alerts', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    const state = loadState();
    const { config, alerts, countsByCategory } = computeExceptionAlerts(state);

    const category = String(req.query.category || '').trim().toUpperCase();
    const village = String(req.query.village || '').trim().toLowerCase();
    const employee = String(req.query.employee || '').trim().toLowerCase();
    const status = String(req.query.status || '').trim().toUpperCase();
    const priority = String(req.query.priority || '').trim().toUpperCase();
    const dateFrom = String(req.query.dateFrom || '').trim();
    const dateTo = String(req.query.dateTo || '').trim();

    const filtered = alerts.filter((a) => {
      if (category && category !== 'ALL' && a.category !== category) return false;
      if (village && !a.village.toLowerCase().includes(village)) return false;
      if (employee && !a.responsibleEmployee.toLowerCase().includes(employee) && a.responsibleEmployeeId !== employee) return false;
      if (status && status !== 'ALL' && a.status.toUpperCase() !== status) return false;
      if (priority && priority !== 'ALL' && a.priority !== priority) return false;
      const d = a.pendingSince.slice(0, 10);
      if (dateFrom && d < dateFrom) return false;
      if (dateTo && d > dateTo) return false;
      return true;
    });

    res.json({
      config,
      totalCount: alerts.length,
      filteredCount: filtered.length,
      countsByCategory,
      alerts: filtered,
    });
  });

  app.patch('/api/biller/exception-alerts/config', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const current = getPhase2Config<ExceptionAlertThresholdConfig>('alert_thresholds', DEFAULT_ALERT_THRESHOLDS);
    const b = req.body || {};
    const next: ExceptionAlertThresholdConfig = {
      newOrderPendingMinutes: Math.max(5, Number(b.newOrderPendingMinutes ?? current.newOrderPendingMinutes)),
      packingNotStartedMinutes: Math.max(5, Number(b.packingNotStartedMinutes ?? current.packingNotStartedMinutes)),
      packingOnHoldMinutes: Math.max(5, Number(b.packingOnHoldMinutes ?? current.packingOnHoldMinutes)),
      packingDelayedMinutes: Math.max(10, Number(b.packingDelayedMinutes ?? current.packingDelayedMinutes)),
      billingPendingMinutes: Math.max(5, Number(b.billingPendingMinutes ?? current.billingPendingMinutes)),
      deliveryAssignPendingMinutes: Math.max(10, Number(b.deliveryAssignPendingMinutes ?? current.deliveryAssignPendingMinutes)),
      deliveryDelayedHours: Math.max(1, Number(b.deliveryDelayedHours ?? current.deliveryDelayedHours)),
      paymentVerifyPendingHours: Math.max(1, Number(b.paymentVerifyPendingHours ?? current.paymentVerifyPendingHours)),
      kycPendingHours: Math.max(1, Number(b.kycPendingHours ?? current.kycPendingHours)),
      updatedAt: new Date().toISOString(),
      updatedBy: actor.name,
    };
    setPhase2Config('alert_thresholds', next, actor.name);
    const state = loadState();
    pushAudit(state, actor, 'ADMIN_APPROVAL', 'Updated Alert SLA Thresholds', `NewOrder:${next.newOrderPendingMinutes}m, Packing:${next.packingDelayedMinutes}m, Billing:${next.billingPendingMinutes}m`);
    saveState(state);
    res.json({ config: next });
  });

  // --------------------------------------------------------------------------
  // 2. OUTSTANDING RECOVERY MANAGEMENT & 10. PAYMENT REMINDER CENTER
  // --------------------------------------------------------------------------
  app.get('/api/biller/outstanding-recovery', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    const state = loadState();
    const { shops, totals, followUps } = computeOutstandingRecovery(state);

    // Enrich payment reminders with read/delivery receipt info
    const readRows = db.prepare('SELECT * FROM payment_reminder_reads').all() as Array<Record<string, unknown>>;
    const readMap = new Map(readRows.map((r) => [String(r.reminder_id), r]));
    const reminders = (state.paymentReminders || []).map((pr) => {
      const rr = readMap.get(pr.id);
      return {
        ...pr,
        deliveredAt: rr ? String(rr.delivered_at) : pr.createdAt,
        readAt: rr?.read_at ? String(rr.read_at) : undefined,
        readByName: rr?.read_by_name ? String(rr.read_by_name) : undefined,
      };
    });

    res.json({ shops, totals, followUps, reminders });
  });

  app.post('/api/biller/recovery-followups', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const state = loadState();
    const b = req.body || {};
    const retailer = state.retailers.find((r) => r.id === String(b.retailerId || ''));
    if (!retailer) {
      res.status(404).json({ error: 'Shopkeeper not found.' });
      return;
    }
    const remarks = String(b.remarks || '').trim();
    if (!remarks) {
      res.status(400).json({ error: 'Follow-up remarks are required.' });
      return;
    }
    const assignedSalesman = state.users.find((u) => u.id === String(b.assignedSalesmanId || retailer.assignedSalesmanId || ''));
    const rec: RecoveryFollowUpRecord = {
      id: `rfu-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      retailerId: retailer.id,
      shopName: retailer.shopName,
      village: retailer.village || '',
      spokeWithShopkeeper: Boolean(b.spokeWithShopkeeper ?? true),
      promiseDate: b.promiseDate ? String(b.promiseDate).slice(0, 10) : undefined,
      promiseAmount: b.promiseAmount ? Math.max(0, Number(b.promiseAmount)) : 0,
      actualReceivedAmount: b.actualReceivedAmount ? Math.max(0, Number(b.actualReceivedAmount)) : 0,
      remarks,
      nextFollowUpDate: b.nextFollowUpDate ? String(b.nextFollowUpDate).slice(0, 10) : undefined,
      assignedSalesmanId: assignedSalesman?.id,
      assignedSalesmanName: assignedSalesman?.name,
      status: (b.status as RecoveryFollowUpRecord['status']) || (b.promiseDate ? 'PROMISE_PENDING' : 'OPEN'),
      createdById: actor.id,
      createdByName: actor.name,
      createdAt: new Date().toISOString(),
    };
    db.prepare(
      `INSERT INTO recovery_followups (
        id, retailer_id, shop_name, village, spoke_with_shopkeeper,
        promise_date, promise_amount, actual_received_amount, remarks,
        next_follow_up_date, assigned_salesman_id, assigned_salesman_name,
        status, created_by_id, created_by_name, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      rec.id,
      rec.retailerId,
      rec.shopName,
      rec.village,
      rec.spokeWithShopkeeper ? 1 : 0,
      rec.promiseDate || null,
      rec.promiseAmount || 0,
      rec.actualReceivedAmount || 0,
      rec.remarks,
      rec.nextFollowUpDate || null,
      rec.assignedSalesmanId || null,
      rec.assignedSalesmanName || null,
      rec.status,
      rec.createdById,
      rec.createdByName,
      rec.createdAt
    );

    pushAudit(state, actor, 'ADMIN_APPROVAL', `Recovery Follow-up: ${retailer.shopName}`, `${rec.spokeWithShopkeeper ? 'Spoke' : 'No Answer'} · Promise ₹${rec.promiseAmount || 0} (${rec.promiseDate || '-'}) · ${remarks}`, {
      relatedId: retailer.id,
      amount: rec.promiseAmount || 0,
    });
    saveState(state);
    res.status(201).json({ followUp: rec });
  });

  app.patch('/api/biller/recovery-followups/:id', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const b = req.body || {};
    const existing = db.prepare('SELECT * FROM recovery_followups WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Recovery follow-up not found.' });
      return;
    }
    const nextStatus = String(b.status || existing.status);
    const actualReceived = b.actualReceivedAmount !== undefined ? Math.max(0, Number(b.actualReceivedAmount)) : Number(existing.actual_received_amount || 0);
    const nextRemarks = b.remarks ? String(b.remarks).trim() : String(existing.remarks || '');
    const now = new Date().toISOString();
    db.prepare(
      'UPDATE recovery_followups SET status = ?, actual_received_amount = ?, remarks = ?, updated_at = ? WHERE id = ?'
    ).run(nextStatus, actualReceived, nextRemarks, now, req.params.id);

    const state = loadState();
    pushAudit(state, actor, 'ADMIN_APPROVAL', `Recovery Follow-up ${nextStatus}: ${String(existing.shop_name)}`, `Actual Received ₹${actualReceived} · ${nextRemarks}`);
    saveState(state);
    res.json({ ok: true, id: req.params.id, status: nextStatus, actualReceivedAmount: actualReceived });
  });

  app.post('/api/biller/payment-reminders/send', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (actor.role === 'BILLER' && !hasBillerWorkPerm(actor, 'sendPaymentReminders').allowed) {
      res.status(403).json({ error: 'Payment reminder permission is disabled for this Biller account.' });
      return;
    }
    const state = loadState();
    const b = req.body || {};
    const retailer = state.retailers.find((r) => r.id === String(b.retailerId || ''));
    if (!retailer) {
      res.status(404).json({ error: 'Shopkeeper not found.' });
      return;
    }
    const now = new Date().toISOString();
    const amount = round2(Number(b.outstandingAmount ?? retailer.currentDue ?? 0));
    const invoiceNumber = b.invoiceNumber ? String(b.invoiceNumber).trim() : undefined;
    const dueDate = b.dueDate ? String(b.dueDate).slice(0, 10) : undefined;
    const messageSummary =
      String(b.messageSummary || '').trim() ||
      `Payment reminder for ₹${amount.toLocaleString('en-IN')}${invoiceNumber ? ` (Bill ${invoiceNumber})` : ''}${dueDate ? ` due on ${dueDate}` : ''}.`;

    const reminder = {
      id: `prem-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      retailerId: retailer.id,
      shopName: retailer.shopName,
      orderId: b.orderId ? String(b.orderId) : undefined,
      invoiceNumber,
      overdueTier: (b.overdueTier || 'OVERDUE_1_7') as any,
      overdueDays: Math.max(0, Number(b.overdueDays || 0)),
      outstandingAmount: amount,
      channel: (b.channel || 'WRITTEN_NOTICE') as any,
      messageSummary,
      promiseDate: b.promiseDate ? String(b.promiseDate).slice(0, 10) : undefined,
      promiseAmount: b.promiseAmount ? Number(b.promiseAmount) : undefined,
      nextFollowUpDate: b.nextFollowUpDate ? String(b.nextFollowUpDate).slice(0, 10) : undefined,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role,
      createdAt: now,
    };
    state.paymentReminders.unshift(reminder);

    db.prepare(
      'INSERT OR REPLACE INTO payment_reminder_reads (reminder_id, retailer_id, delivered_at) VALUES (?, ?, ?)'
    ).run(reminder.id, retailer.id, now);

    // Deliver real notification to Shopkeeper Dashboard & Notification Centre
    const shopUser = state.users.find((u) => u.role === 'RETAILER' && u.retailerId === retailer.id);
    pushNotif(state, {
      title: `Payment Reminder${invoiceNumber ? ` · ${invoiceNumber}` : ''}`,
      message: `${messageSummary}${b.invoiceLink ? ` | Invoice Link: ${String(b.invoiceLink)}` : ''}`,
      hindiMessage: `भुगतान अनुस्मारक: ₹${amount.toLocaleString('en-IN')}${invoiceNumber ? ` (बिल ${invoiceNumber})` : ''}${dueDate ? ` · देय तिथि ${dueDate}` : ''}।`,
      type: 'PAYMENT',
      targetRole: 'RETAILER',
      targetUserId: shopUser?.id,
      relatedId: reminder.id,
    });

    pushAudit(state, actor, 'CREDIT_REMINDER', `Payment Reminder Sent: ${retailer.shopName}`, messageSummary, {
      relatedId: retailer.id,
      amount,
    });
    saveState(state);
    res.status(201).json({ reminder: { ...reminder, deliveredAt: now }, bootstrap: buildBootstrapForUser(state, actor) });
  });

  app.post('/api/biller/payment-reminders/:id/mark-read', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const now = new Date().toISOString();
    const row = db.prepare('SELECT * FROM payment_reminder_reads WHERE reminder_id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (row && actor.role === 'RETAILER' && String(row.retailer_id) !== actor.retailerId) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    db.prepare(
      `INSERT INTO payment_reminder_reads (reminder_id, retailer_id, delivered_at, read_at, read_by_name)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(reminder_id) DO UPDATE SET read_at = excluded.read_at, read_by_name = excluded.read_by_name`
    ).run(req.params.id, String(row?.retailer_id || actor.retailerId || ''), String(row?.delivered_at || now), now, actor.name);
    res.json({ ok: true, readAt: now });
  });

  // --------------------------------------------------------------------------
  // 3. STOCK DIFFERENCE, PHYSICAL STOCK AUDIT & STOCK ALERTS
  // --------------------------------------------------------------------------
  app.get('/api/biller/stock-audits', requireAuth, requireRoles('ADMIN', 'BILLER'), (_req: AuthedRequest, res) => {
    const state = loadState();
    res.json({
      audits: listStockAudits(300),
      alerts: computeStockAlerts(state),
    });
  });

  app.post('/api/biller/stock-audits', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (actor.role === 'BILLER' && !hasBillerWorkPerm(actor, 'manageStockAudit').allowed) {
      res.status(403).json({ error: 'Stock audit permission is disabled for this Biller account.' });
      return;
    }
    const state = loadState();
    const b = req.body || {};
    const prod = state.products.find((p) => p.id === String(b.productId || ''));
    if (!prod) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const physicalStock = Number(b.physicalStock);
    if (!Number.isFinite(physicalStock) || physicalStock < 0) {
      res.status(400).json({ error: 'Valid non-negative physical stock count is required.' });
      return;
    }
    const reason = String(b.reason || '').trim();
    if (!reason) {
      res.status(400).json({ error: 'Reason / audit remarks are required.' });
      return;
    }

    const systemStock = Number(prod.currentAvailableUnits ?? (prod.stockCases || 0) * (prod.casePack || 1));
    const difference = round2(physicalStock - systemStock);
    const allowedCats = new Set(['SHORT', 'EXCESS', 'DAMAGED', 'EXPIRED', 'NEAR_EXPIRY', 'MATCHED']);
    const inferredCat = difference < 0 ? 'SHORT' : difference > 0 ? 'EXCESS' : 'MATCHED';
    const category = (allowedCats.has(String(b.category || '')) ? String(b.category) : inferredCat) as StockAuditRecord['category'];

    // Update optional batch/expiry metadata cleanly on product if supplied
    if (b.expiryDate) prod.expiryDate = String(b.expiryDate).slice(0, 10);
    if (b.batchNumber) prod.batchNumber = String(b.batchNumber).trim();

    const now = new Date().toISOString();
    const auditNumber = `AUD-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const autoApprove = isAdminRole(actor.role) || (difference === 0 && category === 'MATCHED');
    let appliedAdjustmentId: string | undefined;

    if (autoApprove && difference !== 0) {
      const adjType = difference > 0 ? 'ADD' : 'LESS';
      const deltaAbs = Math.abs(difference);
      const prevUnits = systemStock;
      prod.adjustedUnits = round2((prod.adjustedUnits || 0) + (adjType === 'LESS' ? deltaAbs : -deltaAbs));
      if (category === 'DAMAGED' || category === 'EXPIRED') {
        prod.damagedWastageUnits = round2((prod.damagedWastageUnits || 0) + deltaAbs);
      }
      Object.assign(prod, recalcProductStockFields(prod));
      const adjId = `sadj-aud-${Date.now()}`;
      insertStockAdjustmentRow({
        id: adjId,
        adjustmentNumber: `SA-${auditNumber}`,
        productId: prod.id,
        productName: prod.name,
        adjustmentType: adjType,
        quantityUnits: deltaAbs,
        previousUnits: prevUnits,
        newUnits: prod.currentAvailableUnits ?? physicalStock,
        reason: `[Stock Audit ${auditNumber} · ${category}] ${reason}`,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        createdAt: now,
      });
      appliedAdjustmentId = adjId;
    }

    const rec: StockAuditRecord = {
      id: `saud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      auditNumber,
      productId: prod.id,
      productName: prod.name,
      company: prod.company || prod.brand || 'Monika Industries',
      unit: prod.unit,
      systemStock,
      physicalStock,
      difference,
      category,
      reason,
      photoUrl: b.photoUrl ? String(b.photoUrl) : undefined,
      batchNumber: b.batchNumber ? String(b.batchNumber) : prod.batchNumber,
      expiryDate: b.expiryDate ? String(b.expiryDate).slice(0, 10) : prod.expiryDate,
      status: autoApprove ? 'APPROVED' : 'PENDING_APPROVAL',
      appliedAdjustmentId,
      createdById: actor.id,
      createdByName: actor.name,
      createdByRole: actor.role,
      createdAt: now,
      reviewedById: autoApprove ? actor.id : undefined,
      reviewedByName: autoApprove ? actor.name : undefined,
      reviewedAt: autoApprove ? now : undefined,
    };

    db.prepare(
      `INSERT INTO stock_audits (
        id, audit_number, product_id, product_name, company, unit,
        system_stock, physical_stock, difference, category, reason,
        photo_url, batch_number, expiry_date, status, applied_adjustment_id,
        created_by_id, created_by_name, created_by_role, created_at,
        reviewed_by_id, reviewed_by_name, reviewed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      rec.id,
      rec.auditNumber,
      rec.productId,
      rec.productName,
      rec.company,
      rec.unit,
      rec.systemStock,
      rec.physicalStock,
      rec.difference,
      rec.category,
      rec.reason,
      rec.photoUrl || null,
      rec.batchNumber || null,
      rec.expiryDate || null,
      rec.status,
      rec.appliedAdjustmentId || null,
      rec.createdById,
      rec.createdByName,
      rec.createdByRole,
      rec.createdAt,
      rec.reviewedById || null,
      rec.reviewedByName || null,
      rec.reviewedAt || null
    );

    if (!autoApprove) {
      pushNotif(state, {
        title: `Stock Audit Approval Needed: ${prod.name}`,
        message: `${auditNumber}: System ${systemStock} vs Physical ${physicalStock} (Diff ${difference > 0 ? '+' : ''}${difference}) · ${category}`,
        hindiMessage: `स्टॉक ऑडिट ${auditNumber}: ${prod.name} अंतर ${difference} (${category}) अनुमोदन हेतु लंबित।`,
        type: 'SYSTEM',
        targetRole: 'ADMIN',
        relatedId: rec.id,
      });
    }

    pushAudit(state, actor, 'STOCK_ADJUST', `Stock Audit ${auditNumber}: ${prod.name}`, `System ${systemStock} → Physical ${physicalStock} (${category}) · ${reason}`, {
      relatedId: prod.id,
      oldValue: String(systemStock),
      newValue: String(physicalStock),
    });
    saveState(state);
    res.status(201).json({ audit: rec, bootstrap: buildBootstrapForUser(state, actor) });
  });

  app.post('/api/biller/stock-audits/:id/review', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const b = req.body || {};
    const decision = String(b.decision || '').toUpperCase();
    if (!['APPROVED', 'REJECTED'].includes(decision)) {
      res.status(400).json({ error: 'Decision must be APPROVED or REJECTED.' });
      return;
    }
    const row = db.prepare('SELECT * FROM stock_audits WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Stock audit entry not found.' });
      return;
    }
    if (String(row.status) !== 'PENDING_APPROVAL') {
      res.status(400).json({ error: 'Stock audit has already been reviewed.' });
      return;
    }
    if (actor.role === 'BILLER' && !hasBillerWorkPerm(actor, 'adjustStock').allowed) {
      res.status(403).json({ error: 'Stock adjustment approval permission is restricted.' });
      return;
    }

    const state = loadState();
    const now = new Date().toISOString();
    let appliedAdjustmentId: string | null = null;

    if (decision === 'APPROVED') {
      const prod = state.products.find((p) => p.id === String(row.product_id));
      if (prod) {
        const diff = Number(row.difference || 0);
        if (diff !== 0) {
          const adjType = diff > 0 ? 'ADD' : 'LESS';
          const deltaAbs = Math.abs(diff);
          const prevUnits = Number(prod.currentAvailableUnits ?? (prod.stockCases || 0) * (prod.casePack || 1));
          prod.adjustedUnits = round2((prod.adjustedUnits || 0) + (adjType === 'LESS' ? deltaAbs : -deltaAbs));
          if (String(row.category) === 'DAMAGED' || String(row.category) === 'EXPIRED') {
            prod.damagedWastageUnits = round2((prod.damagedWastageUnits || 0) + deltaAbs);
          }
          Object.assign(prod, recalcProductStockFields(prod));
          appliedAdjustmentId = `sadj-aud-${Date.now()}`;
          insertStockAdjustmentRow({
            id: appliedAdjustmentId,
            adjustmentNumber: `SA-${String(row.audit_number)}`,
            productId: prod.id,
            productName: prod.name,
            adjustmentType: adjType,
            quantityUnits: deltaAbs,
            previousUnits: prevUnits,
            newUnits: prod.currentAvailableUnits ?? prevUnits,
            reason: `[Approved Audit ${String(row.audit_number)} · ${String(row.category)}] ${String(row.reason)}`,
            actorId: actor.id,
            actorName: actor.name,
            actorRole: actor.role,
            createdAt: now,
          });
        }
      }
    }

    db.prepare(
      `UPDATE stock_audits
       SET status = ?, applied_adjustment_id = ?, reviewed_by_id = ?, reviewed_by_name = ?, reviewed_at = ?, review_remarks = ?
       WHERE id = ?`
    ).run(decision, appliedAdjustmentId, actor.id, actor.name, now, String(b.remarks || ''), req.params.id);

    pushAudit(state, actor, 'STOCK_ADJUST', `Stock Audit ${decision}: ${String(row.audit_number)}`, `${String(row.product_name)} (Diff ${Number(row.difference)})`);
    saveState(state);
    res.json({ ok: true, status: decision, appliedAdjustmentId, bootstrap: buildBootstrapForUser(state, actor) });
  });

  // --------------------------------------------------------------------------
  // 4. DELIVERY ROUTE & DISPATCH PLANNING
  // --------------------------------------------------------------------------
  app.get('/api/biller/delivery-routes', requireAuth, requireRoles('ADMIN', 'BILLER', 'DELIVERY_BOY'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    let plans = listDeliveryRoutePlans(200);
    if (actor.role === 'DELIVERY_BOY') {
      plans = plans.filter((p) => p.deliveryBoyId === actor.id);
    }
    const date = String(req.query.date || '').trim();
    const village = String(req.query.village || '').trim().toLowerCase();
    if (date) plans = plans.filter((p) => p.deliveryDate === date);
    if (village) plans = plans.filter((p) => p.village.toLowerCase().includes(village));
    res.json({ routes: plans });
  });

  app.post('/api/biller/delivery-routes', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (actor.role === 'BILLER' && !hasBillerWorkPerm(actor, 'deliveryAssignment').allowed) {
      res.status(403).json({ error: 'Delivery assignment permission is disabled.' });
      return;
    }
    const state = loadState();
    const b = req.body || {};
    const deliveryDate = String(b.deliveryDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const deliveryBoy = state.users.find((u) => u.id === String(b.deliveryBoyId || '') && u.role === 'DELIVERY_BOY');
    if (!deliveryBoy) {
      res.status(400).json({ error: 'Valid Delivery Boy is required.' });
      return;
    }
    const orderIds: string[] = Array.isArray(b.orderIds) ? b.orderIds.map((x: unknown) => String(x)).filter(Boolean) : [];
    if (orderIds.length === 0) {
      res.status(400).json({ error: 'Select at least one order for route planning.' });
      return;
    }

    const priority = (['URGENT', 'NORMAL', 'SCHEDULED'].includes(String(b.priority)) ? String(b.priority) : 'NORMAL') as DeliveryRoutePlanRecord['priority'];
    const now = new Date().toISOString();
    const stops: DeliveryRoutePlanRecord['stops'] = [];
    const villagesSet = new Set<string>();
    let totalPackages = 0;
    let totalInvoiceAmount = 0;

    orderIds.forEach((oid, idx) => {
      const ord = state.orders.find((o) => o.id === oid);
      if (!ord) return;
      const ret = state.retailers.find((r) => r.id === ord.retailerId);
      const pkgs =
        Number(ord.packedBoxesCount || 0) +
        Number(ord.outerCartonCount || 0) +
        Number(ord.packedKattaCount || 0) +
        Number(ord.packedTheliCount || 0) +
        Number(ord.otherPackageCount || 0) ||
        Math.max(1, ord.items?.length || 1);
      const invAmt = round2(ord.busyInvoiceAmount ?? ord.totalAmount ?? 0);

      // Update order assignment & route sequence immediately so Delivery Boy Dashboard shows Today's Route!
      const prevBoy = ord.deliveryBoyName;
      ord.deliveryBoyId = deliveryBoy.id;
      ord.deliveryBoyName = deliveryBoy.name;
      ord.expectedDeliveryDate = deliveryDate;
      ord.deliveryPriority = priority;
      ord.deliverySequence = idx + 1;
      if (['PACKED', 'PENDING_BILLING', 'BILLED_DISPATCHED'].includes(ord.status)) {
        ord.status = 'DELIVERY_SCHEDULED';
      }
      state.deliveryAssignmentHistory.unshift({
        id: `dah-rt-${Date.now()}-${idx}`,
        orderId: ord.id,
        orderNumber: ord.orderNumber,
        previousDeliveryBoyName: prevBoy,
        newDeliveryBoyId: deliveryBoy.id,
        newDeliveryBoyName: deliveryBoy.name,
        action: prevBoy ? 'REASSIGN' : 'ASSIGN',
        reason: `Route Plan (${b.village || ord.village}) Seq #${idx + 1} · Exp ${deliveryDate}`,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        timestamp: now,
      });

      villagesSet.add(ord.village);
      totalPackages += pkgs;
      totalInvoiceAmount = round2(totalInvoiceAmount + invAmt);
      stops.push({
        sequence: idx + 1,
        orderId: ord.id,
        orderNumber: ord.orderNumber,
        invoiceNumber: ord.busyInvoiceNumber,
        retailerId: ord.retailerId,
        shopName: ord.retailerName,
        village: ord.village,
        phone: ret?.phone || ord.retailerPhone,
        address: ret?.address,
        packagesCount: pkgs,
        invoiceAmount: invAmt,
        status: ord.status,
      });
    });

    if (stops.length === 0) {
      res.status(400).json({ error: 'No matching orders found for selected IDs.' });
      return;
    }

    const villageLabel = String(b.village || '').trim() || Array.from(villagesSet).join(', ');
    const routeCode = `RT-${deliveryDate.replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;
    const plan: DeliveryRoutePlanRecord = {
      id: `rtplan-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      routeCode,
      deliveryDate,
      village: villageLabel,
      deliveryBoyId: deliveryBoy.id,
      deliveryBoyName: deliveryBoy.name,
      priority,
      orderIds: stops.map((s) => s.orderId),
      stops,
      totalOrders: stops.length,
      totalPackages,
      totalInvoiceAmount,
      notes: b.notes ? String(b.notes).trim() : undefined,
      status: 'PLANNED',
      createdById: actor.id,
      createdByName: actor.name,
      createdAt: now,
    };

    db.prepare(
      `INSERT INTO delivery_route_plans (
        id, route_code, delivery_date, village, delivery_boy_id, delivery_boy_name,
        priority, order_ids_json, stops_json, total_orders, total_packages,
        total_invoice_amount, notes, status, created_by_id, created_by_name, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      plan.id,
      plan.routeCode,
      plan.deliveryDate,
      plan.village,
      plan.deliveryBoyId,
      plan.deliveryBoyName,
      plan.priority,
      JSON.stringify(plan.orderIds),
      JSON.stringify(plan.stops),
      plan.totalOrders,
      plan.totalPackages,
      plan.totalInvoiceAmount,
      plan.notes || null,
      plan.status,
      plan.createdById,
      plan.createdByName,
      plan.createdAt
    );

    pushNotif(state, {
      title: `New Delivery Route Assigned: ${routeCode}`,
      message: `${stops.length} stops (${villageLabel}) · ${totalPackages} packages · Date ${deliveryDate}`,
      hindiMessage: `नया डिलीवरी रूट ${routeCode}: ${stops.length} दुकानें (${villageLabel}) · ${totalPackages} पैकेज।`,
      type: 'DELIVERY',
      targetRole: 'DELIVERY_BOY',
      targetUserId: deliveryBoy.id,
      relatedId: plan.id,
    });

    pushAudit(state, actor, 'DELIVERY_ASSIGNMENT', `Delivery Route ${routeCode} → ${deliveryBoy.name}`, `${stops.length} orders · ${villageLabel} · ₹${totalInvoiceAmount}`, {
      relatedId: plan.id,
      amount: totalInvoiceAmount,
    });
    saveState(state);
    res.status(201).json({ route: plan, bootstrap: buildBootstrapForUser(state, actor) });
  });

  // --------------------------------------------------------------------------
  // 5. RETURN, DAMAGE & SHORT SUPPLY REVIEW (ENHANCED NON-DESTRUCTIVE FLOW)
  // --------------------------------------------------------------------------
  app.post('/api/biller/returns/create', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const state = loadState();
    const b = req.body || {};
    const retailerId = actor.role === 'RETAILER' ? actor.retailerId! : String(b.retailerId || '');
    const retailer = state.retailers.find((r) => r.id === retailerId);
    if (!retailer) {
      res.status(404).json({ error: 'Shopkeeper not found.' });
      return;
    }
    const prod = state.products.find((p) => p.id === String(b.productId || ''));
    const ord = b.orderId ? state.orders.find((o) => o.id === String(b.orderId)) : undefined;
    const returnQty = Math.max(1, Number(b.quantity || b.returnQty || 0));
    const orderedQty = b.orderedQty !== undefined ? Math.max(0, Number(b.orderedQty)) : returnQty;
    const deliveredQty = b.deliveredQty !== undefined ? Math.max(0, Number(b.deliveredQty)) : orderedQty;

    const allowedIssues: ReturnIssueType[] = [
      'WRONG_ITEM',
      'SHORT_QUANTITY',
      'DAMAGED_PRODUCT',
      'EXPIRED_PRODUCT',
      'NEAR_EXPIRY',
      'QUALITY_ISSUE',
      'MISSING_ITEM',
      'PACKAGING_DAMAGE',
      'OTHER',
    ];
    const issueType = (allowedIssues.includes(b.issueType) ? b.issueType : 'DAMAGED_PRODUCT') as ReturnIssueType;
    const legacyReasonMap: Record<ReturnIssueType, 'DAMAGE' | 'EXPIRY' | 'SEAL_LEAK' | 'WRONG_ITEM' | 'SHORT_SUPPLY' | 'QUALITY_ISSUE' | 'EXCESS_STOCK' | 'OTHER'> = {
      WRONG_ITEM: 'WRONG_ITEM',
      SHORT_QUANTITY: 'SHORT_SUPPLY',
      DAMAGED_PRODUCT: 'DAMAGE',
      EXPIRED_PRODUCT: 'EXPIRY',
      NEAR_EXPIRY: 'EXPIRY',
      QUALITY_ISSUE: 'QUALITY_ISSUE',
      MISSING_ITEM: 'SHORT_SUPPLY',
      PACKAGING_DAMAGE: 'SEAL_LEAK',
      OTHER: 'OTHER',
    };

    const now = new Date().toISOString();
    const returnNumber = generateNextSeriesNumber('RETURN_NUMBER');
    const unitRate = Number(prod?.sellingRate ?? prod?.ratePerUnit ?? 0);
    const creditAmount = round2(b.creditAmount !== undefined ? Number(b.creditAmount) : returnQty * unitRate);

    const entry = {
      id: `ret-ent-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      returnNumber,
      retailerId: retailer.id,
      retailerName: retailer.shopName,
      village: retailer.village,
      orderId: ord?.id,
      orderNumber: ord?.orderNumber || (b.orderNumber ? String(b.orderNumber) : undefined),
      invoiceNumber: ord?.busyInvoiceNumber || (b.invoiceNumber ? String(b.invoiceNumber) : undefined),
      productId: prod?.id || String(b.productId || 'custom'),
      productName: prod?.name || String(b.productName || 'Product'),
      orderedQty,
      deliveredQty,
      quantity: returnQty,
      reason: legacyReasonMap[issueType],
      issueType,
      description: String(b.description || '').trim(),
      creditAmount,
      reportedByRole: (['RETAILER', 'SALESMAN', 'DELIVERY_BOY', 'BILLER', 'ADMIN'].includes(actor.role) ? actor.role : 'SALESMAN') as any,
      reporterName: actor.name,
      photoUrl: b.photoUrl ? String(b.photoUrl) : undefined,
      videoUrl: b.videoUrl ? String(b.videoUrl) : undefined,
      status: 'PENDING_APPROVAL' as const,
      statusHistory: [{ status: 'PENDING_APPROVAL', actorName: actor.name, actorRole: actor.role, remarks: String(b.description || ''), timestamp: now }],
      timestamp: now,
    };

    state.returns.unshift(entry);
    pushNotif(state, {
      title: `Return / Issue Raised: ${returnNumber}`,
      message: `${retailer.shopName} · ${entry.productName} x ${returnQty} (${issueType})`,
      hindiMessage: `रिटर्न/डैमेज अनुरोध ${returnNumber}: ${retailer.shopName} · ${entry.productName}`,
      type: 'ORDER',
      targetRole: 'BILLER',
      relatedId: entry.id,
    });
    pushAudit(state, actor, 'ADMIN_APPROVAL', `Return Created ${returnNumber}`, `${retailer.shopName} · ${entry.productName} x ${returnQty} (${issueType})`, {
      relatedId: entry.id,
      amount: creditAmount,
    });
    saveState(state);
    res.status(201).json({ returnEntry: entry, bootstrap: buildBootstrapForUser(state, actor) });
  });

  app.post('/api/biller/returns/:id/review', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (actor.role === 'BILLER' && !hasBillerWorkPerm(actor, 'reviewReturns').allowed) {
      res.status(403).json({ error: 'Return review permission is disabled.' });
      return;
    }
    const state = loadState();
    const entry = state.returns.find((r) => r.id === req.params.id);
    if (!entry) {
      res.status(404).json({ error: 'Return entry not found.' });
      return;
    }
    const b = req.body || {};
    const action = String(b.action || '').toUpperCase();
    const remarks = String(b.remarks || '').trim();
    const now = new Date().toISOString();

    const actionStatusMap: Record<string, typeof entry.status> = {
      APPROVE_RETURN: 'APPROVED',
      REJECT_RETURN: 'REJECTED',
      REQUEST_MORE_INFO: 'MORE_INFO_REQUIRED',
      SEND_FOR_ADMIN: 'SENT_FOR_ADMIN',
      REPLACEMENT_REQUIRED: 'REPLACEMENT_REQUIRED',
      CREDIT_ADJUSTMENT_REQUIRED: 'CREDIT_ADJUSTMENT_REQUIRED',
      COMPLETE_CREDIT_ADJUSTMENT: 'CREDIT_NOTE_COMPLETED',
    };

    const nextStatus = actionStatusMap[action];
    if (!nextStatus) {
      res.status(400).json({ error: 'Invalid return review action.' });
      return;
    }

    entry.status = nextStatus;
    entry.billerAction = action;
    entry.billerRemarks = remarks;
    entry.reviewedBy = actor.name;
    entry.reviewedAt = now;
    entry.statusHistory = entry.statusHistory || [];
    entry.statusHistory.push({
      status: nextStatus,
      actorName: actor.name,
      actorRole: actor.role,
      remarks,
      timestamp: now,
    });

    // Authorized Stock / Account Adjustment linking WITHOUT mutating original Bill or Payment!
    if ((action === 'APPROVE_RETURN' || action === 'COMPLETE_CREDIT_ADJUSTMENT') && b.applyStockAdjustment && !entry.stockAdjusted) {
      const prod = state.products.find((p) => p.id === entry.productId);
      if (prod) {
        const isResaleable = b.stockAction === 'RESALEABLE_ADD';
        const prevUnits = Number(prod.currentAvailableUnits ?? (prod.stockCases || 0) * (prod.casePack || 1));
        prod.returnedUnits = round2((prod.returnedUnits || 0) + Number(entry.quantity || 0));
        if (!isResaleable) {
          prod.damagedWastageUnits = round2((prod.damagedWastageUnits || 0) + Number(entry.quantity || 0));
        }
        Object.assign(prod, recalcProductStockFields(prod));
        const adjId = `sadj-ret-${Date.now()}`;
        insertStockAdjustmentRow({
          id: adjId,
          adjustmentNumber: `SA-${entry.returnNumber || entry.id}`,
          productId: prod.id,
          productName: prod.name,
          adjustmentType: isResaleable ? 'ADD' : 'LESS',
          quantityUnits: Number(entry.quantity || 0),
          previousUnits: prevUnits,
          newUnits: prod.currentAvailableUnits ?? prevUnits,
          reason: `[Approved Return ${entry.returnNumber || entry.id}] ${remarks || entry.issueType || entry.reason}`,
          actorId: actor.id,
          actorName: actor.name,
          actorRole: actor.role,
          createdAt: now,
        });
        entry.stockAdjusted = true;
        entry.adjustmentRef = adjId;
      }
    }

    if ((action === 'CREDIT_ADJUSTMENT_REQUIRED' || action === 'COMPLETE_CREDIT_ADJUSTMENT') && !entry.accountAdjusted && entry.creditAmount > 0) {
      const retailer = state.retailers.find((r) => r.id === entry.retailerId);
      if (retailer) {
        const prevDue = round2(retailer.currentDue || 0);
        const amt = round2(b.creditAmount !== undefined ? Number(b.creditAmount) : entry.creditAmount);
        entry.creditAmount = amt;
        const autoApproveAdj = isAdminRole(actor.role);
        const nextDue = autoApproveAdj ? round2(Math.max(0, prevDue - amt)) : prevDue;
        if (autoApproveAdj) {
          retailer.currentDue = nextDue;
          syncRetailerOutstandingFromLedger(state, retailer.id);
        }
        const adjNum = `ADJ-RET-${Math.floor(1000 + Math.random() * 9000)}`;
        insertAccountAdjustmentRow({
          id: `aadj-ret-${Date.now()}`,
          adjustmentNumber: adjNum,
          retailerId: retailer.id,
          shopName: retailer.shopName,
          adjustmentType: 'CREDIT_NOTE',
          amount: amt,
          previousOutstanding: prevDue,
          newOutstanding: nextDue,
          reason: `[Return ${entry.returnNumber || entry.id}] ${remarks || entry.issueType || entry.reason}`,
          referenceInvoice: entry.invoiceNumber || entry.orderNumber || entry.returnNumber,
          approvalStatus: autoApproveAdj ? 'APPROVED' : 'PENDING_ADMIN_APPROVAL',
          createdById: actor.id,
          createdByName: actor.name,
          createdByRole: actor.role,
          reviewedById: autoApproveAdj ? actor.id : undefined,
          reviewedByName: autoApproveAdj ? actor.name : undefined,
          reviewedAt: autoApproveAdj ? now : undefined,
          createdAt: now,
        });
        entry.accountAdjusted = true;
        entry.adjustmentRef = adjNum;
      }
    }

    if (action === 'SEND_FOR_ADMIN') {
      pushNotif(state, {
        title: `Return Escalated to Admin: ${entry.returnNumber || entry.id}`,
        message: `${actor.name} escalated return for ${entry.retailerName} (${entry.productName} x ${entry.quantity})`,
        hindiMessage: `${actor.name} ने रिटर्न ${entry.returnNumber || entry.id} एडमिन अनुमोदन के लिए भेजा है।`,
        type: 'ORDER',
        targetRole: 'ADMIN',
        relatedId: entry.id,
      });
    }

    const shopUser = state.users.find((u) => u.role === 'RETAILER' && u.retailerId === entry.retailerId);
    if (shopUser) {
      pushNotif(state, {
        title: `Return Update: ${entry.returnNumber || entry.id}`,
        message: `Status updated to ${nextStatus}${remarks ? ` · ${remarks}` : ''}`,
        hindiMessage: `रिटर्न अनुरोध ${entry.returnNumber || entry.id} की स्थिति अब ${nextStatus} है।`,
        type: 'ORDER',
        targetRole: 'RETAILER',
        targetUserId: shopUser.id,
        relatedId: entry.id,
      });
    }

    pushAudit(state, actor, 'ADMIN_APPROVAL', `Return ${action}: ${entry.returnNumber || entry.id}`, `${entry.retailerName} · ${entry.productName} · ${remarks}`, {
      relatedId: entry.id,
      amount: entry.creditAmount,
    });
    saveState(state);
    res.json({ returnEntry: entry, bootstrap: buildBootstrapForUser(state, actor) });
  });

  // --------------------------------------------------------------------------
  // 6. EMPLOYEE ACTIVITY & AUDIT CENTER (IMMUTABLE READ-ONLY VIEW FOR BILLER)
  // --------------------------------------------------------------------------
  app.get('/api/biller/employee-audit-log', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    const state = loadState();
    const employeeId = String(req.query.employeeId || '').trim();
    const role = String(req.query.role || '').trim().toUpperCase();
    const actionType = String(req.query.actionType || '').trim().toUpperCase();
    const dateFrom = String(req.query.dateFrom || '').trim();
    const dateTo = String(req.query.dateTo || '').trim();
    const query = String(req.query.q || '').trim().toLowerCase();

    const filtered = state.auditLogs
      .filter((l) => {
        if (employeeId && l.actorId !== employeeId && l.actorEmployeeId !== employeeId) return false;
        if (role && role !== 'ALL' && String(l.actorRole || '').toUpperCase() !== role) return false;
        if (actionType && actionType !== 'ALL' && String(l.actionType || '').toUpperCase() !== actionType) return false;
        const d = (l.timestamp || '').slice(0, 10);
        if (dateFrom && d < dateFrom) return false;
        if (dateTo && d > dateTo) return false;
        if (query) {
          const hay = `${l.actorName} ${l.targetTitle} ${l.description} ${l.relatedId || ''} ${l.oldValue || ''} ${l.newValue || ''}`.toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      })
      .slice(0, 400);

    res.json({
      immutable: true,
      totalCount: filtered.length,
      logs: filtered,
      actionTypes: Array.from(new Set(state.auditLogs.map((l) => l.actionType))).sort(),
    });
  });

  // --------------------------------------------------------------------------
  // 7. DUPLICATE ORDER DETECTION (WARNING ONLY — NEVER AUTO-DELETE/AUTO-MERGE)
  // --------------------------------------------------------------------------
  app.get('/api/biller/duplicate-order-warnings', requireAuth, requireRoles('ADMIN', 'BILLER'), (_req: AuthedRequest, res) => {
    const state = loadState();
    const warnings = computeDuplicateOrderWarnings(state);
    res.json({
      totalWarnings: warnings.length,
      pendingWarnings: warnings.filter((w) => !w.reviewDecision || w.reviewDecision.decision === 'REVIEW_LATER').length,
      warnings,
    });
  });

  app.post('/api/biller/duplicate-order-warnings/decision', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const b = req.body || {};
    const orderAId = String(b.orderAId || '').trim();
    const orderBId = String(b.orderBId || '').trim();
    const decision = String(b.decision || '').toUpperCase() as DuplicateOrderReviewDecision['decision'];
    if (!orderAId || !orderBId || !['KEEP_SEPARATE', 'REVIEW_LATER', 'MERGED'].includes(decision)) {
      res.status(400).json({ error: 'Valid orderAId, orderBId, and decision (KEEP_SEPARATE | REVIEW_LATER | MERGED) are required.' });
      return;
    }
    const pairKey = [orderAId, orderBId].sort().join('::');
    const now = new Date().toISOString();
    const reason = String(b.reason || '').trim();
    db.prepare(
      `INSERT INTO duplicate_order_reviews (pair_key, order_a_id, order_b_id, decision, reason, actor_id, actor_name, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(pair_key) DO UPDATE SET
         decision = excluded.decision,
         reason = excluded.reason,
         actor_id = excluded.actor_id,
         actor_name = excluded.actor_name,
         updated_at = excluded.updated_at`
    ).run(pairKey, orderAId, orderBId, decision, reason || null, actor.id, actor.name, now);

    const state = loadState();
    pushAudit(state, actor, 'ORDER_MODIFY', `Duplicate Order Review: ${decision}`, `Pair ${pairKey}${reason ? ` · ${reason}` : ''}`);
    saveState(state);
    res.json({ ok: true, pairKey, decision, updatedAt: now });
  });

  // --------------------------------------------------------------------------
  // 8. RATE CHANGE HISTORY (NON-MUTATING FOR PAST ORDERS/BILLS)
  // --------------------------------------------------------------------------
  app.get('/api/biller/rate-change-history', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    const state = loadState();
    const q = String(req.query.q || '').trim().toLowerCase();
    const dateFrom = String(req.query.dateFrom || '').trim();
    const dateTo = String(req.query.dateTo || '').trim();

    // Combine dedicated SQLite table + historical PRICE_CHANGE audit logs without duplicating
    const tableRows = listRateChangeHistory(400);
    const seen = new Set(tableRows.map((r) => `${r.productId}:${r.createdAt.slice(0, 16)}:${r.newValue}`));
    const auditFallback: RateChangeAuditRecord[] = [];
    for (const l of state.auditLogs) {
      if (l.actionType !== 'PRICE_CHANGE') continue;
      const pid = l.relatedId || '';
      const key = `${pid}:${(l.timestamp || '').slice(0, 16)}:${l.newValue || ''}`;
      if (seen.has(key)) continue;
      const prod = state.products.find((p) => p.id === pid);
      auditFallback.push({
        id: `rch-aud-${l.id}`,
        productId: pid || l.id,
        productName: prod?.name || l.targetTitle.replace(/^(Sale Price Updated|Selling Rate Updated|MRP Updated):\s*/i, ''),
        company: prod?.company || prod?.brand || '',
        fieldChanged: l.targetTitle.toUpperCase().includes('MRP') ? 'MRP' : 'SALE_PRICE',
        previousValue: Number(l.oldValue || 0),
        newValue: Number(l.newValue || 0),
        changedById: l.actorId || '',
        changedByName: l.actorName,
        changedByRole: l.actorRole,
        reason: l.description,
        approvalStatus: 'APPROVED',
        createdAt: l.timestamp,
      });
    }

    const combined = [...tableRows, ...auditFallback]
      .filter((r) => {
        const d = r.createdAt.slice(0, 10);
        if (dateFrom && d < dateFrom) return false;
        if (dateTo && d > dateTo) return false;
        if (q && !`${r.productName} ${r.company || ''} ${r.changedByName} ${r.reason}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    res.json({ history: combined });
  });

  // --------------------------------------------------------------------------
  // 9. CREDIT LIMIT CONTROL
  // --------------------------------------------------------------------------
  app.get('/api/biller/credit-control', requireAuth, requireRoles('ADMIN', 'BILLER'), (_req: AuthedRequest, res) => {
    const state = loadState();
    const { shops } = computeOutstandingRecovery(state);
    const requests = listCreditLimitRequests(200);
    res.json({ shops, requests, creditApprovals: state.creditApprovalRequests || [] });
  });

  app.post('/api/biller/credit-control/request', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (actor.role === 'BILLER' && !hasBillerWorkPerm(actor, 'manageCreditLimits').allowed && !hasBillerWorkPerm(actor, 'creditOrderHandling').allowed) {
      res.status(403).json({ error: 'Credit limit control permission is disabled.' });
      return;
    }
    const state = loadState();
    const b = req.body || {};
    const retailer = state.retailers.find((r) => r.id === String(b.retailerId || ''));
    if (!retailer) {
      res.status(404).json({ error: 'Shopkeeper not found.' });
      return;
    }
    const actionType = String(b.actionType || '') as CreditLimitActionRequest['actionType'];
    const allowedActions: CreditLimitActionRequest['actionType'][] = [
      'CREDIT_LIMIT_CHANGE',
      'TEMP_CREDIT_EXTENSION',
      'NEW_ORDER_RESTRICTION',
      'CREDIT_HOLD',
      'RELEASE_CREDIT_HOLD',
    ];
    if (!allowedActions.includes(actionType)) {
      res.status(400).json({ error: 'Invalid credit control action type.' });
      return;
    }
    const reason = String(b.reason || '').trim();
    if (!reason) {
      res.status(400).json({ error: 'Reason is mandatory for credit control actions.' });
      return;
    }

    const now = new Date().toISOString();
    const requestNumber = `CRD-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const directAllowed =
      isAdminRole(actor.role) ||
      (actionType === 'CREDIT_HOLD' && state.companySettings.rolePermissions?.billerCanTempLockOrders !== false) ||
      (actionType === 'NEW_ORDER_RESTRICTION' && state.companySettings.rolePermissions?.billerCanTempLockOrders !== false);

    const requestedLimit = b.requestedLimit !== undefined ? Math.max(0, Number(b.requestedLimit)) : undefined;
    const extensionAmount = b.extensionAmount !== undefined ? Math.max(0, Number(b.extensionAmount)) : undefined;
    const extensionValidUntil = b.extensionValidUntil ? String(b.extensionValidUntil).slice(0, 10) : undefined;

    if (directAllowed) {
      if (actionType === 'CREDIT_LIMIT_CHANGE' && requestedLimit !== undefined) {
        retailer.creditLimit = requestedLimit;
      } else if (actionType === 'TEMP_CREDIT_EXTENSION' && extensionAmount) {
        retailer.creditLimit = round2((retailer.creditLimit || 0) + extensionAmount);
        retailer.specialCreditInstructions = `Temp credit extension +₹${extensionAmount} until ${extensionValidUntil || 'review'}: ${reason}`;
      } else if (actionType === 'NEW_ORDER_RESTRICTION') {
        retailer.orderLocked = true;
        retailer.orderLockReason = reason;
      } else if (actionType === 'CREDIT_HOLD') {
        retailer.temporaryCreditHold = true;
        retailer.temporaryCreditHoldReason = reason;
      } else if (actionType === 'RELEASE_CREDIT_HOLD') {
        retailer.temporaryCreditHold = false;
        retailer.temporaryCreditHoldReason = undefined;
        retailer.orderLocked = false;
      }
    }

    const rec: CreditLimitActionRequest = {
      id: `clr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      requestNumber,
      retailerId: retailer.id,
      shopName: retailer.shopName,
      village: retailer.village,
      actionType,
      currentLimit: round2(retailer.creditLimit || 0),
      requestedLimit,
      extensionAmount,
      extensionValidUntil,
      reason,
      status: directAllowed ? 'APPLIED_DIRECT' : 'PENDING_ADMIN',
      requestedById: actor.id,
      requestedByName: actor.name,
      requestedByRole: actor.role,
      reviewedById: directAllowed ? actor.id : undefined,
      reviewedByName: directAllowed ? actor.name : undefined,
      reviewedAt: directAllowed ? now : undefined,
      createdAt: now,
    };

    db.prepare(
      `INSERT INTO credit_limit_requests (
        id, request_number, retailer_id, shop_name, village, action_type,
        current_limit, requested_limit, extension_amount, extension_valid_until,
        reason, status, requested_by_id, requested_by_name, requested_by_role,
        reviewed_by_id, reviewed_by_name, reviewed_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      rec.id,
      rec.requestNumber,
      rec.retailerId,
      rec.shopName,
      rec.village,
      rec.actionType,
      rec.currentLimit,
      rec.requestedLimit ?? null,
      rec.extensionAmount ?? null,
      rec.extensionValidUntil || null,
      rec.reason,
      rec.status,
      rec.requestedById,
      rec.requestedByName,
      rec.requestedByRole,
      rec.reviewedById || null,
      rec.reviewedByName || null,
      rec.reviewedAt || null,
      rec.createdAt
    );

    if (!directAllowed) {
      pushNotif(state, {
        title: `Credit Control Approval Needed: ${retailer.shopName}`,
        message: `${requestNumber} (${actionType}) by ${actor.name}: ${reason}`,
        hindiMessage: `क्रेडिट कंट्रोल अनुरोध ${requestNumber} (${retailer.shopName}) एडमिन अनुमोदन हेतु।`,
        type: 'PAYMENT',
        targetRole: 'ADMIN',
        relatedId: rec.id,
      });
    }

    pushAudit(state, actor, 'RETAILER_LOCK', `Credit Control ${actionType}: ${retailer.shopName}`, `${requestNumber} (${rec.status}) · ${reason}`, {
      relatedId: retailer.id,
      amount: requestedLimit ?? extensionAmount ?? retailer.creditLimit,
    });
    saveState(state);
    res.status(201).json({ request: rec, bootstrap: buildBootstrapForUser(state, actor) });
  });

  app.post('/api/biller/credit-control/:id/resolve', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const decision = String(req.body?.decision || '').toUpperCase();
    if (!['APPROVED', 'REJECTED'].includes(decision)) {
      res.status(400).json({ error: 'Decision must be APPROVED or REJECTED.' });
      return;
    }
    const row = db.prepare('SELECT * FROM credit_limit_requests WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Credit request not found.' });
      return;
    }
    const state = loadState();
    const now = new Date().toISOString();
    if (decision === 'APPROVED') {
      const retailer = state.retailers.find((r) => r.id === String(row.retailer_id));
      if (retailer) {
        const at = String(row.action_type);
        if (at === 'CREDIT_LIMIT_CHANGE' && row.requested_limit !== null) {
          retailer.creditLimit = Math.max(0, Number(row.requested_limit));
        } else if (at === 'TEMP_CREDIT_EXTENSION' && row.extension_amount !== null) {
          retailer.creditLimit = round2((retailer.creditLimit || 0) + Number(row.extension_amount));
        } else if (at === 'NEW_ORDER_RESTRICTION') {
          retailer.orderLocked = true;
          retailer.orderLockReason = String(row.reason || '');
        } else if (at === 'CREDIT_HOLD') {
          retailer.temporaryCreditHold = true;
          retailer.temporaryCreditHoldReason = String(row.reason || '');
        } else if (at === 'RELEASE_CREDIT_HOLD') {
          retailer.temporaryCreditHold = false;
          retailer.temporaryCreditHoldReason = undefined;
          retailer.orderLocked = false;
        }
      }
    }
    db.prepare(
      'UPDATE credit_limit_requests SET status = ?, reviewed_by_id = ?, reviewed_by_name = ?, reviewed_at = ?, review_remarks = ? WHERE id = ?'
    ).run(decision, actor.id, actor.name, now, String(req.body?.remarks || ''), req.params.id);

    pushAudit(state, actor, 'ADMIN_APPROVAL', `Credit Request ${decision}: ${String(row.request_number)}`, `${String(row.shop_name)} · ${String(row.action_type)}`);
    saveState(state);
    res.json({ ok: true, status: decision, bootstrap: buildBootstrapForUser(state, actor) });
  });

  // --------------------------------------------------------------------------
  // 11. EMPLOYEE PERFORMANCE DASHBOARD
  // --------------------------------------------------------------------------
  app.get('/api/biller/employee-performance', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (actor.role === 'BILLER' && !hasBillerWorkPerm(actor, 'viewEmployeePerformance').allowed) {
      res.status(403).json({ error: 'Employee performance dashboard permission is disabled.' });
      return;
    }
    const state = loadState();
    const perf = computeEmployeePerformance(state, {
      dateFrom: String(req.query.dateFrom || ''),
      dateTo: String(req.query.dateTo || ''),
      employeeId: String(req.query.employeeId || ''),
      village: String(req.query.village || ''),
    });
    res.json(perf);
  });

  // --------------------------------------------------------------------------
  // 12. CUSTOMER COMPLAINT TRACKING (8 STATUSES + FORWARD TO DEPT/ADMIN)
  // --------------------------------------------------------------------------
  app.post('/api/biller/complaints/:id/workflow', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const state = loadState();
    if (actor.role === 'BILLER' && state.companySettings.rolePermissions?.billerCanManageComplaints === false) {
      res.status(403).json({ error: 'Complaint management permission is disabled.' });
      return;
    }
    const cmp = state.complaints.find((c) => c.id === req.params.id);
    if (!cmp) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }
    const b = req.body || {};
    const now = new Date().toISOString();
    const allowedStatuses: ComplaintStatus[] = [
      'NEW',
      'OPEN' as ComplaintStatus,
      'UNDER_REVIEW',
      'ASSIGNED',
      'IN_PROGRESS',
      'WAITING_FOR_INFO',
      'WAITING_FOR_REPLY' as ComplaintStatus,
      'RESOLVED',
      'REJECTED',
      'CLOSED',
      'REOPENED' as ComplaintStatus,
    ];
    if (b.status && allowedStatuses.includes(b.status)) {
      cmp.status = b.status;
      if (['RESOLVED', 'CLOSED', 'REJECTED'].includes(b.status)) {
        cmp.resolvedAt = now;
      }
    }
    if (b.assignedToUserId) {
      const emp = state.users.find((u) => u.id === String(b.assignedToUserId));
      if (emp) {
        cmp.assignedToUserId = emp.id;
        cmp.assignedToName = emp.name;
        cmp.assignedRole = emp.role;
      }
    }
    if (b.forwardedDepartment) {
      cmp.forwardedDepartment = String(b.forwardedDepartment).trim();
      cmp.forwardedBy = actor.name;
      cmp.forwardedAt = now;
      if (cmp.forwardedDepartment.toUpperCase() === 'ADMIN') {
        pushNotif(state, {
          title: `Complaint Forwarded to Admin: ${cmp.complaintNumber}`,
          message: `${actor.name} forwarded complaint from ${cmp.retailerName}: ${String(b.resolutionRemarks || cmp.description).slice(0, 120)}`,
          hindiMessage: `शिकायत ${cmp.complaintNumber} एडमिन विभाग को फॉरवर्ड की गई।`,
          type: 'COMPLAINT',
          targetRole: 'ADMIN',
          relatedId: cmp.id,
        });
      }
    }
    if (b.resolutionRemarks) {
      cmp.resolutionRemarks = String(b.resolutionRemarks).trim();
    }
    if (b.customerReply) {
      cmp.customerReplies.push({
        id: `cr-${Date.now()}`,
        author: actor.name,
        role: isAdminRole(actor.role) ? 'ADMIN' : 'BILLER',
        text: String(b.customerReply).trim(),
        timestamp: now,
      });
    }
    cmp.statusHistory = cmp.statusHistory || [];
    cmp.statusHistory.push({
      status: cmp.status,
      actorName: actor.name,
      actorRole: actor.role,
      remarks: String(b.resolutionRemarks || b.customerReply || b.forwardedDepartment || ''),
      timestamp: now,
    });

    const shopUser = state.users.find((u) => u.role === 'RETAILER' && u.retailerId === cmp.retailerId);
    if (shopUser) {
      pushNotif(state, {
        title: `Complaint ${cmp.status}: ${cmp.complaintNumber}`,
        message: `Status: ${cmp.status}${cmp.resolutionRemarks ? ` · ${cmp.resolutionRemarks}` : ''}`,
        hindiMessage: `शिकायत ${cmp.complaintNumber} की अद्यतन स्थिति: ${cmp.status}।`,
        type: 'COMPLAINT',
        targetRole: 'RETAILER',
        targetUserId: shopUser.id,
        relatedId: cmp.id,
      });
    }

    pushAudit(state, actor, 'COMPLAINT_UPDATE', `Complaint ${cmp.complaintNumber} → ${cmp.status}`, cmp.resolutionRemarks || cmp.forwardedDepartment || 'Updated complaint workflow');
    saveState(state);
    res.json({ complaint: cmp, bootstrap: buildBootstrapForUser(state, actor) });
  });

  // --------------------------------------------------------------------------
  // 13. DOCUMENT EXPIRY ALERTS & RE-KYC REQUESTS
  // --------------------------------------------------------------------------
  app.get('/api/biller/document-expiry-alerts', requireAuth, requireRoles('ADMIN', 'BILLER'), (_req: AuthedRequest, res) => {
    const records = listDocumentExpiryRecords();
    const defaultReminderDays = getPhase2Config<{ reminderDaysBefore: number }>('doc_expiry_config', { reminderDaysBefore: 30 }).reminderDaysBefore;
    res.json({
      defaultReminderDays,
      summary: {
        total: records.length,
        expired: records.filter((r) => r.status === 'EXPIRED').length,
        expiringSoon: records.filter((r) => r.status === 'EXPIRING_SOON').length,
        reKycRequested: records.filter((r) => r.status === 'REKYC_REQUESTED').length,
      },
      records,
    });
  });

  app.post('/api/biller/document-expiry', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (actor.role === 'BILLER' && !hasBillerWorkPerm(actor, 'manageDocExpiry').allowed) {
      res.status(403).json({ error: 'Document expiry management permission is disabled.' });
      return;
    }
    const state = loadState();
    const b = req.body || {};
    const entityType = b.entityType === 'EMPLOYEE' ? 'EMPLOYEE' : 'SHOPKEEPER';
    const entityId = String(b.entityId || '').trim();
    const expiryDate = String(b.expiryDate || '').slice(0, 10);
    if (!entityId || !expiryDate) {
      res.status(400).json({ error: 'entityId and expiryDate (YYYY-MM-DD) are required.' });
      return;
    }

    let entityName = String(b.entityName || '');
    let villageOrRole = String(b.villageOrRole || '');
    if (entityType === 'SHOPKEEPER') {
      const ret = state.retailers.find((r) => r.id === entityId);
      if (!ret) {
        res.status(404).json({ error: 'Shopkeeper not found.' });
        return;
      }
      entityName = ret.shopName;
      villageOrRole = ret.village;
    } else {
      const emp = state.users.find((u) => u.id === entityId);
      if (!emp) {
        res.status(404).json({ error: 'Employee not found.' });
        return;
      }
      entityName = emp.name;
      villageOrRole = emp.role;
    }

    const reminderDays = Math.max(1, Number(b.reminderDaysBefore || 30));
    const now = new Date().toISOString();
    const id = String(b.id || `docexp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`);
    const status = computeDocExpiryStatus(expiryDate, reminderDays);
    const history = [{ action: 'EXPIRY_SET', actorName: actor.name, note: `Expiry set to ${expiryDate}`, timestamp: now }];

    db.prepare(
      `INSERT INTO document_expiry_records (
        id, entity_type, entity_id, entity_name, village_or_role,
        document_type, document_number, expiry_date, reminder_days_before,
        status, updated_doc_url, history_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        expiry_date = excluded.expiry_date,
        document_number = excluded.document_number,
        reminder_days_before = excluded.reminder_days_before,
        status = excluded.status,
        updated_doc_url = excluded.updated_doc_url,
        updated_at = excluded.updated_at`
    ).run(
      id,
      entityType,
      entityId,
      entityName,
      villageOrRole,
      String(b.documentType || 'GST_CERTIFICATE'),
      b.documentNumber ? String(b.documentNumber).trim() : null,
      expiryDate,
      reminderDays,
      status,
      b.updatedDocUrl ? String(b.updatedDocUrl) : null,
      JSON.stringify(history),
      now
    );

    pushAudit(state, actor, 'ADMIN_APPROVAL', `Document Expiry Tracked: ${entityName}`, `${String(b.documentType || 'GST_CERTIFICATE')} expires ${expiryDate} (${status})`);
    saveState(state);
    res.status(201).json({ id, status, expiryDate });
  });

  app.post('/api/biller/document-expiry/:id/request-rekyc', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const row = db.prepare('SELECT * FROM document_expiry_records WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Document expiry record not found.' });
      return;
    }
    const now = new Date().toISOString();
    const note = String(req.body?.note || 'Please upload renewed KYC document before expiry.');
    let history: DocumentExpiryRecord['history'] = [];
    try {
      history = JSON.parse(String(row.history_json || '[]'));
    } catch {
      history = [];
    }
    history.push({ action: 'REKYC_REQUESTED', actorName: actor.name, note, timestamp: now });

    db.prepare(
      'UPDATE document_expiry_records SET status = ?, re_kyc_requested_at = ?, re_kyc_requested_by = ?, history_json = ?, updated_at = ? WHERE id = ?'
    ).run('REKYC_REQUESTED', now, actor.name, JSON.stringify(history), now, req.params.id);

    const state = loadState();
    if (String(row.entity_type) === 'SHOPKEEPER') {
      const shopUser = state.users.find((u) => u.role === 'RETAILER' && u.retailerId === String(row.entity_id));
      pushNotif(state, {
        title: `Re-KYC Document Required (${String(row.document_type)})`,
        message: `${String(row.document_type)} expiring/expired on ${String(row.expiry_date)}. ${note}`,
        hindiMessage: `आपका दस्तावेज़ (${String(row.document_type)}) ${String(row.expiry_date)} को समाप्त हो रहा है। कृपया Re-KYC अपलोड करें।`,
        type: 'SYSTEM',
        targetRole: 'RETAILER',
        targetUserId: shopUser?.id,
        relatedId: String(row.id),
      });
    } else {
      const emp = state.users.find((u) => u.id === String(row.entity_id));
      if (emp) {
        pushNotif(state, {
          title: `Employee Re-KYC Required (${String(row.document_type)})`,
          message: `Document expiring/expired on ${String(row.expiry_date)}. ${note}`,
          hindiMessage: `आपका KYC दस्तावेज़ (${String(row.document_type)}) समाप्त होने वाला है — कृपया अपडेट करें।`,
          type: 'SYSTEM',
          targetRole: emp.role,
          targetUserId: emp.id,
          relatedId: String(row.id),
        });
      }
    }

    pushAudit(state, actor, 'ADMIN_APPROVAL', `Re-KYC Requested: ${String(row.entity_name)}`, `${String(row.document_type)} · ${note}`);
    saveState(state);
    res.json({ ok: true, status: 'REKYC_REQUESTED' });
  });

  // --------------------------------------------------------------------------
  // 14. BACKUP & DATA RECOVERY MONITORING, SCHEDULE & RECOVERY TEST
  // (Restore remains strictly Admin-only in existing /api/admin/backups/:id/restore)
  // --------------------------------------------------------------------------
  app.get('/api/backups/status', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (actor.role === 'BILLER' && !hasBillerWorkPerm(actor, 'viewBackupStatus').allowed) {
      res.status(403).json({ error: 'Backup status view permission is restricted by Admin.' });
      return;
    }
    const state = loadState();
    const schedule = getPhase2Config<BackupScheduleSettings>('backup_schedule', DEFAULT_BACKUP_SCHEDULE);
    const dbHealth = getDbHealthStats(state);
    const uploadsDir = path.resolve(process.cwd(), 'data', 'uploads');
    let mediaFileCount = 0;
    let mediaTotalBytes = 0;
    if (fs.existsSync(uploadsDir)) {
      for (const fname of fs.readdirSync(uploadsDir)) {
        const full = path.join(uploadsDir, fname);
        try {
          const st = fs.statSync(full);
          if (st.isFile()) {
            mediaFileCount += 1;
            mediaTotalBytes += st.size;
          }
        } catch {
          // ignore unreadable file
        }
      }
    }

    res.json({
      schedule,
      dbHealth,
      mediaBackupStrategy: {
        uploadsDirExists: fs.existsSync(uploadsDir),
        mediaFileCount,
        mediaTotalBytes,
        policy: 'Uploaded photos, invoices, and KYC documents are stored in /data/uploads and indexed in backup manifests.',
      },
      backups: state.backups || [],
      canRestore: isAdminRole(actor.role),
    });
  });

  app.post('/api/backups/schedule', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const current = getPhase2Config<BackupScheduleSettings>('backup_schedule', DEFAULT_BACKUP_SCHEDULE);
    const b = req.body || {};
    const next: BackupScheduleSettings = {
      ...current,
      enabled: b.enabled !== undefined ? Boolean(b.enabled) : current.enabled,
      frequency: (['DAILY', 'TWICE_DAILY', 'WEEKLY'].includes(String(b.frequency)) ? String(b.frequency) : current.frequency) as BackupScheduleSettings['frequency'],
      scheduledTime: b.scheduledTime ? String(b.scheduledTime).slice(0, 5) : current.scheduledTime,
      retentionCount: Math.max(3, Math.min(90, Number(b.retentionCount ?? current.retentionCount))),
      includeMediaManifest: b.includeMediaManifest !== undefined ? Boolean(b.includeMediaManifest) : current.includeMediaManifest,
      updatedBy: actor.name,
      updatedAt: new Date().toISOString(),
    };
    setPhase2Config('backup_schedule', next, actor.name);
    const state = loadState();
    pushAudit(state, actor, 'ADMIN_APPROVAL', 'Backup Schedule Updated', `${next.enabled ? 'ENABLED' : 'PAUSED'} · ${next.frequency} @ ${next.scheduledTime}`);
    saveState(state);
    res.json({ schedule: next });
  });

  app.post('/api/backups/test-recovery', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const state = loadState();
    let targetBackup = state.backups[0];
    if (!targetBackup) {
      targetBackup = createDatabaseBackup(actor.name, 'MANUAL', 'Auto-created before recovery verification test');
      state.backups.unshift(targetBackup);
      saveState(state);
    }

    const backupsDir = path.resolve(process.cwd(), 'data', 'backups');
    const safeName = path.basename(targetBackup.filename);
    const fullPath = path.resolve(backupsDir, safeName);
    if (!fullPath.startsWith(backupsDir + path.sep) || !fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Latest backup file not found in backup directory.' });
      return;
    }

    let integrityOk = false;
    let tableCount = 0;
    try {
      const testDb = new DatabaseSync(fullPath, { readOnly: true });
      const check = testDb.prepare('PRAGMA integrity_check').get() as { integrity_check?: string } | undefined;
      const tbls = testDb.prepare("SELECT COUNT(*) as c FROM sqlite_master WHERE type='table'").get() as { c: number };
      testDb.close();
      integrityOk = check?.integrity_check === 'ok';
      tableCount = tbls?.c || 0;
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Recovery test failed' });
      return;
    }

    const now = new Date().toISOString();
    const current = getPhase2Config<BackupScheduleSettings>('backup_schedule', DEFAULT_BACKUP_SCHEDULE);
    const next: BackupScheduleSettings = {
      ...current,
      lastRecoveryTestAt: now,
      lastRecoveryTestStatus: integrityOk ? 'PASSED' : 'FAILED',
      updatedBy: actor.name,
      updatedAt: now,
    };
    setPhase2Config('backup_schedule', next, actor.name);
    pushAudit(state, actor, 'ADMIN_APPROVAL', `Backup Recovery Test ${integrityOk ? 'PASSED' : 'FAILED'}`, `Verified ${safeName} (${tableCount} tables)`);
    saveState(state);

    res.json({
      ok: integrityOk,
      testedBackup: safeName,
      integrityCheck: integrityOk ? 'ok' : 'failed',
      tableCount,
      testedAt: now,
      schedule: next,
    });
  });
}

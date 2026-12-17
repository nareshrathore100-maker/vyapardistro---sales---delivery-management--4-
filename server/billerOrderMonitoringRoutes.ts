import crypto from 'node:crypto';
import type { Express, Request, Response, NextFunction } from 'express';
import {
  db,
  loadState,
  saveState,
  buildBootstrapForUser,
  listExternalUpiSubmissions,
  type DbState,
} from './db.ts';
import type { StoredUser } from './seedData.ts';
import type {
  Order,
  UserRole,
  AuditLogEntry,
  AppNotification,
  BillerPermissionKey,
} from '../src/types/index.ts';

type AuthedRequest = Request & { authUser?: StoredUser };

export interface BillerOrderMonitoringContext {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  requireRoles: (...roles: UserRole[]) => (req: AuthedRequest, res: Response, next: NextFunction) => void;
  hasBillerWorkPerm: (user: StoredUser, permKey: BillerPermissionKey) => { allowed: boolean; reason?: string };
  pushAudit: (
    state: DbState,
    actor: { id?: string; employeeId?: string; name: string; role: UserRole },
    actionType: AuditLogEntry['actionType'],
    targetTitle: string,
    description: string,
    extra?: Record<string, unknown>
  ) => void;
  pushNotif: (state: DbState, notif: Omit<AppNotification, 'id' | 'timestamp' | 'isRead'>) => void;
}

export type MonitorOrderSource =
  | 'SALESMAN'
  | 'SHOPKEEPER_SELF'
  | 'PHOTO_HANDWRITTEN'
  | 'BILLER_CREATED';

export type PendingWorkQueueId =
  | 'PENDING_PACKING'
  | 'PACKING_IN_PROGRESS'
  | 'PACKING_OVERDUE'
  | 'READY_TO_BILL'
  | 'BILLING_IN_PROGRESS'
  | 'DELIVERY_ASSIGNMENT_PENDING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERY_FAILED_PARTIAL';

export type CanonicalMonitorStage =
  | PendingWorkQueueId
  | 'DELIVERED'
  | 'CANCELLED'
  | 'RETURNED';

export type HistorySubTabId =
  | 'DELIVERED'
  | 'PACKING_COMPLETED'
  | 'BILLING_COMPLETED'
  | 'CANCELLED'
  | 'RETURNED'
  | 'ALL_HISTORY';

export type MonitorDatePreset =
  | 'TODAY'
  | 'YESTERDAY'
  | 'LAST_7_DAYS'
  | 'THIS_MONTH'
  | 'CUSTOM';

export interface MonitorOrderRow {
  id: string;
  orderNumber: string;
  createdAt: string;
  createdDate: string;
  orderSource: MonitorOrderSource;
  orderSourceLabel: string;
  createdByRole: string;
  createdByName: string;
  retailerId: string;
  retailerName: string;
  retailerPhone: string;
  village: string;
  beatId: string;
  beatName: string;
  salesmanId: string;
  salesmanName: string;
  isSalesmanLinked: boolean;
  canonicalStage: CanonicalMonitorStage;
  stageLabel: string;
  rawStatus: string;
  isPendingActive: boolean;
  isOverdue: boolean;
  pendingSinceIso: string | null;
  pendingMinutes: number;
  assignedPackerId: string;
  assignedPackerName: string;
  deliveryBoyId: string;
  deliveryBoyName: string;
  busyInvoiceNumber: string;
  billingCompletedAt: string | null;
  packingCompletedAt: string | null;
  deliveredAt: string | null;
  orderAmount: number;
  itemCount: number;
  orderMode: string;
  photoPageCount: number;
  packingCompletedMilestone: boolean;
  billingCompletedMilestone: boolean;
  correctionRequired: boolean;
  hasReturnRecord: boolean;
  exceptionReason: string;
  /** Full underlying order object for seamless compatibility with existing billing/delivery/invoice/photo/proof modals */
  rawOrder: Order;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const VALID_SOURCES = new Set<string>([
  'ALL',
  'SALESMAN',
  'SHOPKEEPER_SELF',
  'PHOTO_HANDWRITTEN',
  'BILLER_CREATED',
]);

const VALID_PENDING_QUEUES: PendingWorkQueueId[] = [
  'PENDING_PACKING',
  'PACKING_IN_PROGRESS',
  'PACKING_OVERDUE',
  'READY_TO_BILL',
  'BILLING_IN_PROGRESS',
  'DELIVERY_ASSIGNMENT_PENDING',
  'OUT_FOR_DELIVERY',
  'DELIVERY_FAILED_PARTIAL',
];

const VALID_HISTORY_TABS = new Set<string>([
  'DELIVERED',
  'PACKING_COMPLETED',
  'BILLING_COMPLETED',
  'CANCELLED',
  'RETURNED',
  'ALL_HISTORY',
]);

function sanitizeIsoDate(raw: unknown): string {
  const s = String(raw || '').trim();
  return ISO_DATE_RE.test(s) ? s : '';
}

function addDaysToIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function resolveDateRange(
  presetRaw: unknown,
  dateFromRaw: unknown,
  dateToRaw: unknown,
  clientTodayRaw?: unknown
): {
  preset: MonitorDatePreset;
  todayDate: string;
  dateFrom: string;
  dateTo: string;
  dayCount: number;
} {
  const serverToday = new Date().toISOString().slice(0, 10);
  const todayDate = sanitizeIsoDate(clientTodayRaw) || serverToday;
  const presetUp = String(presetRaw || 'TODAY').toUpperCase();
  const preset: MonitorDatePreset = ['TODAY', 'YESTERDAY', 'LAST_7_DAYS', 'THIS_MONTH', 'CUSTOM'].includes(presetUp)
    ? (presetUp as MonitorDatePreset)
    : 'TODAY';

  let dateFrom = todayDate;
  let dateTo = todayDate;

  if (preset === 'TODAY') {
    dateFrom = todayDate;
    dateTo = todayDate;
  } else if (preset === 'YESTERDAY') {
    const yest = addDaysToIsoDate(todayDate, -1);
    dateFrom = yest;
    dateTo = yest;
  } else if (preset === 'LAST_7_DAYS') {
    dateFrom = addDaysToIsoDate(todayDate, -6);
    dateTo = todayDate;
  } else if (preset === 'THIS_MONTH') {
    dateFrom = `${todayDate.slice(0, 7)}-01`;
    dateTo = todayDate;
  } else {
    const f = sanitizeIsoDate(dateFromRaw);
    const t = sanitizeIsoDate(dateToRaw);
    if (f && t) {
      dateFrom = f <= t ? f : t;
      dateTo = f <= t ? t : f;
    } else if (f) {
      dateFrom = f;
      dateTo = f;
    } else if (t) {
      dateFrom = t;
      dateTo = t;
    }
  }

  const fromMs = Date.parse(`${dateFrom}T00:00:00.000Z`);
  const toMs = Date.parse(`${dateTo}T00:00:00.000Z`);
  const dayCount = Number.isFinite(fromMs) && Number.isFinite(toMs)
    ? Math.max(1, Math.round((toMs - fromMs) / 86400000) + 1)
    : 1;

  return { preset, todayDate, dateFrom, dateTo, dayCount };
}

/**
 * Authoritative 4-way Order Source classifier.
 * Strictly separates Salesman Orders, Shopkeeper Self Orders, Photo / Handwritten Orders, and Biller Created Orders.
 */
export function classifyMonitorOrderSource(order: Order): {
  source: MonitorOrderSource;
  label: string;
  createdByRole: string;
  createdByName: string;
} {
  const isPhoto =
    order.orderMode === 'PHOTO' ||
    order.orderSource === 'SALESMAN_PHOTO' ||
    (Array.isArray(order.photoPages) && order.photoPages.length > 0 && order.orderMode !== 'MANUAL');

  if (isPhoto) {
    const byName =
      order.placedByRole === 'RETAILER'
        ? order.retailerName
        : order.placedByRole === 'BILLER' || order.placedByRole === 'ADMIN'
        ? order.billerName || 'Biller Desk'
        : order.salesmanName || 'Salesman';
    return {
      source: 'PHOTO_HANDWRITTEN',
      label: 'Photo / Handwritten',
      createdByRole: order.placedByRole || 'SALESMAN',
      createdByName: byName,
    };
  }

  if (
    order.orderSource === 'SHOPKEEPER_SELF' ||
    order.placedByRole === 'RETAILER' ||
    order.placedByRole === 'REORDER' ||
    order.salesmanId === 'u-retailer'
  ) {
    return {
      source: 'SHOPKEEPER_SELF',
      label: 'Shopkeeper Self',
      createdByRole: 'RETAILER',
      createdByName: order.retailerName || 'Shopkeeper',
    };
  }

  if (
    order.orderSource === 'BILLER_DIRECT' ||
    order.orderSource === 'ADMIN' ||
    order.placedByRole === 'BILLER' ||
    order.placedByRole === 'ADMIN'
  ) {
    return {
      source: 'BILLER_CREATED',
      label: 'Biller Created',
      createdByRole: order.placedByRole || 'BILLER',
      createdByName: order.billerName || 'Biller Desk',
    };
  }

  return {
    source: 'SALESMAN',
    label: 'Salesman Order',
    createdByRole: 'SALESMAN',
    createdByName: order.salesmanName || 'Salesman',
  };
}

/**
 * Reads configured packing overdue limit in hours (defaults to 24 hours).
 */
export function getConfiguredPackingOverdueHours(state: DbState): number {
  try {
    const row = db
      .prepare('SELECT value_json FROM business_config_settings WHERE config_key = ?')
      .get('packing_sla') as { value_json?: string } | undefined;
    if (row?.value_json) {
      const parsed = JSON.parse(row.value_json);
      const h = Number(parsed?.overdueHours ?? parsed?.packingOverdueHours);
      if (Number.isFinite(h) && h > 0) return h;
    }
  } catch {
    // fallback safely
  }
  const fromSettings = Number(
    (state.companySettings as unknown as Record<string, unknown>)?.packingOverdueHours ??
      (state.companySettings?.billingPackingSettings as unknown as Record<string, unknown>)?.packingOverdueHours ??
      24
  );
  return Number.isFinite(fromSettings) && fromSettings > 0 ? fromSettings : 24;
}

/**
 * SINGLE AUTHORITATIVE OPERATIONAL QUEUE CLASSIFIER.
 * Maps every order into EXACTLY ONE canonical stage (mutually exclusive):
 * - Terminal history: DELIVERED, CANCELLED, RETURNED (never appear in Pending Work Monitoring)
 * - Active pending queues (A–H):
 *   A. PENDING_PACKING
 *   B. PACKING_IN_PROGRESS
 *   C. PACKING_OVERDUE
 *   D. READY_TO_BILL
 *   E. BILLING_IN_PROGRESS
 *   F. DELIVERY_ASSIGNMENT_PENDING
 *   G. OUT_FOR_DELIVERY
 *   H. DELIVERY_FAILED_PARTIAL
 */
export function classifyOrderMonitoringStage(
  order: Order,
  overdueHours: number,
  nowMs: number,
  returnedOrderIds: Set<string>
): {
  canonicalStage: CanonicalMonitorStage;
  stageLabel: string;
  isPendingActive: boolean;
  isOverdue: boolean;
  pendingSinceIso: string | null;
  pendingMinutes: number;
  packingCompletedMilestone: boolean;
  billingCompletedMilestone: boolean;
  exceptionReason: string;
} {
  const statusUp = String(order.status || '').toUpperCase();
  const hasBill = Boolean(order.busyInvoiceNumber);
  const hasPackingDone = Boolean(
    order.packedAt ||
      order.packingCompletedAt ||
      hasBill ||
      [
        'PACKED',
        'PENDING_BILLING',
        'BILLING_IN_PROGRESS',
        'BILLED_DISPATCHED',
        'DELIVERY_SCHEDULED',
        'OUT_FOR_DELIVERY',
        'DELIVERED',
      ].includes(statusUp)
  );
  const hasBillingDone = Boolean(hasBill || order.billingCompletedAt);
  const overdueMs = Math.max(1, overdueHours) * 3600000;

  const calcMinutes = (sinceIso?: string | null): number => {
    if (!sinceIso) return 0;
    const ms = Date.parse(sinceIso);
    if (!Number.isFinite(ms)) return 0;
    return Math.max(0, Math.round((nowMs - ms) / 60000));
  };

  // 1. Cancelled (Terminal History)
  if (statusUp === 'CANCELLED' || statusUp === 'REJECTED') {
    return {
      canonicalStage: 'CANCELLED',
      stageLabel: statusUp === 'REJECTED' ? 'Rejected / Cancelled' : 'Cancelled',
      isPendingActive: false,
      isOverdue: false,
      pendingSinceIso: null,
      pendingMinutes: 0,
      packingCompletedMilestone: Boolean(order.packedAt || order.packingCompletedAt),
      billingCompletedMilestone: hasBillingDone,
      exceptionReason: order.holdReason || order.deliveryRemarks || '',
    };
  }

  // 2. Returned (Terminal History)
  if (statusUp === 'RETURNED') {
    return {
      canonicalStage: 'RETURNED',
      stageLabel: 'Returned',
      isPendingActive: false,
      isOverdue: false,
      pendingSinceIso: null,
      pendingMinutes: 0,
      packingCompletedMilestone: hasPackingDone,
      billingCompletedMilestone: hasBillingDone,
      exceptionReason: order.deliveryRemarks || 'Order returned',
    };
  }

  // 3. Delivered (Terminal History — NEVER in Pending Work!)
  if (statusUp === 'DELIVERED') {
    return {
      canonicalStage: 'DELIVERED',
      stageLabel: 'Delivered',
      isPendingActive: false,
      isOverdue: false,
      pendingSinceIso: null,
      pendingMinutes: 0,
      packingCompletedMilestone: true,
      billingCompletedMilestone: true,
      exceptionReason: returnedOrderIds.has(order.id) ? 'Partial return recorded' : '',
    };
  }

  // 4. H. Delivery Failed / Partial (Active exception requiring follow-up)
  if (statusUp === 'FAILED_DELIVERY' || statusUp === 'PARTIALLY_DELIVERED' || Boolean(order.deliveryOnHold)) {
    const sinceIso = order.updatedAt || order.deliveryStartedAt || order.assignedAt || order.createdAt;
    const stageLabel =
      statusUp === 'PARTIALLY_DELIVERED'
        ? 'Partial Delivery'
        : statusUp === 'FAILED_DELIVERY'
        ? 'Delivery Failed'
        : 'Delivery On Hold';
    return {
      canonicalStage: 'DELIVERY_FAILED_PARTIAL',
      stageLabel,
      isPendingActive: true,
      isOverdue: false,
      pendingSinceIso: sinceIso,
      pendingMinutes: calcMinutes(sinceIso),
      packingCompletedMilestone: true,
      billingCompletedMilestone: hasBillingDone,
      exceptionReason:
        order.failedDeliveryReason ||
        order.partialDeliveredReason ||
        order.deliveryHoldReason ||
        'Requires delivery follow-up',
    };
  }

  // 5. G. Out for Delivery (Dispatched / Assigned & Out for Delivery)
  if (
    statusUp === 'OUT_FOR_DELIVERY' ||
    statusUp === 'DELIVERY_SCHEDULED' ||
    (hasBill && Boolean(order.deliveryBoyId))
  ) {
    const isOut = statusUp === 'OUT_FOR_DELIVERY';
    const sinceIso = isOut
      ? order.deliveryStartedAt || order.assignedAt || order.updatedAt || order.createdAt
      : order.assignedAt || order.billingCompletedAt || order.updatedAt || order.createdAt;
    return {
      canonicalStage: 'OUT_FOR_DELIVERY',
      stageLabel: isOut ? 'Out for Delivery' : 'Delivery Assigned',
      isPendingActive: true,
      isOverdue: false,
      pendingSinceIso: sinceIso,
      pendingMinutes: calcMinutes(sinceIso),
      packingCompletedMilestone: true,
      billingCompletedMilestone: true,
      exceptionReason: '',
    };
  }

  // 6. F. Delivery Assignment Pending (Bill generated, Delivery Boy NOT yet assigned)
  if (hasBill || statusUp === 'BILLED_DISPATCHED') {
    const sinceIso = order.billingCompletedAt || order.updatedAt || order.packedAt || order.createdAt;
    return {
      canonicalStage: 'DELIVERY_ASSIGNMENT_PENDING',
      stageLabel: 'Delivery Assignment Pending',
      isPendingActive: true,
      isOverdue: false,
      pendingSinceIso: sinceIso,
      pendingMinutes: calcMinutes(sinceIso),
      packingCompletedMilestone: true,
      billingCompletedMilestone: true,
      exceptionReason: '',
    };
  }

  // 7. E. Billing In Progress (Billing started, invoice not completed)
  if (statusUp === 'BILLING_IN_PROGRESS' || Boolean(order.billingInProgressAt)) {
    const sinceIso = order.billingInProgressAt || order.updatedAt || order.packedAt || order.createdAt;
    return {
      canonicalStage: 'BILLING_IN_PROGRESS',
      stageLabel: 'Billing In Progress',
      isPendingActive: true,
      isOverdue: false,
      pendingSinceIso: sinceIso,
      pendingMinutes: calcMinutes(sinceIso),
      packingCompletedMilestone: true,
      billingCompletedMilestone: false,
      exceptionReason: '',
    };
  }

  // 8. Packing Correction / Mismatch sent back to packing -> treat under Packing In Progress / Overdue
  if (statusUp === 'PACKING_CORRECTION_PENDING' || Boolean(order.correctionRequired)) {
    const sinceIso = order.updatedAt || order.packingStartedAt || order.createdAt;
    const mins = calcMinutes(sinceIso);
    const isOverdue = mins * 60000 > overdueMs;
    return {
      canonicalStage: isOverdue ? 'PACKING_OVERDUE' : 'PACKING_IN_PROGRESS',
      stageLabel: isOverdue ? 'Packing Overdue (Correction)' : 'Packing Correction',
      isPendingActive: true,
      isOverdue,
      pendingSinceIso: sinceIso,
      pendingMinutes: mins,
      packingCompletedMilestone: false,
      billingCompletedMilestone: false,
      exceptionReason: order.packingMismatchNote || 'Packing correction requested',
    };
  }

  // 9. D. Ready to Bill (Packing completed, billing still pending)
  if (
    statusUp === 'PACKED' ||
    statusUp === 'PENDING_BILLING' ||
    Boolean(order.packedAt) ||
    Boolean(order.packingCompletedAt)
  ) {
    const sinceIso = order.packingCompletedAt || order.packedAt || order.updatedAt || order.createdAt;
    return {
      canonicalStage: 'READY_TO_BILL',
      stageLabel: 'Ready to Bill',
      isPendingActive: true,
      isOverdue: false,
      pendingSinceIso: sinceIso,
      pendingMinutes: calcMinutes(sinceIso),
      packingCompletedMilestone: true,
      billingCompletedMilestone: false,
      exceptionReason:
        order.packingVerificationStatus === 'MISMATCH_FOUND'
          ? order.packingMismatchNote || 'Packing mismatch flagged'
          : '',
    };
  }

  // 10. B vs C: Packing In Progress vs Packing Overdue
  if (statusUp === 'PACKING_IN_PROGRESS') {
    const sinceIso = order.packingStartedAt || order.createdAt;
    const mins = calcMinutes(sinceIso);
    const isOverdue = mins * 60000 > overdueMs;
    return {
      canonicalStage: isOverdue ? 'PACKING_OVERDUE' : 'PACKING_IN_PROGRESS',
      stageLabel: isOverdue ? 'Packing Overdue (In Progress)' : 'Packing In Progress',
      isPendingActive: true,
      isOverdue,
      pendingSinceIso: sinceIso,
      pendingMinutes: mins,
      packingCompletedMilestone: false,
      billingCompletedMilestone: false,
      exceptionReason:
        order.packingPriority === 'HOLD' || order.isHoldOrder
          ? order.holdReason || order.packingHoldInfo?.holdReason || 'Packing on hold'
          : '',
    };
  }

  // 11. A vs C: Pending Packing vs Packing Overdue (NEW_ORDER / PENDING_APPROVAL / APPROVED / PENDING_PACKING)
  const sinceIso = order.createdAt || order.updatedAt || new Date(nowMs).toISOString();
  const mins = calcMinutes(sinceIso);
  const isOverdue = mins * 60000 > overdueMs;
  return {
    canonicalStage: isOverdue ? 'PACKING_OVERDUE' : 'PENDING_PACKING',
    stageLabel: isOverdue
      ? 'Packing Overdue'
      : statusUp === 'PENDING_APPROVAL'
      ? 'Pending Packing (Approval)'
      : 'Pending Packing',
    isPendingActive: true,
    isOverdue,
    pendingSinceIso: sinceIso,
    pendingMinutes: mins,
    packingCompletedMilestone: false,
    billingCompletedMilestone: false,
    exceptionReason:
      order.packingPriority === 'HOLD' || order.isHoldOrder
        ? order.holdReason || order.packingHoldInfo?.holdReason || 'Packing on hold'
        : '',
  };
}

interface TerritoryLookup {
  beats: Array<{ id: string; name: string; beatCode?: string; salesmanId?: string }>;
  beatById: Map<string, { id: string; name: string; beatCode?: string; salesmanId?: string }>;
  salesmanBeatsMap: Map<string, Array<{ id: string; name: string }>>;
  salesmanVillagesMap: Map<string, string[]>;
  villageToBeatMap: Map<string, { id: string; name: string }>;
  retailerMap: Map<string, DbState['retailers'][number]>;
  salesTargetsBySalesman: Map<string, { targetAmount: number; targetCollection: number; periodType: string }>;
}

function loadTerritoryLookup(state: DbState): TerritoryLookup {
  const retailerMap = new Map(state.retailers.map((r) => [r.id, r]));
  const beatById = new Map<string, { id: string; name: string; beatCode?: string; salesmanId?: string }>();
  const salesmanBeatsMap = new Map<string, Array<{ id: string; name: string }>>();
  const salesmanVillagesMap = new Map<string, string[]>();
  const villageToBeatMap = new Map<string, { id: string; name: string }>();
  const salesTargetsBySalesman = new Map<string, { targetAmount: number; targetCollection: number; periodType: string }>();

  // Seed from KV beats first
  for (const b of state.beats || []) {
    beatById.set(b.id, { id: b.id, name: b.name });
  }

  // Enrich from relational beats_master, beat_villages, village_master, salesman_beat_assignments
  try {
    const bmRows = db
      .prepare('SELECT id, beat_code, name, assigned_salesman_id, status FROM beats_master')
      .all() as Array<{
      id: string;
      beat_code?: string;
      name: string;
      assigned_salesman_id?: string;
      status?: string;
    }>;
    for (const row of bmRows) {
      beatById.set(row.id, {
        id: row.id,
        name: row.name,
        beatCode: row.beat_code || undefined,
        salesmanId: row.assigned_salesman_id || undefined,
      });
      if (row.assigned_salesman_id && row.status !== 'INACTIVE') {
        const list = salesmanBeatsMap.get(row.assigned_salesman_id) || [];
        if (!list.some((x) => x.id === row.id)) {
          list.push({ id: row.id, name: row.name });
          salesmanBeatsMap.set(row.assigned_salesman_id, list);
        }
      }
    }

    const sbaRows = db
      .prepare('SELECT salesman_id, beat_id FROM salesman_beat_assignments WHERE status = ?')
      .all('ACTIVE') as Array<{ salesman_id: string; beat_id: string }>;
    for (const row of sbaRows) {
      const beat = beatById.get(row.beat_id);
      if (beat) {
        const list = salesmanBeatsMap.get(row.salesman_id) || [];
        if (!list.some((x) => x.id === beat.id)) {
          list.push({ id: beat.id, name: beat.name });
          salesmanBeatsMap.set(row.salesman_id, list);
        }
      }
    }

    const villageNameById = new Map<string, string>();
    const vmRows = db
      .prepare('SELECT id, name FROM village_master')
      .all() as Array<{ id: string; name: string }>;
    for (const v of vmRows) {
      villageNameById.set(v.id, v.name);
    }

    const bvRows = db
      .prepare('SELECT beat_id, village_id FROM beat_villages')
      .all() as Array<{ beat_id: string; village_id: string }>;

    const beatVillagesMap = new Map<string, string[]>();
    for (const bv of bvRows) {
      const vName = villageNameById.get(bv.village_id);
      if (!vName) continue;
      const arr = beatVillagesMap.get(bv.beat_id) || [];
      if (!arr.includes(vName)) arr.push(vName);
      beatVillagesMap.set(bv.beat_id, arr);

      const beat = beatById.get(bv.beat_id);
      if (beat) {
        villageToBeatMap.set(vName.toLowerCase(), { id: beat.id, name: beat.name });
        // Also map stripped ASCII parenthetical name like "Sitapur" from "सीतापुर (Sitapur)"
        const paren = vName.match(/\(([^)]+)\)/);
        if (paren?.[1]) {
          villageToBeatMap.set(paren[1].trim().toLowerCase(), { id: beat.id, name: beat.name });
        }
      }
    }

    // Aggregate villages per salesman from assigned beats
    for (const [smId, smBeats] of salesmanBeatsMap.entries()) {
      const vSet = new Set<string>();
      for (const b of smBeats) {
        for (const vName of beatVillagesMap.get(b.id) || []) {
          vSet.add(vName);
        }
      }
      salesmanVillagesMap.set(smId, Array.from(vSet));
    }

    // Sales targets from sales_targets table if populated
    const targetRows = db
      .prepare(
        'SELECT target_entity_id, period_type, target_amount, target_collection FROM sales_targets WHERE status = ? ORDER BY created_at DESC'
      )
      .all('ACTIVE') as Array<{
      target_entity_id: string;
      period_type: string;
      target_amount: number;
      target_collection: number;
    }>;
    for (const t of targetRows) {
      if (t.target_entity_id && !salesTargetsBySalesman.has(t.target_entity_id)) {
        salesTargetsBySalesman.set(t.target_entity_id, {
          targetAmount: Number(t.target_amount || 0),
          targetCollection: Number(t.target_collection || 0),
          periodType: String(t.period_type || 'MONTHLY').toUpperCase(),
        });
      }
    }
  } catch {
    // Graceful fallback if relational territory tables are absent
  }

  // Fallback villages from retailers assigned to salesman if still empty
  for (const r of state.retailers) {
    if (r.beatId && r.village) {
      const b = beatById.get(r.beatId);
      if (b && !villageToBeatMap.has(r.village.toLowerCase())) {
        villageToBeatMap.set(r.village.toLowerCase(), { id: b.id, name: b.name });
      }
    }
    if (r.assignedSalesmanId && r.village) {
      const existing = salesmanVillagesMap.get(r.assignedSalesmanId) || [];
      if (!existing.includes(r.village)) {
        salesmanVillagesMap.set(r.assignedSalesmanId, [...existing, r.village]);
      }
    }
  }

  return {
    beats: Array.from(beatById.values()).sort((a, b) => a.name.localeCompare(b.name)),
    beatById,
    salesmanBeatsMap,
    salesmanVillagesMap,
    villageToBeatMap,
    retailerMap,
    salesTargetsBySalesman,
  };
}

function enrichOrdersForMonitoring(state: DbState, territory: TerritoryLookup): {
  rows: MonitorOrderRow[];
  overdueHours: number;
} {
  const overdueHours = getConfiguredPackingOverdueHours(state);
  const nowMs = Date.now();
  const returnedOrderIds = new Set<string>(
    (state.returns || []).map((r) => r.orderId).filter((x): x is string => Boolean(x))
  );

  // Exclude merged child orders so totals are never double-counted
  const activeDataset = (state.orders || []).filter((o) => !o.isMergedChild);

  const rows: MonitorOrderRow[] = activeDataset.map((order) => {
    const src = classifyMonitorOrderSource(order);
    const stage = classifyOrderMonitoringStage(order, overdueHours, nowMs, returnedOrderIds);
    const retailer = territory.retailerMap.get(order.retailerId);

    // Resolve Beat
    const beatFromId = (order.beatId && territory.beatById.get(order.beatId)) ||
      (retailer?.beatId && territory.beatById.get(retailer.beatId));
    const beatFromVillage = !beatFromId && order.village
      ? territory.villageToBeatMap.get(order.village.trim().toLowerCase())
      : undefined;
    const resolvedBeat = beatFromId || beatFromVillage;

    const assignedPackerId = order.packerId || order.assignedPackerId || order.selfPackingById || '';
    const assignedPackerName =
      order.packerName ||
      order.assignedPackerName ||
      (order.selfPackingByName ? `Self (${order.selfPackingByName})` : '');

    // Explicitly track whether a Salesman created/owns the order vs Shopkeeper Self territory link
    const isSalesmanLinked =
      src.source === 'SALESMAN' ||
      (src.source === 'PHOTO_HANDWRITTEN' && order.placedByRole === 'SALESMAN');

    const orderAmount = Number(order.busyInvoiceAmount ?? order.totalAmount ?? 0);

    return {
      id: order.id,
      orderNumber: order.orderNumber || order.id,
      createdAt: order.createdAt || '',
      createdDate: String(order.createdAt || '').slice(0, 10),
      orderSource: src.source,
      orderSourceLabel: src.label,
      createdByRole: src.createdByRole,
      createdByName: src.createdByName,
      retailerId: order.retailerId,
      retailerName: order.retailerName || retailer?.shopName || 'Shopkeeper',
      retailerPhone: order.retailerPhone || retailer?.phone || '',
      village: order.village || retailer?.village || '',
      beatId: resolvedBeat?.id || order.beatId || '',
      beatName: resolvedBeat?.name || '',
      salesmanId: order.salesmanId || '',
      salesmanName:
        src.source === 'SHOPKEEPER_SELF'
          ? order.salesmanName
            ? `${order.salesmanName} (Territory)`
            : 'Direct (Self)'
          : src.source === 'BILLER_CREATED'
          ? order.billerName || order.salesmanName || 'Biller Desk'
          : order.salesmanName || 'Unassigned',
      isSalesmanLinked,
      canonicalStage: stage.canonicalStage,
      stageLabel: stage.stageLabel,
      rawStatus: String(order.status || ''),
      isPendingActive: stage.isPendingActive,
      isOverdue: stage.isOverdue,
      pendingSinceIso: stage.pendingSinceIso,
      pendingMinutes: stage.pendingMinutes,
      assignedPackerId,
      assignedPackerName,
      deliveryBoyId: order.deliveryBoyId || '',
      deliveryBoyName: order.deliveryBoyName || '',
      busyInvoiceNumber: order.busyInvoiceNumber || '',
      billingCompletedAt: order.billingCompletedAt || null,
      packingCompletedAt: order.packingCompletedAt || order.packedAt || null,
      deliveredAt: order.deliveredAt || null,
      orderAmount,
      itemCount: Array.isArray(order.items) ? order.items.length : 0,
      orderMode: order.orderMode || 'MANUAL',
      photoPageCount: Array.isArray(order.photoPages) ? order.photoPages.length : 0,
      packingCompletedMilestone: stage.packingCompletedMilestone,
      billingCompletedMilestone: stage.billingCompletedMilestone,
      correctionRequired: Boolean(order.correctionRequired || order.status === 'PACKING_CORRECTION_PENDING'),
      hasReturnRecord: returnedOrderIds.has(order.id) || String(order.status || '').toUpperCase() === 'RETURNED',
      exceptionReason: stage.exceptionReason,
      rawOrder: order,
    };
  });

  return { rows, overdueHours };
}

function matchesUnifiedSearch(row: MonitorOrderRow, q: string): boolean {
  if (!q) return true;
  const hay = [
    row.orderNumber,
    row.id,
    row.retailerName,
    row.retailerPhone,
    row.village,
    row.beatName,
    row.salesmanName,
    row.assignedPackerName,
    row.deliveryBoyName,
    row.busyInvoiceNumber,
    row.orderSourceLabel,
    row.stageLabel,
  ]
    .join(' ')
    .toLowerCase();
  return hay.includes(q);
}

function buildFilterOptions(state: DbState, territory: TerritoryLookup, rows: MonitorOrderRow[]) {
  const villages = Array.from(
    new Set([
      ...rows.map((r) => r.village),
      ...state.retailers.map((r) => r.village),
    ].filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const salesmen = state.users
    .filter((u) => u.role === 'SALESMAN' && !u.isDisabled)
    .map((u) => ({ id: u.id, name: u.name, employeeId: u.employeeId || '' }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const packers = state.users
    .filter((u) => u.role === 'PACKER' && !u.isDisabled)
    .map((u) => ({ id: u.id, name: u.name, employeeId: u.employeeId || '' }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const deliveryBoys = state.users
    .filter((u) => u.role === 'DELIVERY_BOY' && !u.isDisabled)
    .map((u) => ({ id: u.id, name: u.name, employeeId: u.employeeId || '' }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const shopkeepers = state.retailers
    .map((r) => ({ id: r.id, name: r.shopName, village: r.village || '', phone: r.phone || '' }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const beats = territory.beats.map((b) => ({ id: b.id, name: b.name }));

  return { villages, salesmen, packers, deliveryBoys, shopkeepers, beats };
}

function parsePagination(req: Request): { page: number; pageSize: number } {
  const pageSizeRaw = Number(req.query.pageSize || 25);
  const pageSize = Math.max(1, Math.min(100, Number.isFinite(pageSizeRaw) ? Math.floor(pageSizeRaw) : 25));
  const pageRaw = Number(req.query.page || 1);
  const page = Math.max(1, Number.isFinite(pageRaw) ? Math.floor(pageRaw) : 1);
  return { page, pageSize };
}

export function registerBillerOrderMonitoringRoutes(
  app: Express,
  ctx: BillerOrderMonitoringContext
): void {
  const { requireAuth, requireRoles, hasBillerWorkPerm, pushAudit, pushNotif } = ctx;

  const ensureMonitorAccess = (req: AuthedRequest, res: Response): boolean => {
    const actor = req.authUser;
    if (!actor) {
      res.status(401).json({ error: 'Authentication required.' });
      return false;
    }
    if (actor.role === 'BILLER') {
      const check = hasBillerWorkPerm(actor, 'viewSalesmanOrdersMonitor');
      if (!check.allowed) {
        res.status(403).json({ error: check.reason || 'Salesman Order Monitoring access is disabled for your account.' });
        return false;
      }
    }
    return true;
  };

  // =========================================================================
  // 1. DAILY ORDER REPORT (STRICTLY BY ORDER CREATION DATE)
  // =========================================================================
  app.get(
    '/api/biller/monitoring/daily-report',
    requireAuth,
    requireRoles('BILLER', 'ADMIN'),
    (req: AuthedRequest, res: Response) => {
      if (!ensureMonitorAccess(req, res)) return;

      const state = loadState();
      const territory = loadTerritoryLookup(state);
      const { rows: allRows, overdueHours } = enrichOrdersForMonitoring(state, territory);
      const range = resolveDateRange(req.query.datePreset, req.query.dateFrom, req.query.dateTo, req.query.today);

      // STRICT CREATION-DATE SCOPE: ONLY orders whose createdDate is within [dateFrom, dateTo].
      // An old order packed/billed/delivered today NEVER enters today's Daily Order Report.
      const createdInRange = allRows.filter(
        (r) => r.createdDate >= range.dateFrom && r.createdDate <= range.dateTo
      );

      // Filters
      const sourceRaw = String(req.query.source || 'ALL').toUpperCase();
      const source = VALID_SOURCES.has(sourceRaw) ? sourceRaw : 'ALL';
      const status = String(req.query.status || 'ALL').toUpperCase().trim();
      const salesmanId = String(req.query.salesmanId || 'ALL').trim();
      const shopkeeperId = String(req.query.shopkeeperId || 'ALL').trim();
      const village = String(req.query.village || 'ALL').trim();
      const beatId = String(req.query.beatId || 'ALL').trim();
      const search = String(req.query.search || '').trim().toLowerCase();

      // Apply non-source/non-status dimensional filters for accurate top summary cards
      const scopedForSummary = createdInRange.filter((r) => {
        if (salesmanId !== 'ALL' && r.salesmanId !== salesmanId) return false;
        if (shopkeeperId !== 'ALL' && r.retailerId !== shopkeeperId) return false;
        if (village !== 'ALL' && r.village !== village) return false;
        if (beatId !== 'ALL' && r.beatId !== beatId) return false;
        if (!matchesUnifiedSearch(r, search)) return false;
        return true;
      });

      const summary = {
        totalSalesmanOrders: scopedForSummary.filter((r) => r.orderSource === 'SALESMAN').length,
        totalShopkeeperSelfOrders: scopedForSummary.filter((r) => r.orderSource === 'SHOPKEEPER_SELF').length,
        totalPhotoOrders: scopedForSummary.filter((r) => r.orderSource === 'PHOTO_HANDWRITTEN').length,
        totalBillerCreatedOrders: scopedForSummary.filter((r) => r.orderSource === 'BILLER_CREATED').length,
        totalOrders: scopedForSummary.length,
        totalOrderValue: scopedForSummary.reduce((sum, r) => sum + r.orderAmount, 0),
        totalCancelledOrders: scopedForSummary.filter((r) => r.canonicalStage === 'CANCELLED').length,
        totalReturnedOrders: scopedForSummary.filter((r) => r.canonicalStage === 'RETURNED').length,
        totalCompletedOrders: scopedForSummary.filter((r) => r.canonicalStage === 'DELIVERED').length,
        totalPendingOrders: scopedForSummary.filter((r) => r.isPendingActive).length,
      };

      const filtered = scopedForSummary
        .filter((r) => {
          if (source !== 'ALL' && r.orderSource !== source) return false;
          if (status !== 'ALL' && r.canonicalStage !== status && r.rawStatus.toUpperCase() !== status) {
            return false;
          }
          return true;
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      const { page, pageSize } = parsePagination(req);
      const totalCount = filtered.length;
      const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
      const safePage = Math.min(page, totalPages);
      const start = (safePage - 1) * pageSize;

      res.json({
        datePreset: range.preset,
        todayDate: range.todayDate,
        dateFrom: range.dateFrom,
        dateTo: range.dateTo,
        overdueHours,
        summary,
        totalCount,
        page: safePage,
        pageSize,
        totalPages,
        orders: filtered.slice(start, start + pageSize),
        filterOptions: buildFilterOptions(state, territory, allRows),
      });
    }
  );

  // =========================================================================
  // 2. PENDING WORK MONITORING (8 SEPARATE ACTIONABLE QUEUES, ALL AGES)
  // =========================================================================
  app.get(
    '/api/biller/monitoring/pending-work',
    requireAuth,
    requireRoles('BILLER', 'ADMIN'),
    (req: AuthedRequest, res: Response) => {
      if (!ensureMonitorAccess(req, res)) return;

      const state = loadState();
      const territory = loadTerritoryLookup(state);
      const { rows: allRows, overdueHours } = enrichOrdersForMonitoring(state, territory);

      // STRICT PENDING WORK RULE:
      // 1) ONLY active pending orders (DELIVERED, CANCELLED, RETURNED are NEVER included)
      // 2) NO creation-date cutoff — old pending orders remain visible until actioned!
      const activePendingRows = allRows.filter((r) => r.isPendingActive);

      const queueRaw = String(req.query.queue || 'PENDING_PACKING').toUpperCase();
      const activeQueue: PendingWorkQueueId = (VALID_PENDING_QUEUES as string[]).includes(queueRaw)
        ? (queueRaw as PendingWorkQueueId)
        : 'PENDING_PACKING';

      const sourceRaw = String(req.query.source || 'ALL').toUpperCase();
      const source = VALID_SOURCES.has(sourceRaw) ? sourceRaw : 'ALL';
      const salesmanId = String(req.query.salesmanId || 'ALL').trim();
      const village = String(req.query.village || 'ALL').trim();
      const beatId = String(req.query.beatId || 'ALL').trim();
      const search = String(req.query.search || '').trim().toLowerCase();

      // Apply shared filters (source/salesman/village/beat/search) BEFORE computing queue counts
      // so the queue badges stay strictly synchronized with active filters.
      const filteredPending = activePendingRows.filter((r) => {
        if (source !== 'ALL' && r.orderSource !== source) return false;
        if (salesmanId !== 'ALL' && r.salesmanId !== salesmanId) return false;
        if (village !== 'ALL' && r.village !== village) return false;
        if (beatId !== 'ALL' && r.beatId !== beatId) return false;
        if (!matchesUnifiedSearch(r, search)) return false;
        return true;
      });

      const queueCounts: Record<PendingWorkQueueId, number> = {
        PENDING_PACKING: 0,
        PACKING_IN_PROGRESS: 0,
        PACKING_OVERDUE: 0,
        READY_TO_BILL: 0,
        BILLING_IN_PROGRESS: 0,
        DELIVERY_ASSIGNMENT_PENDING: 0,
        OUT_FOR_DELIVERY: 0,
        DELIVERY_FAILED_PARTIAL: 0,
      };

      const sourceCounts: Record<MonitorOrderSource, number> = {
        SALESMAN: 0,
        SHOPKEEPER_SELF: 0,
        PHOTO_HANDWRITTEN: 0,
        BILLER_CREATED: 0,
      };

      for (const r of activePendingRows) {
        sourceCounts[r.orderSource] += 1;
      }

      for (const r of filteredPending) {
        if (r.canonicalStage in queueCounts) {
          queueCounts[r.canonicalStage as PendingWorkQueueId] += 1;
        }
      }

      // Queue-specific list: strictly ONLY orders belonging to activeQueue!
      // Sort oldest pending first (longest waiting at top) for Packing Overdue / Pending Packing / Ready to Bill.
      const queueOrders = filteredPending
        .filter((r) => r.canonicalStage === activeQueue)
        .sort((a, b) => {
          if (activeQueue === 'PACKING_OVERDUE' || activeQueue === 'PENDING_PACKING' || activeQueue === 'READY_TO_BILL') {
            return b.pendingMinutes - a.pendingMinutes;
          }
          return b.createdAt.localeCompare(a.createdAt);
        });

      const { page, pageSize } = parsePagination(req);
      const totalCount = queueOrders.length;
      const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
      const safePage = Math.min(page, totalPages);
      const start = (safePage - 1) * pageSize;

      res.json({
        activeQueue,
        overdueHours,
        totalPendingAllQueues: filteredPending.length,
        unfilteredTotalPending: activePendingRows.length,
        queueCounts,
        sourceCounts,
        totalCount,
        page: safePage,
        pageSize,
        totalPages,
        orders: queueOrders.slice(start, start + pageSize),
        filterOptions: buildFilterOptions(state, territory, allRows),
      });
    }
  );

  // =========================================================================
  // 3. COMPLETED & HISTORY SECTION (SEPARATE FROM PENDING WORK)
  // =========================================================================
  app.get(
    '/api/biller/monitoring/history',
    requireAuth,
    requireRoles('BILLER', 'ADMIN'),
    (req: AuthedRequest, res: Response) => {
      if (!ensureMonitorAccess(req, res)) return;

      const state = loadState();
      const territory = loadTerritoryLookup(state);
      const { rows: allRows } = enrichOrdersForMonitoring(state, territory);

      const subTabRaw = String(req.query.subTab || 'DELIVERED').toUpperCase();
      const subTab: HistorySubTabId = VALID_HISTORY_TABS.has(subTabRaw)
        ? (subTabRaw as HistorySubTabId)
        : 'DELIVERED';

      const dateFieldRaw = String(req.query.dateField || 'ORDER_DATE').toUpperCase();
      const dateField: 'ORDER_DATE' | 'DELIVERY_DATE' | 'BILLING_DATE' =
        dateFieldRaw === 'DELIVERY_DATE'
          ? 'DELIVERY_DATE'
          : dateFieldRaw === 'BILLING_DATE'
          ? 'BILLING_DATE'
          : 'ORDER_DATE';

      const dateFrom = sanitizeIsoDate(req.query.dateFrom);
      const dateTo = sanitizeIsoDate(req.query.dateTo);
      const salesmanId = String(req.query.salesmanId || 'ALL').trim();
      const packerId = String(req.query.packerId || 'ALL').trim();
      const deliveryBoyId = String(req.query.deliveryBoyId || 'ALL').trim();
      const shopkeeperId = String(req.query.shopkeeperId || 'ALL').trim();
      const village = String(req.query.village || 'ALL').trim();
      const status = String(req.query.status || 'ALL').toUpperCase().trim();
      const sourceRaw = String(req.query.source || 'ALL').toUpperCase();
      const source = VALID_SOURCES.has(sourceRaw) ? sourceRaw : 'ALL';
      const search = String(req.query.search || '').trim().toLowerCase();

      const matchesCommon = (r: MonitorOrderRow): boolean => {
        // Date filter based on selected milestone date (Order Date, Delivery Date, or Billing Date)
        if (dateFrom || dateTo) {
          const targetDate =
            dateField === 'DELIVERY_DATE'
              ? String(r.deliveredAt || '').slice(0, 10)
              : dateField === 'BILLING_DATE'
              ? String(r.billingCompletedAt || '').slice(0, 10)
              : r.createdDate;
          if (!targetDate) return false;
          if (dateFrom && targetDate < dateFrom) return false;
          if (dateTo && targetDate > dateTo) return false;
        }
        if (salesmanId !== 'ALL' && r.salesmanId !== salesmanId) return false;
        if (packerId !== 'ALL' && r.assignedPackerId !== packerId) return false;
        if (deliveryBoyId !== 'ALL' && r.deliveryBoyId !== deliveryBoyId) return false;
        if (shopkeeperId !== 'ALL' && r.retailerId !== shopkeeperId) return false;
        if (village !== 'ALL' && r.village !== village) return false;
        if (source !== 'ALL' && r.orderSource !== source) return false;
        if (status !== 'ALL' && r.canonicalStage !== status && r.rawStatus.toUpperCase() !== status) return false;
        if (!matchesUnifiedSearch(r, search)) return false;
        return true;
      };

      const baseFiltered = allRows.filter(matchesCommon);

      const subTabCounts: Record<HistorySubTabId, number> = {
        DELIVERED: baseFiltered.filter((r) => r.canonicalStage === 'DELIVERED').length,
        PACKING_COMPLETED: baseFiltered.filter((r) => r.packingCompletedMilestone).length,
        BILLING_COMPLETED: baseFiltered.filter((r) => r.billingCompletedMilestone).length,
        CANCELLED: baseFiltered.filter((r) => r.canonicalStage === 'CANCELLED').length,
        RETURNED: baseFiltered.filter((r) => r.hasReturnRecord).length,
        ALL_HISTORY: baseFiltered.length,
      };

      const matchedSubTab = baseFiltered
        .filter((r) => {
          switch (subTab) {
            case 'DELIVERED':
              return r.canonicalStage === 'DELIVERED';
            case 'PACKING_COMPLETED':
              return r.packingCompletedMilestone;
            case 'BILLING_COMPLETED':
              return r.billingCompletedMilestone;
            case 'CANCELLED':
              return r.canonicalStage === 'CANCELLED';
            case 'RETURNED':
              return r.hasReturnRecord;
            case 'ALL_HISTORY':
            default:
              return true;
          }
        })
        .sort((a, b) => {
          if (subTab === 'DELIVERED') {
            return String(b.deliveredAt || b.createdAt).localeCompare(String(a.deliveredAt || a.createdAt));
          }
          if (subTab === 'BILLING_COMPLETED') {
            return String(b.billingCompletedAt || b.createdAt).localeCompare(String(a.billingCompletedAt || a.createdAt));
          }
          if (subTab === 'PACKING_COMPLETED') {
            return String(b.packingCompletedAt || b.createdAt).localeCompare(String(a.packingCompletedAt || a.createdAt));
          }
          return b.createdAt.localeCompare(a.createdAt);
        });

      const { page, pageSize } = parsePagination(req);
      const totalCount = matchedSubTab.length;
      const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
      const safePage = Math.min(page, totalPages);
      const start = (safePage - 1) * pageSize;

      res.json({
        subTab,
        dateField,
        dateFrom,
        dateTo,
        subTabCounts,
        totalCount,
        page: safePage,
        pageSize,
        totalPages,
        orders: matchedSubTab.slice(start, start + pageSize),
        filterOptions: buildFilterOptions(state, territory, allRows),
      });
    }
  );

  // =========================================================================
  // 4. SALESMAN-WISE PERFORMANCE REPORT (WITH CLICKABLE DRILLDOWN)
  // =========================================================================
  app.get(
    '/api/biller/monitoring/salesman-performance',
    requireAuth,
    requireRoles('BILLER', 'ADMIN'),
    (req: AuthedRequest, res: Response) => {
      if (!ensureMonitorAccess(req, res)) return;

      const state = loadState();
      const territory = loadTerritoryLookup(state);
      const { rows: allRows } = enrichOrdersForMonitoring(state, territory);
      const range = resolveDateRange(req.query.datePreset, req.query.dateFrom, req.query.dateTo, req.query.today);
      const detailSalesmanId = String(req.query.salesmanId || '').trim();

      // STRICT CREATION DATE FILTER: old orders are NEVER counted in today's salesman orders!
      const createdInRange = allRows.filter(
        (r) => r.createdDate >= range.dateFrom && r.createdDate <= range.dateTo
      );

      const salesmen = state.users
        .filter((u) => u.role === 'SALESMAN' && !u.isDisabled)
        .sort((a, b) => a.name.localeCompare(b.name));

      const reportRows = salesmen.map((sm) => {
        const assignedBeats = territory.salesmanBeatsMap.get(sm.id) || [];
        const assignedBeatIds = new Set(assignedBeats.map((b) => b.id));
        const assignedVillages = territory.salesmanVillagesMap.get(sm.id) || [];

        // Salesman's own created orders (STRICT: never includes Shopkeeper Self Orders!)
        const salesmanOrders = createdInRange.filter(
          (r) => r.isSalesmanLinked && r.salesmanId === sm.id
        );

        // Shopkeeper Self Orders in this salesman's territory (reported SEPARATELY!)
        const selfOrders = createdInRange.filter((r) => {
          if (r.orderSource !== 'SHOPKEEPER_SELF') return false;
          if (r.salesmanId === sm.id) return true;
          const ret = territory.retailerMap.get(r.retailerId);
          if (ret?.assignedSalesmanId === sm.id) return true;
          if (r.beatId && assignedBeatIds.has(r.beatId)) return true;
          return false;
        });

        // Shop Visits in selected date range (shopVisits + nilVisits + distinct shops ordered by salesman)
        const visitsInRange = (state.shopVisits || []).filter((v) => {
          const d = String(v.visitDate || v.startTime || '').slice(0, 10);
          return v.salesmanId === sm.id && d >= range.dateFrom && d <= range.dateTo;
        });
        const nilVisitsInRange = (state.nilVisits || []).filter((v) => {
          const d = String(v.timestamp || '').slice(0, 10);
          return v.salesmanId === sm.id && d >= range.dateFrom && d <= range.dateTo;
        });
        const visitedShopIds = new Set<string>([
          ...visitsInRange.map((v) => v.retailerId).filter(Boolean),
          ...nilVisitsInRange.map((v) => v.retailerId).filter(Boolean),
          ...salesmanOrders.map((o) => o.retailerId).filter(Boolean),
        ]);

        // Collections recorded by this salesman in selected date range
        const smCollectionEntries = (state.salesmanCollectionEntries || []).filter((c) => {
          const d = String(c.collectedAt || c.serverTimestamp || '').slice(0, 10);
          return c.salesmanId === sm.id && d >= range.dateFrom && d <= range.dateTo && c.verificationStatus !== 'REJECTED';
        });
        const smPayments = (state.payments || []).filter((p) => {
          const d = String(p.paymentDate || p.timestamp || '').slice(0, 10);
          return (
            p.collectorId === sm.id &&
            d >= range.dateFrom &&
            d <= range.dateTo &&
            String(p.status || '').toUpperCase() !== 'REJECTED'
          );
        });
        const seenPayReceipts = new Set(smCollectionEntries.map((c) => c.receiptNumber).filter(Boolean));
        const collectionAmount =
          smCollectionEntries.reduce((s, c) => s + Number(c.amount || 0), 0) +
          smPayments
            .filter((p) => !p.receiptNumber || !seenPayReceipts.has(p.receiptNumber))
            .reduce((s, p) => s + Number(p.amount || 0), 0);

        // Territory pending collection (currentDue of shops in salesman's territory)
        const territoryRetailers = state.retailers.filter((ret) => {
          if (ret.assignedSalesmanId === sm.id) return true;
          if (ret.beatId && assignedBeatIds.has(ret.beatId)) return true;
          return false;
        });
        const pendingCollection = territoryRetailers.reduce(
          (s, ret) => s + Math.max(0, Number(ret.currentDue || 0)),
          0
        );

        const totalOrderValue = salesmanOrders
          .filter((r) => r.canonicalStage !== 'CANCELLED')
          .reduce((s, r) => s + r.orderAmount, 0);

        const selfOrderValue = selfOrders
          .filter((r) => r.canonicalStage !== 'CANCELLED')
          .reduce((s, r) => s + r.orderAmount, 0);

        // Target calculation (from sales_targets table or user.monthlyTarget / 26 working days)
        const configuredTarget = territory.salesTargetsBySalesman.get(sm.id);
        let dailyTarget = 0;
        if (configuredTarget && configuredTarget.targetAmount > 0) {
          if (configuredTarget.periodType === 'DAILY') {
            dailyTarget = configuredTarget.targetAmount;
          } else if (configuredTarget.periodType === 'WEEKLY') {
            dailyTarget = Math.round(configuredTarget.targetAmount / 6);
          } else {
            dailyTarget = Math.round(configuredTarget.targetAmount / 26);
          }
        } else if (sm.monthlyTarget && sm.monthlyTarget > 0) {
          dailyTarget = Math.round(sm.monthlyTarget / 26);
        }

        const periodTarget = dailyTarget * range.dayCount;
        const targetAchievementPct =
          periodTarget > 0 ? Math.round((totalOrderValue / periodTarget) * 1000) / 10 : 0;

        return {
          salesmanId: sm.id,
          salesmanName: sm.name,
          employeeId: sm.employeeId || sm.id,
          phone: sm.phone || '',
          assignedBeats: assignedBeats.map((b) => b.name),
          assignedVillages,
          selectedDateLabel: range.dateFrom === range.dateTo ? range.dateFrom : `${range.dateFrom} to ${range.dateTo}`,
          totalShopsVisited: visitedShopIds.size,
          totalOrdersCreated: salesmanOrders.length,
          totalOrderValue,
          shopkeeperSelfOrdersCount: selfOrders.length,
          shopkeeperSelfOrdersValue: selfOrderValue,
          cancelledOrders: salesmanOrders.filter((r) => r.canonicalStage === 'CANCELLED').length,
          pendingOrders: salesmanOrders.filter((r) => r.isPendingActive).length,
          deliveredOrders: salesmanOrders.filter((r) => r.canonicalStage === 'DELIVERED').length,
          collectionAmount,
          pendingCollection,
          dailyTarget,
          periodTarget,
          targetAchievementPct,
        };
      });

      // Optional detailed drilldown for a clicked salesman
      let detail: {
        salesman: (typeof reportRows)[number];
        salesmanOrders: MonitorOrderRow[];
        shopkeeperSelfOrders: MonitorOrderRow[];
        visits: Array<{
          id: string;
          retailerId: string;
          retailerName: string;
          village: string;
          timestamp: string;
          type: 'SHOP_VISIT' | 'NIL_VISIT';
          remarks: string;
        }>;
        collections: Array<{
          id: string;
          receiptNumber: string;
          retailerName: string;
          village: string;
          amount: number;
          mode: string;
          collectedAt: string;
          verificationStatus: string;
        }>;
      } | null = null;

      if (detailSalesmanId) {
        const smRow = reportRows.find((r) => r.salesmanId === detailSalesmanId);
        if (smRow) {
          const assignedBeatIds = new Set((territory.salesmanBeatsMap.get(detailSalesmanId) || []).map((b) => b.id));
          const smOrders = createdInRange
            .filter((r) => r.isSalesmanLinked && r.salesmanId === detailSalesmanId)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          const smSelfOrders = createdInRange
            .filter((r) => {
              if (r.orderSource !== 'SHOPKEEPER_SELF') return false;
              if (r.salesmanId === detailSalesmanId) return true;
              const ret = territory.retailerMap.get(r.retailerId);
              return Boolean(ret?.assignedSalesmanId === detailSalesmanId || (r.beatId && assignedBeatIds.has(r.beatId)));
            })
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

          const visits = [
            ...(state.shopVisits || [])
              .filter((v) => {
                const d = String(v.visitDate || v.startTime || '').slice(0, 10);
                return v.salesmanId === detailSalesmanId && d >= range.dateFrom && d <= range.dateTo;
              })
              .map((v) => ({
                id: v.id,
                retailerId: v.retailerId,
                retailerName: v.retailerName || territory.retailerMap.get(v.retailerId)?.shopName || 'Shop',
                village: v.village || territory.retailerMap.get(v.retailerId)?.village || '',
                timestamp: v.startTime || v.visitDate,
                type: 'SHOP_VISIT' as const,
                remarks: v.notes || v.reason || v.result || 'Shop visited',
              })),
            ...(state.nilVisits || [])
              .filter((v) => {
                const d = String(v.timestamp || '').slice(0, 10);
                return v.salesmanId === detailSalesmanId && d >= range.dateFrom && d <= range.dateTo;
              })
              .map((v) => ({
                id: v.id,
                retailerId: v.retailerId,
                retailerName: v.retailerName || territory.retailerMap.get(v.retailerId)?.shopName || 'Shop',
                village: v.village || territory.retailerMap.get(v.retailerId)?.village || '',
                timestamp: v.timestamp,
                type: 'NIL_VISIT' as const,
                remarks: v.reason || 'Nil visit recorded',
              })),
          ].sort((a, b) => b.timestamp.localeCompare(a.timestamp));

          const collections = (state.salesmanCollectionEntries || [])
            .filter((c) => {
              const d = String(c.collectedAt || c.serverTimestamp || '').slice(0, 10);
              return c.salesmanId === detailSalesmanId && d >= range.dateFrom && d <= range.dateTo;
            })
            .map((c) => ({
              id: c.id,
              receiptNumber: c.receiptNumber || c.id,
              retailerName: c.retailerName,
              village: c.village || territory.retailerMap.get(c.retailerId)?.village || '',
              amount: Number(c.amount || 0),
              mode: c.mode,
              collectedAt: c.collectedAt || c.serverTimestamp || '',
              verificationStatus: c.verificationStatus || 'PENDING_VERIFICATION',
            }))
            .sort((a, b) => b.collectedAt.localeCompare(a.collectedAt));

          detail = {
            salesman: smRow,
            salesmanOrders: smOrders,
            shopkeeperSelfOrders: smSelfOrders,
            visits,
            collections,
          };
        }
      }

      res.json({
        datePreset: range.preset,
        todayDate: range.todayDate,
        dateFrom: range.dateFrom,
        dateTo: range.dateTo,
        dayCount: range.dayCount,
        salesmen: reportRows,
        detail,
      });
    }
  );

  // =========================================================================
  // 5. COMPLETE ORDER DETAILS & FULL LIFECYCLE / PAYMENT HISTORY
  // =========================================================================
  app.get(
    '/api/biller/monitoring/orders/:id/details',
    requireAuth,
    requireRoles('BILLER', 'ADMIN'),
    (req: AuthedRequest, res: Response) => {
      if (!ensureMonitorAccess(req, res)) return;

      const state = loadState();
      const territory = loadTerritoryLookup(state);
      const { rows } = enrichOrdersForMonitoring(state, territory);
      const row = rows.find((r) => r.id === req.params.id);

      if (!row) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      const order = row.rawOrder;
      const retailer = territory.retailerMap.get(order.retailerId);

      // Packing activity history
      const packingActivities = (state.packingActivityLogs || [])
        .filter((l) => l.orderId === order.id)
        .sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));

      // Delivery proofs & status history
      const deliveryProofs = (state.deliveryProofs || []).filter((p) => p.orderId === order.id);
      const deliveryStatusHistory = (state.deliveryStatusHistory || [])
        .filter((h) => h.orderId === order.id)
        .sort((a, b) => String(a.timestamp || '').localeCompare(String(b.timestamp || '')));

      // Relational delivery confirmation if present
      let deliveryConfirmation: Record<string, unknown> | null = null;
      try {
        const dc = db
          .prepare('SELECT * FROM delivery_confirmations WHERE order_id = ? ORDER BY created_at DESC LIMIT 1')
          .get(order.id) as Record<string, unknown> | undefined;
        if (dc) deliveryConfirmation = dc;
      } catch {
        // ignore if table absent
      }

      // Bill Register record
      let billRegisterRow: Record<string, unknown> | null = null;
      try {
        const br = db
          .prepare('SELECT * FROM bill_register WHERE order_id = ? LIMIT 1')
          .get(order.id) as Record<string, unknown> | undefined;
        if (br) billRegisterRow = br;
      } catch {
        // ignore
      }

      // Payment history linked to this order or invoice
      const paymentHistory: Array<{
        id: string;
        source: string;
        reference: string;
        amount: number;
        mode: string;
        collectedBy: string;
        timestamp: string;
        status: string;
      }> = [];

      for (const p of state.payments || []) {
        if (
          p.orderId === order.id ||
          (order.busyInvoiceNumber && p.invoiceNumber === order.busyInvoiceNumber)
        ) {
          paymentHistory.push({
            id: p.id,
            source: 'Shopkeeper Payment',
            reference: p.receiptNumber || p.upiTxnId || p.chequeNumber || p.id,
            amount: Number(p.amount || 0),
            mode: p.mode,
            collectedBy: p.collectorName || 'Office / Online',
            timestamp: p.paymentDate || p.timestamp || '',
            status: String(p.verificationStatus || p.status || 'RECORDED'),
          });
        }
      }

      for (const dc of state.deliveryCollectionEntries || []) {
        if (
          dc.orderId === order.id ||
          (order.busyInvoiceNumber && dc.busyInvoiceNumber === order.busyInvoiceNumber)
        ) {
          paymentHistory.push({
            id: dc.id,
            source: 'Delivery Collection',
            reference: dc.receiptNumber || dc.busyInvoiceNumber || dc.id,
            amount: Number(dc.amountCollected || 0),
            mode: dc.method,
            collectedBy: dc.deliveryBoyName || 'Delivery Boy',
            timestamp: dc.collectedAt || '',
            status: String(dc.verificationStatus || 'PENDING_VERIFICATION'),
          });
        }
      }

      for (const u of listExternalUpiSubmissions() || []) {
        if (u.orderId === order.id) {
          paymentHistory.push({
            id: u.id,
            source: 'External UPI Proof',
            reference: u.utrNumber || u.receiptRef || u.id,
            amount: Number(u.amount || 0),
            mode: 'UPI',
            collectedBy: u.deliveryBoyName || 'Shopkeeper / Delivery',
            timestamp: u.paymentTimestamp || u.createdAt || '',
            status: u.verificationStatus,
          });
        }
      }

      paymentHistory.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

      // Corrections combined (query history, returned for packing history, biller qty edits)
      const corrections = [
        ...(order.returnedForPackingHistory || []).map((h) => ({
          id: h.id,
          type: 'RETURNED_FOR_PACKING',
          timestamp: h.returnedAt,
          actorName: h.returnedByName,
          note: h.reason,
        })),
        ...(order.correctionQueryHistory || []).map((q) => ({
          id: q.id,
          type: 'CORRECTION_QUERY',
          timestamp: q.raisedAt,
          actorName: q.raisedByName || 'Biller',
          note: q.message || q.reason || '',
        })),
        ...(order.billerPackedQtyEditHistory || []).map((e) => ({
          id: e.id,
          type: 'PACKED_QTY_EDIT',
          timestamp: e.editedAt,
          actorName: e.editedByName,
          note: `${e.reason} (${e.changes.length} item change${e.changes.length === 1 ? '' : 's'})`,
        })),
      ].sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));

      // Unified chronological timeline
      const timeline = [
        ...(order.statusTimeline || []).map((t, i) => ({
          id: `st-${i}-${t.timestamp}`,
          timestamp: t.timestamp,
          step: t.step,
          label: t.label,
          actorName: t.actorName || '',
        })),
        ...(order.workflowHistory || []).map((w) => ({
          id: w.id,
          timestamp: w.timestamp,
          step: w.action,
          label: `${w.fromStage} → ${w.toStage}${w.note ? ` (${w.note})` : ''}`,
          actorName: w.actorName,
        })),
      ].sort((a, b) => String(a.timestamp || '').localeCompare(String(b.timestamp || '')));

      const activePackers = state.users
        .filter((u) => u.role === 'PACKER' && !u.isDisabled && !u.isBlocked)
        .map((u) => ({ id: u.id, name: u.name, employeeId: u.employeeId || '' }));

      res.json({
        orderRow: row,
        retailer: retailer
          ? {
              id: retailer.id,
              shopName: retailer.shopName,
              ownerName: retailer.ownerName,
              phone: retailer.phone,
              village: retailer.village,
              address: retailer.address,
              currentDue: retailer.currentDue,
            }
          : null,
        packingInfo: {
          assignedPackerName: row.assignedPackerName || 'Unassigned',
          packingStartedAt: order.packingStartedAt || null,
          packingCompletedAt: order.packingCompletedAt || order.packedAt || null,
          totalNagCount: order.totalNagCount || 0,
          cartons: order.cartonPackageCount ?? order.packedBoxesCount ?? 0,
          boxes: order.packedBoxesPackageCount ?? 0,
          packets: order.packedPacketsPackageCount ?? 0,
          thailas: order.thailaPackageCount ?? order.packedTheliCount ?? 0,
          kattas: order.kattaPackageCount ?? order.packedKattaCount ?? 0,
          activities: packingActivities,
        },
        billingInfo: {
          busyInvoiceNumber: order.busyInvoiceNumber || null,
          busyInvoiceAmount: order.busyInvoiceAmount ?? order.totalAmount ?? 0,
          billerName: order.billerName || order.billingStartedByName || null,
          billingInProgressAt: order.billingInProgressAt || null,
          billingCompletedAt: order.billingCompletedAt || null,
          billRegister: billRegisterRow,
        },
        deliveryInfo: {
          deliveryBoyName: order.deliveryBoyName || null,
          assignedAt: order.assignedAt || null,
          outForDeliveryAt: order.deliveryStartedAt || null,
          deliveredAt: order.deliveredAt || null,
          receiverName:
            order.receiverName ||
            (deliveryConfirmation?.receiver_name as string | undefined) ||
            deliveryProofs[0]?.receiverName ||
            null,
          deliveryRemarks: order.deliveryRemarks || order.deliveryNotes || order.failedDeliveryReason || null,
          proofs: deliveryProofs,
          confirmation: deliveryConfirmation,
          statusHistory: deliveryStatusHistory,
        },
        corrections,
        paymentHistory,
        timeline,
        activePackers,
      });
    }
  );

  // =========================================================================
  // 6. AUTHORIZED ASSIGN PACKER ACTION (FOR PENDING PACKING / PACKING OVERDUE)
  // =========================================================================
  app.post(
    '/api/biller/monitoring/orders/:id/assign-packer',
    requireAuth,
    requireRoles('BILLER', 'ADMIN'),
    (req: AuthedRequest, res: Response) => {
      if (!ensureMonitorAccess(req, res)) return;
      const actor = req.authUser!;
      const state = loadState();
      const order = state.orders.find((o) => o.id === req.params.id);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      const statusUp = String(order.status || '').toUpperCase();
      if (['DELIVERED', 'CANCELLED', 'RETURNED', 'PACKED', 'BILLED_DISPATCHED', 'OUT_FOR_DELIVERY'].includes(statusUp) || order.packedAt) {
        res.status(400).json({ error: 'Packer can only be assigned to orders that are still pending packing or in progress.' });
        return;
      }

      const packerId = String(req.body?.packerId || '').trim();
      const reason = String(req.body?.reason || '').trim() || 'Assigned from Biller Order Monitoring desk';
      const packer = state.users.find(
        (u) => u.id === packerId && u.role === 'PACKER' && !u.isDisabled && !u.isBlocked
      );
      if (!packer) {
        res.status(404).json({ error: 'Please select a valid active Packer.' });
        return;
      }

      const now = new Date().toISOString();
      order.assignedPackerId = packer.id;
      order.assignedPackerName = packer.name;
      order.packerId = packer.id;
      order.packerName = packer.name;
      order.packerEmployeeId = packer.employeeId;
      order.packerLoginId = packer.username;
      if (statusUp === 'PENDING_APPROVAL' || statusUp === 'APPROVED') {
        order.status = 'PENDING_PACKING';
      }
      order.updatedAt = now;
      order.statusTimeline = [
        ...(order.statusTimeline || []),
        {
          step: 'PACKER_ASSIGNED',
          label: `Packer assigned: ${packer.name} (${reason})`,
          timestamp: now,
          actorName: actor.name,
        },
      ];

      pushAudit(
        state,
        actor,
        'WORK_REASSIGN',
        `Assigned Packer: ${order.orderNumber}`,
        `Assigned ${packer.name} to ${order.orderNumber}. Reason: ${reason}`,
        { relatedId: order.id }
      );

      pushNotif(state, {
        title: `New Packing Assigned: ${order.orderNumber}`,
        message: `${actor.name} assigned ${order.retailerName} (${order.village}) to you for packing.`,
        hindiMessage: `${actor.name} ने ${order.retailerName} (${order.village}) का ऑर्डर ${order.orderNumber} आपको पैकिंग के लिए असाइन किया है।`,
        type: 'ORDER',
        targetRole: 'PACKER',
        targetUserId: packer.id,
        relatedId: order.id,
      });

      saveState(state);

      res.json({
        success: true,
        order,
        bootstrap: buildBootstrapForUser(state, actor),
      });
    }
  );
}

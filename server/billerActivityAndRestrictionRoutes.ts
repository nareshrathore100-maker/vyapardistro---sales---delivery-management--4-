import crypto from 'node:crypto';
import type { Express, Request, Response, NextFunction } from 'express';
import {
  db,
  loadState,
  saveState,
  buildBootstrapForUser,
  calculateShopkeeperOutstanding,
  type DbState,
} from './db.ts';
import { isAdminRole } from './rbac.ts';
import type { StoredUser } from './seedData.ts';
import type {
  UserRole,
  AuditLogEntry,
  AppNotification,
  BillerPermissionKey,
  Order,
  PaymentCollection,
} from '../src/types/index.ts';

type AuthedRequest = Request & { authUser?: StoredUser };

export type GranularRestrictionType =
  | 'PAYMENT_DUE_CREDIT_LOCK'
  | 'FULL_NEW_ORDER_LOCK'
  | 'TEMP_ACCOUNT_LOGIN_LOCK'
  | 'KYC_PENDING_LOCK'
  | 'CREDIT_LIMIT_LOCK'
  | 'CHEQUE_BOUNCE_DISPUTE_LOCK'
  | 'ADMIN_REVIEW_COMPLAINT_LOCK'
  | 'TEMP_CLOSED_SHOP'
  | 'CUSTOM_FEATURE_LOCK';

export type RestrictionReasonCategory =
  | 'PAYMENT_OVERDUE'
  | 'CREDIT_LIMIT_EXCEEDED'
  | 'CHEQUE_BOUNCE'
  | 'PAYMENT_VERIFICATION_PENDING'
  | 'KYC_INCOMPLETE'
  | 'INCORRECT_SHOP_INFO'
  | 'SHOP_TEMPORARILY_CLOSED'
  | 'CUSTOMER_REQUEST'
  | 'SERIOUS_COMPLAINT'
  | 'ADMIN_REVIEW'
  | 'OTHER';

export type CustomLockFeatureKey =
  | 'NEW_ORDERS'
  | 'CREDIT_ORDERS'
  | 'REPEAT_ORDERS'
  | 'PRODUCT_CATALOGUE'
  | 'ONLINE_PAYMENT'
  | 'PROFILE_EDIT';

export interface ShopkeeperRestrictionRecord {
  id: string;
  restrictionNumber: string;
  retailerId: string;
  shopName: string;
  village: string;
  salesmanId?: string;
  salesmanName?: string;
  restrictionType: GranularRestrictionType;
  reasonCategory: RestrictionReasonCategory;
  reasonDetails: string;
  outstandingAmount: number;
  relatedRefNumber?: string;
  startDateTime: string;
  expiryDateTime?: string;
  isIndefinite: boolean;
  unlockCondition: string;
  autoUnlockEnabled: boolean;
  autoUnlockMaxDue: number;
  allowPrepaidOrders: boolean;
  customFeatures: CustomLockFeatureKey[];
  internalNotes?: string;
  notificationMessage: string;
  notificationDeliveryStatus: 'DELIVERED_IN_APP' | 'ACKNOWLEDGED' | 'PENDING';
  popupAcknowledgedAt?: string;
  adminOnlyUnlock: boolean;
  status: 'ACTIVE' | 'EXPIRED' | 'UNLOCKED' | 'AUTO_UNLOCKED';
  appliedById: string;
  appliedByName: string;
  appliedByRole: UserRole;
  appliedAt: string;
  unlockedById?: string;
  unlockedByName?: string;
  unlockedByRole?: UserRole;
  unlockedAt?: string;
  unlockReason?: string;
  history: Array<{
    action: string;
    actorName: string;
    actorRole: string;
    remarks?: string;
    timestamp: string;
  }>;
}

export interface BillerActivityRestrictionContext {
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

const VALID_RESTRICTION_TYPES: GranularRestrictionType[] = [
  'PAYMENT_DUE_CREDIT_LOCK',
  'FULL_NEW_ORDER_LOCK',
  'TEMP_ACCOUNT_LOGIN_LOCK',
  'KYC_PENDING_LOCK',
  'CREDIT_LIMIT_LOCK',
  'CHEQUE_BOUNCE_DISPUTE_LOCK',
  'ADMIN_REVIEW_COMPLAINT_LOCK',
  'TEMP_CLOSED_SHOP',
  'CUSTOM_FEATURE_LOCK',
];

const VALID_REASON_CATEGORIES: RestrictionReasonCategory[] = [
  'PAYMENT_OVERDUE',
  'CREDIT_LIMIT_EXCEEDED',
  'CHEQUE_BOUNCE',
  'PAYMENT_VERIFICATION_PENDING',
  'KYC_INCOMPLETE',
  'INCORRECT_SHOP_INFO',
  'SHOP_TEMPORARILY_CLOSED',
  'CUSTOMER_REQUEST',
  'SERIOUS_COMPLAINT',
  'ADMIN_REVIEW',
  'OTHER',
];

function sanitizeLogText(text?: string): string {
  if (!text) return '';
  return String(text)
    .replace(/\b(otp|password|pass|pin|secret|token)\s*[:=]\s*[^\s,;]+/gi, '$1: [REDACTED]')
    .replace(/\b\d{4,6}\s*(is your|otp)\b/gi, '[REDACTED] $1');
}

function mapRestrictionRow(r: Record<string, unknown>): ShopkeeperRestrictionRecord {
  let customFeatures: CustomLockFeatureKey[] = [];
  let history: ShopkeeperRestrictionRecord['history'] = [];
  try {
    customFeatures = JSON.parse(String(r.custom_features_json || '[]'));
  } catch {
    customFeatures = [];
  }
  try {
    history = JSON.parse(String(r.history_json || '[]'));
  } catch {
    history = [];
  }
  return {
    id: String(r.id),
    restrictionNumber: String(r.restriction_number),
    retailerId: String(r.retailer_id),
    shopName: String(r.shop_name),
    village: String(r.village || ''),
    salesmanId: r.salesman_id ? String(r.salesman_id) : undefined,
    salesmanName: r.salesman_name ? String(r.salesman_name) : undefined,
    restrictionType: String(r.restriction_type) as GranularRestrictionType,
    reasonCategory: String(r.reason_category) as RestrictionReasonCategory,
    reasonDetails: String(r.reason_details || ''),
    outstandingAmount: Number(r.outstanding_amount || 0),
    relatedRefNumber: r.related_ref_number ? String(r.related_ref_number) : undefined,
    startDateTime: String(r.start_datetime),
    expiryDateTime: r.expiry_datetime ? String(r.expiry_datetime) : undefined,
    isIndefinite: Boolean(r.is_indefinite),
    unlockCondition: String(r.unlock_condition || ''),
    autoUnlockEnabled: Boolean(r.auto_unlock_enabled),
    autoUnlockMaxDue: Number(r.auto_unlock_max_due || 0),
    allowPrepaidOrders: Boolean(r.allow_prepaid_orders),
    customFeatures,
    internalNotes: r.internal_notes ? String(r.internal_notes) : undefined,
    notificationMessage: String(r.notification_message || ''),
    notificationDeliveryStatus: String(r.notification_delivery_status || 'DELIVERED_IN_APP') as ShopkeeperRestrictionRecord['notificationDeliveryStatus'],
    popupAcknowledgedAt: r.popup_acknowledged_at ? String(r.popup_acknowledged_at) : undefined,
    adminOnlyUnlock: Boolean(r.admin_only_unlock),
    status: String(r.status || 'ACTIVE') as ShopkeeperRestrictionRecord['status'],
    appliedById: String(r.applied_by_id),
    appliedByName: String(r.applied_by_name),
    appliedByRole: String(r.applied_by_role) as UserRole,
    appliedAt: String(r.applied_at),
    unlockedById: r.unlocked_by_id ? String(r.unlocked_by_id) : undefined,
    unlockedByName: r.unlocked_by_name ? String(r.unlocked_by_name) : undefined,
    unlockedByRole: r.unlocked_by_role ? (String(r.unlocked_by_role) as UserRole) : undefined,
    unlockedAt: r.unlocked_at ? String(r.unlocked_at) : undefined,
    unlockReason: r.unlock_reason ? String(r.unlock_reason) : undefined,
    history,
  };
}

export function expireElapsedRestrictions(): void {
  const nowIso = new Date().toISOString();
  const rows = db
    .prepare(
      `SELECT id, history_json FROM shopkeeper_restrictions
       WHERE status = 'ACTIVE' AND is_indefinite = 0 AND expiry_datetime IS NOT NULL AND expiry_datetime <= ?`
    )
    .all(nowIso) as Array<{ id: string; history_json: string }>;
  for (const row of rows) {
    let history: ShopkeeperRestrictionRecord['history'] = [];
    try {
      history = JSON.parse(row.history_json || '[]');
    } catch {
      history = [];
    }
    history.push({
      action: 'EXPIRED_FOR_REVIEW',
      actorName: 'System Policy Engine',
      actorRole: 'ADMIN',
      remarks: 'Configured restriction end date reached',
      timestamp: nowIso,
    });
    db.prepare(
      `UPDATE shopkeeper_restrictions SET status = 'EXPIRED', unlocked_at = ?, unlock_reason = 'Restriction end date reached', history_json = ? WHERE id = ?`
    ).run(nowIso, JSON.stringify(history), row.id);
  }
}

export function getActiveRestrictionsForRetailer(retailerId: string): ShopkeeperRestrictionRecord[] {
  expireElapsedRestrictions();
  const nowIso = new Date().toISOString();
  const rows = db
    .prepare(
      `SELECT * FROM shopkeeper_restrictions
       WHERE retailer_id = ? AND status = 'ACTIVE' AND start_datetime <= ?
       ORDER BY applied_at DESC`
    )
    .all(retailerId, nowIso) as Array<Record<string, unknown>>;
  return rows.map(mapRestrictionRow);
}

export function checkLoginRestrictionForRetailer(retailerId: string): {
  blocked: boolean;
  message?: string;
  restriction?: ShopkeeperRestrictionRecord;
} {
  const active = getActiveRestrictionsForRetailer(retailerId);
  const loginLock = active.find((r) => r.restrictionType === 'TEMP_ACCOUNT_LOGIN_LOCK');
  if (!loginLock) return { blocked: false };
  return {
    blocked: true,
    restriction: loginLock,
    message:
      loginLock.notificationMessage ||
      `Your account login is temporarily restricted (${loginLock.reasonDetails}). Contact Monika Industries office for assistance.`,
  };
}

export function checkOrderRestrictionForRetailer(
  retailerId: string,
  options: { paymentMode?: string; isRepeatOrder?: boolean }
): {
  blocked: boolean;
  error?: string;
  restriction?: ShopkeeperRestrictionRecord;
} {
  const active = getActiveRestrictionsForRetailer(retailerId);
  if (active.length === 0) return { blocked: false };
  const pm = String(options.paymentMode || '').toUpperCase();
  const isPrepaid =
    pm === 'PREPAID' ||
    pm === 'CASH' ||
    pm === 'UPI' ||
    pm === 'UPI_PREPAID' ||
    pm === 'ONLINE' ||
    pm === 'BANK_TRANSFER' ||
    pm.includes('PREPAID');

  for (const r of active) {
    if (r.restrictionType === 'TEMP_ACCOUNT_LOGIN_LOCK') {
      return { blocked: true, error: r.notificationMessage || `Account temporarily locked: ${r.reasonDetails}`, restriction: r };
    }
    if (r.restrictionType === 'FULL_NEW_ORDER_LOCK' || r.restrictionType === 'TEMP_CLOSED_SHOP') {
      return {
        blocked: true,
        error: `${r.restrictionType === 'TEMP_CLOSED_SHOP' ? 'Shop temporarily closed' : 'Full New Order Lock active'}: ${r.reasonDetails}. Unlock condition: ${r.unlockCondition}`,
        restriction: r,
      };
    }
    if (r.restrictionType === 'KYC_PENDING_LOCK') {
      return {
        blocked: true,
        error: `KYC Pending Lock active: ${r.reasonDetails}. Complete KYC upload to place new orders. Payments and old bills remain accessible.`,
        restriction: r,
      };
    }
    if (
      r.restrictionType === 'PAYMENT_DUE_CREDIT_LOCK' ||
      r.restrictionType === 'CREDIT_LIMIT_LOCK' ||
      r.restrictionType === 'CHEQUE_BOUNCE_DISPUTE_LOCK'
    ) {
      if (isPrepaid && r.allowPrepaidOrders) {
        continue; // Prepaid orders explicitly allowed by company policy!
      }
      return {
        blocked: true,
        error:
          r.notificationMessage ||
          `Credit ordering restricted (${r.restrictionType.replace(/_/g, ' ')}): ${r.reasonDetails}. ${
            r.allowPrepaidOrders ? 'Prepaid orders are allowed, and you can still log in and make payments.' : 'You can still log in, view invoices, and make payments.'
          }`,
        restriction: r,
      };
    }
    if (r.restrictionType === 'ADMIN_REVIEW_COMPLAINT_LOCK') {
      if (r.customFeatures.length === 0 || r.customFeatures.includes('NEW_ORDERS') || (!isPrepaid && r.customFeatures.includes('CREDIT_ORDERS'))) {
        return {
          blocked: true,
          error: `Admin Review Lock active: ${r.reasonDetails}. Contact Monika Industries office.`,
          restriction: r,
        };
      }
    }
    if (r.restrictionType === 'CUSTOM_FEATURE_LOCK') {
      if (r.customFeatures.includes('NEW_ORDERS')) {
        return { blocked: true, error: `New orders restricted by Admin: ${r.reasonDetails}`, restriction: r };
      }
      if (!isPrepaid && r.customFeatures.includes('CREDIT_ORDERS')) {
        return {
          blocked: true,
          error: `Credit orders restricted by Admin: ${r.reasonDetails}. Prepaid orders and payments remain enabled.`,
          restriction: r,
        };
      }
      if (options.isRepeatOrder && r.customFeatures.includes('REPEAT_ORDERS')) {
        return { blocked: true, error: `Repeat orders restricted by Admin: ${r.reasonDetails}`, restriction: r };
      }
    }
  }
  return { blocked: false };
}

export function evaluateShopkeeperAutoUnlock(
  state: DbState,
  retailerId: string,
  actor: { id?: string; name: string; role: UserRole },
  payment: PaymentCollection,
  pushAudit: BillerActivityRestrictionContext['pushAudit'],
  pushNotif: BillerActivityRestrictionContext['pushNotif']
): { autoUnlockedIds: string[]; eligibleForReviewIds: string[] } {
  const autoUnlockedIds: string[] = [];
  const eligibleForReviewIds: string[] = [];

  // CRITICAL: Only VERIFIED payments (and CLEARED if cheque) may trigger unlock eligibility!
  if (payment.status !== 'VERIFIED' && payment.verificationStatus !== 'VERIFIED') {
    return { autoUnlockedIds, eligibleForReviewIds };
  }
  if (String(payment.mode || '').toUpperCase() === 'CHEQUE' && String(payment.chequeStatus || '').toUpperCase() !== 'CLEARED') {
    return { autoUnlockedIds, eligibleForReviewIds };
  }

  const active = getActiveRestrictionsForRetailer(retailerId);
  if (active.length === 0) return { autoUnlockedIds, eligibleForReviewIds };

  const currentDue = Number(calculateShopkeeperOutstanding(state, retailerId).currentOutstanding || 0);
  const retailer = state.retailers.find((r) => r.id === retailerId);
  const nowIso = new Date().toISOString();

  for (const r of active) {
    if (!['PAYMENT_DUE_CREDIT_LOCK', 'CREDIT_LIMIT_LOCK', 'FULL_NEW_ORDER_LOCK'].includes(r.restrictionType)) {
      continue;
    }
    const maxDueAllowed =
      r.restrictionType === 'CREDIT_LIMIT_LOCK'
        ? Math.max(r.autoUnlockMaxDue, Number(retailer?.creditLimit || 0))
        : r.autoUnlockMaxDue;

    const conditionMet = currentDue <= maxDueAllowed;
    if (!conditionMet) continue;

    if (r.autoUnlockEnabled && !r.adminOnlyUnlock) {
      const nextHistory = [
        ...r.history,
        {
          action: 'AUTO_UNLOCKED_ON_VERIFIED_PAYMENT',
          actorName: actor.name,
          actorRole: actor.role,
          remarks: `Verified payment ${payment.receiptNumber} (₹${payment.amount}) reduced outstanding to ₹${currentDue} <= threshold ₹${maxDueAllowed}`,
          timestamp: nowIso,
        },
      ];
      db.prepare(
        `UPDATE shopkeeper_restrictions
         SET status = 'AUTO_UNLOCKED', unlocked_by_id = ?, unlocked_by_name = ?, unlocked_by_role = ?,
             unlocked_at = ?, unlock_reason = ?, history_json = ?
         WHERE id = ?`
      ).run(
        actor.id || 'system',
        actor.name,
        actor.role,
        nowIso,
        `Auto-unlocked after verified payment ${payment.receiptNumber} (₹${payment.amount})`,
        JSON.stringify(nextHistory),
        r.id
      );

      // Sync legacy retailer flags if no remaining active order locks
      const remaining = getActiveRestrictionsForRetailer(retailerId);
      if (retailer && remaining.length === 0) {
        retailer.orderLocked = false;
        retailer.orderLockReason = undefined;
        retailer.temporaryCreditHold = false;
        retailer.temporaryCreditHoldReason = undefined;
        if (['PAYMENT_HOLD', 'CREDIT_HOLD', 'ORDER_HOLD'].includes(String(retailer.holdMode || ''))) {
          retailer.holdMode = 'ACTIVE';
        }
      }

      const shopUser = state.users.find((u) => u.role === 'RETAILER' && u.retailerId === retailerId);
      pushNotif(state, {
        title: `Restriction Removed: ${r.restrictionNumber}`,
        message: `Your ${r.restrictionType.replace(/_/g, ' ')} has been automatically removed following verified payment ${payment.receiptNumber} (₹${payment.amount.toLocaleString('en-IN')}).`,
        hindiMessage: `भुगतान सत्यापन (${payment.receiptNumber}) के बाद आपका खाता प्रतिबंध (${r.restrictionNumber}) स्वतः हटा दिया गया है।`,
        type: 'PAYMENT',
        targetRole: 'RETAILER',
        targetUserId: shopUser?.id,
        relatedId: r.id,
      });
      pushAudit(
        state,
        actor,
        'RETAILER_LOCK',
        `Auto-Unlocked ${r.shopName} (${r.restrictionNumber})`,
        `Verified payment ${payment.receiptNumber} (₹${payment.amount}) cleared due condition (Current due ₹${currentDue})`,
        { relatedId: retailerId, amount: payment.amount }
      );
      autoUnlockedIds.push(r.id);
    } else {
      eligibleForReviewIds.push(r.id);
      pushNotif(state, {
        title: `Unlock Condition Met: ${r.shopName}`,
        message: `Verified payment ${payment.receiptNumber} reduced due to ₹${currentDue}. Restriction ${r.restrictionNumber} is ready for authorized review/unlock.`,
        hindiMessage: `${r.shopName} की अनलॉक शर्त पूरी हो गई है (${r.restrictionNumber}) — कृपया समीक्षा करें।`,
        type: 'PAYMENT',
        targetRole: r.adminOnlyUnlock ? 'ADMIN' : 'BILLER',
        relatedId: r.id,
      });
    }
  }

  return { autoUnlockedIds, eligibleForReviewIds };
}

function buildDefaultRestrictionNotice(params: {
  restrictionType: GranularRestrictionType;
  reasonDetails: string;
  outstandingAmount: number;
  relatedRefNumber?: string;
  unlockCondition: string;
  allowPrepaidOrders: boolean;
  expiryDateTime?: string;
  contactPhone: string;
}): string {
  const amtStr = params.outstandingAmount > 0 ? `₹${params.outstandingAmount.toLocaleString('en-IN')}` : '';
  const refStr = params.relatedRefNumber ? ` (Ref: ${params.relatedRefNumber})` : '';
  const contactStr = `Contact Monika Industries (${params.contactPhone}) for assistance.`;

  switch (params.restrictionType) {
    case 'PAYMENT_DUE_CREDIT_LOCK':
      return `Your credit ordering facility has been temporarily restricted due to pending outstanding${amtStr ? ` of ${amtStr}` : ''}${refStr}. You can continue to log in, view invoices and make payments.${params.allowPrepaidOrders ? ' Prepaid orders remain allowed.' : ''} Your credit ordering facility will be reviewed after payment verification. ${contactStr}`;
    case 'CREDIT_LIMIT_LOCK':
      return `Your credit ordering facility is restricted because your credit limit has been reached${amtStr ? ` (Current outstanding: ${amtStr})` : ''}. You can still log in, view invoices and pay online.${params.allowPrepaidOrders ? ' Prepaid orders are permitted.' : ''} ${contactStr}`;
    case 'FULL_NEW_ORDER_LOCK':
      return `New order placement has been temporarily paused (${params.reasonDetails}${refStr}). You can still log in, view old invoices, make payments and contact support. Unlock condition: ${params.unlockCondition}. ${contactStr}`;
    case 'TEMP_ACCOUNT_LOGIN_LOCK':
      return `Your account login has been temporarily restricted (${params.reasonDetails}). Your account and historical data remain safe. Unlock condition: ${params.unlockCondition}. ${contactStr}`;
    case 'KYC_PENDING_LOCK':
      return `New orders are temporarily restricted until your required KYC documents are completed (${params.reasonDetails}). KYC upload and support access remain available. ${contactStr}`;
    case 'CHEQUE_BOUNCE_DISPUTE_LOCK':
      return `Your credit facility is restricted due to a cheque bounce / payment dispute${refStr} (${params.reasonDetails}). You can still view bills and submit payment proof. ${contactStr}`;
    case 'TEMP_CLOSED_SHOP':
      return `New orders are paused while your shop is marked temporarily closed${params.expiryDateTime ? ` until ${params.expiryDateTime.slice(0, 10)}` : ''}. ${contactStr}`;
    case 'ADMIN_REVIEW_COMPLAINT_LOCK':
      return `Selected ordering features are temporarily restricted pending Admin review (${params.reasonDetails}${refStr}). You can still view invoices and make payments. ${contactStr}`;
    case 'CUSTOM_FEATURE_LOCK':
      return `Selected portal features have been restricted by Monika Industries (${params.reasonDetails}). Unlock condition: ${params.unlockCondition}. ${contactStr}`;
  }
}

export function buildOrder17StageTimeline(state: DbState, order: Order) {
  const packingLogs = state.packingActivityLogs
    .filter((l) => l.orderId === order.id)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const deliveryHistory = state.deliveryStatusHistory
    .filter((h) => h.orderId === order.id)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const orderPayments = state.payments
    .filter((p) => p.orderId === order.id || p.invoiceNumber === order.busyInvoiceNumber)
    .sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || ''));
  const deliveryProof = state.deliveryProofs.find((dp) => dp.orderId === order.id);

  const findPackLog = (types: string[]) => packingLogs.find((l) => types.includes(String(l.action || '').toUpperCase()));
  const findDelHist = (statuses: string[]) => deliveryHistory.find((h) => statuses.includes(String(h.status || '').toUpperCase()));

  const claimedLog = findPackLog(['CLAIMED', 'PACKING_CLAIMED', 'SELF_PACK_STARTED']);
  const startedLog = findPackLog(['PACKING_STARTED', 'STARTED']);
  const heldLog = findPackLog(['PACKING_HELD', 'ON_HOLD', 'HOLD']);
  const resumedLog = findPackLog(['PACKING_RESUMED', 'RESUMED']);
  const completedLog = findPackLog(['PACKING_COMPLETED', 'COMPLETED', 'SELF_PACK_COMPLETED']);

  const assignedHist = findDelHist(['DELIVERY_SCHEDULED', 'ASSIGNED']);
  const outHist = findDelHist(['OUT_FOR_DELIVERY']);
  const reachedHist = findDelHist(['REACHED_SHOP']);
  const finalDelHist = findDelHist(['DELIVERED', 'PARTIALLY_DELIVERED', 'FAILED_DELIVERY']);

  const verifiedPay = orderPayments.find((p) => p.status === 'VERIFIED');
  const anyPay = orderPayments[0];

  const isPacked = Boolean(order.packingCompletedAt || order.packedAt || ['PACKED', 'PENDING_BILLING', 'BILLED_DISPATCHED', 'DELIVERY_SCHEDULED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'PARTIALLY_DELIVERED', 'FAILED_DELIVERY'].includes(order.status));
  const isBilled = Boolean(order.busyInvoiceNumber);
  const isDelivered = order.status === 'DELIVERED';
  const isPartialOrFailed = order.status === 'PARTIALLY_DELIVERED' || order.status === 'FAILED_DELIVERY';

  type StageItem = {
    stageNo: number;
    key: string;
    title: string;
    status: 'COMPLETED' | 'IN_PROGRESS' | 'PENDING' | 'SKIPPED' | 'ISSUE';
    timestamp?: string;
    responsiblePerson: string;
    previousStatus?: string;
    currentStatus?: string;
    reasonOrNotes?: string;
    proofUrl?: string;
    durationFromPrevMinutes?: number | null;
  };

  const stages: StageItem[] = [
    {
      stageNo: 1,
      key: 'ORDER_CREATED',
      title: '1. Order Created',
      status: 'COMPLETED',
      timestamp: order.createdAt,
      responsiblePerson: order.salesmanName || order.retailerName,
      previousStatus: 'NEW',
      currentStatus: order.orderSourceLabel || order.placedByRole || 'CREATED',
      reasonOrNotes: `${order.items?.length || 0} items · ${order.orderMode || 'MANUAL'}`,
      proofUrl: order.photoPages?.[0]?.imageDataUrl,
    },
    {
      stageNo: 2,
      key: 'AVAILABLE_FOR_PACKING',
      title: '2. Available for Packing',
      status: 'COMPLETED',
      timestamp: order.createdAt,
      responsiblePerson: 'Common Packer Queue',
      previousStatus: 'ORDER_CREATED',
      currentStatus: 'PENDING_PACKING',
      reasonOrNotes: 'Directly queued for warehouse packing (no approval bottleneck)',
    },
    {
      stageNo: 3,
      key: 'PACKER_CLAIMED',
      title: '3. Packer Claimed Order',
      status: order.packerId || order.assignedPackerId || order.selfPackingById || claimedLog ? 'COMPLETED' : 'PENDING',
      timestamp: order.packingClaimedAt || claimedLog?.timestamp || order.packingStartedAt,
      responsiblePerson: order.packerName || order.assignedPackerName || order.selfPackingByName || 'Unclaimed',
      previousStatus: 'PENDING_PACKING',
      currentStatus: order.packerId || order.selfPackingById ? 'LOCKED_TO_PACKER' : 'WAITING_CLAIM',
      reasonOrNotes: order.selfPackingByName ? 'Self-packed by Biller' : order.packerId ? 'Atomic ownership lock active' : 'Waiting for packer claim',
    },
    {
      stageNo: 4,
      key: 'PACKING_STARTED',
      title: '4. Packing Started',
      status: order.packingStartedAt || startedLog || isPacked ? 'COMPLETED' : order.status === 'PACKING_IN_PROGRESS' ? 'IN_PROGRESS' : 'PENDING',
      timestamp: order.packingStartedAt || startedLog?.timestamp,
      responsiblePerson: order.packerName || order.selfPackingByName || '-',
      previousStatus: 'CLAIMED',
      currentStatus: 'PACKING_IN_PROGRESS',
    },
    {
      stageNo: 5,
      key: 'PACKING_HELD',
      title: '5. Packing Paused / Held',
      status:
        order.packingPriority === 'HOLD' || Boolean(order.packingHoldInfo && !order.packingHoldInfo.resumedAt)
          ? 'ISSUE'
          : heldLog || order.packingHoldInfo || order.holdReason
          ? 'COMPLETED'
          : 'SKIPPED',
      timestamp: order.packingHoldInfo?.heldAt || heldLog?.timestamp,
      responsiblePerson: order.packingHoldInfo?.heldByName || order.packerName || '-',
      previousStatus: 'PACKING_IN_PROGRESS',
      currentStatus:
        order.packingPriority === 'HOLD' || Boolean(order.packingHoldInfo && !order.packingHoldInfo.resumedAt)
          ? 'PACKING_ON_HOLD'
          : heldLog || order.packingHoldInfo
          ? 'HELD_PREVIOUSLY'
          : 'NOT_APPLICABLE',
      reasonOrNotes: order.packingHoldInfo?.holdReason || order.holdReason || heldLog?.details,
    },
    {
      stageNo: 6,
      key: 'PACKING_RESUMED',
      title: '6. Packing Resumed',
      status:
        resumedLog || order.packingHoldInfo?.resumedAt
          ? 'COMPLETED'
          : order.packingPriority === 'HOLD' || Boolean(order.packingHoldInfo && !order.packingHoldInfo.resumedAt)
          ? 'PENDING'
          : 'SKIPPED',
      timestamp: order.packingHoldInfo?.resumedAt || resumedLog?.timestamp,
      responsiblePerson: order.packingHoldInfo?.resumedByName || resumedLog?.actorName || order.packerName || '-',
      reasonOrNotes: resumedLog?.details,
    },
    {
      stageNo: 7,
      key: 'PACKING_COMPLETED',
      title: '7. Packing Completed',
      status: isPacked ? 'COMPLETED' : order.status === 'PACKING_CORRECTION_PENDING' ? 'ISSUE' : 'PENDING',
      timestamp: order.packingCompletedAt || order.packedAt || completedLog?.timestamp,
      responsiblePerson: order.packerName || order.selfPackingByName || '-',
      previousStatus: 'PACKING_IN_PROGRESS',
      currentStatus: order.status === 'PACKING_CORRECTION_PENDING' ? 'CORRECTION_REQUIRED' : isPacked ? 'PACKED' : 'PENDING',
      reasonOrNotes:
        order.packingCorrections?.[0]?.reason ||
        order.correctionQueryHistory?.[0]?.message ||
        order.correctionQueryHistory?.[0]?.reason ||
        (isPacked ? `Cartons: ${order.packedBoxesCount || 0}, Katta: ${order.packedKattaCount || 0}, Bags: ${order.packedTheliCount || 0}` : undefined),
      proofUrl: order.selfPackingPhoto,
    },
    {
      stageNo: 8,
      key: 'SENT_TO_BILLER',
      title: '8. Sent to Biller',
      status: isPacked ? 'COMPLETED' : 'PENDING',
      timestamp: order.packingCompletedAt || order.packedAt,
      responsiblePerson: order.billerName || 'Billing Desk',
      currentStatus: isBilled ? 'BILLED' : isPacked ? 'READY_FOR_BILLING' : 'PENDING',
    },
    {
      stageNo: 9,
      key: 'BILLING_STARTED',
      title: '9. Billing Started',
      status: isBilled ? 'COMPLETED' : order.status === 'PENDING_BILLING' ? 'IN_PROGRESS' : 'PENDING',
      timestamp: order.busyInvoiceDate,
      responsiblePerson: order.billerName || 'Billing Desk',
    },
    {
      stageNo: 10,
      key: 'BILL_GENERATED',
      title: '10. Bill Generated (BUSY Ref)',
      status: isBilled ? 'COMPLETED' : 'PENDING',
      timestamp: order.busyInvoiceDate,
      responsiblePerson: order.billerName || '-',
      previousStatus: 'PACKED',
      currentStatus: isBilled ? `INV ${order.busyInvoiceNumber}` : 'PENDING_BILLING',
      reasonOrNotes: isBilled ? `Invoice ₹${Number(order.busyInvoiceAmount || order.totalAmount || 0).toLocaleString('en-IN')} (${order.paymentTerms || 'Credit'})` : undefined,
      proofUrl: order.invoicePdfUrl,
    },
    {
      stageNo: 11,
      key: 'DELIVERY_ASSIGNMENT_PENDING',
      title: '11. Delivery Assignment Pending',
      status: order.deliveryBoyId ? 'COMPLETED' : isBilled ? 'IN_PROGRESS' : 'PENDING',
      timestamp: order.busyInvoiceDate,
      responsiblePerson: order.billerName || 'Dispatch Desk',
    },
    {
      stageNo: 12,
      key: 'DELIVERY_BOY_ASSIGNED',
      title: '12. Delivery Boy Assigned',
      status: order.deliveryBoyId ? 'COMPLETED' : 'PENDING',
      timestamp: assignedHist?.timestamp || order.expectedDeliveryDate,
      responsiblePerson: order.deliveryBoyName || 'Unassigned',
      reasonOrNotes: order.deliveryBoyId ? `Seq #${order.deliverySequence || '-'} · Exp ${order.expectedDeliveryDate || '-'}` : undefined,
    },
    {
      stageNo: 13,
      key: 'OUT_FOR_DELIVERY',
      title: '13. Out for Delivery',
      status: ['OUT_FOR_DELIVERY', 'DELIVERED', 'PARTIALLY_DELIVERED', 'FAILED_DELIVERY'].includes(order.status) || outHist ? 'COMPLETED' : 'PENDING',
      timestamp: outHist?.timestamp,
      responsiblePerson: order.deliveryBoyName || '-',
    },
    {
      stageNo: 14,
      key: 'REACHED_SHOP',
      title: '14. Reached Shop',
      status: reachedHist || isDelivered || isPartialOrFailed ? 'COMPLETED' : 'PENDING',
      timestamp: reachedHist?.timestamp || order.deliveredAt,
      responsiblePerson: order.deliveryBoyName || '-',
    },
    {
      stageNo: 15,
      key: 'DELIVERY_OUTCOME',
      title: '15. Delivered / Partial / Failed',
      status: isDelivered ? 'COMPLETED' : isPartialOrFailed ? 'ISSUE' : 'PENDING',
      timestamp: order.deliveryProofCompletedAt || order.deliveredAt || finalDelHist?.timestamp,
      responsiblePerson: order.deliveryBoyName || '-',
      previousStatus: 'OUT_FOR_DELIVERY',
      currentStatus: order.status,
      reasonOrNotes: isDelivered
        ? `Receiver: ${deliveryProof?.receiverName || order.receiverName || 'Recorded'} · ${order.deliveryOtpVerified ? 'OTP Verified' : 'Signature/Photo'}`
        : order.failedDeliveryReason || order.partialDeliveredReason || undefined,
      proofUrl: deliveryProof?.photoUrl || order.acknowledgementPhoto || deliveryProof?.signatureDataUrl,
    },
    {
      stageNo: 16,
      key: 'PAYMENT_COLLECTION_VERIFICATION',
      title: '16. Payment Collection & Verification',
      status: verifiedPay ? 'COMPLETED' : anyPay ? 'IN_PROGRESS' : 'PENDING',
      timestamp: verifiedPay?.verifiedAt || anyPay?.timestamp,
      responsiblePerson: verifiedPay?.verifiedByName || anyPay?.collectorName || 'Collection Desk',
      currentStatus: verifiedPay ? `VERIFIED (${verifiedPay.receiptNumber})` : anyPay ? anyPay.status : 'AWAITING_PAYMENT',
      reasonOrNotes: anyPay ? `₹${Number(anyPay.amount || 0).toLocaleString('en-IN')} via ${anyPay.mode}` : undefined,
    },
    {
      stageNo: 17,
      key: 'FINAL_COMPLETION',
      title: '17. Final Completion',
      status: isDelivered && (verifiedPay || Number(order.busyInvoiceAmount || order.totalAmount || 0) === 0) ? 'COMPLETED' : isDelivered ? 'IN_PROGRESS' : 'PENDING',
      timestamp: verifiedPay?.verifiedAt || order.deliveredAt,
      responsiblePerson: verifiedPay?.verifiedByName || order.deliveryBoyName || '-',
      currentStatus: isDelivered && verifiedPay ? 'CLOSED_COMPLETE' : isDelivered ? 'DELIVERED_PAYMENT_PENDING' : order.status,
    },
  ];

  // Compute exact stage-to-stage durations
  let prevMs: number | null = null;
  for (const st of stages) {
    if (st.timestamp) {
      const ms = new Date(st.timestamp).getTime();
      if (!Number.isNaN(ms)) {
        if (prevMs !== null && ms >= prevMs) {
          st.durationFromPrevMinutes = Math.round((ms - prevMs) / 60000);
        } else {
          st.durationFromPrevMinutes = 0;
        }
        prevMs = ms;
      }
    }
  }

  // Identify exact stuck stage & owner
  const stuckStage = stages.find((s) => s.status === 'ISSUE' || s.status === 'IN_PROGRESS') || stages.find((s) => s.status === 'PENDING');

  const correctionHistory: Array<{ timestamp: string; actorName: string; reason?: string; remarks?: string }> = [
    ...(order.returnedForPackingHistory || []).map((h) => ({
      timestamp: h.returnedAt,
      actorName: h.returnedByName || 'Biller',
      reason: h.reason,
      remarks: h.previousStatus ? `Returned from ${h.previousStatus}` : undefined,
    })),
    ...(order.packingCorrections || []).map((c) => ({
      timestamp: c.timestamp || order.createdAt,
      actorName: c.requestedBy || 'Biller',
      reason: c.reason,
      remarks: c.itemChangesSummary,
    })),
    ...(order.correctionQueryHistory || []).map((q) => ({
      timestamp: q.raisedAt,
      actorName: q.raisedByName || 'Biller',
      reason: q.reason || q.message,
      remarks: q.reopenedReason || q.message,
    })),
  ].sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));

  const auditEvents = state.auditLogs
    .filter(
      (l) =>
        l.relatedId === order.id ||
        (order.orderNumber &&
          (`${l.targetTitle || ''} ${l.description || ''}`).includes(order.orderNumber))
    )
    .slice(0, 40)
    .map((l) => ({
      id: l.id,
      timestamp: l.timestamp,
      actorName: l.actorName,
      actorRole: l.actorRole,
      actionType: l.actionType,
      targetTitle: sanitizeLogText(l.targetTitle),
      description: sanitizeLogText(l.description),
    }));

  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    invoiceNumber: order.busyInvoiceNumber,
    shopName: order.retailerName,
    village: order.village,
    totalAmount: Number(order.busyInvoiceAmount ?? order.totalAmount ?? 0),
    orderSource: order.orderSource || 'SALESMAN',
    billerName: order.billerName,
    deliveryBoyName: order.deliveryBoyName,
    receiverName: deliveryProof?.receiverName || order.receiverName,
    deliveryOtpVerified: Boolean(order.deliveryOtpVerified),
    currentStatus: order.status,
    stuckAtStage: stuckStage ? stuckStage.title : 'Completed',
    currentResponsiblePerson: stuckStage ? stuckStage.responsiblePerson : order.deliveryBoyName || '-',
    packingOwnership: {
      packerId: order.packerId || order.assignedPackerId || order.selfPackingById,
      packerName: order.packerName || order.assignedPackerName || order.selfPackingByName || 'Unclaimed',
      claimedAt: order.packingClaimedAt || claimedLog?.timestamp,
      isSelfPacked: Boolean(order.selfPackingById),
      isLocked: Boolean(order.packerId || order.selfPackingById),
      correctionRequired: Boolean(order.correctionRequired || order.status === 'PACKING_CORRECTION_PENDING' || (order.returnedForPackingHistory && order.returnedForPackingHistory.length > 0 && !isPacked)),
      correctionRemarks:
        order.returnedForPackingHistory?.[order.returnedForPackingHistory.length - 1]?.reason ||
        order.packingCorrections?.[0]?.reason ||
        order.correctionQueryHistory?.[0]?.message ||
        order.correctionQueryHistory?.[0]?.reason,
    },
    stages,
    packingHistory: packingLogs,
    deliveryHistory,
    correctionHistory,
    auditEvents,
    payments: orderPayments.map((p) => ({
      id: p.id,
      receiptNumber: p.receiptNumber,
      amount: p.amount,
      mode: p.mode,
      status: p.status,
      chequeStatus: p.chequeStatus,
      collectorName: p.collectorName,
      verifiedByName: p.verifiedByName,
      timestamp: p.timestamp,
    })),
  };
}

export function registerBillerActivityAndRestrictionRoutes(
  app: Express,
  ctx: BillerActivityRestrictionContext
): void {
  const { requireAuth, requireRoles, pushAudit, pushNotif, hasBillerWorkPerm } = ctx;

  // --------------------------------------------------------------------------
  // A. BILLER COMMAND CENTRE — COMPLETE ACTIVITY CONTROL
  // --------------------------------------------------------------------------
  app.get('/api/biller/activity-centre', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    const state = loadState();
    const dateFrom = String(req.query.dateFrom || '').trim();
    const dateTo = String(req.query.dateTo || '').trim();
    const role = String(req.query.role || '').trim().toUpperCase();
    const employeeId = String(req.query.employeeId || '').trim();
    const retailerId = String(req.query.retailerId || '').trim();
    const village = String(req.query.village || '').trim().toLowerCase();
    const orderNumber = String(req.query.orderNumber || '').trim().toLowerCase();
    const billNumber = String(req.query.billNumber || '').trim().toLowerCase();
    const receiptNumber = String(req.query.receiptNumber || '').trim().toLowerCase();
    const activityType = String(req.query.activityType || '').trim().toUpperCase();
    const status = String(req.query.status || '').trim().toUpperCase();
    const outcome = String(req.query.outcome || '').trim().toUpperCase();
    const q = String(req.query.q || '').trim().toLowerCase();
    const view = String(req.query.view || 'ALL').trim().toUpperCase();

    type UnifiedActivity = {
      id: string;
      timestamp: string;
      actorId?: string;
      actorName: string;
      actorRole: string;
      activityType: string;
      category: 'ORDER' | 'PACKING' | 'BILLING' | 'DELIVERY' | 'PAYMENT' | 'SHOPKEEPER' | 'STAFF' | 'STOCK' | 'SYSTEM';
      actionPerformed: string;
      previousStatus?: string;
      newStatus?: string;
      outcome: 'COMPLETED' | 'PENDING' | 'FAILED';
      orderId?: string;
      orderNumber?: string;
      billNumber?: string;
      receiptNumber?: string;
      retailerId?: string;
      shopName?: string;
      village?: string;
      reasonOrRemarks: string;
      responsibleEmployee: string;
      proofUrl?: string;
      deviceInfo?: string;
      amount?: number;
    };

    const items: UnifiedActivity[] = [];
    const orderById = new Map(state.orders.map((o) => [o.id, o]));
    const retById = new Map(state.retailers.map((r) => [r.id, r]));

    // 1. Audit Logs (central permanent ledger)
    for (const l of state.auditLogs.slice(0, 600)) {
      const ord = l.relatedId ? orderById.get(l.relatedId) : undefined;
      const ret = ord ? retById.get(ord.retailerId) : l.relatedId ? retById.get(l.relatedId) : undefined;
      const at = String(l.actionType || 'SYSTEM').toUpperCase();
      const category: UnifiedActivity['category'] =
        at.includes('PACK') ? 'PACKING' :
        at.includes('DELIVER') ? 'DELIVERY' :
        at.includes('BILL') || at.includes('INVOICE') ? 'BILLING' :
        at.includes('PAY') || at.includes('CASH') || at.includes('COLLECTION') ? 'PAYMENT' :
        at.includes('STOCK') || at.includes('PRICE') || at.includes('PRODUCT') ? 'STOCK' :
        at.includes('RETAILER') || at.includes('KYC') || at.includes('FOLLOW_UP') ? 'SHOPKEEPER' :
        at.includes('ORDER') ? 'ORDER' : 'STAFF';

      const desc = sanitizeLogText(l.description);
      const isFailed = /REJECT|FAIL|DENIED|LOCK|MISMATCH|DISCREPANCY/i.test(`${at} ${l.targetTitle} ${desc}`);
      const isPending = /PENDING|HOLD|REQUEST|QUEUED/i.test(`${at} ${l.targetTitle} ${desc}`);

      items.push({
        id: `aud-${l.id}`,
        timestamp: l.timestamp,
        actorId: l.actorId,
        actorName: l.actorName,
        actorRole: l.actorRole,
        activityType: at,
        category,
        actionPerformed: sanitizeLogText(l.targetTitle),
        previousStatus: l.oldValue ? sanitizeLogText(String(l.oldValue)) : undefined,
        newStatus: l.newValue ? sanitizeLogText(String(l.newValue)) : l.badge ? String(l.badge) : 'RECORDED',
        outcome: isFailed ? 'FAILED' : isPending ? 'PENDING' : 'COMPLETED',
        orderId: ord?.id,
        orderNumber: ord?.orderNumber,
        billNumber: ord?.busyInvoiceNumber,
        retailerId: ret?.id || ord?.retailerId,
        shopName: ret?.shopName || ord?.retailerName,
        village: ret?.village || ord?.village,
        reasonOrRemarks: desc,
        responsibleEmployee: l.actorName,
        deviceInfo: 'Verified ERP Session',
        amount: l.amount,
      });
    }

    // 2. Packing Activity Logs
    for (const pl of state.packingActivityLogs.slice(0, 200)) {
      const ord = orderById.get(pl.orderId);
      items.push({
        id: `pak-${pl.id}`,
        timestamp: pl.timestamp,
        actorId: pl.actorId,
        actorName: pl.actorName,
        actorRole: pl.actorRole || 'PACKER',
        activityType: `PACKING_${String(pl.action || 'UPDATE').toUpperCase()}`,
        category: 'PACKING',
        actionPerformed: `${pl.action}: ${pl.orderNumber || ord?.orderNumber || pl.orderId}`,
        previousStatus: pl.workflowMode,
        newStatus: pl.action,
        outcome: /HOLD|CORRECTION|CANCEL|AMENDMENT/i.test(String(pl.action)) ? 'PENDING' : 'COMPLETED',
        orderId: pl.orderId,
        orderNumber: pl.orderNumber || ord?.orderNumber,
        billNumber: ord?.busyInvoiceNumber,
        retailerId: ord?.retailerId,
        shopName: ord?.retailerName,
        village: ord?.village,
        reasonOrRemarks: sanitizeLogText(pl.details || ''),
        responsibleEmployee: pl.actorName,
      });
    }

    // 3. Employee Field Activities (Visits / Start Day / End Day)
    for (const ea of state.employeeActivities.slice(0, 200)) {
      const ret = ea.retailerId ? retById.get(ea.retailerId) : undefined;
      items.push({
        id: `emp-${ea.id}`,
        timestamp: ea.timestamp,
        actorId: ea.employeeId,
        actorName: ea.employeeName,
        actorRole: ea.employeeRole,
        activityType: String(ea.activityType || 'FIELD_ACTIVITY').toUpperCase(),
        category: ea.employeeRole === 'DELIVERY_BOY' ? 'DELIVERY' : 'STAFF',
        actionPerformed: `${String(ea.activityType).replace(/_/g, ' ')}${ea.shopName ? ` — ${ea.shopName}` : ''}`,
        newStatus: ea.activityType,
        outcome: /FAIL|CLOSED|NOT_AVAILABLE/i.test(String(ea.activityType)) ? 'FAILED' : 'COMPLETED',
        orderId: ea.orderId,
        orderNumber: ea.orderNumber,
        retailerId: ea.retailerId,
        shopName: ea.shopName || ret?.shopName,
        village: ea.village || ret?.village,
        reasonOrRemarks: sanitizeLogText(ea.remarks || ea.address || ''),
        responsibleEmployee: ea.employeeName,
        deviceInfo: ea.lat ? 'GPS Consented Field Session' : 'Field App Session',
      });
    }

    // 4. Shopkeeper Restrictions (applied / unlocked)
    const restRows = db
      .prepare('SELECT * FROM shopkeeper_restrictions ORDER BY applied_at DESC LIMIT 150')
      .all() as Array<Record<string, unknown>>;
    for (const rr of restRows.map(mapRestrictionRow)) {
      items.push({
        id: `rst-${rr.id}`,
        timestamp: rr.unlockedAt || rr.appliedAt,
        actorId: rr.unlockedById || rr.appliedById,
        actorName: rr.unlockedByName || rr.appliedByName,
        actorRole: rr.unlockedByRole || rr.appliedByRole,
        activityType: rr.status === 'ACTIVE' ? `RESTRICTION_${rr.restrictionType}` : `RESTRICTION_${rr.status}`,
        category: 'SHOPKEEPER',
        actionPerformed: `${rr.restrictionNumber}: ${rr.restrictionType.replace(/_/g, ' ')} (${rr.status})`,
        previousStatus: rr.status === 'ACTIVE' ? 'UNRESTRICTED' : 'ACTIVE',
        newStatus: rr.status,
        outcome: rr.status === 'ACTIVE' ? 'PENDING' : 'COMPLETED',
        retailerId: rr.retailerId,
        shopName: rr.shopName,
        village: rr.village,
        reasonOrRemarks: sanitizeLogText(rr.unlockReason || rr.reasonDetails),
        responsibleEmployee: rr.unlockedByName || rr.appliedByName,
        amount: rr.outstandingAmount,
      });
    }

    // 5. Payments (receipts)
    for (const p of state.payments.slice(0, 200)) {
      const ret = retById.get(p.retailerId);
      const ord = p.orderId ? orderById.get(p.orderId) : undefined;
      items.push({
        id: `pay-${p.id}`,
        timestamp: p.verifiedAt || p.timestamp,
        actorId: p.verifiedById || p.collectorId,
        actorName: p.verifiedByName || p.collectorName || 'Collector',
        actorRole: p.verifiedByName ? 'BILLER' : p.collectedByRole || 'SALESMAN',
        activityType: `PAYMENT_${String(p.status || 'SUBMITTED').toUpperCase()}`,
        category: 'PAYMENT',
        actionPerformed: `Payment ${p.mode} ₹${Number(p.amount || 0).toLocaleString('en-IN')} (${p.receiptNumber})`,
        previousStatus: p.verifiedAt ? 'PENDING_APPROVAL' : 'NEW',
        newStatus: p.mode === 'CHEQUE' && p.chequeStatus && p.chequeStatus !== 'CLEARED' ? `CHEQUE_${p.chequeStatus}` : p.status,
        outcome: p.status === 'VERIFIED' ? 'COMPLETED' : p.status === 'REJECTED' || p.status === 'REVERSED' ? 'FAILED' : 'PENDING',
        orderId: p.orderId,
        orderNumber: ord?.orderNumber,
        billNumber: p.invoiceNumber || ord?.busyInvoiceNumber,
        receiptNumber: p.receiptNumber,
        retailerId: p.retailerId,
        shopName: p.retailerName || ret?.shopName,
        village: ret?.village,
        reasonOrRemarks: sanitizeLogText(p.voidReason || p.notes || p.upiTxnId || p.chequeNumber || ''),
        responsibleEmployee: p.verifiedByName || p.collectorName || 'Billing Desk',
        proofUrl: p.screenshotUrl || p.proofImageUrl,
        amount: p.amount,
      });
    }

    // Filter cleanly
    const filtered = items
      .filter((it) => {
        const d = (it.timestamp || '').slice(0, 10);
        if (dateFrom && d < dateFrom) return false;
        if (dateTo && d > dateTo) return false;
        if (role && role !== 'ALL' && String(it.actorRole || '').toUpperCase() !== role) return false;
        if (employeeId && it.actorId !== employeeId) return false;
        if (retailerId && it.retailerId !== retailerId) return false;
        if (village && !(it.village || '').toLowerCase().includes(village)) return false;
        if (orderNumber && !(it.orderNumber || '').toLowerCase().includes(orderNumber)) return false;
        if (billNumber && !(it.billNumber || '').toLowerCase().includes(billNumber)) return false;
        if (receiptNumber && !(it.receiptNumber || '').toLowerCase().includes(receiptNumber)) return false;
        if (activityType && activityType !== 'ALL' && !it.activityType.includes(activityType)) return false;
        if (status && status !== 'ALL' && !String(it.newStatus || '').toUpperCase().includes(status)) return false;
        if (outcome && outcome !== 'ALL' && it.outcome !== outcome) return false;
        if (view === 'EMPLOYEE' && String(it.actorRole || '').toUpperCase() === 'RETAILER') return false;
        if (view === 'ORDER' && !it.orderNumber && it.category !== 'ORDER' && it.category !== 'PACKING' && it.category !== 'BILLING' && it.category !== 'DELIVERY') return false;
        if (view === 'PAYMENT' && it.category !== 'PAYMENT') return false;
        if (view === 'SHOPKEEPER' && !it.retailerId && !it.shopName) return false;
        if (q) {
          const hay = `${it.actorName} ${it.actorRole} ${it.activityType} ${it.actionPerformed} ${it.orderNumber || ''} ${it.billNumber || ''} ${it.receiptNumber || ''} ${it.shopName || ''} ${it.village || ''} ${it.reasonOrRemarks}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''))
      .slice(0, 400);

    res.json({
      immutable: true,
      totalCount: filtered.length,
      summary: {
        completed: filtered.filter((x) => x.outcome === 'COMPLETED').length,
        pending: filtered.filter((x) => x.outcome === 'PENDING').length,
        failed: filtered.filter((x) => x.outcome === 'FAILED').length,
      },
      activities: filtered,
      activityTypes: Array.from(new Set(items.map((i) => i.activityType))).sort().slice(0, 60),
    });
  });

  // --------------------------------------------------------------------------
  // B. STEP-BY-STEP 17-STAGE ORDER TRACKING TIMELINE
  // --------------------------------------------------------------------------
  app.get('/api/biller/orders/:id/timeline', requireAuth, requireRoles('ADMIN', 'BILLER', 'PACKER', 'SALESMAN', 'DELIVERY_BOY', 'RETAILER'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const state = loadState();
    const order = state.orders.find((o) => o.id === req.params.id || o.orderNumber === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (actor.role === 'RETAILER' && order.retailerId !== actor.retailerId) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    res.json(buildOrder17StageTimeline(state, order));
  });

  // --------------------------------------------------------------------------
  // C. GLOBAL QUICK SEARCH (Shop, Order, Bill, Receipt, Employee, Phone)
  // --------------------------------------------------------------------------
  app.get('/api/biller/global-search', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    if (q.length < 2) {
      res.json({ shops: [], orders: [], payments: [], employees: [] });
      return;
    }
    const state = loadState();
    const shops = state.retailers
      .filter((r) => `${r.shopName} ${r.ownerName} ${r.phone} ${r.village} ${r.retailerCode || ''}`.toLowerCase().includes(q))
      .slice(0, 8)
      .map((r) => ({ id: r.id, shopName: r.shopName, ownerName: r.ownerName, phone: r.phone, village: r.village, currentDue: r.currentDue || 0 }));
    const orders = state.orders
      .filter((o) => `${o.orderNumber} ${o.busyInvoiceNumber || ''} ${o.retailerName} ${o.retailerPhone || ''} ${o.village}`.toLowerCase().includes(q))
      .slice(0, 8)
      .map((o) => ({ id: o.id, orderNumber: o.orderNumber, invoiceNumber: o.busyInvoiceNumber, shopName: o.retailerName, retailerName: o.retailerName, status: o.status, amount: o.busyInvoiceAmount ?? o.totalAmount }));
    const payments = state.payments
      .filter((p) => `${p.receiptNumber} ${p.retailerName} ${p.upiTxnId || ''} ${p.chequeNumber || ''} ${p.invoiceNumber || ''}`.toLowerCase().includes(q))
      .slice(0, 8)
      .map((p) => ({ id: p.id, receiptNumber: p.receiptNumber, shopName: p.retailerName, retailerName: p.retailerName, mode: p.mode, amount: p.amount, status: p.status }));
    const employees = state.users
      .filter((u) => u.role !== 'RETAILER' && `${u.name} ${u.employeeId || ''} ${u.phone || ''} ${u.role}`.toLowerCase().includes(q))
      .slice(0, 8)
      .map((u) => ({ id: u.id, name: u.name, employeeId: u.employeeId, role: u.role, phone: u.phone }));

    res.json({ shops, retailers: shops, orders, payments, employees });
  });

  // --------------------------------------------------------------------------
  // D. SHOPKEEPER GRANULAR LOCK & RESTRICTION SYSTEM (9 TYPES + DASHBOARD)
  // --------------------------------------------------------------------------
  app.get('/api/biller/restrictions', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    expireElapsedRestrictions();
    const state = loadState();
    const rows = db
      .prepare('SELECT * FROM shopkeeper_restrictions ORDER BY applied_at DESC LIMIT 400')
      .all() as Array<Record<string, unknown>>;
    const all = rows.map(mapRestrictionRow);

    const village = String(req.query.village || '').trim().toLowerCase();
    const salesmanId = String(req.query.salesmanId || '').trim();
    const restrictionType = String(req.query.restrictionType || req.query.type || '').trim().toUpperCase();
    const status = String(req.query.status || '').trim().toUpperCase();
    const retailerId = String(req.query.retailerId || '').trim();
    const dateFrom = String(req.query.dateFrom || '').trim();
    const dateTo = String(req.query.dateTo || '').trim();
    const q = String(req.query.q || '').trim().toLowerCase();

    const filtered = all.filter((r) => {
      if (retailerId && r.retailerId !== retailerId) return false;
      if (village && !r.village.toLowerCase().includes(village)) return false;
      if (salesmanId && r.salesmanId !== salesmanId) return false;
      if (restrictionType && restrictionType !== 'ALL' && r.restrictionType !== restrictionType) return false;
      if (status && status !== 'ALL' && r.status !== status) return false;
      const d = r.appliedAt.slice(0, 10);
      if (dateFrom && d < dateFrom) return false;
      if (dateTo && d > dateTo) return false;
      if (q) {
        const hay = `${r.shopName} ${r.village} ${r.restrictionNumber} ${r.restrictionType} ${r.reasonDetails} ${r.appliedByName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const nowMs = Date.now();
    const sevenDaysMs = 7 * 86400000;
    const active = all.filter((r) => r.status === 'ACTIVE');

    res.json({
      summary: {
        activeTotal: active.length,
        paymentDueLocks: active.filter((r) => r.restrictionType === 'PAYMENT_DUE_CREDIT_LOCK').length,
        creditLimitLocks: active.filter((r) => r.restrictionType === 'CREDIT_LIMIT_LOCK').length,
        kycLocks: active.filter((r) => r.restrictionType === 'KYC_PENDING_LOCK').length,
        tempLoginLocks: active.filter((r) => r.restrictionType === 'TEMP_ACCOUNT_LOGIN_LOCK').length,
        adminReviewLocks: active.filter((r) => r.restrictionType === 'ADMIN_REVIEW_COMPLAINT_LOCK' || r.adminOnlyUnlock).length,
        expiringSoon: active.filter((r) => !r.isIndefinite && r.expiryDateTime && new Date(r.expiryDateTime).getTime() - nowMs <= sevenDaysMs).length,
        recentlyUnlocked: all.filter((r) => (r.status === 'UNLOCKED' || r.status === 'AUTO_UNLOCKED') && r.unlockedAt && nowMs - new Date(r.unlockedAt).getTime() <= sevenDaysMs).length,
      },
      restrictions: filtered,
      companySupportPhone: state.contactSettings?.companyPhone || state.contactSettings?.defaultSupportNumber || state.companySettings?.billerPhone || state.companySettings?.adminPhone || 'Office Desk',
    });
  });

  app.post('/api/biller/restrictions', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const state = loadState();
    const perms = state.companySettings.rolePermissions;
    const b = req.body || {};

    const retailer = state.retailers.find((r) => r.id === String(b.retailerId || ''));
    if (!retailer) {
      res.status(404).json({ error: 'Shopkeeper not found.' });
      return;
    }

    const restrictionType = String(b.restrictionType || '').toUpperCase() as GranularRestrictionType;
    if (!VALID_RESTRICTION_TYPES.includes(restrictionType)) {
      res.status(400).json({ error: 'Valid restrictionType is required.' });
      return;
    }

    // Strict backend permission enforcement
    if (actor.role === 'BILLER') {
      if (restrictionType === 'CUSTOM_FEATURE_LOCK') {
        res.status(403).json({ error: 'Custom Feature Lock can only be configured by an authorized Admin.' });
        return;
      }
      if (restrictionType === 'TEMP_ACCOUNT_LOGIN_LOCK' && !perms?.billerCanFullLockAccounts) {
        res.status(403).json({ error: 'Temporary Account Login Lock requires Admin permission.' });
        return;
      }
      if (perms?.billerCanTempLockOrders === false && !hasBillerWorkPerm(actor, 'manageCreditLimits').allowed) {
        res.status(403).json({ error: 'Biller does not have permission to apply shopkeeper restrictions.' });
        return;
      }
    }

    const reasonCategory = (VALID_REASON_CATEGORIES.includes(String(b.reasonCategory || '').toUpperCase() as RestrictionReasonCategory)
      ? String(b.reasonCategory).toUpperCase()
      : 'OTHER') as RestrictionReasonCategory;
    const reasonDetails = String(b.reasonDetails || '').trim();
    if (!reasonDetails) {
      res.status(400).json({ error: 'Detailed reason / remarks are mandatory before applying a restriction.' });
      return;
    }
    const unlockCondition = String(b.unlockCondition || '').trim() || 'Clear pending condition and request office review';
    const nowIso = new Date().toISOString();
    const startDateTime = b.startDateTime ? new Date(String(b.startDateTime)).toISOString() : nowIso;
    const isIndefinite = b.isIndefinite !== undefined ? Boolean(b.isIndefinite) : !b.expiryDateTime;
    const expiryDateTime = !isIndefinite && b.expiryDateTime ? new Date(String(b.expiryDateTime)).toISOString() : undefined;

    const outstandingAmount = Number(
      b.outstandingAmount !== undefined ? b.outstandingAmount : calculateShopkeeperOutstanding(state, retailer.id).currentOutstanding || retailer.currentDue || 0
    );
    const allowPrepaidOrders =
      b.allowPrepaidOrders !== undefined
        ? Boolean(b.allowPrepaidOrders)
        : restrictionType === 'PAYMENT_DUE_CREDIT_LOCK' || restrictionType === 'CREDIT_LIMIT_LOCK';
    const autoUnlockEnabled =
      b.autoUnlockEnabled !== undefined
        ? Boolean(b.autoUnlockEnabled)
        : restrictionType === 'PAYMENT_DUE_CREDIT_LOCK' || restrictionType === 'CREDIT_LIMIT_LOCK';
    const autoUnlockMaxDue = Math.max(0, Number(b.autoUnlockMaxDue ?? 0));

    // Never allow blocking online payment merely because ordering is blocked
    const rawCustomFeatures: CustomLockFeatureKey[] = Array.isArray(b.customFeatures)
      ? b.customFeatures.map((x: unknown) => String(x).toUpperCase() as CustomLockFeatureKey)
      : [];
    const customFeatures =
      restrictionType === 'CUSTOM_FEATURE_LOCK'
        ? rawCustomFeatures
        : rawCustomFeatures.filter((f) => f !== 'ONLINE_PAYMENT');

    const adminOnlyUnlock =
      restrictionType === 'ADMIN_REVIEW_COMPLAINT_LOCK' ||
      restrictionType === 'CUSTOM_FEATURE_LOCK' ||
      (isAdminRole(actor.role) && Boolean(b.adminOnlyUnlock));

    const contactPhone = state.contactSettings?.companyPhone || state.contactSettings?.defaultSupportNumber || state.companySettings?.billerPhone || state.companySettings?.adminPhone || 'Monika Industries Office';
    const notificationMessage =
      String(b.notificationMessage || '').trim() ||
      buildDefaultRestrictionNotice({
        restrictionType,
        reasonDetails,
        outstandingAmount,
        relatedRefNumber: b.relatedRefNumber ? String(b.relatedRefNumber).trim() : undefined,
        unlockCondition,
        allowPrepaidOrders,
        expiryDateTime,
        contactPhone,
      });

    const restrictionNumber = `RST-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const id = `srst-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const salesman = state.users.find((u) => u.id === retailer.assignedSalesmanId);
    const history = [
      {
        action: 'APPLIED',
        actorName: actor.name,
        actorRole: actor.role,
        remarks: `${restrictionType} (${reasonCategory}): ${reasonDetails}`,
        timestamp: nowIso,
      },
    ];

    db.prepare(
      `INSERT INTO shopkeeper_restrictions (
        id, restriction_number, retailer_id, shop_name, village, salesman_id, salesman_name,
        restriction_type, reason_category, reason_details, outstanding_amount, related_ref_number,
        start_datetime, expiry_datetime, is_indefinite, unlock_condition, auto_unlock_enabled,
        auto_unlock_max_due, allow_prepaid_orders, custom_features_json, internal_notes,
        notification_message, notification_delivery_status, admin_only_unlock, status,
        applied_by_id, applied_by_name, applied_by_role, applied_at, history_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      restrictionNumber,
      retailer.id,
      retailer.shopName,
      retailer.village || '',
      retailer.assignedSalesmanId || null,
      salesman?.name || null,
      restrictionType,
      reasonCategory,
      reasonDetails,
      outstandingAmount,
      b.relatedRefNumber ? String(b.relatedRefNumber).trim() : null,
      startDateTime,
      expiryDateTime || null,
      isIndefinite ? 1 : 0,
      unlockCondition,
      autoUnlockEnabled ? 1 : 0,
      autoUnlockMaxDue,
      allowPrepaidOrders ? 1 : 0,
      JSON.stringify(customFeatures),
      b.internalNotes ? String(b.internalNotes).trim() : null,
      notificationMessage,
      'DELIVERED_IN_APP',
      adminOnlyUnlock ? 1 : 0,
      'ACTIVE',
      actor.id,
      actor.name,
      actor.role,
      nowIso,
      JSON.stringify(history)
    );

    // Sync legacy flags cleanly WITHOUT blocking login unless TEMP_ACCOUNT_LOGIN_LOCK!
    if (restrictionType === 'TEMP_ACCOUNT_LOGIN_LOCK') {
      retailer.fullLoginLocked = true;
      retailer.fullLockReason = notificationMessage;
      retailer.fullLockedBy = actor.name;
      retailer.fullLockedAt = nowIso;
    } else if (restrictionType === 'PAYMENT_DUE_CREDIT_LOCK' || restrictionType === 'CREDIT_LIMIT_LOCK' || restrictionType === 'CHEQUE_BOUNCE_DISPUTE_LOCK') {
      retailer.temporaryCreditHold = true;
      retailer.temporaryCreditHoldReason = reasonDetails;
      retailer.allowCashOnlyOverride = allowPrepaidOrders;
    } else if (restrictionType === 'FULL_NEW_ORDER_LOCK' || restrictionType === 'KYC_PENDING_LOCK' || restrictionType === 'TEMP_CLOSED_SHOP') {
      retailer.orderLocked = true;
      retailer.orderLockReason = reasonDetails;
      retailer.orderUnlockCondition = unlockCondition;
      retailer.orderLockedBy = actor.name;
      retailer.orderLockedAt = nowIso;
    }

    // Send targeted in-app notification to Shopkeeper + persistent dashboard notice
    const shopUser = state.users.find((u) => u.role === 'RETAILER' && u.retailerId === retailer.id);
    pushNotif(state, {
      title: `Account Restriction Notice (${restrictionNumber})`,
      message: notificationMessage,
      hindiMessage: `खाता प्रतिबंध सूचना (${restrictionNumber}): ${reasonDetails}। ${allowPrepaidOrders ? 'प्रीपेड ऑर्डर व भुगतान सुविधा चालू है।' : 'लॉगिन, पुराने बिल व भुगतान सुविधा चालू है।'}`,
      type: 'BILLING',
      targetRole: 'RETAILER',
      targetUserId: shopUser?.id,
      relatedId: id,
    });

    pushAudit(state, actor, 'RETAILER_LOCK', `Applied ${restrictionType}: ${retailer.shopName}`, `${restrictionNumber} · ${reasonDetails}`, {
      relatedId: retailer.id,
      amount: outstandingAmount,
      badge: adminOnlyUnlock ? 'ADMIN_ONLY' : restrictionType,
    });
    saveState(state);

    const createdRow = db.prepare('SELECT * FROM shopkeeper_restrictions WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json({
      restriction: mapRestrictionRow(createdRow),
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  app.post('/api/biller/restrictions/:id/unlock', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const row = db.prepare('SELECT * FROM shopkeeper_restrictions WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Restriction record not found.' });
      return;
    }
    const rec = mapRestrictionRow(row);
    if (rec.status !== 'ACTIVE' && rec.status !== 'EXPIRED') {
      res.status(400).json({ error: 'Restriction is already unlocked.' });
      return;
    }

    // CRITICAL SECURITY CHECK: Biller MUST NOT override an Admin-only restriction!
    if (rec.adminOnlyUnlock && !isAdminRole(actor.role)) {
      res.status(403).json({
        error: 'यह प्रतिबंध Admin-Only Lock है — केवल अधिकृत Admin ही इसे हटा सकते हैं। (Unauthorized Biller cannot remove Admin-only restriction.)',
      });
      return;
    }
    const state = loadState();
    if (actor.role === 'BILLER' && rec.restrictionType === 'TEMP_ACCOUNT_LOGIN_LOCK' && !state.companySettings.rolePermissions?.billerCanFullLockAccounts) {
      res.status(403).json({ error: 'Unlocking a Temporary Account Login Lock requires Admin permission.' });
      return;
    }

    const unlockReason = String(req.body?.unlockReason || '').trim();
    if (!unlockReason) {
      res.status(400).json({ error: 'Unlock reason is mandatory.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const nextHistory = [
      ...rec.history,
      {
        action: 'MANUAL_UNLOCKED',
        actorName: actor.name,
        actorRole: actor.role,
        remarks: unlockReason,
        timestamp: nowIso,
      },
    ];

    db.prepare(
      `UPDATE shopkeeper_restrictions
       SET status = 'UNLOCKED', unlocked_by_id = ?, unlocked_by_name = ?, unlocked_by_role = ?,
           unlocked_at = ?, unlock_reason = ?, history_json = ?
       WHERE id = ?`
    ).run(actor.id, actor.name, actor.role, nowIso, unlockReason, JSON.stringify(nextHistory), rec.id);

    // Sync legacy flags cleanly based on remaining active restrictions
    const retailer = state.retailers.find((r) => r.id === rec.retailerId);
    const remaining = getActiveRestrictionsForRetailer(rec.retailerId);
    if (retailer) {
      if (!remaining.some((x) => x.restrictionType === 'TEMP_ACCOUNT_LOGIN_LOCK')) {
        retailer.fullLoginLocked = false;
        retailer.fullLockReason = undefined;
        if (retailer.status === 'BLOCKED') retailer.status = 'APPROVED';
      }
      if (!remaining.some((x) => ['PAYMENT_DUE_CREDIT_LOCK', 'CREDIT_LIMIT_LOCK', 'CHEQUE_BOUNCE_DISPUTE_LOCK'].includes(x.restrictionType))) {
        retailer.temporaryCreditHold = false;
        retailer.temporaryCreditHoldReason = undefined;
      }
      if (!remaining.some((x) => ['FULL_NEW_ORDER_LOCK', 'KYC_PENDING_LOCK', 'TEMP_CLOSED_SHOP'].includes(x.restrictionType))) {
        retailer.orderLocked = false;
        retailer.orderLockReason = undefined;
        retailer.orderUnlockCondition = undefined;
      }
    }

    const shopUser = state.users.find((u) => u.role === 'RETAILER' && u.retailerId === rec.retailerId);
    pushNotif(state, {
      title: `Restriction Unlocked (${rec.restrictionNumber})`,
      message: `Your ${rec.restrictionType.replace(/_/g, ' ')} has been removed by ${actor.name}. Reason: ${unlockReason}.`,
      hindiMessage: `आपका खाता प्रतिबंध (${rec.restrictionNumber}) हटा दिया गया है। कारण: ${unlockReason}।`,
      type: 'BILLING',
      targetRole: 'RETAILER',
      targetUserId: shopUser?.id,
      relatedId: rec.id,
    });

    pushAudit(state, actor, 'RETAILER_LOCK', `Unlocked ${rec.shopName} (${rec.restrictionNumber})`, unlockReason, {
      relatedId: rec.retailerId,
      badge: 'UNLOCKED',
    });
    saveState(state);

    const updated = db.prepare('SELECT * FROM shopkeeper_restrictions WHERE id = ?').get(rec.id) as Record<string, unknown>;
    res.json({ restriction: mapRestrictionRow(updated), bootstrap: buildBootstrapForUser(state, actor) });
  });

  // Shopkeeper endpoint to view active restrictions (drives Login Popup & Persistent Dashboard Notice!)
  app.get('/api/retailer/my-restrictions', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const targetRetailerId = actor.role === 'RETAILER' ? actor.retailerId : String(req.query.retailerId || '');
    if (!targetRetailerId) {
      res.json({ activeRestrictions: [], history: [] });
      return;
    }
    const activeRestrictions = getActiveRestrictionsForRetailer(targetRetailerId);
    const historyRows = db
      .prepare('SELECT * FROM shopkeeper_restrictions WHERE retailer_id = ? ORDER BY applied_at DESC LIMIT 30')
      .all(targetRetailerId) as Array<Record<string, unknown>>;
    res.json({
      activeRestrictions,
      unacknowledgedPopups: activeRestrictions.filter((r) => !r.popupAcknowledgedAt),
      history: historyRows.map(mapRestrictionRow),
    });
  });

  app.post('/api/retailer/my-restrictions/:id/acknowledge', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const row = db.prepare('SELECT * FROM shopkeeper_restrictions WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Restriction not found.' });
      return;
    }
    if (actor.role === 'RETAILER' && String(row.retailer_id) !== actor.retailerId) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const nowIso = new Date().toISOString();
    db.prepare(
      `UPDATE shopkeeper_restrictions SET popup_acknowledged_at = ?, notification_delivery_status = 'ACKNOWLEDGED' WHERE id = ?`
    ).run(nowIso, req.params.id);
    res.json({ ok: true, acknowledgedAt: nowIso });
  });
}

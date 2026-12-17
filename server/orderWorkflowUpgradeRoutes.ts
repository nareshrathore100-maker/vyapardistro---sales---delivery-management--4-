import type { Express, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import type {
  BillerCorrectionQueryType,
  BillerPackingCorrectionQuery,
  Order,
  OrderItem,
  PackingForwardRecord,
  UserRole,
} from '../src/types/index.ts';
import type { StoredUser } from './seedData.ts';
import { isAdminRole } from './rbac.ts';
import {
  type DbState,
  loadState,
  saveState,
  buildBootstrapForUser,
  generateNextSeriesNumber,
  listNumberingSeriesConfigs,
  listNumberingAuditHistory,
  updateNumberingSeriesConfig,
  formatSeriesNumber,
  getPackingLock,
  listAllPackingLocks,
  transferAtomicPackingLock,
  updatePackingLockStatus,
  releasePackingLock,
  getIdempotentOpResult,
  saveIdempotentOpResult,
  syncPackingSessionRow,
  withDbTransaction,
} from './db.ts';

type AuthedRequest = Request & { authUser?: StoredUser; authToken?: string };

interface OrderWorkflowUpgradeDeps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  requireRoles: (...roles: UserRole[]) => (req: AuthedRequest, res: Response, next: NextFunction) => void;
  pushAudit: (
    state: DbState,
    actor: StoredUser,
    actionType: string,
    title: string,
    details: string,
    extra?: Record<string, unknown>
  ) => void;
  pushNotif: (state: DbState, n: Record<string, unknown>) => void;
  emitRealtimeEvent?: (eventType: string, payload?: Record<string, unknown>) => void;
  ensureOriginalOrderSnapshot: (order: Order) => void;
}

const DELIVERED_OR_FINAL_STATUSES = new Set(['DELIVERED', 'PARTIALLY_DELIVERED', 'CANCELLED']);
const MERGE_INELIGIBLE_STATUSES = new Set([
  'BILLED_DISPATCHED',
  'DELIVERY_SCHEDULED',
  'OUT_FOR_DELIVERY',
  'PARTIALLY_DELIVERED',
  'DELIVERED',
  'FAILED_DELIVERY',
  'CANCELLED',
]);

function isOrderDeliveredOrClosed(order: Order): boolean {
  return DELIVERED_OR_FINAL_STATUSES.has(order.status) || Boolean(order.deliveredAt) || Boolean(order.isMergedChild);
}

function getOrderPackingLockOwner(order: Order): { packerId?: string; packerName?: string; locked: boolean } {
  const dbLock = getPackingLock(order.id);
  if (dbLock && dbLock.lockStatus !== 'COMPLETED') {
    return { packerId: dbLock.packerId, packerName: dbLock.packerName, locked: true };
  }
  if (
    order.status === 'PACKING_IN_PROGRESS' &&
    (order.packerId || order.assignedPackerId)
  ) {
    return {
      packerId: order.packerId || order.assignedPackerId,
      packerName: order.packerName || order.assignedPackerName || 'Packer',
      locked: true,
    };
  }
  return { locked: false };
}

function isAfterConversionCutoff(order: Order, state: DbState): { blocked: boolean; reason?: string } {
  if (order.photoOrderConversionReopened) {
    return { blocked: false };
  }
  const todayIso = new Date().toISOString().slice(0, 10);
  const orderDay = (order.createdAt || '').slice(0, 10);
  // Check if office day closing for that order day is already verified/closed
  const closedDay = (state.dayClosings || []).some(
    (dc) => dc.date === orderDay && (dc.status === 'VERIFIED_BY_ADMIN' || dc.status === 'SUBMITTED')
  );
  if (closedDay) {
    return {
      blocked: true,
      reason: `दिनांक ${orderDay} की डे-क्लोजिंग पूरी हो चुकी है। रूपांतरण के लिए Admin से Reopen अनुमति आवश्यक है।`,
    };
  }
  if (orderDay && orderDay < todayIso) {
    return {
      blocked: true,
      reason: `यह इमेज ऑर्डर पिछले दिन (${orderDay}) का है। डे-क्लोज कटऑफ के बाद रूपांतरण केवल Admin Reopen के बाद संभव है।`,
    };
  }
  const cutOffStr = state.companySettings.orderCutOffTime || '23:59';
  const now = new Date();
  const nowHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  if (cutOffStr && cutOffStr !== '23:59' && nowHHMM > cutOffStr) {
    return {
      blocked: true,
      reason: `आज का डे-क्लोज कटऑफ समय (${cutOffStr}) समाप्त हो चुका है। Admin द्वारा Reopen किए जाने के बाद ही रूपांतरण संभव है।`,
    };
  }
  return { blocked: false };
}

function buildMergePreviewData(orderIds: string[], state: DbState) {
  const uniqueIds = Array.from(new Set(orderIds.map((x) => String(x || '').trim()).filter(Boolean)));
  if (uniqueIds.length < 2) {
    return { ok: false as const, statusCode: 400, error: 'कम से कम 2 योग्य ऑर्डर चुनना अनिवार्य है (Select at least 2 orders to merge).' };
  }

  const selected: Order[] = [];
  for (const id of uniqueIds) {
    const o = state.orders.find((ord) => ord.id === id);
    if (!o) {
      return { ok: false as const, statusCode: 404, error: `Order not found: ${id}` };
    }
    selected.push(o);
  }

  // Validate same Shopkeeper / Retailer
  const firstRetailerId = selected[0].retailerId;
  if (!selected.every((o) => o.retailerId === firstRetailerId)) {
    return {
      ok: false as const,
      statusCode: 400,
      error: 'केवल एक ही दुकानदार (Same Shopkeeper) के ऑर्डर मर्ज किए जा सकते हैं।',
    };
  }

  // Validate eligibility & safety
  for (const o of selected) {
    if (o.isMergedChild || o.mergedIntoOrderId) {
      return {
        ok: false as const,
        statusCode: 409,
        error: `ऑर्डर ${o.orderNumber} पहले से ${o.mergedIntoOrderNumber || 'एक मास्टर ऑर्डर'} में मर्ज हो चुका है (Duplicate merge prevented).`,
      };
    }
    if (MERGE_INELIGIBLE_STATUSES.has(o.status) || Boolean(o.busyInvoiceNumber) || Boolean(o.deliveredAt)) {
      return {
        ok: false as const,
        statusCode: 400,
        error: `ऑर्डर ${o.orderNumber} (${o.status}) पहले से बिल्ड / डिलीवर्ड / रद्द है — इसे मर्ज नहीं किया जा सकता।`,
      };
    }
    const lockInfo = getOrderPackingLockOwner(o);
    if (lockInfo.locked) {
      return {
        ok: false as const,
        statusCode: 409,
        error: `ऑर्डर ${o.orderNumber} की पैकिंग वर्तमान में ${lockInfo.packerName || 'Packer'} द्वारा लॉक/चालू है। मर्ज करने से पहले अधिकृत पैकिंग रिलीज़/री-कन्साइल करें।`,
        packingLockConflictOrderId: o.id,
        lockedByName: lockInfo.packerName,
      };
    }
    if (o.packedAt || o.packingCompletedAt || o.status === 'PACKED' || o.status === 'PENDING_BILLING') {
      return {
        ok: false as const,
        statusCode: 409,
        error: `ऑर्डर ${o.orderNumber} की पैकिंग पूरी हो चुकी है। मर्ज करने से पहले अधिकृत पैकिंग री-ओपन/रिलीज़ आवश्यक है।`,
      };
    }
  }

  // Consolidate items strictly by Product Master ID (productId)
  const consolidatedMap = new Map<
    string,
    {
      productId: string;
      productCode?: string;
      productName: string;
      company?: string;
      unit: string;
      casePack?: number;
      rate: number;
      totalOrderedQty: number;
      consolidatedQty: number;
      duplicateAcrossOrders: boolean;
      sourceBreakdown: Array<{ orderId: string; orderNumber: string; qty: number; originalQty: number }>;
    }
  >();

  for (const o of selected) {
    for (const it of o.items || []) {
      const prod = state.products.find((p) => p.id === it.productId);
      const qty = Math.max(0, Number(it.packedQuantity ?? it.quantity ?? 0));
      const origQty = Math.max(0, Number(it.originalQuantity ?? it.quantity ?? 0));
      const existing = consolidatedMap.get(it.productId);
      if (existing) {
        existing.totalOrderedQty += qty;
        existing.consolidatedQty += qty;
        existing.duplicateAcrossOrders = true;
        existing.sourceBreakdown.push({ orderId: o.id, orderNumber: o.orderNumber, qty, originalQty: origQty });
      } else {
        consolidatedMap.set(it.productId, {
          productId: it.productId,
          productCode: prod?.productCode || prod?.barcode,
          productName: prod?.name || it.productName,
          company: prod?.company || it.company,
          unit: prod?.unit || it.unit || 'Box',
          casePack: prod?.casePack || it.casePack || 1,
          rate: Number(it.rate ?? prod?.ratePerUnit ?? 0),
          totalOrderedQty: qty,
          consolidatedQty: qty,
          duplicateAcrossOrders: false,
          sourceBreakdown: [{ orderId: o.id, orderNumber: o.orderNumber, qty, originalQty: origQty }],
        });
      }
    }
  }

  const consolidatedItems = Array.from(consolidatedMap.values());
  const linkedPayments = state.payments
    .filter((p) => p.orderId && uniqueIds.includes(p.orderId) && p.status !== 'REJECTED')
    .map((p) => ({
      id: p.id,
      receiptNumber: p.receiptNumber,
      orderId: p.orderId,
      amount: p.amount,
      mode: p.mode,
      status: p.status,
      timestamp: p.timestamp,
    }));

  const comparisonOrders = selected.map((o) => ({
    id: o.id,
    orderNumber: o.orderNumber,
    createdAt: o.createdAt,
    orderSource: o.orderSource || o.placedByRole || 'MANUAL',
    orderSourceLabel: o.orderSourceLabel || o.placedByRole || 'Order',
    createdByName: o.placedByRole === 'RETAILER' ? o.retailerName : o.billerName || o.salesmanName,
    status: o.status,
    packingStatus: o.packingLockStatus || (o.packingStartedAt ? 'IN_PROGRESS' : 'NOT_STARTED'),
    totalAmount: o.totalAmount,
    photoPagesCount: (o.photoPages || o.originalPhotoPages || []).length,
    items: (o.items || []).map((it) => ({
      productId: it.productId,
      productName: it.productName,
      orderedQty: it.originalQuantity ?? it.quantity,
      modifiedQty: it.quantity,
      rate: it.rate,
      total: it.total,
    })),
  }));

  return {
    ok: true as const,
    retailerId: firstRetailerId,
    retailerName: selected[0].retailerName,
    village: selected[0].village,
    selectedOrders: selected,
    comparisonOrders,
    consolidatedItems,
    duplicateProductCount: consolidatedItems.filter((c) => c.duplicateAcrossOrders).length,
    linkedPayments,
  };
}

export function registerOrderWorkflowUpgradeRoutes(app: Express, deps: OrderWorkflowUpgradeDeps): void {
  const { requireAuth, requireRoles, pushAudit, pushNotif, emitRealtimeEvent, ensureOriginalOrderSnapshot } = deps;

  // =========================================================================
  // 1. SHOPKEEPER IMAGE ORDER -> MANUAL SALES ORDER CONVERSION (NO AI / NO OCR)
  // =========================================================================
  app.post(
    '/api/orders/:id/convert-photo-to-sales-order',
    requireAuth,
    requireRoles('RETAILER', 'ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const state = loadState();
      const order = state.orders.find((o) => o.id === req.params.id);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (actor.role === 'RETAILER' && order.retailerId !== actor.retailerId) {
        res.status(403).json({ error: 'आप केवल अपनी दुकान के ऑर्डर को ही सेल्स ऑर्डर में बदल सकते हैं।' });
        return;
      }

      // Idempotency protection against repeated clicks
      const opKey = `photo_convert:${order.id}`;
      const cached = getIdempotentOpResult<{ orderId: string; orderNumber: string }>(opKey);
      if (order.convertedFromPhotoOrder || order.convertedToSalesOrderAt || cached) {
        res.status(200).json({
          order,
          alreadyConverted: true,
          message: 'यह इमेज ऑर्डर पहले ही सेल्स ऑर्डर में परिवर्तित हो चुका है (Converted to Sales Order)।',
          bootstrap: buildBootstrapForUser(state, actor),
        });
        return;
      }

      if (isOrderDeliveredOrClosed(order) || Boolean(order.busyInvoiceNumber) || Boolean(order.packingStartedAt)) {
        res.status(409).json({
          error: 'पैकिंग शुरू होने, बिल बनने या डिलीवरी के बाद इमेज ऑर्डर को परिवर्तित नहीं किया जा सकता।',
        });
        return;
      }

      const photoPages = order.photoPages && order.photoPages.length > 0 ? order.photoPages : order.originalPhotoPages || [];
      if (order.orderMode !== 'PHOTO' && photoPages.length === 0) {
        res.status(400).json({ error: 'यह ऑर्डर इमेज ऑर्डर नहीं है।' });
        return;
      }

      if (actor.role === 'RETAILER') {
        const cutoff = isAfterConversionCutoff(order, state);
        if (cutoff.blocked) {
          res.status(403).json({
            error: cutoff.reason,
            cutoffBlocked: true,
          });
          return;
        }
      }

      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      if (rawItems.length === 0) {
        res.status(400).json({ error: 'कम से कम 1 उत्पाद (Product) चुनना अनिवार्य है।' });
        return;
      }

      // Consolidate any duplicate productId entries selected manually
      const qtyByProduct = new Map<string, number>();
      for (const ri of rawItems) {
        const pid = String(ri.productId || '').trim();
        const qty = Math.floor(Number(ri.quantity || 0));
        if (!pid || !Number.isFinite(qty) || qty <= 0) {
          res.status(400).json({ error: 'प्रत्येक चयनित उत्पाद की मात्रा 1 या अधिक होनी चाहिए।' });
          return;
        }
        qtyByProduct.set(pid, (qtyByProduct.get(pid) || 0) + qty);
      }

      const convertedItems: OrderItem[] = [];
      let subtotal = 0;
      for (const [pid, qty] of qtyByProduct.entries()) {
        const prod = state.products.find((p) => p.id === pid);
        if (!prod) {
          res.status(400).json({ error: `Product not found in Product Master: ${pid}` });
          return;
        }
        if ((prod.availability && prod.availability !== 'AVAILABLE') || prod.isActive === false) {
          res.status(400).json({ error: `${prod.name} वर्तमान में उपलब्ध नहीं है।` });
          return;
        }
        const rate = Number(prod.ratePerUnit || 0);
        const total = Number((rate * qty).toFixed(2));
        subtotal += total;
        convertedItems.push({
          productId: prod.id,
          productName: prod.name,
          company: prod.company,
          unit: prod.unit,
          casePack: prod.casePack || 1,
          cartons: prod.casePack && prod.casePack > 1 ? Math.floor(qty / prod.casePack) : qty,
          pieces: prod.casePack && prod.casePack > 1 ? qty % prod.casePack : 0,
          originalQuantity: qty,
          quantity: qty,
          rate,
          total,
        });
      }

      const now = new Date().toISOString();
      ensureOriginalOrderSnapshot(order);
      order.originalPhotoPages = [...photoPages];
      order.photoPages = [...photoPages]; // Preserved and attached to converted order for reference!
      order.items = convertedItems;
      order.subtotal = Number(subtotal.toFixed(2));
      order.totalAmount = Number(subtotal.toFixed(2));
      order.originalTotalAmount = order.totalAmount;
      order.orderMode = 'MANUAL';
      order.convertedFromPhotoOrder = true;
      order.convertedToSalesOrderAt = now;
      order.convertedToSalesOrderById = actor.id;
      order.convertedToSalesOrderByName = actor.name;
      order.itemsEnteredByRole = actor.role;
      order.itemsEnteredByName = actor.name;
      order.itemsEnteredAt = now;
      if (req.body?.remarks) {
        order.orderRemarks = String(req.body.remarks).trim();
      }
      // Enters common Packer Inbox unless awaiting admin credit approval
      if (order.status === 'APPROVED' || order.status === 'PENDING_PACKING') {
        order.status = 'PENDING_PACKING';
      }
      order.statusTimeline = [
        ...(order.statusTimeline || []),
        {
          step: 'CONVERTED_TO_SALES_ORDER',
          label: `Converted Image Order to Item-Wise Sales Order (${convertedItems.length} items) by ${actor.name}`,
          timestamp: now,
          actorName: actor.name,
          note: 'Manual product selection from Product Master (original image preserved)',
        },
      ];

      withDbTransaction(() => {
        saveIdempotentOpResult(opKey, 'PHOTO_CONVERT', { orderId: order.id, orderNumber: order.orderNumber, convertedAt: now });
        saveState(state);
      });

      pushNotif(state, {
        title: `Image Order Converted: ${order.orderNumber}`,
        message: `${order.retailerName} converted handwritten image order into ${convertedItems.length} manual items. Ready in Packer Inbox.`,
        hindiMessage: `${order.retailerName} ने हस्तलिखित इमेज ऑर्डर ${order.orderNumber} को ${convertedItems.length} आइटम्स के सेल्स ऑर्डर में बदल दिया है।`,
        type: 'ORDER',
        targetRole: 'PACKER',
        relatedId: order.id,
      });
      pushNotif(state, {
        title: `Image Order Converted: ${order.orderNumber}`,
        message: `${order.retailerName} converted image order (${convertedItems.length} items). Original image attached.`,
        hindiMessage: `इमेज ऑर्डर ${order.orderNumber} सेल्स ऑर्डर में परिवर्तित हो गया।`,
        type: 'ORDER',
        targetRole: 'BILLER',
        relatedId: order.id,
      });
      pushAudit(
        state,
        actor,
        'PHOTO_ORDER_CONVERTED',
        `Converted Image Order ${order.orderNumber}`,
        `${convertedItems.length} manual items selected; original photo preserved (${photoPages.length} page(s))`,
        { relatedId: order.id, badge: 'CONVERTED' }
      );
      saveState(state);
      emitRealtimeEvent?.('ORDER_CONVERTED', { orderId: order.id, orderNumber: order.orderNumber });
      res.json({ order, converted: true, bootstrap: buildBootstrapForUser(state, actor) });
    }
  );

  // Admin Reopen Photo Conversion after day-close cutoff
  app.post(
    '/api/orders/:id/reopen-photo-conversion',
    requireAuth,
    requireRoles('ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const state = loadState();
      const order = state.orders.find((o) => o.id === req.params.id);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      const reason = String(req.body?.reason || '').trim();
      if (!reason) {
        res.status(400).json({ error: 'Reopen कारण (Reason) दर्ज करना अनिवार्य है।' });
        return;
      }
      const now = new Date().toISOString();
      order.photoOrderConversionReopened = true;
      order.photoOrderConversionReopenedBy = actor.name;
      order.photoOrderConversionReopenedAt = now;
      order.statusTimeline = [
        ...(order.statusTimeline || []),
        {
          step: 'PHOTO_CONVERSION_REOPENED',
          label: `Admin ${actor.name} authorized photo-to-sales-order conversion after cutoff`,
          timestamp: now,
          actorName: actor.name,
          note: reason,
        },
      ];
      pushAudit(state, actor, 'ADMIN_APPROVAL', `Reopened Photo Conversion: ${order.orderNumber}`, reason, {
        relatedId: order.id,
      });
      saveState(state);
      res.json({ order, bootstrap: buildBootstrapForUser(state, actor) });
    }
  );

  // =========================================================================
  // 2. BILLER – MERGE MULTIPLE SALES ORDERS INTO ONE
  // =========================================================================
  app.post(
    '/api/orders/merge-preview',
    requireAuth,
    requireRoles('BILLER', 'ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const state = loadState();
      const orderIds = Array.isArray(req.body?.orderIds) ? req.body.orderIds : [];
      const preview = buildMergePreviewData(orderIds, state);
      if (!preview.ok) {
        res.status(preview.statusCode).json({
          error: preview.error,
          packingLockConflictOrderId: (preview as { packingLockConflictOrderId?: string }).packingLockConflictOrderId,
          lockedByName: (preview as { lockedByName?: string }).lockedByName,
        });
        return;
      }
      res.json({
        retailerId: preview.retailerId,
        retailerName: preview.retailerName,
        village: preview.village,
        comparisonOrders: preview.comparisonOrders,
        consolidatedItems: preview.consolidatedItems,
        duplicateProductCount: preview.duplicateProductCount,
        linkedPayments: preview.linkedPayments,
      });
    }
  );

  app.post(
    '/api/orders/merge',
    requireAuth,
    requireRoles('BILLER', 'ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const state = loadState();
      const rawOrderIds: string[] = Array.isArray(req.body?.orderIds)
        ? req.body.orderIds.map((x: unknown) => String(x || '').trim()).filter(Boolean)
        : [];
      const sortedUniqueIds = Array.from(new Set(rawOrderIds)).sort();
      const clientIdemKey = req.body?.idempotencyKey ? String(req.body.idempotencyKey).trim() : '';
      const deterministicOpKey = `order_merge:${sortedUniqueIds.join(',')}`;
      const explicitOpKey = clientIdemKey ? `order_merge_key:${clientIdemKey}` : null;

      // Idempotency check BEFORE validation so repeated double-clicks return the exact merged master order!
      const cached =
        (explicitOpKey ? getIdempotentOpResult<{ mergedOrderId: string }>(explicitOpKey) : null) ||
        getIdempotentOpResult<{ mergedOrderId: string }>(deterministicOpKey);
      if (cached?.mergedOrderId) {
        const existingMaster = state.orders.find((o) => o.id === cached.mergedOrderId);
        if (existingMaster) {
          res.status(200).json({
            mergedOrder: existingMaster,
            idempotentReplay: true,
            bootstrap: buildBootstrapForUser(state, actor),
          });
          return;
        }
      }

      const preview = buildMergePreviewData(sortedUniqueIds, state);
      if (!preview.ok) {
        res.status(preview.statusCode).json({ error: preview.error });
        return;
      }

      // Allow Biller to review and edit consolidated quantities before confirming
      const overrideItems: Array<{ productId: string; quantity: number }> = Array.isArray(req.body?.consolidatedItems)
        ? req.body.consolidatedItems
        : [];
      const overrideQtyMap = new Map<string, number>();
      for (const oi of overrideItems) {
        const pid = String(oi.productId || '').trim();
        const qty = Math.floor(Number(oi.quantity ?? -1));
        if (pid && Number.isFinite(qty) && qty >= 0) {
          overrideQtyMap.set(pid, qty);
        }
      }

      const finalItems: OrderItem[] = [];
      let subtotal = 0;
      for (const ci of preview.consolidatedItems) {
        const qty = overrideQtyMap.has(ci.productId) ? overrideQtyMap.get(ci.productId)! : ci.consolidatedQty;
        if (qty <= 0) continue;
        const rate = Number(ci.rate || 0);
        const total = Number((rate * qty).toFixed(2));
        subtotal += total;
        finalItems.push({
          productId: ci.productId,
          productName: ci.productName,
          company: ci.company,
          unit: ci.unit,
          casePack: ci.casePack || 1,
          cartons: ci.casePack && ci.casePack > 1 ? Math.floor(qty / ci.casePack) : qty,
          pieces: ci.casePack && ci.casePack > 1 ? qty % ci.casePack : 0,
          originalQuantity: ci.totalOrderedQty,
          quantity: qty,
          rate,
          total,
        });
      }

      // Also support any newly added item from Biller review if present
      for (const oi of overrideItems) {
        const pid = String(oi.productId || '').trim();
        if (!pid || finalItems.some((f) => f.productId === pid)) continue;
        const qty = Math.floor(Number(oi.quantity || 0));
        if (qty <= 0) continue;
        const prod = state.products.find((p) => p.id === pid);
        if (!prod) continue;
        const rate = Number(prod.ratePerUnit || 0);
        const total = Number((rate * qty).toFixed(2));
        subtotal += total;
        finalItems.push({
          productId: prod.id,
          productName: prod.name,
          company: prod.company,
          unit: prod.unit,
          casePack: prod.casePack || 1,
          cartons: prod.casePack && prod.casePack > 1 ? Math.floor(qty / prod.casePack) : qty,
          pieces: prod.casePack && prod.casePack > 1 ? qty % prod.casePack : 0,
          originalQuantity: qty,
          quantity: qty,
          rate,
          total,
        });
      }

      if (finalItems.length === 0) {
        res.status(400).json({ error: 'मर्ज किए गए ऑर्डर में कम से कम 1 उत्पाद (मात्रा > 0) होना अनिवार्य है।' });
        return;
      }

      const now = new Date().toISOString();
      const remarks = String(req.body?.remarks || '').trim();
      const sourceOrders = preview.selectedOrders;
      const allPhotoPages = sourceOrders.flatMap((o) => o.photoPages || o.originalPhotoPages || []);
      const primarySource = sourceOrders[0];

      const mergedOrderNumber = generateNextSeriesNumber('SALES_ORDER');
      const mergedOrderId = `ord-mrg-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;

      const mergedMasterOrder: Order = {
        id: mergedOrderId,
        orderNumber: mergedOrderNumber,
        orderMode: 'MANUAL',
        orderSource: actor.role === 'BILLER' ? 'BILLER_DIRECT' : 'ADMIN',
        orderSourceLabel: 'Biller Created Order',
        orderCategory: primarySource.orderCategory || 'BEAT_ORDER',
        retailerId: primarySource.retailerId,
        retailerName: primarySource.retailerName,
        retailerPhone: primarySource.retailerPhone,
        village: primarySource.village,
        beatId: primarySource.beatId,
        salesmanId: sourceOrders.find((o) => o.placedByRole === 'SALESMAN')?.salesmanId || primarySource.salesmanId,
        salesmanName: sourceOrders.find((o) => o.placedByRole === 'SALESMAN')?.salesmanName || primarySource.salesmanName,
        billerId: actor.role === 'BILLER' ? actor.id : primarySource.billerId,
        billerName: actor.role === 'BILLER' ? actor.name : primarySource.billerName,
        placedByRole: actor.role === 'BILLER' ? 'BILLER' : 'ADMIN',
        items: finalItems,
        subtotal: Number(subtotal.toFixed(2)),
        schemeDiscount: 0,
        taxAmount: 0,
        totalAmount: Number(subtotal.toFixed(2)),
        originalTotalAmount: Number(subtotal.toFixed(2)),
        isEmergency: sourceOrders.some((o) => o.isEmergency),
        status: 'PENDING_PACKING',
        packingLockStatus: 'UNLOCKED',
        createdAt: now,
        photoPages: allPhotoPages.length > 0 ? allPhotoPages : undefined,
        originalPhotoPages: allPhotoPages.length > 0 ? allPhotoPages : undefined,
        orderRemarks:
          remarks ||
          `Consolidated from ${sourceOrders.map((o) => o.orderNumber).join(' + ')}`,
        isMergedMasterOrder: true,
        mergedFromOrderIds: sourceOrders.map((o) => o.id),
        mergedFromOrderNumbers: sourceOrders.map((o) => o.orderNumber),
        mergedFromSources: sourceOrders.map((o) => ({
          orderId: o.id,
          orderNumber: o.orderNumber,
          orderSource: o.orderSource || o.placedByRole,
          placedByRole: o.placedByRole,
          createdByName: o.placedByRole === 'RETAILER' ? o.retailerName : o.billerName || o.salesmanName,
          createdAt: o.createdAt,
          totalAmount: o.totalAmount,
        })),
        mergedAt: now,
        mergedById: actor.id,
        mergedByName: actor.name,
        statusTimeline: [
          {
            step: 'MERGED_ORDER_CREATED',
            label: `Consolidated Master Order created by ${actor.name} from ${sourceOrders.map((o) => o.orderNumber).join(', ')}`,
            timestamp: now,
            actorName: actor.name,
            note: remarks || `${finalItems.length} consolidated SKUs (${preview.duplicateProductCount} duplicate SKUs summed)`,
          },
        ],
      };

      // Non-destructively link original orders (NEVER delete original records!)
      for (const src of sourceOrders) {
        ensureOriginalOrderSnapshot(src);
        src.isMergedChild = true;
        src.mergedIntoOrderId = mergedOrderId;
        src.mergedIntoOrderNumber = mergedOrderNumber;
        src.packingLockStatus = 'COMPLETED';
        releasePackingLock(src.id);
        src.statusTimeline = [
          ...(src.statusTimeline || []),
          {
            step: 'MERGED_INTO_MASTER',
            label: `Merged into Order No. ${mergedOrderNumber} by ${actor.name}`,
            timestamp: now,
            actorName: actor.name,
            note: remarks || `Consolidated into single operational order & bill (${mergedOrderNumber})`,
          },
        ];
      }

      // Preserve traceability of any existing payments on original orders without duplicating ledger entries
      for (const p of state.payments) {
        if (p.orderId && sortedUniqueIds.includes(p.orderId)) {
          p.notes = `${p.notes ? `${p.notes} | ` : ''}[Traceable: Original Order merged into ${mergedOrderNumber}]`;
        }
      }

      state.orders.unshift(mergedMasterOrder);

      pushNotif(state, {
        title: `Merged Sales Order Ready for Packing: ${mergedOrderNumber}`,
        message: `${primarySource.retailerName} (${primarySource.village}): Consolidated ${sourceOrders.map((o) => o.orderNumber).join(' + ')} into ${mergedOrderNumber} (${finalItems.length} SKUs).`,
        hindiMessage: `ऑर्डर मर्ज: ${sourceOrders.map((o) => o.orderNumber).join(' + ')} को एक ऑर्डर ${mergedOrderNumber} में संयोजित किया गया।`,
        type: 'ORDER',
        targetRole: 'PACKER',
        relatedId: mergedOrderId,
      });

      const shopUser = state.users.find((u) => u.role === 'RETAILER' && u.retailerId === primarySource.retailerId);
      if (shopUser) {
        pushNotif(state, {
          title: `Orders Consolidated: ${mergedOrderNumber}`,
          message: `Your orders ${sourceOrders.map((o) => o.orderNumber).join(', ')} have been merged into single Order ${mergedOrderNumber} for combined delivery & billing.`,
          hindiMessage: `आपके ऑर्डर ${sourceOrders.map((o) => o.orderNumber).join(', ')} को एक साथ डिलीवरी व बिलिंग हेतु ऑर्डर ${mergedOrderNumber} में मर्ज कर दिया गया है।`,
          type: 'ORDER',
          targetRole: 'RETAILER',
          targetUserId: shopUser.id,
          relatedId: mergedOrderId,
        });
      }

      pushAudit(
        state,
        actor,
        'ORDER_MERGED',
        `Merged ${sourceOrders.length} Orders → ${mergedOrderNumber}`,
        `Shop: ${primarySource.retailerName} | Originals: ${sourceOrders.map((o) => o.orderNumber).join(', ')} | SKUs: ${finalItems.length} (${preview.duplicateProductCount} consolidated duplicates)`,
        { relatedId: mergedOrderId, badge: 'MERGED', originalOrderIds: sortedUniqueIds }
      );

      withDbTransaction(() => {
        saveIdempotentOpResult(deterministicOpKey, 'ORDER_MERGE', { mergedOrderId, mergedOrderNumber });
        if (explicitOpKey) {
          saveIdempotentOpResult(explicitOpKey, 'ORDER_MERGE', { mergedOrderId, mergedOrderNumber });
        }
        saveState(state);
      });

      emitRealtimeEvent?.('ORDERS_MERGED', {
        mergedOrderId,
        mergedOrderNumber,
        originalOrderIds: sortedUniqueIds,
      });

      res.status(201).json({
        mergedOrder: mergedMasterOrder,
        originalOrderNumbers: sourceOrders.map((o) => o.orderNumber),
        duplicateProductCount: preview.duplicateProductCount,
        bootstrap: buildBootstrapForUser(state, actor),
      });
    }
  );

  // =========================================================================
  // 3. ADMIN – ORDER & RECEIPT SERIES NUMBER SETTINGS (ADMIN ONLY)
  // =========================================================================
  app.get(
    '/api/admin/numbering-series',
    requireAuth,
    requireRoles('ADMIN'),
    (_req: AuthedRequest, res: Response) => {
      res.json({
        series: listNumberingSeriesConfigs(),
        auditHistory: listNumberingAuditHistory(120),
      });
    }
  );

  app.post(
    '/api/admin/numbering-series/preview',
    requireAuth,
    requireRoles('ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const b = req.body || {};
      const nextNum = Math.max(1, Number(b.nextNumber || Math.max(Number(b.startNumber || 1), Number(b.currentNumber || 0) + 1)));
      const preview = formatSeriesNumber(
        {
          prefix: String(b.prefix || 'MI-SO'),
          suffix: String(b.suffix || ''),
          financialYear: b.financialYear ? String(b.financialYear) : undefined,
          separator: b.separator !== undefined ? String(b.separator) : '/',
          paddingDigits: b.paddingDigits !== undefined ? Number(b.paddingDigits) : 0,
          yearFormat: b.yearFormat === 'CY' || b.yearFormat === 'NONE' ? b.yearFormat : 'FY',
        },
        nextNum
      );
      res.json({ preview });
    }
  );

  app.put(
    '/api/admin/numbering-series/:seriesKey',
    requireAuth,
    requireRoles('ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const seriesKey = String(req.params.seriesKey || '').trim().toUpperCase();
      try {
        const updated = updateNumberingSeriesConfig(seriesKey, req.body || {}, {
          id: actor.id,
          name: actor.name,
          role: actor.role,
        });
        const state = loadState();
        pushAudit(
          state,
          actor,
          'NUMBERING_SERIES_UPDATED',
          `Updated Series ${seriesKey}`,
          `Prefix: ${updated.prefix} | Start: ${updated.startNumber} | Current: ${updated.currentNumber} | Digits: ${updated.paddingDigits} | Reset: ${updated.resetFrequency} | Preview: ${updated.nextPreview}`,
          { module: 'SETTINGS', badge: 'SERIES' }
        );
        saveState(state);
        res.json({
          series: updated,
          allSeries: listNumberingSeriesConfigs(),
          auditHistory: listNumberingAuditHistory(120),
        });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update numbering series.' });
      }
    }
  );

  // =========================================================================
  // 4. PACKER – FORWARD / REASSIGN PACKING TO ANOTHER PACKER (PRESERVING PROGRESS)
  // =========================================================================
  app.post(
    '/api/orders/:id/packing-forward',
    requireAuth,
    requireRoles('PACKER', 'BILLER', 'ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const state = loadState();
      const order = state.orders.find((o) => o.id === req.params.id);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (isOrderDeliveredOrClosed(order)) {
        res.status(409).json({ error: 'डिलीवर या बंद ऑर्डर को फॉरवर्ड नहीं किया जा सकता (Delivered orders are read-only).' });
        return;
      }
      if (order.busyInvoiceNumber) {
        res.status(409).json({ error: 'बिल बनने के बाद पैकिंग फॉरवर्ड नहीं की जा सकती।' });
        return;
      }
      if (order.packedAt || order.packingCompletedAt || order.status === 'PACKED' || order.status === 'PENDING_BILLING') {
        res.status(409).json({ error: 'पूर्ण हो चुकी पैकिंग को फॉरवर्ड नहीं किया जा सकता।' });
        return;
      }

      const currentLock = getPackingLock(order.id);
      const currentOwnerId = currentLock?.packerId || order.packerId || order.assignedPackerId;
      const currentOwnerName = currentLock?.packerName || order.packerName || order.assignedPackerName || 'Unassigned';

      if (actor.role === 'PACKER') {
        if (!currentOwnerId || currentOwnerId !== actor.id) {
          res.status(403).json({
            error: 'केवल वर्तमान में असाइन पैकर या अधिकृत Biller/Admin ही इस ऑर्डर को फॉरवर्ड कर सकते हैं।',
          });
          return;
        }
      }

      const targetType = String(req.body?.targetType || 'PACKER').toUpperCase() === 'BILLER' ? 'BILLER' : 'PACKER';
      const targetPackerId = String(req.body?.targetPackerId || '').trim();
      const reason = String(req.body?.reason || '').trim();
      const notes = req.body?.notes ? String(req.body.notes).trim() : undefined;

      if (!reason || reason.length < 3) {
        res.status(400).json({ error: 'पैकिंग फॉरवर्ड करने का कारण (Mandatory Reason) दर्ज करना अनिवार्य है।' });
        return;
      }

      // Preserve any live draft sent by Packer A in the forward call (NEVER reset progress!)
      const now = new Date().toISOString();
      const b = req.body || {};
      if (b.itemsDraft && Array.isArray(b.itemsDraft)) {
        const boxesPkg = Math.max(0, Number(b.boxesPackageCount ?? order.packedBoxesPackageCount ?? 0));
        const packetsPkg = Math.max(0, Number(b.packetsPackageCount ?? order.packedPacketsPackageCount ?? 0));
        const piecesPkg = Math.max(0, Number(b.piecesPackageCount ?? order.packedPiecesPackageCount ?? 0));
        const draft = {
          orderId: order.id,
          currentItemIndex: Math.max(0, Number(b.currentItemIndex ?? order.packingProgressDraft?.currentItemIndex ?? 0)),
          startedAt: order.packingStartedAt || now,
          lastSavedAt: now,
          itemsDraft: b.itemsDraft,
          boxesCount: Math.max(0, Number(b.boxesCount ?? order.packedBoxesCount ?? 0)),
          theliCount: Math.max(0, Number(b.theliCount ?? order.packedTheliCount ?? 0)),
          kattaCount: Math.max(0, Number(b.kattaCount ?? order.packedKattaCount ?? 0)),
          otherCount: Math.max(0, Number(b.otherCount ?? order.otherPackageCount ?? 0)),
          boxesPackageCount: boxesPkg,
          packetsPackageCount: packetsPkg,
          piecesPackageCount: piecesPkg,
          packingNotes: b.packingNotes !== undefined ? String(b.packingNotes) : order.packingNotes,
        };
        order.packingProgressDraft = draft;
        order.packedBoxesCount = draft.boxesCount;
        order.packedBoxesPackageCount = boxesPkg;
        order.packedPacketsPackageCount = packetsPkg;
        order.packedPiecesPackageCount = piecesPkg;
        order.packedTheliCount = draft.theliCount;
        order.packedKattaCount = draft.kattaCount;
        order.otherPackageCount = draft.otherCount;
        order.cartonPackageCount = draft.boxesCount;
        order.thailaPackageCount = draft.theliCount;
        order.kattaPackageCount = draft.kattaCount;
        order.loosePackageCount = draft.otherCount;
        order.totalNagCount = draft.boxesCount + boxesPkg + packetsPkg + draft.theliCount + draft.kattaCount + draft.otherCount;
        order.packingNotes = draft.packingNotes;
      }

      const draftItems = order.packingProgressDraft?.itemsDraft || [];
      const packedItemsCount =
        draftItems.length > 0
          ? draftItems.filter((it: { packedQuantity?: number }) => Number(it.packedQuantity || 0) > 0).length
          : (order.items || []).filter((it) => Number(it.packedQuantity || 0) > 0).length;

      // BRANCH A: FORWARD TO BILLER FOR ATTENTION / ISSUE RESOLUTION
      if (targetType === 'BILLER') {
        const forwardEntry: PackingForwardRecord = {
          id: `pfwd-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          orderId: order.id,
          orderNumber: order.orderNumber,
          fromPackerId: currentOwnerId || actor.id,
          fromPackerName: currentOwnerName,
          toPackerId: 'BILLER_REVIEW',
          toPackerName: 'Biller Review Desk',
          targetType: 'BILLER',
          status: 'FORWARDED_TO_BILLER',
          reason,
          notes,
          forwardedById: actor.id,
          forwardedByName: actor.name,
          forwardedByRole: actor.role,
          forwardedAt: now,
          packedItemsCount,
          totalItemsCount: order.items?.length || draftItems.length || 0,
          totalNagCount: order.totalNagCount || 0,
        };
        order.forwardedToBiller = true;
        order.forwardedToBillerAt = now;
        order.forwardedToBillerById = actor.id;
        order.forwardedToBillerByName = actor.name;
        order.billerAttentionReason = reason;
        order.billerAttentionNotes = notes;
        order.packingForwardStatus = 'FORWARDED_TO_BILLER';
        order.packingLockStatus = 'ON_HOLD';
        updatePackingLockStatus(order.id, 'ON_HOLD');
        order.packingForwardHistory = [forwardEntry, ...(order.packingForwardHistory || [])];
        if (order.packingProgressDraft) {
          syncPackingSessionRow(order.id, currentOwnerId || actor.id, order.packingProgressDraft);
        }
        order.statusTimeline = [
          ...(order.statusTimeline || []),
          {
            step: 'PACKING_FORWARDED_TO_BILLER',
            label: `Forwarded to Biller by ${actor.name} (${packedItemsCount}/${forwardEntry.totalItemsCount} items saved)`,
            timestamp: now,
            actorName: actor.name,
            note: `${reason}${notes ? ` — ${notes}` : ''}`,
          },
        ];
        pushNotif(state, {
          title: `Packer Attention Needed: ${order.orderNumber}`,
          message: `${actor.name} forwarded ${order.orderNumber} (${order.retailerName}) to Biller: ${reason}`,
          hindiMessage: `पैकर ${actor.name} ने ऑर्डर ${order.orderNumber} (${order.retailerName}) को Biller जांच के लिए भेजा है। कारण: ${reason}`,
          type: 'ORDER',
          targetRole: 'BILLER',
          relatedId: order.id,
        });
        pushNotif(state, {
          title: `Packer Forwarded to Biller: ${order.orderNumber}`,
          message: `${actor.name} forwarded ${order.orderNumber} to Biller Desk: ${reason}`,
          hindiMessage: `ऑर्डर ${order.orderNumber} Biller समीक्षा हेतु भेजा गया। कारण: ${reason}`,
          type: 'ORDER',
          targetRole: 'ADMIN',
          relatedId: order.id,
        });
        pushAudit(state, actor, 'PACKING_FORWARDED', `Forwarded to Biller: ${order.orderNumber}`, `Reason: ${reason}`, {
          relatedId: order.id,
          badge: 'BILLER_REVIEW',
        });
        saveState(state);
        emitRealtimeEvent?.('PACKING_FORWARDED_TO_BILLER', {
          orderId: order.id,
          orderNumber: order.orderNumber,
          reason,
        });
        res.json({ order, forwardEntry, bootstrap: buildBootstrapForUser(state, actor) });
        return;
      }

      // BRANCH B: FORWARD TO ANOTHER PACKER (PEER HANDOFF OR ADMIN/BILLER REASSIGN)
      if (!targetPackerId) {
        res.status(400).json({ error: 'कृपया अगला पैकर (Target Packer) चुनें।' });
        return;
      }
      if (targetPackerId === currentOwnerId && !order.forwardedToBiller) {
        res.status(400).json({ error: 'ऑर्डर पहले से इसी पैकर के पास है। किसी अन्य पैकर को चुनें।' });
        return;
      }

      const targetPacker = state.users.find(
        (u) => u.id === targetPackerId && u.role === 'PACKER' && u.status === 'ACTIVE' && !u.isBlocked && !u.isDisabled
      );
      if (!targetPacker) {
        res.status(404).json({ error: 'चयनित पैकर सक्रिय नहीं है या मौजूद नहीं है।' });
        return;
      }

      const isPeerPackerForward = actor.role === 'PACKER' && !Boolean(req.body?.immediateAccept);
      const lockTransfer = transferAtomicPackingLock(
        order.id,
        currentOwnerId,
        targetPacker.id,
        targetPacker.name,
        isAdminRole(actor.role) || actor.role === 'BILLER'
      );
      if (!lockTransfer.ok) {
        res.status(409).json({ error: lockTransfer.error || 'Could not transfer packing lock.' });
        return;
      }
      if (isPeerPackerForward) {
        updatePackingLockStatus(order.id, 'FORWARDED');
      }

      const forwardEntry: PackingForwardRecord = {
        id: `pfwd-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        orderId: order.id,
        orderNumber: order.orderNumber,
        fromPackerId: currentOwnerId || actor.id,
        fromPackerName: currentOwnerName,
        toPackerId: targetPacker.id,
        toPackerName: targetPacker.name,
        targetType: 'PACKER',
        status: isPeerPackerForward ? 'PENDING_ACCEPTANCE' : 'ACCEPTED',
        acceptedAt: isPeerPackerForward ? undefined : now,
        acceptedById: isPeerPackerForward ? undefined : targetPacker.id,
        acceptedByName: isPeerPackerForward ? undefined : targetPacker.name,
        reason,
        notes,
        forwardedById: actor.id,
        forwardedByName: actor.name,
        forwardedByRole: actor.role,
        forwardedAt: now,
        packedItemsCount,
        totalItemsCount: order.items?.length || draftItems.length || 0,
        totalNagCount: order.totalNagCount || 0,
      };

      order.forwardedFromPackerId = forwardEntry.fromPackerId;
      order.forwardedFromPackerName = forwardEntry.fromPackerName;
      order.forwardedToPackerId = targetPacker.id;
      order.forwardedToPackerName = targetPacker.name;
      order.forwardReason = reason;
      order.forwardedAt = now;
      order.forwardedToBiller = false;
      order.billerAttentionReason = undefined;
      order.packingForwardStatus = isPeerPackerForward ? 'PENDING_ACCEPTANCE' : 'ACCEPTED';
      order.packingForwardPendingToId = isPeerPackerForward ? targetPacker.id : undefined;
      order.packingForwardPendingToName = isPeerPackerForward ? targetPacker.name : undefined;
      order.packingForwardHistory = [forwardEntry, ...(order.packingForwardHistory || [])];

      order.packerId = targetPacker.id;
      order.packerName = targetPacker.name;
      order.packerEmployeeId = targetPacker.employeeId;
      order.packerLoginId = targetPacker.username;
      order.assignedPackerId = targetPacker.id;
      order.assignedPackerName = targetPacker.name;
      order.packingLockStatus = isPeerPackerForward ? 'FORWARDED' : 'LOCKED';
      if (!order.packingStartedAt) order.packingStartedAt = now;
      if (!order.packingClaimedAt) order.packingClaimedAt = now;
      order.status = 'PACKING_IN_PROGRESS';
      if (order.packingPriority === 'HOLD') {
        order.packingPriority = order.isEmergency ? 'URGENT' : 'NORMAL';
        order.holdReason = undefined;
        if (order.packingHoldInfo && !order.packingHoldInfo.resumedAt) {
          order.packingHoldInfo.resumedAt = now;
          order.packingHoldInfo.resumedById = actor.id;
          order.packingHoldInfo.resumedByName = actor.name;
        }
      }

      if (order.packingProgressDraft) {
        syncPackingSessionRow(order.id, targetPacker.id, order.packingProgressDraft);
      }

      order.statusTimeline = [
        ...(order.statusTimeline || []),
        {
          step: 'PACKING_FORWARDED',
          label: `Packing Forwarded: ${currentOwnerName} → ${targetPacker.name} (Progress Preserved: ${packedItemsCount}/${forwardEntry.totalItemsCount} items)`,
          timestamp: now,
          actorName: actor.name,
          note: `${reason}${notes ? ` — ${notes}` : ''}`,
        },
      ];

      pushNotif(state, {
        title: `Packing Forwarded to You: ${order.orderNumber}`,
        message: `${currentOwnerName} forwarded ${order.orderNumber} (${order.retailerName}) to you with saved progress (${packedItemsCount}/${forwardEntry.totalItemsCount} items). Reason: ${reason}`,
        hindiMessage: `${currentOwnerName} ने ऑर्डर ${order.orderNumber} (${order.retailerName}) आपको फॉरवर्ड किया है (${packedItemsCount}/${forwardEntry.totalItemsCount} आइटम पहले से पैक)। कारण: ${reason}`,
        type: 'ORDER',
        targetRole: 'PACKER',
        targetUserId: targetPacker.id,
        relatedId: order.id,
      });

      if (currentOwnerId && currentOwnerId !== actor.id) {
        pushNotif(state, {
          title: `Packing Reassigned: ${order.orderNumber}`,
          message: `${actor.name} reassigned ${order.orderNumber} to ${targetPacker.name}. Reason: ${reason}`,
          hindiMessage: `ऑर्डर ${order.orderNumber} को ${targetPacker.name} को री-असाइन किया गया। कारण: ${reason}`,
          type: 'ORDER',
          targetRole: 'PACKER',
          targetUserId: currentOwnerId,
          relatedId: order.id,
        });
      }

      pushAudit(
        state,
        actor,
        'PACKING_FORWARDED',
        `Forwarded Packing ${order.orderNumber}: ${currentOwnerName} → ${targetPacker.name}`,
        `Reason: ${reason} | Preserved ${packedItemsCount}/${forwardEntry.totalItemsCount} packed items`,
        { relatedId: order.id, badge: 'FORWARDED' }
      );
      saveState(state);
      emitRealtimeEvent?.('PACKING_FORWARDED', {
        orderId: order.id,
        orderNumber: order.orderNumber,
        fromPackerId: forwardEntry.fromPackerId,
        toPackerId: targetPacker.id,
        pendingAcceptance: isPeerPackerForward,
      });
      res.json({ order, forwardEntry, bootstrap: buildBootstrapForUser(state, actor) });
    }
  );

  // Target Packer Accepts a Forwarded Order into My Active Packing (all progress preserved)
  app.post(
    '/api/orders/:id/packing-forward-accept',
    requireAuth,
    requireRoles('PACKER', 'ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const state = loadState();
      const order = state.orders.find((o) => o.id === req.params.id);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (isOrderDeliveredOrClosed(order) || order.busyInvoiceNumber) {
        res.status(409).json({ error: 'बिल्ड या डिलीवर ऑर्डर को स्वीकार नहीं किया जा सकता।' });
        return;
      }
      const targetId = order.packingForwardPendingToId || order.forwardedToPackerId || order.packerId;
      if (actor.role === 'PACKER' && targetId && targetId !== actor.id) {
        res.status(403).json({ error: 'यह फॉरवर्ड किया गया ऑर्डर किसी अन्य पैकर के लिए है।' });
        return;
      }
      const now = new Date().toISOString();
      const assignedPacker = actor.role === 'PACKER' ? actor : state.users.find((u) => u.id === targetId) || actor;

      transferAtomicPackingLock(order.id, undefined, assignedPacker.id, assignedPacker.name, true);
      updatePackingLockStatus(order.id, 'LOCKED');

      order.packerId = assignedPacker.id;
      order.packerName = assignedPacker.name;
      order.packerEmployeeId = assignedPacker.employeeId;
      order.packerLoginId = assignedPacker.username;
      order.assignedPackerId = assignedPacker.id;
      order.assignedPackerName = assignedPacker.name;
      order.packingLockStatus = 'LOCKED';
      order.packingForwardStatus = 'ACCEPTED';
      order.packingForwardPendingToId = undefined;
      order.packingForwardPendingToName = undefined;
      order.status = 'PACKING_IN_PROGRESS';
      if (!order.packingStartedAt) order.packingStartedAt = now;
      if (!order.packingClaimedAt) order.packingClaimedAt = now;

      if (Array.isArray(order.packingForwardHistory) && order.packingForwardHistory.length > 0) {
        order.packingForwardHistory = order.packingForwardHistory.map((fh, idx) =>
          idx === 0 && fh.status === 'PENDING_ACCEPTANCE'
            ? { ...fh, status: 'ACCEPTED', acceptedAt: now, acceptedById: assignedPacker.id, acceptedByName: assignedPacker.name }
            : fh
        );
      }
      order.statusTimeline = [
        ...(order.statusTimeline || []),
        {
          step: 'PACKING_FORWARD_ACCEPTED',
          label: `Forwarded Order Accepted by ${assignedPacker.name} (Continuing from saved progress)`,
          timestamp: now,
          actorName: assignedPacker.name,
        },
      ];
      if (order.forwardedFromPackerId && order.forwardedFromPackerId !== assignedPacker.id) {
        pushNotif(state, {
          title: `Forwarded Order Accepted: ${order.orderNumber}`,
          message: `${assignedPacker.name} accepted ${order.orderNumber} (${order.retailerName}) and resumed packing.`,
          hindiMessage: `${assignedPacker.name} ने आपका फॉरवर्ड किया हुआ ऑर्डर ${order.orderNumber} स्वीकार कर लिया है।`,
          type: 'ORDER',
          targetRole: 'PACKER',
          targetUserId: order.forwardedFromPackerId,
          relatedId: order.id,
        });
      }
      pushAudit(state, actor, 'PACKING_FORWARDED', `Accepted Forwarded Order ${order.orderNumber}`, `Accepted by ${assignedPacker.name}`, {
        relatedId: order.id,
        badge: 'ACCEPTED',
      });
      saveState(state);
      emitRealtimeEvent?.('PACKING_FORWARD_ACCEPTED', { orderId: order.id, orderNumber: order.orderNumber, packerId: assignedPacker.id });
      res.json({ order, bootstrap: buildBootstrapForUser(state, actor) });
    }
  );

  // Biller / Admin Resolves a Packer->Biller Forwarded Order and Reassigns Back to Same or Another Packer
  app.post(
    '/api/orders/:id/biller-resolve-forward',
    requireAuth,
    requireRoles('BILLER', 'ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const state = loadState();
      const order = state.orders.find((o) => o.id === req.params.id);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (isOrderDeliveredOrClosed(order) || order.busyInvoiceNumber) {
        res.status(409).json({ error: 'बिल्ड या डिलीवर ऑर्डर को पुनः पैकिंग के लिए नहीं भेजा जा सकता।' });
        return;
      }
      const targetPackerId = String(req.body?.targetPackerId || order.forwardedToBillerById || order.packerId || '').trim();
      const resolutionNote = String(req.body?.reason || req.body?.resolutionNote || '').trim();
      if (!resolutionNote || resolutionNote.length < 3) {
        res.status(400).json({ error: 'समाधान व पुनः असाइन करने का कारण (Resolution Note) अनिवार्य है।' });
        return;
      }
      const targetPacker = state.users.find(
        (u) => u.id === targetPackerId && u.role === 'PACKER' && u.status === 'ACTIVE' && !u.isBlocked && !u.isDisabled
      );
      if (!targetPacker) {
        res.status(404).json({ error: 'कृपया एक सक्रिय Packer चुनें।' });
        return;
      }
      const now = new Date().toISOString();
      transferAtomicPackingLock(order.id, undefined, targetPacker.id, targetPacker.name, true);
      updatePackingLockStatus(order.id, 'LOCKED');

      order.forwardedToBiller = false;
      order.billerAttentionResolvedAt = now;
      order.billerAttentionResolvedByName = actor.name;
      order.packingForwardStatus = 'ACCEPTED';
      order.packingForwardPendingToId = undefined;
      order.packingForwardPendingToName = undefined;
      order.packerId = targetPacker.id;
      order.packerName = targetPacker.name;
      order.packerEmployeeId = targetPacker.employeeId;
      order.packerLoginId = targetPacker.username;
      order.assignedPackerId = targetPacker.id;
      order.assignedPackerName = targetPacker.name;
      order.packingLockStatus = 'LOCKED';
      order.status = 'PACKING_IN_PROGRESS';
      if (order.packingPriority === 'HOLD') {
        order.packingPriority = order.isEmergency ? 'URGENT' : 'NORMAL';
        order.holdReason = undefined;
      }
      if (Array.isArray(order.packingForwardHistory)) {
        order.packingForwardHistory = order.packingForwardHistory.map((fh, idx) =>
          idx === 0 && fh.targetType === 'BILLER' ? { ...fh, status: 'RESOLVED', acceptedAt: now, acceptedById: actor.id, acceptedByName: actor.name } : fh
        );
      }
      if (order.packingProgressDraft) {
        syncPackingSessionRow(order.id, targetPacker.id, order.packingProgressDraft);
      }
      order.statusTimeline = [
        ...(order.statusTimeline || []),
        {
          step: 'BILLER_RESOLVED_REASSIGNED',
          label: `Biller Resolved & Reassigned to ${targetPacker.name}`,
          timestamp: now,
          actorName: actor.name,
          note: resolutionNote,
        },
      ];
      pushNotif(state, {
        title: `Biller Resolved & Assigned: ${order.orderNumber}`,
        message: `${actor.name} resolved Biller attention on ${order.orderNumber} and assigned it to you: ${resolutionNote}`,
        hindiMessage: `Biller ${actor.name} ने ऑर्डर ${order.orderNumber} की समस्या हल कर आपको पैकिंग के लिए सौंपा है: ${resolutionNote}`,
        type: 'ORDER',
        targetRole: 'PACKER',
        targetUserId: targetPacker.id,
        relatedId: order.id,
      });
      pushAudit(state, actor, 'PACKING_FORWARDED', `Biller Resolved & Reassigned ${order.orderNumber}`, `To ${targetPacker.name}: ${resolutionNote}`, {
        relatedId: order.id,
        badge: 'REASSIGNED',
      });
      saveState(state);
      emitRealtimeEvent?.('PACKING_REASSIGNED', { orderId: order.id, orderNumber: order.orderNumber, packerId: targetPacker.id });
      res.json({ order, bootstrap: buildBootstrapForUser(state, actor) });
    }
  );

  // Admin Override / Release Stuck Order (never erases previous packer's progress or history)
  app.post(
    '/api/admin/orders/:id/packing-override',
    requireAuth,
    requireRoles('ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const state = loadState();
      const order = state.orders.find((o) => o.id === req.params.id);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (isOrderDeliveredOrClosed(order)) {
        res.status(409).json({ error: 'Delivered/closed orders cannot be modified via packing override.' });
        return;
      }
      const action = String(req.body?.action || 'RELEASE_TO_INBOX').toUpperCase();
      const reason = String(req.body?.reason || '').trim();
      if (!reason || reason.length < 3) {
        res.status(400).json({ error: 'Admin override के लिए कारण (Mandatory Reason) आवश्यक है।' });
        return;
      }
      const now = new Date().toISOString();
      const prevPackerName = order.packerName || order.assignedPackerName || 'Unassigned';

      if (action === 'REASSIGN' && req.body?.targetPackerId) {
        const target = state.users.find(
          (u) => u.id === String(req.body.targetPackerId) && u.role === 'PACKER' && u.status === 'ACTIVE' && !u.isBlocked
        );
        if (!target) {
          res.status(404).json({ error: 'Selected Packer is not active.' });
          return;
        }
        transferAtomicPackingLock(order.id, order.packerId, target.id, target.name, true);
        const fwd: PackingForwardRecord = {
          id: `pfwd-adm-${Date.now()}`,
          orderId: order.id,
          orderNumber: order.orderNumber,
          fromPackerId: order.packerId || 'UNASSIGNED',
          fromPackerName: prevPackerName,
          toPackerId: target.id,
          toPackerName: target.name,
          reason: `[Admin Override] ${reason}`,
          forwardedById: actor.id,
          forwardedByName: actor.name,
          forwardedByRole: actor.role,
          forwardedAt: now,
          totalItemsCount: order.items?.length || 0,
          totalNagCount: order.totalNagCount || 0,
        };
        order.packingForwardHistory = [fwd, ...(order.packingForwardHistory || [])];
        order.packerId = target.id;
        order.packerName = target.name;
        order.packerEmployeeId = target.employeeId;
        order.assignedPackerId = target.id;
        order.assignedPackerName = target.name;
        order.packingLockStatus = 'LOCKED';
        order.status = 'PACKING_IN_PROGRESS';
        if (order.packingPriority === 'HOLD') {
          order.packingPriority = order.isEmergency ? 'URGENT' : 'NORMAL';
          order.holdReason = undefined;
        }
        order.statusTimeline = [
          ...(order.statusTimeline || []),
          {
            step: 'ADMIN_PACKING_OVERRIDE_REASSIGN',
            label: `Admin ${actor.name} reassigned packing: ${prevPackerName} → ${target.name} (Progress preserved)`,
            timestamp: now,
            actorName: actor.name,
            note: reason,
          },
        ];
      } else {
        // Release lock back to common inbox while preserving draft & history
        releasePackingLock(order.id);
        order.packerId = undefined;
        order.packerName = undefined;
        order.packerEmployeeId = undefined;
        order.assignedPackerId = undefined;
        order.assignedPackerName = undefined;
        order.packingLockStatus = 'UNLOCKED';
        if (order.packingPriority === 'HOLD') {
          order.packingPriority = order.isEmergency ? 'URGENT' : 'NORMAL';
          order.holdReason = undefined;
        }
        order.status = 'PENDING_PACKING';
        order.statusTimeline = [
          ...(order.statusTimeline || []),
          {
            step: 'ADMIN_PACKING_OVERRIDE_RELEASE',
            label: `Admin ${actor.name} released packing lock from ${prevPackerName} to common Packer Inbox (Work history preserved)`,
            timestamp: now,
            actorName: actor.name,
            note: reason,
          },
        ];
      }

      pushAudit(state, actor, 'ADMIN_PACKING_OVERRIDE', `Packing Override ${order.orderNumber} (${action})`, reason, {
        relatedId: order.id,
        badge: 'OVERRIDE',
      });
      saveState(state);
      emitRealtimeEvent?.('PACKING_OVERRIDE', { orderId: order.id, action });
      res.json({ order, bootstrap: buildBootstrapForUser(state, actor) });
    }
  );

  // =========================================================================
  // 5. BILLER <-> PACKER QUERY / CORRECTION WORKFLOW (HIGHLIGHTED TOP QUEUE)
  // =========================================================================
  app.post(
    '/api/orders/:id/biller-correction-query',
    requireAuth,
    requireRoles('BILLER', 'ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const state = loadState();
      const order = state.orders.find((o) => o.id === req.params.id);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (isOrderDeliveredOrClosed(order)) {
        res.status(409).json({
          error: 'डिलीवर हो चुके ऑर्डर में पैकिंग सुधार (Correction) नहीं हो सकता। कृपया अधिकृत Complaint / Shortage / Return प्रक्रिया का उपयोग करें।',
        });
        return;
      }
      if (order.busyInvoiceNumber && !isAdminRole(actor.role)) {
        res.status(409).json({
          error: `बिल ${order.busyInvoiceNumber} पहले से बन चुका है। बिल के बाद सुधार के लिए Admin अनुमति व बिल संशोधन प्रक्रिया आवश्यक है।`,
        });
        return;
      }
      if (!order.packedAt && !order.packingCompletedAt && !['PACKED', 'PENDING_BILLING', 'PACKING_CORRECTION_PENDING'].includes(order.status)) {
        res.status(400).json({ error: 'केवल पैक हो चुके ऑर्डर पर ही बिलर सुधार क्वेरी (Correction Query) भेजी जा सकती है।' });
        return;
      }

      const queryType = String(req.body?.queryType || 'WRONG_QTY').toUpperCase() as BillerCorrectionQueryType;
      const reason = String(req.body?.reason || '').trim();
      const message = String(req.body?.message || reason).trim();
      if (!reason) {
        res.status(400).json({ error: 'सुधार क्वेरी का कारण (Mandatory Reason) दर्ज करना अनिवार्य है।' });
        return;
      }

      const now = new Date().toISOString();
      ensureOriginalOrderSnapshot(order);
      const beforeSummary = (order.items || [])
        .map((i) => `${i.productName}: ${i.packedQuantity ?? i.quantity}`)
        .join(', ');

      const structuredItems = Array.isArray(req.body?.items)
        ? req.body.items
            .filter((it: any) => it && it.productId)
            .map((it: any) => {
              const matched = (order.items || []).find((oi) => oi.productId === String(it.productId));
              return {
                productId: String(it.productId),
                productName: String(it.productName || matched?.productName || 'Product'),
                previousPackedQty: Number(it.previousPackedQty ?? matched?.packedQuantity ?? matched?.quantity ?? 0),
                expectedQty: Math.max(0, Number(it.expectedQty ?? matched?.quantity ?? 0)),
                reason: it.reason ? String(it.reason).trim() : reason,
                remarks: it.remarks ? String(it.remarks).trim() : undefined,
              };
            })
        : undefined;

      const queryObj: BillerPackingCorrectionQuery = {
        id: `bcq-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        orderId: order.id,
        orderNumber: order.orderNumber,
        queryType,
        reason,
        message,
        items: structuredItems && structuredItems.length > 0 ? structuredItems : undefined,
        raisedById: actor.id,
        raisedByName: actor.name,
        raisedByRole: actor.role,
        raisedAt: now,
        status: 'OPEN',
        beforeSummary,
      };

      order.correctionRequired = true;
      order.activeCorrectionQuery = queryObj;
      order.correctionQueryHistory = [queryObj, ...(order.correctionQueryHistory || [])];
      order.status = 'PACKING_CORRECTION_PENDING';
      if (order.packerId) {
        transferAtomicPackingLock(order.id, order.packerId, order.packerId, order.packerName || 'Packer', true);
        order.packingLockStatus = 'LOCKED';
      }
      order.statusTimeline = [
        ...(order.statusTimeline || []),
        {
          step: 'CORRECTION_REQUIRED',
          label: `Biller Correction Query Raised by ${actor.name} (${queryType.replace(/_/g, ' ')})`,
          timestamp: now,
          actorName: actor.name,
          note: `${reason}${message !== reason ? ` — ${message}` : ''}`,
        },
      ];

      pushNotif(state, {
        title: `URGENT Correction Required: ${order.orderNumber}`,
        message: `${actor.name} flagged ${order.orderNumber} (${order.retailerName}): ${reason}`,
        hindiMessage: `तत्काल पैकिंग सुधार आवश्यक: ${order.orderNumber} (${order.retailerName}) — ${reason}`,
        type: 'EMERGENCY',
        targetRole: 'PACKER',
        targetUserId: order.packerId || undefined,
        relatedId: order.id,
      });

      pushAudit(state, actor, 'PACKING_CORRECTION_QUERY', `Correction Query Raised: ${order.orderNumber}`, `${queryType}: ${reason}`, {
        relatedId: order.id,
        badge: 'CORRECTION',
      });
      saveState(state);
      emitRealtimeEvent?.('CORRECTION_QUERY_RAISED', { orderId: order.id, orderNumber: order.orderNumber, query: queryObj });
      res.status(201).json({ order, query: queryObj, bootstrap: buildBootstrapForUser(state, actor) });
    }
  );

  app.post(
    '/api/orders/:id/reopen-correction-query',
    requireAuth,
    requireRoles('BILLER', 'ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const state = loadState();
      const order = state.orders.find((o) => o.id === req.params.id);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (isOrderDeliveredOrClosed(order) || (order.busyInvoiceNumber && !isAdminRole(actor.role))) {
        res.status(409).json({ error: 'डिलीवर या बिल्ड ऑर्डर पर क्वेरी री-ओपन नहीं की जा सकती।' });
        return;
      }
      const reason = String(req.body?.reason || '').trim();
      if (!reason) {
        res.status(400).json({ error: 'क्वेरी री-ओपन करने का कारण अनिवार्य है।' });
        return;
      }
      const now = new Date().toISOString();
      const prev = order.activeCorrectionQuery || (order.correctionQueryHistory || [])[0];
      const reopened: BillerPackingCorrectionQuery = prev
        ? {
            ...prev,
            status: 'REOPENED',
            reopenCount: (prev.reopenCount || 0) + 1,
            reopenedAt: now,
            reopenedReason: reason,
            reason: `${prev.reason} | Reopened: ${reason}`,
            message: `${prev.message}\n[Reopened by ${actor.name}]: ${reason}`,
          }
        : {
            id: `bcq-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            orderId: order.id,
            orderNumber: order.orderNumber,
            queryType: 'OTHER',
            reason,
            message: reason,
            raisedById: actor.id,
            raisedByName: actor.name,
            raisedByRole: actor.role,
            raisedAt: now,
            status: 'REOPENED',
            reopenCount: 1,
            reopenedAt: now,
            reopenedReason: reason,
          };

      order.correctionRequired = true;
      order.activeCorrectionQuery = reopened;
      order.correctionQueryHistory = [
        reopened,
        ...(order.correctionQueryHistory || []).filter((q) => q.id !== reopened.id),
      ];
      order.status = 'PACKING_CORRECTION_PENDING';
      order.statusTimeline = [
        ...(order.statusTimeline || []),
        {
          step: 'CORRECTION_QUERY_REOPENED',
          label: `Correction Query Reopened by ${actor.name}`,
          timestamp: now,
          actorName: actor.name,
          note: reason,
        },
      ];
      pushNotif(state, {
        title: `Correction Query Reopened: ${order.orderNumber}`,
        message: `${actor.name} reopened correction on ${order.orderNumber}: ${reason}`,
        hindiMessage: `पैकिंग सुधार क्वेरी पुनः खोली गई (${order.orderNumber}): ${reason}`,
        type: 'EMERGENCY',
        targetRole: 'PACKER',
        targetUserId: order.packerId || undefined,
        relatedId: order.id,
      });
      pushAudit(state, actor, 'PACKING_CORRECTION_QUERY', `Reopened Correction Query: ${order.orderNumber}`, reason, {
        relatedId: order.id,
        badge: 'REOPENED',
      });
      saveState(state);
      emitRealtimeEvent?.('CORRECTION_QUERY_REOPENED', { orderId: order.id, orderNumber: order.orderNumber });
      res.json({ order, query: reopened, bootstrap: buildBootstrapForUser(state, actor) });
    }
  );

  app.post(
    '/api/orders/:id/submit-packing-correction',
    requireAuth,
    requireRoles('PACKER', 'ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const state = loadState();
      const order = state.orders.find((o) => o.id === req.params.id);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (isOrderDeliveredOrClosed(order)) {
        res.status(409).json({ error: 'डिलीवर हो चुके ऑर्डर की पैकिंग नहीं बदली जा सकती (Read-only).' });
        return;
      }
      if (order.busyInvoiceNumber && !isAdminRole(actor.role)) {
        res.status(409).json({ error: 'बिल बनने के बाद पैकर सीधे पैकिंग नहीं बदल सकता। Admin/Biller बिल संशोधन प्रक्रिया का उपयोग करें।' });
        return;
      }
      if (actor.role === 'PACKER' && order.packerId && order.packerId !== actor.id) {
        res.status(403).json({ error: 'केवल असाइन पैकर ही इस ऑर्डर का पैकिंग सुधार सबमिट कर सकते हैं।' });
        return;
      }

      const responseNote = String(req.body?.responseNote || '').trim();
      if (!responseNote || responseNote.length < 3) {
        res.status(400).json({ error: 'पैकिंग सुधार का स्पष्ट उत्तर / नोट (Mandatory Response Note) दर्ज करना अनिवार्य है।' });
        return;
      }

      const now = new Date().toISOString();
      const beforeSummary = (order.items || [])
        .map((i) => `${i.productName}: ${i.packedQuantity ?? i.quantity}`)
        .join(', ');

      // Apply corrected item quantities if supplied
      const correctedItems: Array<{ productId: string; packedQuantity: number; packingNote?: string }> = Array.isArray(
        req.body?.items
      )
        ? req.body.items
        : [];
      if (correctedItems.length > 0) {
        const map = new Map(correctedItems.map((ci) => [String(ci.productId), ci]));
        order.items = (order.items || []).map((it) => {
          const upd = map.get(it.productId);
          if (!upd) return it;
          const nextPacked = Math.max(0, Math.floor(Number(upd.packedQuantity ?? it.packedQuantity ?? it.quantity)));
          return {
            ...it,
            packedQuantity: nextPacked,
            quantity: nextPacked,
            total: Number((nextPacked * Number(it.rate || 0)).toFixed(2)),
            packingNote: upd.packingNote !== undefined ? String(upd.packingNote) : it.packingNote,
          };
        });
        const newSub = order.items.reduce((s, it) => s + Number(it.total || 0), 0);
        order.subtotal = Number(newSub.toFixed(2));
        order.totalAmount = Number(newSub.toFixed(2));
      }

      // Apply updated packing material counts if supplied
      const b = req.body || {};
      const boxesIn = b.boxesCount ?? b.packedBoxesCount;
      const theliIn = b.theliCount ?? b.packedTheliCount;
      const kattaIn = b.kattaCount ?? b.packedKattaCount;
      const otherIn = b.otherCount ?? b.otherPackageCount;
      const boxesPkgIn = b.boxesPackageCount ?? b.packedBoxesPackageCount;
      const packetsPkgIn = b.packetsPackageCount ?? b.packedPacketsPackageCount;
      const piecesPkgIn = b.piecesPackageCount ?? b.packedPiecesPackageCount;
      if (boxesIn !== undefined) {
        order.packedBoxesCount = Math.max(0, Number(boxesIn));
        order.cartonPackageCount = order.packedBoxesCount;
      }
      if (boxesPkgIn !== undefined) {
        order.packedBoxesPackageCount = Math.max(0, Number(boxesPkgIn));
      }
      if (packetsPkgIn !== undefined) {
        order.packedPacketsPackageCount = Math.max(0, Number(packetsPkgIn));
      }
      if (piecesPkgIn !== undefined) {
        order.packedPiecesPackageCount = Math.max(0, Number(piecesPkgIn));
      }
      if (theliIn !== undefined) {
        order.packedTheliCount = Math.max(0, Number(theliIn));
        order.thailaPackageCount = order.packedTheliCount;
      }
      if (kattaIn !== undefined) {
        order.packedKattaCount = Math.max(0, Number(kattaIn));
        order.kattaPackageCount = order.packedKattaCount;
      }
      if (otherIn !== undefined) {
        order.otherPackageCount = Math.max(0, Number(otherIn));
        order.loosePackageCount = order.otherPackageCount;
      }
      order.totalNagCount =
        (order.packedBoxesCount || 0) +
        (order.packedBoxesPackageCount || 0) +
        (order.packedPacketsPackageCount || 0) +
        (order.packedTheliCount || 0) +
        (order.packedKattaCount || 0) +
        (order.otherPackageCount || 0) || order.totalNagCount || 1;

      const afterSummary = (order.items || [])
        .map((i) => `${i.productName}: ${i.packedQuantity ?? i.quantity}`)
        .join(', ');

      // Preserve original initialPackingCompletedAt and append a separate CORRECTION_RECOMPLETION timestamp
      order.initialPackingCompletedAt = order.initialPackingCompletedAt || order.packingCompletedAt || order.packedAt || now;
      order.packingCompletedAt = now;
      order.packedAt = now;
      const existingHistory = Array.isArray(order.packingCompletionHistory) ? order.packingCompletionHistory : [];
      const seededHistory =
        existingHistory.length === 0 && order.initialPackingCompletedAt !== now
          ? [
              {
                versionNumber: 1,
                type: 'INITIAL' as const,
                startedAt: order.packingStartedAt,
                completedAt: order.initialPackingCompletedAt,
                packerId: order.packerId || actor.id,
                packerName: order.packerName || actor.name,
                packerEmployeeId: order.packerEmployeeId || actor.employeeId,
                totalNagCount: order.totalNagCount || 0,
                cartonCount: order.packedBoxesCount || 0,
                boxesCount: order.packedBoxesPackageCount || 0,
                packetsCount: order.packedPacketsPackageCount || 0,
                thailaCount: order.packedTheliCount || 0,
                kattaCount: order.packedKattaCount || 0,
                looseCount: order.otherPackageCount || 0,
                piecesCount: order.packedPiecesPackageCount || 0,
                note: 'Initial packing completion',
              },
            ]
          : existingHistory;
      order.packingCompletionHistory = [
        ...seededHistory,
        {
          versionNumber: seededHistory.length + 1,
          type: 'CORRECTION_RECOMPLETION',
          startedAt: order.packingStartedAt,
          completedAt: now,
          packerId: actor.id,
          packerName: actor.name,
          packerEmployeeId: actor.employeeId,
          totalNagCount: order.totalNagCount || 0,
          cartonCount: order.packedBoxesCount || 0,
          boxesCount: order.packedBoxesPackageCount || 0,
          packetsCount: order.packedPacketsPackageCount || 0,
          thailaCount: order.packedTheliCount || 0,
          kattaCount: order.packedKattaCount || 0,
          looseCount: order.otherPackageCount || 0,
          piecesCount: order.packedPiecesPackageCount || 0,
          note: responseNote,
        },
      ];

      if (order.activeCorrectionQuery) {
        const updatedItems = order.activeCorrectionQuery.items?.map((qItem) => {
          const matched = (order.items || []).find((oi) => oi.productId === qItem.productId);
          return matched ? { ...qItem, correctedQty: matched.packedQuantity ?? matched.quantity } : qItem;
        });
        const updatedQ: BillerPackingCorrectionQuery = {
          ...order.activeCorrectionQuery,
          items: updatedItems,
          status: 'SUBMITTED_FOR_REVIEW',
          packerResponseNote: responseNote,
          correctedById: actor.id,
          correctedByName: actor.name,
          correctedAt: now,
          beforeSummary: order.activeCorrectionQuery.beforeSummary || beforeSummary,
          afterSummary,
        };
        order.activeCorrectionQuery = updatedQ;
        order.correctionQueryHistory = [
          updatedQ,
          ...(order.correctionQueryHistory || []).filter((q) => q.id !== updatedQ.id),
        ];
      }

      order.correctionRequired = false;
      order.correctionResubmittedAt = now;
      order.status = 'PACKED';
      order.packedAt = now;
      order.packingCompletedAt = now;
      order.packingLockStatus = 'COMPLETED';
      order.packingNotes = `${order.packingNotes ? `${order.packingNotes} | ` : ''}[Corrected by ${actor.name}: ${responseNote}]`;
      order.statusTimeline = [
        ...(order.statusTimeline || []),
        {
          step: 'CORRECTION_RESUBMITTED',
          label: `Packing Correction Submitted by ${actor.name} → Returned to Biller Review`,
          timestamp: now,
          actorName: actor.name,
          note: responseNote,
        },
      ];

      pushNotif(state, {
        title: `Packing Correction Submitted: ${order.orderNumber}`,
        message: `${actor.name} corrected & resubmitted ${order.orderNumber} (${order.retailerName}): ${responseNote}. Ready for Biller review & billing.`,
        hindiMessage: `पैकिंग सुधार सबमिट: ${order.orderNumber} (${order.retailerName}) — ${responseNote}। अब बिलर समीक्षा व बिलिंग के लिए तैयार।`,
        type: 'BILLING',
        targetRole: 'BILLER',
        relatedId: order.id,
      });

      pushAudit(state, actor, 'PACKING_CORRECTION_SUBMITTED', `Submitted Correction ${order.orderNumber}`, `${responseNote} | ${afterSummary}`, {
        relatedId: order.id,
        badge: 'CORRECTED',
      });
      saveState(state);
      emitRealtimeEvent?.('CORRECTION_SUBMITTED', { orderId: order.id, orderNumber: order.orderNumber });
      res.json({ order, bootstrap: buildBootstrapForUser(state, actor) });
    }
  );

  // =========================================================================
  // 6. ADMIN CONTROL & MONITORING SUMMARY (PACKER WORKLOAD, STUCK, MERGE, CORRECTION)
  // =========================================================================
  app.get(
    '/api/admin/packer-control-summary',
    requireAuth,
    requireRoles('ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const state = loadState();
      const stuckThresholdMinutes = Math.max(5, Number(req.query.stuckMinutes || 60));
      const nowMs = Date.now();
      const locks = listAllPackingLocks();
      const lockMap = new Map(locks.map((l) => [l.orderId, l]));

      const activeOrders = state.orders.filter((o) => !o.isMergedChild && o.status !== 'CANCELLED');
      const pendingPacking = activeOrders.filter(
        (o) => (o.status === 'PENDING_PACKING' || o.status === 'APPROVED') && !lockMap.has(o.id) && !o.packerId && o.packingPriority !== 'HOLD'
      );
      const onHold = activeOrders.filter(
        (o) =>
          (o.packingPriority === 'HOLD' || (Boolean(o.packingHoldInfo?.heldAt) && !o.packingHoldInfo?.resumedAt)) &&
          !o.busyInvoiceNumber &&
          o.status !== 'DELIVERED'
      );
      const correctionRequired = activeOrders.filter(
        (o) => o.correctionRequired || o.status === 'PACKING_CORRECTION_PENDING'
      );
      const packingInProgress = activeOrders.filter(
        (o) =>
          o.status === 'PACKING_IN_PROGRESS' &&
          o.packingPriority !== 'HOLD' &&
          !onHold.some((h) => h.id === o.id)
      );
      const packedBillPending = activeOrders.filter(
        (o) => (o.status === 'PACKED' || o.status === 'PENDING_BILLING') && !o.busyInvoiceNumber && !o.correctionRequired
      );
      const forwardedOrders = activeOrders.filter((o) => (o.packingForwardHistory || []).length > 0);
      const stuckOrders = [...packingInProgress, ...onHold].filter((o) => {
        const refIso = o.packingHoldInfo?.heldAt || o.packingStartedAt || o.createdAt;
        const elapsedMin = Math.floor((nowMs - Date.parse(refIso || '')) / 60000);
        return Number.isFinite(elapsedMin) && elapsedMin >= stuckThresholdMinutes;
      });

      const packers = state.users.filter((u) => u.role === 'PACKER' && u.status === 'ACTIVE');
      const packerWorkload = packers.map((p) => {
        const myInProgress = packingInProgress.filter((o) => o.packerId === p.id || o.assignedPackerId === p.id);
        const myHold = onHold.filter((o) => o.packerId === p.id || o.assignedPackerId === p.id);
        const myCorrection = correctionRequired.filter((o) => o.packerId === p.id || o.assignedPackerId === p.id);
        const myBillPending = packedBillPending.filter((o) => o.packerId === p.id);
        return {
          packerId: p.id,
          packerName: p.name,
          employeeId: p.employeeId,
          inProgressCount: myInProgress.length,
          onHoldCount: myHold.length,
          correctionCount: myCorrection.length,
          billPendingCount: myBillPending.length,
          activeOrders: [...myInProgress, ...myHold, ...myCorrection].map((o) => ({
            id: o.id,
            orderNumber: o.orderNumber,
            retailerName: o.retailerName,
            village: o.village,
            status: o.status,
            packingStartedAt: o.packingStartedAt,
            holdReason: o.holdReason,
            correctionRequired: Boolean(o.correctionRequired),
          })),
        };
      });

      const mergeHistory = state.orders
        .filter((o) => o.isMergedMasterOrder)
        .map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          retailerName: o.retailerName,
          village: o.village,
          mergedAt: o.mergedAt || o.createdAt,
          mergedByName: o.mergedByName,
          mergedFromOrderNumbers: o.mergedFromOrderNumbers || [],
          mergedFromSources: o.mergedFromSources || [],
          status: o.status,
          busyInvoiceNumber: o.busyInvoiceNumber,
          totalAmount: o.totalAmount,
          itemCount: o.items.length,
        }));

      res.json({
        stuckThresholdMinutes,
        counts: {
          pendingPacking: pendingPacking.length,
          packingInProgress: packingInProgress.length,
          onHold: onHold.length,
          forwarded: forwardedOrders.length,
          correctionRequired: correctionRequired.length,
          packedBillPending: packedBillPending.length,
          stuckOrders: stuckOrders.length,
          mergedOrders: mergeHistory.length,
        },
        packerWorkload,
        stuckOrders: stuckOrders.map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          retailerName: o.retailerName,
          village: o.village,
          status: o.status,
          packerId: o.packerId,
          packerName: o.packerName,
          packingStartedAt: o.packingStartedAt,
          holdReason: o.holdReason,
          elapsedMinutes: Math.max(0, Math.floor((nowMs - Date.parse(o.packingHoldInfo?.heldAt || o.packingStartedAt || o.createdAt)) / 60000)),
        })),
        forwardedOrders: forwardedOrders.slice(0, 60).map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          retailerName: o.retailerName,
          currentPackerName: o.packerName,
          status: o.status,
          history: o.packingForwardHistory || [],
        })),
        correctionQueue: correctionRequired.map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          retailerName: o.retailerName,
          packerName: o.packerName,
          activeCorrectionQuery: o.activeCorrectionQuery,
          correctionQueryHistory: o.correctionQueryHistory || [],
        })),
        mergeHistory,
      });
    }
  );
}

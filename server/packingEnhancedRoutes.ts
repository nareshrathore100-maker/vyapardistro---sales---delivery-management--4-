import type { Express, Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import {
  loadState,
  saveState,
  buildBootstrapForUser,
  syncPackingSessionRow,
  recalculateOrderTotalsServer,
  updatePackingLockStatus,
  type DbState,
} from './db.ts';
import type { StoredUser } from './seedData.ts';
import { isAdminRole } from './rbac.ts';
import type {
  Order,
  OrderItem,
  BillerOrderModificationChange,
  PackingClarificationRequest,
  OrderDiscussionRecipientRole,
  OrderDiscussionThread,
  OrderDiscussionMessage,
} from '../src/types/index.ts';

type AuthedRequest = Request & { authUser?: StoredUser; authToken?: string };
type Middleware = (req: AuthedRequest, res: Response, next: NextFunction) => void;

export interface PackingEnhancedDeps {
  requireAuth: Middleware;
  requireRoles: (...roles: StoredUser['role'][]) => Middleware;
  pushAudit: (
    state: DbState,
    actor: Pick<StoredUser, 'id' | 'name' | 'role'>,
    actionType: any,
    actionTitle: string,
    description: string,
    meta?: Record<string, any>
  ) => void;
  pushNotif: (state: DbState, payload: any) => void;
  emitRealtimeEvent?: (eventType: string, payload: Record<string, any>) => void;
}

export function ensureOriginalOrderSnapshot(order: Order, actorName?: string): void {
  if (order.originalOrderSnapshot) return;
  order.originalOrderSnapshot = {
    capturedAt: order.createdAt || new Date().toISOString(),
    capturedByName: actorName || order.salesmanName || order.billerName || order.retailerName || 'System',
    orderMode: order.orderMode || 'MANUAL',
    totalAmount: order.originalTotalAmount ?? order.totalAmount ?? 0,
    items: (order.items || []).map((it) => ({
      productId: it.productId,
      productName: it.productName,
      company: it.company,
      unit: it.unit,
      casePack: it.casePack || 1,
      quantity: it.originalQuantity ?? it.quantity,
      cartons: it.originalCartons ?? it.cartons,
      pieces: it.originalPieces ?? it.pieces,
    })),
  };
  if (!order.currentOrderVersion) {
    order.currentOrderVersion = 1;
  }
}

export function isPackerAuthorizedForOrder(user: StoredUser, order: Order, state?: DbState): boolean {
  if (isAdminRole(user.role)) return true;
  if (user.role === 'BILLER') {
    const bpSet = state?.companySettings?.billingPackingSettings;
    if (bpSet && (bpSet.packerMode === 'PACKER_ONLY' || bpSet.selfPackingEnabled === false)) return false;
    if (user.billerPermissions && user.billerPermissions.selfPacking === false) return false;
    if (order.packedAt || order.packingCompletedAt || order.status === 'PACKED') return false;
    if (order.packerId && order.packerId !== user.id) return false;
    if (order.assignedPackerId && order.assignedPackerId !== user.id) return false;
    return true;
  }
  if (user.role !== 'PACKER') return false;
  if (!order.assignedPackerId && !order.packerId) return true;
  return order.assignedPackerId === user.id || order.packerId === user.id;
}

export function registerPackingEnhancedRoutes(app: Express, deps: PackingEnhancedDeps) {
  const { requireAuth, requireRoles, pushAudit, pushNotif, emitRealtimeEvent } = deps;

  // ===========================================================================
  // 1. BILLER / ADMIN ORDER MODIFICATION (PRESERVES ORIGINAL + VERSION DIFF)
  // ===========================================================================
  app.post('/api/orders/:id/biller-modify', requireAuth, requireRoles('BILLER', 'ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const order = state.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.status === 'DELIVERED' || order.status === 'CANCELLED') {
      res.status(400).json({ error: `Cannot modify order in ${order.status} status.` });
      return;
    }
    const reason = String(req.body?.reason || '').trim();
    if (!reason) {
      res.status(400).json({ error: 'Modification reason is mandatory.' });
      return;
    }
    const incomingItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (incomingItems.length === 0 && order.orderMode !== 'PHOTO') {
      res.status(400).json({ error: 'Modified order must retain at least one item.' });
      return;
    }

    ensureOriginalOrderSnapshot(order);
    const now = new Date().toISOString();
    const prevItems = [...(order.items || [])];
    const nextVersion = (order.currentOrderVersion || 1) + 1;
    const changes: BillerOrderModificationChange[] = [];
    const nextItems: OrderItem[] = [];

    for (const raw of incomingItems) {
      const productId = String(raw.productId || '').trim();
      const prod = state.products.find((p) => p.id === productId);
      const prev = prevItems.find((x) => x.productId === productId);
      if (!prod && !prev) {
        res.status(400).json({ error: `Product not found: ${productId}` });
        return;
      }
      const cp = prod?.casePack || prev?.casePack || 1;
      const cartons = raw.cartons !== undefined ? Math.max(0, Number(raw.cartons || 0)) : undefined;
      const pieces = raw.pieces !== undefined ? Math.max(0, Number(raw.pieces || 0)) : undefined;
      const newQty =
        raw.quantity !== undefined
          ? Math.max(0, Number(raw.quantity || 0))
          : Math.max(0, (cartons || 0) * cp + (pieces || 0));

      if (!prev) {
        if (newQty <= 0) continue;
        changes.push({
          productId,
          productName: prod!.name,
          changeType: 'ADDED',
          originalQty: 0,
          newQty,
          unit: prod!.unit,
        });
        nextItems.push({
          productId: prod!.id,
          productName: prod!.name,
          company: prod!.company,
          unit: prod!.unit,
          casePack: cp,
          cartons: Math.floor(newQty / cp),
          pieces: newQty % cp,
          originalQuantity: 0,
          quantity: newQty,
          rate: prod!.ratePerUnit || 0,
          total: Number((newQty * (prod!.ratePerUnit || 0)).toFixed(2)),
          billerAdded: true,
          billerModifiedQty: newQty,
          billerModifiedAt: now,
          billerModifiedBy: actor.name,
          quantityChangedBy: actor.name,
          quantityChangedAt: now,
          quantityChangeReason: reason,
        });
      } else if (newQty === 0 && raw.removed) {
        changes.push({
          productId,
          productName: prev.productName,
          changeType: 'REMOVED',
          originalQty: prev.quantity,
          newQty: 0,
          unit: prev.unit,
        });
        nextItems.push({
          ...prev,
          originalQuantity: prev.originalQuantity ?? prev.quantity,
          quantity: 0,
          cartons: 0,
          pieces: 0,
          billerRemoved: true,
          billerModifiedQty: 0,
          billerModifiedAt: now,
          billerModifiedBy: actor.name,
          removedDuringPacking: true,
          removedBy: actor.name,
          removedReason: reason,
          removedAt: now,
          packingStatus: 'REMOVED',
        });
      } else {
        if (newQty !== prev.quantity) {
          changes.push({
            productId,
            productName: prev.productName,
            changeType: 'MODIFIED',
            originalQty: prev.quantity,
            newQty,
            unit: prev.unit,
          });
        }
        nextItems.push({
          ...prev,
          originalQuantity: prev.originalQuantity ?? prev.quantity,
          quantity: newQty,
          cartons: Math.floor(newQty / cp),
          pieces: newQty % cp,
          total: Number((newQty * (prev.rate || prod?.ratePerUnit || 0)).toFixed(2)),
          billerModifiedQty: newQty !== prev.quantity ? newQty : prev.billerModifiedQty,
          billerModifiedAt: newQty !== prev.quantity ? now : prev.billerModifiedAt,
          billerModifiedBy: newQty !== prev.quantity ? actor.name : prev.billerModifiedBy,
          quantityChangedBy: newQty !== prev.quantity ? actor.name : prev.quantityChangedBy,
          quantityChangedAt: newQty !== prev.quantity ? now : prev.quantityChangedAt,
          quantityChangeReason: newQty !== prev.quantity ? reason : prev.quantityChangeReason,
        });
      }
    }

    // Track any items omitted entirely from payload as REMOVED
    for (const prev of prevItems) {
      if (!incomingItems.some((x: any) => String(x.productId) === prev.productId)) {
        changes.push({
          productId: prev.productId,
          productName: prev.productName,
          changeType: 'REMOVED',
          originalQty: prev.quantity,
          newQty: 0,
          unit: prev.unit,
        });
        nextItems.push({
          ...prev,
          originalQuantity: prev.originalQuantity ?? prev.quantity,
          quantity: 0,
          cartons: 0,
          pieces: 0,
          billerRemoved: true,
          billerModifiedQty: 0,
          billerModifiedAt: now,
          billerModifiedBy: actor.name,
          removedDuringPacking: true,
          removedBy: actor.name,
          removedReason: reason,
          removedAt: now,
          packingStatus: 'REMOVED',
        });
      }
    }

    order.originalTotalAmount = order.originalTotalAmount ?? order.totalAmount;
    order.items = nextItems;
    const recalc = recalculateOrderTotalsServer(order, state, false);
    order.subtotal = recalc.subtotal;
    order.schemeDiscount = recalc.schemeDiscount;
    order.taxAmount = recalc.taxAmount;
    order.totalAmount = recalc.totalAmount;
    order.currentOrderVersion = nextVersion;

    if (changes.length > 0) {
      order.billerModifications = [
        {
          id: `bmod-${Date.now()}`,
          orderVersion: nextVersion,
          billerId: actor.id,
          billerName: actor.name,
          billerRole: actor.role,
          changedAt: now,
          reason,
          changes,
        },
        ...(order.billerModifications || []),
      ];
      order.updatedDuringPacking = true;
      order.packingDiffSummary = changes
        .map((c) =>
          c.changeType === 'ADDED'
            ? `Added ${c.productName} (${c.newQty})`
            : c.changeType === 'REMOVED'
            ? `Removed ${c.productName}`
            : `${c.productName}: ${c.originalQty} → ${c.newQty}`
        )
        .join(' | ');
    }

    order.statusTimeline = [
      ...(order.statusTimeline || []),
      {
        step: 'BILLER_MODIFIED',
        label: `Order Modified (v${nextVersion}) by ${actor.name}: ${reason}`,
        timestamp: now,
        actorName: actor.name,
        note: order.packingDiffSummary,
      },
    ];

    pushNotif(state, {
      title: `Order Updated by ${actor.name}: ${order.orderNumber}`,
      message: `${changes.length} item change(s) saved (v${nextVersion}). Reason: ${reason}`,
      hindiMessage: `ऑर्डर ${order.orderNumber} में ${actor.name} द्वारा संशोधन (v${nextVersion}): ${reason}`,
      type: order.isEmergency ? 'EMERGENCY' : 'ORDER',
      targetRole: 'PACKER',
      targetUserId: order.assignedPackerId || order.packerId || undefined,
      relatedId: order.id,
    });

    pushAudit(state, actor, 'ORDER_MODIFY', `Biller Modified Order ${order.orderNumber} (v${nextVersion})`, reason, {
      module: 'ORDERS',
      relatedId: order.id,
      shopkeeperName: order.retailerName,
    });
    saveState(state);
    emitRealtimeEvent?.('ORDER_MODIFIED', { orderId: order.id, orderNumber: order.orderNumber, version: nextVersion });
    res.json({ order, bootstrap: buildBootstrapForUser(state, actor) });
  });

  // ===========================================================================
  // 2. EXPLICIT HOLD & RESUME PACKING (PRESERVES FULL PROGRESS & MATERIALS)
  // ===========================================================================
  app.post('/api/orders/:id/packing-hold', requireAuth, requireRoles('PACKER', 'BILLER', 'ADMIN'), (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const state = loadState();
    const order = state.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (user.role === 'PACKER' && !isPackerAuthorizedForOrder(user, order)) {
      res.status(403).json({ error: 'Only authorized Packer or Biller/Admin can put this order on hold.' });
      return;
    }
    if (
      order.isMergedChild ||
      Boolean(order.busyInvoiceNumber) ||
      ['BILLED_DISPATCHED', 'DELIVERY_SCHEDULED', 'OUT_FOR_DELIVERY', 'PARTIALLY_DELIVERED', 'DELIVERED', 'CANCELLED'].includes(order.status) ||
      order.deliveredAt
    ) {
      res.status(409).json({
        error: order.busyInvoiceNumber
          ? 'बिल बनने के बाद ऑर्डर को होल्ड नहीं किया जा सकता (Billing Complete — Locked)।'
          : `Order cannot be put on packing hold in ${order.status} state.`,
      });
      return;
    }

    const now = new Date().toISOString();
    const b = req.body || {};
    const holdReason = String(b.holdReason || '').trim();
    if (!holdReason || holdReason.length < 3) {
      res.status(400).json({ error: 'ऑर्डर होल्ड करने के लिए कारण (Mandatory Hold Reason) दर्ज करना अनिवार्य है।' });
      return;
    }
    const itemsDraft = Array.isArray(b.itemsDraft) ? b.itemsDraft : order.packingProgressDraft?.itemsDraft || [];
    const boxesPkg = Math.max(0, Number(b.boxesPackageCount ?? b.packedBoxesPackageCount ?? order.packedBoxesPackageCount ?? 0));
    const packetsPkg = Math.max(0, Number(b.packetsPackageCount ?? b.packedPacketsPackageCount ?? order.packedPacketsPackageCount ?? 0));
    const piecesPkg = Math.max(0, Number(b.piecesPackageCount ?? b.packedPiecesPackageCount ?? order.packedPiecesPackageCount ?? 0));

    const draft = {
      orderId: order.id,
      currentItemIndex: Math.max(0, Number(b.currentItemIndex || 0)),
      startedAt: order.packingStartedAt || now,
      lastSavedAt: now,
      itemsDraft,
      boxesCount: Math.max(0, Number(b.boxesCount ?? b.carton ?? order.packedBoxesCount ?? 0)),
      theliCount: Math.max(0, Number(b.theliCount ?? b.thaila ?? order.packedTheliCount ?? 0)),
      kattaCount: Math.max(0, Number(b.kattaCount ?? b.katta ?? order.packedKattaCount ?? 0)),
      otherCount: Math.max(0, Number(b.otherCount ?? b.loose ?? order.otherPackageCount ?? 0)),
      boxesPackageCount: boxesPkg,
      packetsPackageCount: packetsPkg,
      piecesPackageCount: piecesPkg,
      packingNotes: b.packingNotes ? String(b.packingNotes) : order.packingNotes,
    };

    if (!order.packingStartedAt) order.packingStartedAt = now;
    if (user.role === 'PACKER' && !order.packerId) {
      order.packerId = user.id;
      order.packerName = user.name;
      order.packerEmployeeId = user.employeeId;
      order.packerLoginId = user.username;
      order.assignedPackerId = user.id;
      order.assignedPackerName = user.name;
    }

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

    const oldPriority = order.packingPriority || (order.isEmergency ? 'URGENT' : 'NORMAL');
    order.packingPriority = 'HOLD';
    order.isHoldOrder = true;
    order.holdReason = holdReason;
    order.status = 'PACKING_IN_PROGRESS';
    order.packingHoldInfo = {
      ...(order.packingHoldInfo || {}),
      heldAt: now,
      heldById: user.id,
      heldByName: user.name,
      holdReason,
    };
    order.priorityHistory = [
      ...(order.priorityHistory || []),
      {
        id: `prio-${Date.now()}`,
        oldPriority,
        newPriority: 'HOLD',
        changedById: user.id,
        changedByName: user.name,
        changedByRole: user.role,
        changedAt: now,
        reason: holdReason,
      },
    ];
    order.statusTimeline = [
      ...(order.statusTimeline || []),
      {
        step: 'PACKING_HOLD',
        label: `Packing Put On Hold by ${user.name} (${holdReason})`,
        timestamp: now,
        actorName: user.name,
        note: holdReason,
      },
    ];

    order.packingLockStatus = 'ON_HOLD';
    updatePackingLockStatus(order.id, 'ON_HOLD');
    syncPackingSessionRow(order.id, order.packerId || user.id, draft);

    pushNotif(state, {
      title: `Packing On Hold: ${order.orderNumber}`,
      message: `${order.retailerName} held by ${user.name}: ${holdReason}`,
      hindiMessage: `ऑर्डर ${order.orderNumber} पैकिंग के दौरान होल्ड पर रखा गया: ${holdReason}`,
      type: 'ORDER',
      targetRole: 'BILLER',
      relatedId: order.id,
    });
    pushNotif(state, {
      title: `Packing On Hold: ${order.orderNumber}`,
      message: `${order.retailerName} held by ${user.name}: ${holdReason}`,
      hindiMessage: `ऑर्डर ${order.orderNumber} होल्ड पर रखा गया: ${holdReason}`,
      type: 'ORDER',
      targetRole: 'ADMIN',
      relatedId: order.id,
    });

    pushAudit(state, user, 'PACKING_HOLD', `Packing Put On Hold: ${order.orderNumber}`, holdReason, {
      module: 'PACKING',
      relatedId: order.id,
      badge: 'HOLD',
    });
    saveState(state);
    emitRealtimeEvent?.('PACKING_HOLD', { orderId: order.id, orderNumber: order.orderNumber, holdReason });
    res.json({ order, draft, bootstrap: buildBootstrapForUser(state, user) });
  });

  app.post('/api/orders/:id/packing-resume', requireAuth, requireRoles('PACKER', 'BILLER', 'ADMIN'), (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const state = loadState();
    const order = state.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (
      order.isMergedChild ||
      ['BILLED_DISPATCHED', 'DELIVERY_SCHEDULED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'PARTIALLY_DELIVERED', 'CANCELLED'].includes(order.status) ||
      order.busyInvoiceNumber ||
      order.deliveredAt
    ) {
      res.status(409).json({ error: 'बिल बनने या डिलीवर होने के बाद पैकिंग पुनः शुरू नहीं की जा सकती।' });
      return;
    }
    if (user.role === 'PACKER' && !isPackerAuthorizedForOrder(user, order)) {
      res.status(403).json({ error: 'Not authorized to resume packing for this order.' });
      return;
    }
    const now = new Date().toISOString();
    const resumedPriority = order.isEmergency ? 'URGENT' : 'NORMAL';
    order.packingPriority = resumedPriority;
    order.isHoldOrder = false;
    order.holdReason = undefined;
    order.status = 'PACKING_IN_PROGRESS';
    order.packingLockStatus = 'LOCKED';
    updatePackingLockStatus(order.id, 'LOCKED');
    if (user.role === 'PACKER' && !order.packerId) {
      order.packerId = user.id;
      order.packerName = user.name;
      order.packerEmployeeId = user.employeeId;
    }
    if (order.packingHoldInfo) {
      order.packingHoldInfo.resumedAt = now;
      order.packingHoldInfo.resumedById = user.id;
      order.packingHoldInfo.resumedByName = user.name;
    } else {
      order.packingHoldInfo = {
        heldAt: now,
        heldById: user.id,
        heldByName: user.name,
        resumedAt: now,
        resumedById: user.id,
        resumedByName: user.name,
      };
    }
    order.priorityHistory = [
      ...(order.priorityHistory || []),
      {
        id: `prio-${Date.now()}`,
        oldPriority: 'HOLD',
        newPriority: resumedPriority,
        changedById: user.id,
        changedByName: user.name,
        changedByRole: user.role,
        changedAt: now,
        reason: 'Packing resumed',
      },
    ];
    order.statusTimeline = [
      ...(order.statusTimeline || []),
      {
        step: 'PACKING_RESUMED',
        label: `Packing Resumed by ${user.name}`,
        timestamp: now,
        actorName: user.name,
      },
    ];
    pushAudit(state, user, 'PACKING_MODIFICATION', `Packing Resumed: ${order.orderNumber}`, `Resumed by ${user.name}`, {
      module: 'PACKING',
      relatedId: order.id,
    });
    saveState(state);
    emitRealtimeEvent?.('PACKING_RESUMED', { orderId: order.id, orderNumber: order.orderNumber });
    res.json({ order, draft: order.packingProgressDraft, bootstrap: buildBootstrapForUser(state, user) });
  });

  // ===========================================================================
  // 3. PACKER ISSUE / CLARIFICATION REPORTING & BILLER RESOLUTION WORKFLOW
  // ===========================================================================
  app.post('/api/orders/:id/packing-clarification', requireAuth, requireRoles('PACKER', 'ADMIN'), (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const state = loadState();
    const order = state.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (user.role === 'PACKER' && !isPackerAuthorizedForOrder(user, order)) {
      res.status(403).json({ error: 'Only authorized Packer can raise clarification on this order.' });
      return;
    }
    const b = req.body || {};
    const issueDescription = String(b.issueDescription || '').trim();
    const requiredClarification = String(b.requiredClarification || '').trim();
    const productName = String(b.productName || 'Order Level Issue').trim();
    if (!issueDescription || !requiredClarification) {
      res.status(400).json({ error: 'Issue description and required clarification are mandatory.' });
      return;
    }

    let safePhotoUrl: string | undefined;
    if (b.photoDataUrl) {
      const rawUrl = String(b.photoDataUrl).trim();
      if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(rawUrl)) {
        res.status(400).json({ error: 'Invalid clarification photo format. Use PNG/JPG/WEBP.' });
        return;
      }
      if (rawUrl.length > 6 * 1024 * 1024) {
        res.status(400).json({ error: 'Clarification photo must be under 5MB.' });
        return;
      }
      safePhotoUrl = rawUrl;
    }

    const now = new Date().toISOString();
    const clarif: PackingClarificationRequest = {
      id: `clar-${crypto.randomUUID().slice(0, 8)}`,
      orderId: order.id,
      orderNumber: order.orderNumber,
      productId: b.productId ? String(b.productId) : undefined,
      productName,
      originalQty: Number(b.originalQty ?? 0),
      modifiedQty: Number(b.modifiedQty ?? b.originalQty ?? 0),
      issueDescription,
      requiredClarification,
      photoUrl: safePhotoUrl,
      status: 'OPEN',
      submittedById: user.id,
      submittedByName: user.name,
      submittedAt: now,
      isEmergency: Boolean(order.isEmergency || order.packingPriority === 'URGENT'),
    };

    order.packingClarifications = [clarif, ...(order.packingClarifications || [])];
    order.status = 'PACKING_CORRECTION_PENDING';
    if (user.role === 'PACKER' && !order.packerId) {
      order.packerId = user.id;
      order.packerName = user.name;
    }
    order.statusTimeline = [
      ...(order.statusTimeline || []),
      {
        step: 'PACKING_CORRECTION_PENDING',
        label: `Sent Back to Biller for Clarification by ${user.name}: ${productName}`,
        timestamp: now,
        actorName: user.name,
        note: `${issueDescription} | Asked: ${requiredClarification}`,
      },
    ];

    const isUrgent = Boolean(order.isEmergency || order.packingPriority === 'URGENT');
    pushNotif(state, {
      title: `${isUrgent ? 'URGENT ' : ''}Biller Clarification Required: ${order.orderNumber}`,
      message: `${user.name} flagged ${productName}: ${issueDescription} (${requiredClarification})`,
      hindiMessage: `${isUrgent ? 'आपातकाल: ' : ''}पैकर ${user.name} ने ऑर्डर ${order.orderNumber} (${productName}) में बिलर स्पष्टीकरण मांगा है: ${issueDescription}`,
      type: isUrgent ? 'EMERGENCY' : 'BILLING',
      targetRole: 'BILLER',
      relatedId: order.id,
    });
    pushNotif(state, {
      title: `Clarification Requested: ${order.orderNumber}`,
      message: `${user.name} requested Biller clarification on ${productName}.`,
      hindiMessage: `ऑर्डर ${order.orderNumber} में बिलर स्पष्टीकरण अनुरोध दर्ज हुआ।`,
      type: isUrgent ? 'EMERGENCY' : 'ORDER',
      targetRole: 'ADMIN',
      relatedId: order.id,
    });

    pushAudit(state, user, 'PACKING_CORRECTION', `Sent Back to Biller: ${order.orderNumber}`, `${productName}: ${issueDescription}`, {
      module: 'PACKING',
      relatedId: order.id,
      badge: 'CLARIFICATION',
    });
    saveState(state);
    emitRealtimeEvent?.('PACKING_CLARIFICATION_OPENED', { orderId: order.id, orderNumber: order.orderNumber, clarification: clarif });
    res.status(201).json({ clarification: clarif, order, bootstrap: buildBootstrapForUser(state, user) });
  });

  app.post('/api/orders/:id/resolve-clarification', requireAuth, requireRoles('BILLER', 'ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const order = state.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const b = req.body || {};
    const clarId = b.clarificationId ? String(b.clarificationId) : undefined;
    const billerResponse = String(b.billerResponse || '').trim();
    if (!billerResponse) {
      res.status(400).json({ error: 'Biller response / clarification answer is required.' });
      return;
    }

    ensureOriginalOrderSnapshot(order);
    const now = new Date().toISOString();
    let updatedVersion = order.currentOrderVersion || 1;

    // If Biller also adjusts item quantities while resolving
    if (Array.isArray(b.updatedItems) && b.updatedItems.length > 0) {
      const prevItems = [...(order.items || [])];
      const changes: BillerOrderModificationChange[] = [];
      const nextItems: OrderItem[] = [];
      for (const raw of b.updatedItems) {
        const productId = String(raw.productId || '');
        const prod = state.products.find((p) => p.id === productId);
        const prev = prevItems.find((x) => x.productId === productId);
        if (!prod && !prev) continue;
        const cp = prod?.casePack || prev?.casePack || 1;
        const newQty = Math.max(0, Number(raw.quantity ?? 0));
        if (!prev) {
          if (newQty <= 0) continue;
          changes.push({ productId, productName: prod!.name, changeType: 'ADDED', originalQty: 0, newQty, unit: prod!.unit });
          nextItems.push({
            productId: prod!.id,
            productName: prod!.name,
            company: prod!.company,
            unit: prod!.unit,
            casePack: cp,
            cartons: Math.floor(newQty / cp),
            pieces: newQty % cp,
            originalQuantity: 0,
            quantity: newQty,
            rate: prod!.ratePerUnit || 0,
            total: Number((newQty * (prod!.ratePerUnit || 0)).toFixed(2)),
            billerAdded: true,
            billerModifiedQty: newQty,
            billerModifiedAt: now,
            billerModifiedBy: actor.name,
            quantityChangeReason: billerResponse,
          });
        } else {
          if (newQty !== prev.quantity) {
            changes.push({
              productId,
              productName: prev.productName,
              changeType: raw.removed ? 'REMOVED' : 'MODIFIED',
              originalQty: prev.quantity,
              newQty,
              unit: prev.unit,
            });
          }
          nextItems.push({
            ...prev,
            originalQuantity: prev.originalQuantity ?? prev.quantity,
            quantity: newQty,
            cartons: Math.floor(newQty / cp),
            pieces: newQty % cp,
            billerRemoved: Boolean(raw.removed),
            billerModifiedQty: newQty !== prev.quantity ? newQty : prev.billerModifiedQty,
            billerModifiedAt: newQty !== prev.quantity ? now : prev.billerModifiedAt,
            billerModifiedBy: newQty !== prev.quantity ? actor.name : prev.billerModifiedBy,
            quantityChangeReason: newQty !== prev.quantity ? billerResponse : prev.quantityChangeReason,
          });
        }
      }
      if (nextItems.length > 0) {
        order.items = nextItems;
        const recalc = recalculateOrderTotalsServer(order, state, false);
        order.subtotal = recalc.subtotal;
        order.schemeDiscount = recalc.schemeDiscount;
        order.taxAmount = recalc.taxAmount;
        order.totalAmount = recalc.totalAmount;
      }
      if (changes.length > 0) {
        updatedVersion += 1;
        order.currentOrderVersion = updatedVersion;
        order.billerModifications = [
          {
            id: `bmod-${Date.now()}`,
            orderVersion: updatedVersion,
            billerId: actor.id,
            billerName: actor.name,
            billerRole: actor.role,
            changedAt: now,
            reason: billerResponse,
            changes,
          },
          ...(order.billerModifications || []),
        ];
        order.updatedDuringPacking = true;
        order.packingDiffSummary = changes
          .map((c) => `${c.productName}: ${c.originalQty} → ${c.newQty}`)
          .join(' | ');
      }
    }

    order.packingClarifications = (order.packingClarifications || []).map((c) => {
      if ((clarId && c.id === clarId) || (!clarId && c.status === 'OPEN')) {
        return {
          ...c,
          status: 'RESOLVED' as const,
          billerResponse,
          resolvedById: actor.id,
          resolvedByName: actor.name,
          resolvedAt: now,
          versionAfterResolve: updatedVersion,
        };
      }
      return c;
    });

    const stillOpen = (order.packingClarifications || []).some((c) => c.status === 'OPEN');
    if (!stillOpen && order.status === 'PACKING_CORRECTION_PENDING') {
      order.status = order.packingStartedAt ? 'PACKING_IN_PROGRESS' : 'PENDING_PACKING';
      order.postBillCorrectionPending = false;
    }

    order.statusTimeline = [
      ...(order.statusTimeline || []),
      {
        step: 'CLARIFICATION_RESOLVED',
        label: `Biller Clarification Resolved by ${actor.name} (v${updatedVersion})`,
        timestamp: now,
        actorName: actor.name,
        note: billerResponse,
      },
    ];

    pushNotif(state, {
      title: `Clarification Answered: ${order.orderNumber}`,
      message: `${actor.name} responded: ${billerResponse}. Order ready for Packer completion.`,
      hindiMessage: `ऑर्डर ${order.orderNumber} पर ${actor.name} का जवाब प्राप्त हुआ: ${billerResponse}। कृपया पैकिंग पूर्ण करें।`,
      type: order.isEmergency ? 'EMERGENCY' : 'ORDER',
      targetRole: 'PACKER',
      targetUserId: order.packerId || order.assignedPackerId || undefined,
      relatedId: order.id,
    });

    pushAudit(state, actor, 'PACKING_CORRECTION', `Resolved Clarification: ${order.orderNumber}`, billerResponse, {
      module: 'BILLING',
      relatedId: order.id,
    });
    saveState(state);
    emitRealtimeEvent?.('PACKING_CLARIFICATION_RESOLVED', { orderId: order.id, orderNumber: order.orderNumber, version: updatedVersion });
    res.json({ order, bootstrap: buildBootstrapForUser(state, actor) });
  });

  // ===========================================================================
  // 4. CONTROLLED PRIORITY ESCALATION WITH HISTORY LOG
  // ===========================================================================
  app.post('/api/orders/:id/packing-priority-change', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const order = state.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const newPriority = String(req.body?.priority || 'NORMAL').toUpperCase() as 'URGENT' | 'TODAY_DELIVERY' | 'NORMAL' | 'HOLD';
    if (!['URGENT', 'TODAY_DELIVERY', 'NORMAL', 'HOLD'].includes(newPriority)) {
      res.status(400).json({ error: 'Invalid priority value.' });
      return;
    }
    const reason = String(req.body?.reason || '').trim();
    const oldPriority = order.packingPriority || (order.isEmergency ? 'URGENT' : 'NORMAL');
    const now = new Date().toISOString();

    order.packingPriority = newPriority;
    order.isEmergency = newPriority === 'URGENT';
    if (newPriority === 'HOLD' && reason) {
      order.holdReason = reason;
    } else if (newPriority !== 'HOLD') {
      order.holdReason = undefined;
    }
    order.priorityHistory = [
      {
        id: `prio-${Date.now()}`,
        oldPriority,
        newPriority,
        changedById: actor.id,
        changedByName: actor.name,
        changedByRole: actor.role,
        changedAt: now,
        reason: reason || `Changed from ${oldPriority} to ${newPriority}`,
      },
      ...(order.priorityHistory || []),
    ];
    order.statusTimeline = [
      ...(order.statusTimeline || []),
      {
        step: 'PRIORITY_CHANGED',
        label: `Priority changed ${oldPriority} → ${newPriority} by ${actor.name}`,
        timestamp: now,
        actorName: actor.name,
        note: reason || undefined,
      },
    ];

    if (newPriority === 'URGENT') {
      pushNotif(state, {
        title: `EMERGENCY ORDER ALERT: ${order.orderNumber}`,
        message: `${order.retailerName} (${order.village}) marked URGENT by ${actor.name}! Pack immediately.`,
        hindiMessage: `आपातकालीन पैकिंग अलर्ट: ${order.orderNumber} (${order.retailerName}) को तुरंत पैक करें!`,
        type: 'EMERGENCY',
        targetRole: 'PACKER',
        targetUserId: order.packerId || order.assignedPackerId || undefined,
        relatedId: order.id,
      });
    }

    pushAudit(state, actor, 'PACKING_MODIFICATION', `Priority Changed: ${order.orderNumber}`, `${oldPriority} → ${newPriority}${reason ? ` (${reason})` : ''}`, {
      module: 'PACKING',
      relatedId: order.id,
    });
    saveState(state);
    emitRealtimeEvent?.('ORDER_PRIORITY_CHANGED', { orderId: order.id, orderNumber: order.orderNumber, newPriority });
    res.json({ order, bootstrap: buildBootstrapForUser(state, actor) });
  });

  // ===========================================================================
  // 5. STRUCTURED ORDER DISCUSSION (PACKER <-> SALESMAN / BILLER / ADMIN)
  //    + STRICT RBAC VISIBILITY + AUTO-CLOSE ON DELIVERY
  // ===========================================================================
  const isSafeDiscussionPhoto = (val: unknown): string | undefined => {
    if (!val) return undefined;
    const str = String(val).trim();
    if (!str) return undefined;
    if (str.length > 7_500_000) return undefined;
    if (str.startsWith('data:image/png;base64,') || str.startsWith('data:image/jpeg;base64,') || str.startsWith('data:image/jpg;base64,') || str.startsWith('data:image/webp;base64,') || str.startsWith('/uploads/')) {
      return str;
    }
    return undefined;
  };

  const canViewDiscussionThread = (user: StoredUser, thread: OrderDiscussionThread, order: Order): boolean => {
    if (isAdminRole(user.role) || user.role === 'BILLER') return true;
    if (thread.createdById === user.id) return true;
    if (thread.recipientUserId && thread.recipientUserId === user.id) return true;
    if (!thread.recipientUserId && thread.recipientRole === user.role) {
      if (user.role === 'SALESMAN') {
        return !order.salesmanId || order.salesmanId === user.id;
      }
      return true;
    }
    if (user.role === 'PACKER' && (order.packerId === user.id || order.assignedPackerId === user.id)) {
      return true;
    }
    return false;
  };

  // Aggregated Order Discussions Hub across all orders (for Biller, Admin, Packer, Salesman)
  app.get(
    '/api/order-discussions',
    requireAuth,
    requireRoles('PACKER', 'SALESMAN', 'BILLER', 'ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const user = req.authUser!;
      const state = loadState();
      const search = String(req.query.search || '').trim().toLowerCase();
      const orderNumberFilter = String(req.query.orderNumber || '').trim().toLowerCase();
      const statusFilter = String(req.query.status || 'ALL').trim().toUpperCase();
      const roleFilter = String(req.query.role || 'ALL').trim().toUpperCase();

      const results: Array<{
        thread: OrderDiscussionThread;
        orderId: string;
        orderNumber: string;
        shopName: string;
        village: string;
        orderStatus: string;
        packerName: string;
        salesmanName: string;
        busyInvoiceNumber?: string;
        isBilled: boolean;
        isDelivered: boolean;
        canCreateNewDiscussion: boolean;
      }> = [];

      for (const order of state.orders) {
        if (!order.orderDiscussions || order.orderDiscussions.length === 0) continue;
        const isDelivered = order.status === 'DELIVERED' || Boolean(order.deliveredAt);
        const isBilled =
          Boolean(order.busyInvoiceNumber) ||
          ['BILLED_DISPATCHED', 'DELIVERY_SCHEDULED', 'OUT_FOR_DELIVERY', 'PARTIALLY_DELIVERED'].includes(order.status);

        for (const rawThread of order.orderDiscussions) {
          if (!canViewDiscussionThread(user, rawThread, order)) continue;
          const lastMsgObj = (rawThread.messages || [])[Math.max(0, (rawThread.messages || []).length - 1)];
          const normalizedStatus: 'ACTIVE' | 'CLOSED' =
            isDelivered || rawThread.status === 'CLOSED' ? 'CLOSED' : 'ACTIVE';
          const thread: OrderDiscussionThread = {
            ...rawThread,
            shopName: rawThread.shopName || order.retailerName,
            status: normalizedStatus,
            closedReason:
              normalizedStatus === 'CLOSED'
                ? rawThread.closedReason || (isDelivered ? 'AUTO_CLOSED_ON_DELIVERY' : undefined)
                : undefined,
            closedAt: normalizedStatus === 'CLOSED' ? rawThread.closedAt || order.deliveredAt : undefined,
            lastMessage: lastMsgObj?.message || rawThread.lastMessage,
            lastMessageAt: lastMsgObj?.createdAt || rawThread.lastMessageAt || rawThread.updatedAt || rawThread.createdAt,
          };

          if (statusFilter !== 'ALL' && thread.status !== statusFilter) continue;
          if (
            roleFilter !== 'ALL' &&
            thread.createdByRole !== roleFilter &&
            thread.recipientRole !== roleFilter
          ) {
            continue;
          }
          if (orderNumberFilter && !order.orderNumber.toLowerCase().includes(orderNumberFilter)) continue;
          if (search) {
            const hay = `${order.orderNumber} ${order.retailerName} ${order.village} ${thread.reason || ''} ${thread.productName || ''} ${thread.createdByName} ${thread.recipientUserName || ''} ${thread.lastMessage || ''}`.toLowerCase();
            if (!hay.includes(search)) continue;
          }

          results.push({
            thread,
            orderId: order.id,
            orderNumber: order.orderNumber,
            shopName: order.retailerName,
            village: order.village,
            orderStatus: order.status,
            packerName: order.packerName || order.assignedPackerName || 'Unassigned',
            salesmanName: order.salesmanName || '-',
            busyInvoiceNumber: order.busyInvoiceNumber,
            isBilled,
            isDelivered,
            canCreateNewDiscussion: !isBilled && !isDelivered,
          });
        }
      }

      results.sort((a, b) =>
        String(b.thread.lastMessageAt || b.thread.createdAt || '').localeCompare(
          String(a.thread.lastMessageAt || a.thread.createdAt || '')
        )
      );

      res.json({
        discussions: results,
        summary: {
          totalCount: results.length,
          activeCount: results.filter((r) => r.thread.status === 'ACTIVE').length,
          closedCount: results.filter((r) => r.thread.status === 'CLOSED').length,
        },
      });
    }
  );

  app.get(
    '/api/orders/:id/discussions',
    requireAuth,
    requireRoles('PACKER', 'SALESMAN', 'BILLER', 'ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const user = req.authUser!;
      const state = loadState();
      const order = state.orders.find((o) => o.id === req.params.id);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      const isDelivered = order.status === 'DELIVERED' || Boolean(order.deliveredAt);
      const isBilled =
        Boolean(order.busyInvoiceNumber) ||
        ['BILLED_DISPATCHED', 'DELIVERY_SCHEDULED', 'OUT_FOR_DELIVERY', 'PARTIALLY_DELIVERED'].includes(order.status);
      const allThreads = (order.orderDiscussions || []).map((t) => {
        const lastMsgObj = (t.messages || [])[Math.max(0, (t.messages || []).length - 1)];
        const base = {
          ...t,
          shopName: t.shopName || order.retailerName,
          lastMessage: lastMsgObj?.message || t.lastMessage,
          lastMessageAt: lastMsgObj?.createdAt || t.updatedAt,
        };
        return isDelivered && base.status !== 'CLOSED'
          ? { ...base, status: 'CLOSED' as const, closedReason: base.closedReason || 'AUTO_CLOSED_ON_DELIVERY', closedAt: base.closedAt || order.deliveredAt }
          : base;
      });
      const visible = allThreads.filter((t) => canViewDiscussionThread(user, t, order));
      res.json({
        orderId: order.id,
        orderNumber: order.orderNumber,
        shopName: order.retailerName,
        isBilled,
        canCreateNewDiscussion: !isBilled && !isDelivered,
        isDelivered,
        discussionsLocked: isDelivered,
        discussions: visible,
      });
    }
  );

  app.post(
    '/api/orders/:id/discussions',
    requireAuth,
    requireRoles('PACKER', 'SALESMAN', 'BILLER', 'ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const user = req.authUser!;
      const state = loadState();
      const order = state.orders.find((o) => o.id === req.params.id);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (order.status === 'DELIVERED' || Boolean(order.deliveredAt)) {
        res.status(409).json({
          error: 'यह Order डिलीवर हो चुका है, इसलिए इसकी चर्चा (Discussion) स्वतः बंद हो चुकी है। नई चर्चा शुरू नहीं की जा सकती।',
        });
        return;
      }
      if (
        Boolean(order.busyInvoiceNumber) ||
        ['BILLED_DISPATCHED', 'DELIVERY_SCHEDULED', 'OUT_FOR_DELIVERY', 'PARTIALLY_DELIVERED'].includes(order.status)
      ) {
        res.status(409).json({
          error: 'बिल बनने (Billing Complete) के बाद इस ऑर्डर पर नई चर्चा (New Discussion) शुरू नहीं की जा सकती — पुरानी Discussion History सुरक्षित है।',
          billingLocked: true,
        });
        return;
      }
      if (user.role === 'PACKER' && !isPackerAuthorizedForOrder(user, order)) {
        res.status(403).json({ error: 'केवल इस ऑर्डर का असाइन पैकर ही Order Discussion शुरू कर सकता है।' });
        return;
      }

      const b = req.body || {};
      const rawRole = String(b.recipientRole || (user.role === 'BILLER' ? 'PACKER' : 'BILLER')).toUpperCase();
      const recipientRole: OrderDiscussionRecipientRole =
        rawRole === 'SALESMAN' || rawRole === 'ADMIN' || rawRole === 'PACKER' ? rawRole : 'BILLER';
      const discussionReason = b.reason ? String(b.reason).trim() : undefined;
      const messageText = String(b.message || '').trim();
      if (!messageText || messageText.length < 2) {
        res.status(400).json({ error: 'कृपया चर्चा के लिए संदेश (Message) दर्ज करें।' });
        return;
      }
      if (b.photoUrl && !isSafeDiscussionPhoto(b.photoUrl)) {
        res.status(400).json({ error: 'केवल वैध फोटो (PNG/JPG/WEBP, अधिकतम 5MB) संलग्न की जा सकती है।' });
        return;
      }

      let recipientUserId = b.recipientUserId ? String(b.recipientUserId).trim() : undefined;
      let recipientUserName: string | undefined;
      if (recipientUserId) {
        const matchedUser = state.users.find((u) => u.id === recipientUserId && !u.isDisabled);
        if (matchedUser) {
          recipientUserId = matchedUser.id;
          recipientUserName = matchedUser.name;
        }
      } else if (recipientRole === 'SALESMAN' && order.salesmanId) {
        recipientUserId = order.salesmanId;
        recipientUserName = order.salesmanName;
      } else if (recipientRole === 'PACKER' && (order.packerId || order.assignedPackerId)) {
        recipientUserId = order.packerId || order.assignedPackerId;
        recipientUserName = order.packerName || order.assignedPackerName;
      }

      const productId = b.productId ? String(b.productId).trim() : undefined;
      const matchedItem = productId ? (order.items || []).find((i) => i.productId === productId) : undefined;
      const productName = matchedItem?.productName || (b.productName ? String(b.productName).trim() : undefined);
      const quantity = b.quantity !== undefined && b.quantity !== '' ? Math.max(0, Number(b.quantity)) : undefined;
      const unit = matchedItem?.packingUnit || matchedItem?.unit || (b.unit ? String(b.unit).trim() : undefined);
      const remarks = b.remarks ? String(b.remarks).trim() : undefined;
      const photoUrl = isSafeDiscussionPhoto(b.photoUrl);

      const now = new Date().toISOString();
      const firstMsg: OrderDiscussionMessage = {
        id: `odm-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        senderId: user.id,
        senderName: user.name,
        senderRole: user.role,
        message: messageText,
        productId,
        productName,
        quantity,
        unit,
        photoUrl,
        remarks,
        createdAt: now,
      };
      const thread: OrderDiscussionThread = {
        id: `odisc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        orderId: order.id,
        orderNumber: order.orderNumber,
        shopName: order.retailerName,
        reason: discussionReason,
        recipientRole,
        recipientUserId,
        recipientUserName: recipientUserName || (recipientRole === 'BILLER' ? 'Biller Desk' : recipientRole === 'ADMIN' ? 'Admin' : 'Salesman'),
        createdById: user.id,
        createdByName: user.name,
        createdByRole: user.role,
        productId,
        productName,
        quantity,
        unit,
        status: 'ACTIVE',
        lastMessage: messageText,
        lastMessageAt: now,
        createdAt: now,
        updatedAt: now,
        messages: [firstMsg],
      };

      order.orderDiscussions = [thread, ...(order.orderDiscussions || [])];
      order.statusTimeline = [
        ...(order.statusTimeline || []),
        {
          step: 'ORDER_DISCUSSION',
          label: `Discussion Started with ${thread.recipientUserName} (${recipientRole}) by ${user.name}`,
          timestamp: now,
          actorName: user.name,
          note: `${productName ? `[${productName}${quantity !== undefined ? ` x${quantity}` : ''}] ` : ''}${messageText}`,
        },
      ];

      pushNotif(state, {
        title: `Order Discussion: ${order.orderNumber}`,
        message: `${user.name} (${user.role}) messaged about ${order.orderNumber} (${order.retailerName})${productName ? ` · ${productName}` : ''}: ${messageText}`,
        hindiMessage: `ऑर्डर चर्चा (${order.orderNumber} - ${order.retailerName}): ${user.name} का संदेश — ${messageText}`,
        type: 'ORDER',
        targetRole: recipientRole,
        targetUserId: recipientUserId || undefined,
        relatedId: order.id,
      });
      if (recipientRole !== 'ADMIN') {
        pushNotif(state, {
          title: `Order Discussion Logged: ${order.orderNumber}`,
          message: `${user.name} → ${thread.recipientUserName}: ${messageText}`,
          hindiMessage: `ऑर्डर ${order.orderNumber} चर्चा: ${user.name} → ${thread.recipientUserName}`,
          type: 'ORDER',
          targetRole: 'ADMIN',
          relatedId: order.id,
        });
      }

      pushAudit(state, user, 'PACKING_MODIFICATION', `Order Discussion Created: ${order.orderNumber}`, `To ${recipientRole}${recipientUserName ? ` (${recipientUserName})` : ''}: ${messageText}`, {
        module: 'PACKING',
        relatedId: order.id,
      });
      saveState(state);
      emitRealtimeEvent?.('ORDER_DISCUSSION_UPDATED', { orderId: order.id, threadId: thread.id });
      res.status(201).json({ discussion: thread, bootstrap: buildBootstrapForUser(state, user) });
    }
  );

  app.post(
    '/api/orders/:id/discussions/:threadId/reply',
    requireAuth,
    requireRoles('PACKER', 'SALESMAN', 'BILLER', 'ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const user = req.authUser!;
      const state = loadState();
      const order = state.orders.find((o) => o.id === req.params.id);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (order.status === 'DELIVERED' || Boolean(order.deliveredAt)) {
        res.status(409).json({
          error: 'यह Order डिलीवर हो चुका है, इसलिए इसकी चर्चा (Discussion) स्वतः बंद हो चुकी है। नया उत्तर नहीं भेजा जा सकता।',
        });
        return;
      }
      const thread = (order.orderDiscussions || []).find((t) => t.id === req.params.threadId);
      if (!thread) {
        res.status(404).json({ error: 'Discussion thread not found.' });
        return;
      }
      if (!canViewDiscussionThread(user, thread, order)) {
        res.status(403).json({ error: 'आपको इस ऑर्डर चर्चा (Discussion) को देखने या उत्तर देने की अनुमति नहीं है।' });
        return;
      }
      if (thread.status === 'CLOSED') {
        res.status(409).json({ error: 'यह चर्चा बंद हो चुकी है (Closed Discussion)।' });
        return;
      }
      const b = req.body || {};
      const messageText = String(b.message || '').trim();
      if (!messageText || messageText.length < 1) {
        res.status(400).json({ error: 'कृपया उत्तर संदेश दर्ज करें।' });
        return;
      }
      if (b.photoUrl && !isSafeDiscussionPhoto(b.photoUrl)) {
        res.status(400).json({ error: 'केवल वैध फोटो (PNG/JPG/WEBP, अधिकतम 5MB) संलग्न की जा सकती है।' });
        return;
      }
      const now = new Date().toISOString();
      const reply: OrderDiscussionMessage = {
        id: `odm-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        senderId: user.id,
        senderName: user.name,
        senderRole: user.role,
        message: messageText,
        productId: b.productId ? String(b.productId) : undefined,
        productName: b.productName ? String(b.productName) : undefined,
        quantity: b.quantity !== undefined && b.quantity !== '' ? Math.max(0, Number(b.quantity)) : undefined,
        photoUrl: isSafeDiscussionPhoto(b.photoUrl),
        remarks: b.remarks ? String(b.remarks).trim() : undefined,
        createdAt: now,
      };
      thread.messages = [...(thread.messages || []), reply];
      thread.lastMessage = messageText;
      thread.lastMessageAt = now;
      thread.updatedAt = now;

      const notifyTargetUserId = user.id === thread.createdById ? thread.recipientUserId : thread.createdById;
      const notifyTargetRole = user.id === thread.createdById ? thread.recipientRole : thread.createdByRole;
      pushNotif(state, {
        title: `Reply on Order ${order.orderNumber}`,
        message: `${user.name} replied on ${order.orderNumber}: ${messageText}`,
        hindiMessage: `ऑर्डर ${order.orderNumber} चर्चा में ${user.name} का उत्तर: ${messageText}`,
        type: 'ORDER',
        targetRole: notifyTargetRole,
        targetUserId: notifyTargetUserId || undefined,
        relatedId: order.id,
      });

      saveState(state);
      emitRealtimeEvent?.('ORDER_DISCUSSION_UPDATED', { orderId: order.id, threadId: thread.id });
      res.json({ discussion: thread, reply, bootstrap: buildBootstrapForUser(state, user) });
    }
  );

  // ===========================================================================
  // 6. PACKER-WISE DAILY / WEEKLY / MONTHLY / CUSTOM PACKING REPORTS
  // ===========================================================================
  app.get('/api/packing/daily-report', requireAuth, requireRoles('PACKER', 'BILLER', 'ADMIN'), (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const state = loadState();
    const rangeParam = String(req.query.range || '').toUpperCase();
    const dateFilter = req.query.date ? String(req.query.date).slice(0, 10) : '';
    let startDate = req.query.startDate ? String(req.query.startDate).slice(0, 10) : '';
    let endDate = req.query.endDate ? String(req.query.endDate).slice(0, 10) : '';

    const todayStr = new Date().toISOString().slice(0, 10);
    if (rangeParam === 'TODAY') {
      startDate = todayStr;
      endDate = todayStr;
    } else if (rangeParam === 'YESTERDAY') {
      const y = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      startDate = y;
      endDate = y;
    } else if (rangeParam === 'THIS_WEEK') {
      const d = new Date();
      const day = d.getDay();
      const diff = day === 0 ? 6 : day - 1;
      const mon = new Date(d.getTime() - diff * 86400000).toISOString().slice(0, 10);
      startDate = mon;
      endDate = todayStr;
    } else if (rangeParam === 'THIS_MONTH') {
      startDate = `${todayStr.slice(0, 7)}-01`;
      endDate = todayStr;
    } else if (!startDate && !endDate && dateFilter) {
      startDate = dateFilter;
      endDate = dateFilter;
    }

    const packerIdFilter =
      user.role === 'PACKER'
        ? user.id
        : req.query.packerId
        ? String(req.query.packerId)
        : '';
    const sourceFilter = req.query.source ? String(req.query.source).toUpperCase() : '';
    const shopSearch = req.query.shopSearch ? String(req.query.shopSearch).trim().toLowerCase() : '';
    const villageFilter = req.query.village ? String(req.query.village).trim().toLowerCase() : '';
    const orderNumberFilter = req.query.orderNumber ? String(req.query.orderNumber).trim().toLowerCase() : '';
    const statusFilter = req.query.status ? String(req.query.status).trim().toUpperCase() : '';

    const eligible = state.orders.filter((o) => {
      if (o.status === 'PENDING_APPROVAL' || o.status === 'CANCELLED' || o.isMergedChild) return false;
      const refDate = (o.packingCompletedAt || o.packedAt || o.packingStartedAt || o.createdAt || '').slice(0, 10);
      if (startDate && refDate < startDate) return false;
      if (endDate && refDate > endDate) return false;
      if (packerIdFilter) {
        const owned = o.packerId === packerIdFilter || o.assignedPackerId === packerIdFilter;
        const involved = (o.packingForwardHistory || []).some(
          (f) => f.fromPackerId === packerIdFilter || f.toPackerId === packerIdFilter
        );
        if (!owned && !involved) return false;
      }
      if (sourceFilter && sourceFilter !== 'ALL') {
        const src = o.placedByRole || 'SALESMAN';
        if (sourceFilter === 'RETAILER' && src !== 'RETAILER') return false;
        if (sourceFilter === 'SALESMAN' && src !== 'SALESMAN') return false;
        if (sourceFilter === 'BILLER' && src !== 'BILLER' && src !== 'ADMIN') return false;
      }
      if (shopSearch && !(o.retailerName || '').toLowerCase().includes(shopSearch)) return false;
      if (villageFilter && villageFilter !== 'all' && !(o.village || '').toLowerCase().includes(villageFilter)) return false;
      if (orderNumberFilter && !(o.orderNumber || '').toLowerCase().includes(orderNumberFilter)) return false;
      if (statusFilter && statusFilter !== 'ALL') {
        if (statusFilter === 'BILLING_COMPLETE') {
          if (!o.busyInvoiceNumber || o.status === 'DELIVERED') return false;
        } else if (statusFilter === 'DELIVERED') {
          if (o.status !== 'DELIVERED') return false;
        } else if (statusFilter === 'ON_HOLD') {
          if (o.packingPriority !== 'HOLD') return false;
        } else if (statusFilter === 'CORRECTION') {
          if (!o.correctionRequired && o.status !== 'PACKING_CORRECTION_PENDING') return false;
        } else if (statusFilter === 'COMPLETED_PACKING') {
          if (!['PACKED', 'PENDING_BILLING'].includes(o.status) || o.busyInvoiceNumber) return false;
        } else if (o.status !== statusFilter) {
          return false;
        }
      }
      return true;
    });

    const isCompletedPacking = (o: Order) =>
      ['PACKED', 'PENDING_BILLING', 'BILLED_DISPATCHED', 'DELIVERY_SCHEDULED', 'OUT_FOR_DELIVERY', 'PARTIALLY_DELIVERED', 'DELIVERED'].includes(o.status);

    const completedList = eligible.filter(isCompletedPacking);
    const emergencyCompleted = completedList.filter((o) => o.isEmergency || o.packingPriority === 'URGENT');
    const onHoldList = eligible.filter((o) => o.packingPriority === 'HOLD' && !o.busyInvoiceNumber && o.status !== 'DELIVERED');
    const forwardedList = eligible.filter((o) => (o.packingForwardHistory || []).length > 0 || o.forwardedToBiller);
    const correctionList = eligible.filter(
      (o) => o.correctionRequired || o.status === 'PACKING_CORRECTION_PENDING' || (o.correctionQueryHistory || []).length > 0
    );
    const billingCompleteList = eligible.filter((o) => Boolean(o.busyInvoiceNumber) && o.status !== 'DELIVERED');
    const deliveredCompleteList = eligible.filter((o) => o.status === 'DELIVERED');
    const packedTodayList = completedList.filter((o) => (o.packingCompletedAt || o.packedAt || '').slice(0, 10) === todayStr);

    const durations = completedList
      .map((o) => o.packingDurationSeconds || 0)
      .filter((s) => s > 0);
    const avgPackingTimeSeconds =
      durations.length > 0 ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;

    const byPackerMap = new Map<
      string,
      {
        packerId: string;
        packerName: string;
        totalCompleted: number;
        emergencyCompleted: number;
        inProgressCount: number;
        holdCount: number;
        forwardedCount: number;
        correctionCount: number;
        billingCompleteCount: number;
        deliveredCount: number;
        totalCartons: number;
        totalBoxes: number;
        totalPackets: number;
        totalThaila: number;
        totalKatta: number;
        totalLoose: number;
        totalPieces: number;
        totalPackages: number;
        totalDurationSec: number;
        durationSamples: number;
      }
    >();

    for (const o of eligible) {
      const pid = o.packerId || o.assignedPackerId || 'unassigned';
      const pname = o.packerName || o.assignedPackerName || 'Unassigned Queue';
      if (!byPackerMap.has(pid)) {
        byPackerMap.set(pid, {
          packerId: pid,
          packerName: pname,
          totalCompleted: 0,
          emergencyCompleted: 0,
          inProgressCount: 0,
          holdCount: 0,
          forwardedCount: 0,
          correctionCount: 0,
          billingCompleteCount: 0,
          deliveredCount: 0,
          totalCartons: 0,
          totalBoxes: 0,
          totalPackets: 0,
          totalThaila: 0,
          totalKatta: 0,
          totalLoose: 0,
          totalPieces: 0,
          totalPackages: 0,
          totalDurationSec: 0,
          durationSamples: 0,
        });
      }
      const row = byPackerMap.get(pid)!;
      if ((o.packingForwardHistory || []).length > 0 || o.forwardedToBiller) row.forwardedCount += 1;
      if (o.correctionRequired || (o.correctionQueryHistory || []).length > 0) row.correctionCount += 1;
      if (Boolean(o.busyInvoiceNumber) && o.status !== 'DELIVERED') row.billingCompleteCount += 1;
      if (o.status === 'DELIVERED') row.deliveredCount += 1;

      if (isCompletedPacking(o)) {
        row.totalCompleted += 1;
        if (o.isEmergency || o.packingPriority === 'URGENT') row.emergencyCompleted += 1;
        row.totalCartons += o.packedBoxesCount || 0;
        row.totalBoxes += o.packedBoxesPackageCount || 0;
        row.totalPackets += o.packedPacketsPackageCount || 0;
        row.totalThaila += o.packedTheliCount || 0;
        row.totalKatta += o.packedKattaCount || 0;
        row.totalLoose += o.otherPackageCount || 0;
        row.totalPieces += o.packedPiecesPackageCount || 0;
        row.totalPackages += o.totalNagCount || 0;
        if (o.packingDurationSeconds && o.packingDurationSeconds > 0) {
          row.totalDurationSec += o.packingDurationSeconds;
          row.durationSamples += 1;
        }
      } else if (o.packingPriority === 'HOLD') {
        row.holdCount += 1;
      } else if (o.status === 'PACKING_IN_PROGRESS') {
        row.inProgressCount += 1;
      }
    }

    const packerWorkHistory = Array.from(byPackerMap.values()).map((r) => ({
      ...r,
      avgPackingTimeSeconds: r.durationSamples > 0 ? Math.round(r.totalDurationSec / r.durationSamples) : 0,
    }));

    res.json({
      summary: {
        range: rangeParam || (startDate || endDate ? 'CUSTOM' : 'ALL'),
        date: dateFilter || startDate || 'ALL',
        startDate: startDate || null,
        endDate: endDate || null,
        totalReceived: eligible.length,
        ordersPackedToday: packedTodayList.length,
        completed: completedList.length,
        emergencyCompleted: emergencyCompleted.length,
        onHold: onHoldList.length,
        forwarded: forwardedList.length,
        corrections: correctionList.length,
        billingComplete: billingCompleteList.length,
        deliveredComplete: deliveredCompleteList.length,
        awaitingClarification: eligible.filter((o) => o.status === 'PACKING_CORRECTION_PENDING').length,
        avgPackingTimeSeconds,
        materialsTotals: {
          carton: completedList.reduce((s, o) => s + (o.packedBoxesCount || 0), 0),
          boxes: completedList.reduce((s, o) => s + (o.packedBoxesPackageCount || 0), 0),
          packets: completedList.reduce((s, o) => s + (o.packedPacketsPackageCount || 0), 0),
          thaila: completedList.reduce((s, o) => s + (o.packedTheliCount || 0), 0),
          katta: completedList.reduce((s, o) => s + (o.packedKattaCount || 0), 0),
          loose: completedList.reduce((s, o) => s + (o.otherPackageCount || 0), 0),
          pieces: completedList.reduce((s, o) => s + (o.packedPiecesPackageCount || 0), 0),
          totalPackages: completedList.reduce((s, o) => s + (o.totalNagCount || 0), 0),
        },
      },
      packerWorkHistory,
      orders: eligible
        .slice()
        .sort((a, b) => Date.parse(b.packingCompletedAt || b.packedAt || b.createdAt || '') - Date.parse(a.packingCompletedAt || a.packedAt || a.createdAt || ''))
        .map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          retailerId: o.retailerId,
          retailerName: o.retailerName,
          village: o.village,
          placedByRole: o.placedByRole || 'SALESMAN',
          salesmanName: o.salesmanName,
          status: o.status,
          isEmergency: o.isEmergency,
          packingPriority: o.packingPriority || 'NORMAL',
          packerId: o.packerId || o.assignedPackerId || '',
          packerName: o.packerName || o.assignedPackerName || '-',
          activePackingRefNumber: o.activePackingRefNumber,
          busyInvoiceNumber: o.busyInvoiceNumber,
          busyInvoiceDate: o.busyInvoiceDate,
          deliveredAt: o.deliveredAt,
          deliveryBoyName: o.deliveryBoyName,
          totalItemsCount: (o.items || []).length,
          originalItemsCount: (o.items || []).filter((it) => !it.addedDuringPacking).length,
          addedItemsCount: (o.items || []).filter((it) => Boolean(it.addedDuringPacking)).length,
          removedItemsCount: (o.items || []).filter((it) => Boolean(it.removedDuringPacking) || ((it.packedQuantity ?? it.quantity) === 0 && (it.originalQuantity ?? it.quantity) > 0)).length,
          qtyChangesCount: (o.items || []).filter((it) => {
            if (it.addedDuringPacking || it.removedDuringPacking) return false;
            const orig = it.originalQuantity ?? it.quantity;
            const packed = it.packedQuantity ?? it.quantity;
            return packed !== orig;
          }).length,
          billingStatus: o.busyInvoiceNumber ? `Billed (${o.busyInvoiceNumber})` : 'Bill Pending',
          deliveredStatus: o.status === 'DELIVERED' ? 'Delivered Complete' : o.status === 'OUT_FOR_DELIVERY' ? 'Out For Delivery' : o.deliveryBoyId ? 'Delivery Assigned' : 'Pending',
          packedBoxesCount: o.packedBoxesCount || 0,
          packedBoxesPackageCount: o.packedBoxesPackageCount || 0,
          packedPacketsPackageCount: o.packedPacketsPackageCount || 0,
          packedPiecesPackageCount: o.packedPiecesPackageCount || 0,
          packedTheliCount: o.packedTheliCount || 0,
          packedKattaCount: o.packedKattaCount || 0,
          otherPackageCount: o.otherPackageCount || 0,
          totalNagCount: o.totalNagCount || 0,
          packingDurationSeconds: o.packingDurationSeconds || 0,
          packingNotes: o.packingNotes,
          createdAt: o.createdAt,
          packingClaimedAt: o.packingClaimedAt,
          packingStartedAt: o.packingStartedAt,
          initialPackingCompletedAt: o.initialPackingCompletedAt || o.packingCompletedAt || o.packedAt,
          packingCompletedAt: o.packingCompletedAt || o.packedAt,
          packingCompletionHistory: o.packingCompletionHistory || [],
          billerPackingDiffApprovalStatus: o.billerPackingDiffApprovalStatus || 'NOT_REQUIRED',
          customPackingUnitCounts: o.customPackingUnitCounts,
          items: (o.items || []).map((it) => {
            const ordQty = it.originalQuantity ?? it.quantity;
            const pQty = it.removedDuringPacking ? 0 : (it.packedQuantity ?? (isCompletedPacking(o) ? it.quantity : 0));
            return {
              productId: it.productId,
              productName: it.productName,
              orderedQty: ordQty,
              packedQty: pQty,
              unit: it.packingUnit || it.unit || 'Pcs',
              cartons: it.packedCartons ?? 0,
              boxes: it.packedBoxes ?? 0,
              packets: it.packedPackets ?? 0,
              nag: it.packedNag ?? 0,
              pieces: it.packedPieces ?? 0,
              shortQty: Math.max(0, ordQty - pQty),
              excessQty: Math.max(0, pQty - ordQty),
              removedDuringPacking: Boolean(it.removedDuringPacking),
              removedReason: it.removedReason || '',
              addedDuringPacking: Boolean(it.addedDuringPacking),
              addedReason: it.addedReason || '',
              remarks: it.packerNotes || it.packingNote || it.quantityChangeReason || it.cannotPackReason || it.addedReason || it.removedReason || '',
            };
          }),
        })),
    });
  });
}

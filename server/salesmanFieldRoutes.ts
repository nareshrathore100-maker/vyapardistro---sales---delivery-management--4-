import type { Express, NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import type {
  FieldKycStatus,
  KycDocType,
  Order,
  OrderItem,
  Retailer,
  SalesmanDaySession,
  SalesmanFieldDayClosing,
  ShopExpiryItem,
  ShopExpiryReport,
  ShopKycChecklistState,
  ShopKycProposedProfile,
  ShopKycRequest,
  ShopKycRequestStatus,
  ShopKycRequestSubmission,
  ShopKycRequestType,
  ShopKycUpdateRequest,
  ShopPhotoCategory,
  ShopPhotoHistoryEntry,
  ShopProductIssueReport,
  ShopProductIssueType,
  ShopProfileUpdateRequest,
  ShopProfileUpdateStatus,
  UserRole,
} from '../src/types/index.ts';
import type { StoredUser } from './seedData.ts';
import { isAdminRole } from './rbac.ts';
import {
  type DbState,
  buildBootstrapForUser,
  generateNextSeriesNumber,
  listKycDocSummariesForRetailer,
  loadState,
  recordEmployeeActivity,
  sanitizeRetailerForViewer,
  saveEncryptedKycDoc,
  saveState,
} from './db.ts';

type AuthedRequest = Request & { authUser?: StoredUser; authToken?: string };

interface SalesmanFieldRouteDeps {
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
}

const VALID_PHOTO_CATEGORIES: ShopPhotoCategory[] = ['FRONT_SHOP', 'NAME_BOARD', 'INTERIOR', 'ADDITIONAL'];
const VALID_KYC_DOC_TYPES: KycDocType[] = [
  'SHOP_PHOTO',
  'OWNER_PHOTO',
  'AADHAAR_FRONT',
  'AADHAAR_BACK',
  'PAN_CARD',
  'GST_CERTIFICATE',
];
const VALID_ISSUE_TYPES: ShopProductIssueType[] = [
  'DAMAGED_ITEM',
  'QUALITY_PROBLEM',
  'WRONG_PRODUCT',
  'SHORT_QUANTITY',
  'EXPIRED_ITEM',
  'NEAR_EXPIRY',
  'PACKAGING_PROBLEM',
  'OTHER',
];

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function resolveSalesmanBeatScope(state: DbState, salesmanId: string, dateIso: string) {
  const activeAssignments = (state.salesmanAreaAssignments || []).filter(
    (a) =>
      a.status === 'ACTIVE' &&
      (a.salesmanId === salesmanId || a.backupSalesmanId === salesmanId) &&
      (!a.assignmentDate || a.assignmentDate === dateIso)
  );
  const beatIdsSet = new Set<string>();
  const villageIdsSet = new Set<string>();
  const areaIdsSet = new Set<string>();
  const explicitShopIds = new Set<string>();

  activeAssignments.forEach((a) => {
    (a.beatIds || []).forEach((id) => beatIdsSet.add(id));
    (a.villageIds || []).forEach((id) => villageIdsSet.add(id));
    (a.areaIds || []).forEach((id) => areaIdsSet.add(id));
    (a.shopIds || []).forEach((id) => explicitShopIds.add(id));
  });

  (state.beats || []).forEach((b) => {
    if (b.assignedSalesmanId === salesmanId) beatIdsSet.add(b.id);
  });

  (state.villages || []).forEach((v) => {
    if (v.isActive !== false && v.assignedSalesmanId === salesmanId) villageIdsSet.add(v.id);
  });

  const assignedShops = (state.retailers || []).filter((r) => {
    if (r.status === 'BLOCKED') return false;
    return (
      r.assignedSalesmanId === salesmanId ||
      explicitShopIds.has(r.id) ||
      (r.beatId ? beatIdsSet.has(r.beatId) : false) ||
      (r.villageId ? villageIdsSet.has(r.villageId) : false) ||
      (r.areaId ? areaIdsSet.has(r.areaId) : false)
    );
  });

  const beatNames = Array.from(beatIdsSet)
    .map((id) => state.beats.find((b) => b.id === id)?.name)
    .filter((n): n is string => Boolean(n));

  const villageNamesSet = new Set<string>();
  Array.from(villageIdsSet).forEach((id) => {
    const v = state.villages.find((vl) => vl.id === id);
    if (v?.name) villageNamesSet.add(v.name);
  });
  assignedShops.forEach((s) => {
    if (s.village) villageNamesSet.add(s.village);
  });

  return {
    beatIds: Array.from(beatIdsSet),
    beatNames,
    villageIds: Array.from(villageIdsSet),
    villageNames: Array.from(villageNamesSet),
    assignedShopIds: assignedShops.map((s) => s.id),
    assignedShops,
  };
}

function validateSafeDataUrl(dataUrl: unknown, allowPdf = false): { mimeType: string; buffer: Buffer } | { error: string } {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    return { error: 'Invalid file format. Please capture or upload a valid image/PDF.' };
  }
  const match = dataUrl.match(/^data:([a-zA-Z0-9.+/-]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    return { error: 'Malformed base64 data URL.' };
  }
  const mimeType = match[1].toLowerCase();
  const allowedMimes = allowPdf
    ? ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf']
    : ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (!allowedMimes.includes(mimeType)) {
    return { error: `Unsupported file type: ${mimeType}` };
  }
  const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
  if (buffer.length < 32 || buffer.length > 6 * 1024 * 1024) {
    return { error: 'File size must be between 32 bytes and 6 MB.' };
  }
  return { mimeType, buffer };
}

function computeKycChecklist(
  retailer: Retailer,
  proposed: ShopKycProposedProfile,
  proposedPhotos: ShopPhotoHistoryEntry[],
  requiredDocs: KycDocType[]
): ShopKycChecklistState {
  const allPhotos = [...(retailer.shopPhotoHistory || []), ...proposedPhotos];
  const shopPhotoDone = Boolean(
    retailer.photoUrl || allPhotos.some((p) => p.category === 'FRONT_SHOP' && p.status !== 'REJECTED')
  );
  const nameBoardPhotoDone = allPhotos.some((p) => p.category === 'NAME_BOARD' && p.status !== 'REJECTED');
  const effLat = proposed.lat ?? retailer.lat;
  const effLng = proposed.lng ?? retailer.lng;
  const gpsCaptured = Boolean(
    Number.isFinite(effLat) && Number.isFinite(effLng) && (effLat !== 0 || effLng !== 0)
  );
  const ownerDetailsVerified = Boolean((proposed.ownerName || retailer.ownerName || '').trim().length >= 2);
  const mobileConfirmed = Boolean((proposed.phone || retailer.phone || '').replace(/\D/g, '').length >= 10);
  const addressChecked = Boolean(
    (proposed.address || retailer.address || '').trim().length >= 5 &&
      (proposed.village || retailer.village || '').trim().length >= 2
  );
  const existingDocTypes = new Set((retailer.kycDocuments || []).map((d) => d.docType));
  const reqDocs = requiredDocs.length > 0 ? requiredDocs : (['SHOP_PHOTO', 'AADHAAR_FRONT'] as KycDocType[]);
  const requiredDocsUploaded = reqDocs.every((dt) => existingDocTypes.has(dt) || (dt === 'SHOP_PHOTO' && shopPhotoDone));
  const businessDetailsChecked = Boolean(
    (proposed.shopName || retailer.shopName || '').trim().length >= 2 &&
      Boolean(proposed.businessType || retailer.businessType || proposed.pincode || retailer.pincode)
  );

  const items = [
    shopPhotoDone,
    nameBoardPhotoDone,
    gpsCaptured,
    ownerDetailsVerified,
    mobileConfirmed,
    addressChecked,
    requiredDocsUploaded,
    businessDetailsChecked,
  ];
  const completedCount = items.filter(Boolean).length;
  return {
    shopPhotoDone,
    nameBoardPhotoDone,
    gpsCaptured,
    ownerDetailsVerified,
    mobileConfirmed,
    addressChecked,
    requiredDocsUploaded,
    businessDetailsChecked,
    completedCount,
    totalCount: items.length,
    completionPercent: Math.round((completedCount / items.length) * 100),
  };
}

function buildFieldDayClosingSummary(state: DbState, salesman: StoredUser, dateIso: string) {
  const scope = resolveSalesmanBeatScope(state, salesman.id, dateIso);
  const assignedIds = new Set(scope.assignedShopIds);

  const todaySession = (state.salesmanDaySessions || []).find(
    (s) => s.salesmanId === salesman.id && s.date === dateIso
  );

  const todayVisits = (state.shopVisits || []).filter(
    (v) => v.salesmanId === salesman.id && (v.visitDate === dateIso || (v.startTime || '').slice(0, 10) === dateIso)
  );
  const visitedShopIds = new Set(todayVisits.map((v) => v.retailerId));
  const assignedVisitedCount = scope.assignedShopIds.filter((id) => visitedShopIds.has(id)).length;
  const notVisitedCount = Math.max(0, scope.assignedShopIds.length - assignedVisitedCount);

  const todayOrders = (state.orders || []).filter(
    (o) =>
      o.salesmanId === salesman.id &&
      o.status !== 'CANCELLED' &&
      (o.createdAt || '').slice(0, 10) === dateIso
  );
  const ordersReceivedCount = todayOrders.length;

  const shopClosedCount = todayVisits.filter((v) =>
    ['SHOP_CLOSED', 'TEMPORARILY_CLOSED', 'SHOP_PERMANENTLY_CLOSED'].includes(v.result)
  ).length;
  const shopkeeperBusyCount = todayVisits.filter((v) => v.result === 'CUSTOMER_BUSY').length;
  const outOfStationCount = todayVisits.filter((v) => v.result === 'SHOPKEEPER_OUT_OF_STATION').length;
  const noOrderVisitsCount = todayVisits.filter(
    (v) => !['ORDER_RECEIVED', 'ORDER_AND_PAYMENT', 'PAYMENT_COLLECTED'].includes(v.result)
  ).length;
  const outsideBeatVisitsCount = todayVisits.filter(
    (v) => v.visitType === 'OUTSIDE_BEAT' || !assignedIds.has(v.retailerId)
  ).length;

  const todayKycReqs = (state.shopKycUpdateRequests || []).filter(
    (k) => k.salesmanId === salesman.id && (k.submittedAt || '').slice(0, 10) === dateIso
  );
  const kycSubmittedCount = todayKycReqs.length;
  const kycCompletedCount = todayKycReqs.filter((k) => k.status === 'APPROVED').length;
  const pendingKycCount = scope.assignedShops.filter((s) => {
    const fk = s.fieldKycStatus;
    return (
      fk === 'REVERIFICATION_REQUIRED' ||
      fk === 'REJECTED_CORRECTION_REQUIRED' ||
      fk === 'KYC_PENDING' ||
      fk === 'KYC_NOT_STARTED' ||
      (!fk && s.kycStatus !== 'APPROVED')
    );
  }).length;

  const todayProductIssues = (state.shopProductIssues || []).filter(
    (i) => i.salesmanId === salesman.id && (i.createdAt || '').slice(0, 10) === dateIso
  );
  const todayExpiryReports = (state.shopExpiryReports || []).filter(
    (e) => e.salesmanId === salesman.id && (e.createdAt || '').slice(0, 10) === dateIso
  );

  // Order breakdown
  const hardBookPhotoOrdersCount = todayOrders.filter(
    (o) => o.orderMode === 'PHOTO' || o.orderSource === 'SALESMAN_PHOTO'
  ).length;
  const hardBookManualOrdersCount = todayOrders.filter(
    (o) => Boolean(o.convertedFromPhotoOrder) || Boolean((o.orderRemarks || '').includes('[HARD_BOOK_MANUAL]'))
  ).length;
  const quickOrdersCount = todayOrders.filter(
    (o) => Boolean((o.orderRemarks || '').includes('[QUICK_ORDER]'))
  ).length;
  const digitalOrdersCount = Math.max(
    0,
    todayOrders.length - hardBookPhotoOrdersCount - hardBookManualOrdersCount - quickOrdersCount
  );

  // Payment breakdown (strictly separate Cash / Online / Cheque / Verified vs Pending)
  const todayCollections = (state.salesmanCollectionEntries || []).filter(
    (c) =>
      c.salesmanId === salesman.id &&
      c.verificationStatus !== 'REJECTED' &&
      c.verificationStatus !== 'REVERSED' &&
      (c.collectedAt || '').slice(0, 10) === dateIso
  );
  const cashCollected = Number(
    todayCollections.filter((c) => c.mode === 'CASH').reduce((s, c) => s + Number(c.amount || 0), 0).toFixed(2)
  );
  const onlineCollected = Number(
    todayCollections
      .filter((c) => ['UPI', 'PHONEPE_QR', 'GPAY', 'PAYTM', 'NETBANKING', 'CARD'].includes(c.mode))
      .reduce((s, c) => s + Number(c.amount || 0), 0)
      .toFixed(2)
  );
  const chequeCollected = Number(
    todayCollections.filter((c) => c.mode === 'CHEQUE').reduce((s, c) => s + Number(c.amount || 0), 0).toFixed(2)
  );
  const otherCollected = Number(
    todayCollections
      .filter((c) => !['CASH', 'UPI', 'PHONEPE_QR', 'GPAY', 'PAYTM', 'NETBANKING', 'CARD', 'CHEQUE'].includes(c.mode))
      .reduce((s, c) => s + Number(c.amount || 0), 0)
      .toFixed(2)
  );
  const totalCollected = Number((cashCollected + onlineCollected + chequeCollected + otherCollected).toFixed(2));
  const verifiedCollected = Number(
    todayCollections
      .filter((c) => c.verificationStatus === 'VERIFIED')
      .reduce((s, c) => s + Number(c.amount || 0), 0)
      .toFixed(2)
  );
  const pendingVerificationCollected = Number(
    todayCollections
      .filter((c) => c.verificationStatus !== 'VERIFIED')
      .reduce((s, c) => s + Number(c.amount || 0), 0)
      .toFixed(2)
  );

  // Pending tasks & callbacks
  const myPendingFollowUps = (state.followUps || []).filter(
    (f) => f.salesmanId === salesman.id && f.status === 'PENDING'
  );
  const pendingCallbacksCount = myPendingFollowUps.filter((f) => f.followUpDate === dateIso).length;
  const overdueFollowUpsCount = myPendingFollowUps.filter((f) => f.followUpDate < dateIso).length;
  const pendingPaymentEntriesCount = todayCollections.filter((c) => c.verificationStatus !== 'VERIFIED').length;
  const pendingKycTasksCount = scope.assignedShops.filter((s) => s.fieldKycStatus === 'REVERIFICATION_REQUIRED').length;
  const pendingProductIssuesCount = todayProductIssues.filter((i) => i.status === 'SUBMITTED').length;

  const existingClosing = (state.salesmanFieldDayClosings || []).find(
    (c) => c.salesmanId === salesman.id && c.date === dateIso
  );

  return {
    date: dateIso,
    salesmanId: salesman.id,
    salesmanName: salesman.name,
    employeeId: salesman.employeeId,
    beatNames: scope.beatNames,
    villageNames: scope.villageNames,
    dayStartTime: todaySession?.startedAt,
    assignedShopsCount: scope.assignedShopIds.length,
    visitedShopsCount: assignedVisitedCount,
    notVisitedCount,
    ordersReceivedCount,
    noOrderVisitsCount,
    shopClosedCount,
    shopkeeperBusyCount,
    outOfStationCount,
    outsideBeatVisitsCount,
    kycCompletedCount,
    kycSubmittedCount,
    pendingKycCount,
    productIssuesCount: todayProductIssues.length,
    expiryReportsCount: todayExpiryReports.length,
    digitalOrdersCount,
    quickOrdersCount,
    hardBookPhotoOrdersCount,
    hardBookManualOrdersCount,
    totalOrdersCount: todayOrders.length,
    cashCollected,
    onlineCollected,
    chequeCollected,
    otherCollected,
    totalCollected,
    verifiedCollected,
    pendingVerificationCollected,
    pendingCallbacksCount,
    overdueFollowUpsCount,
    unvisitedShopsCount: notVisitedCount,
    pendingPaymentEntriesCount,
    pendingKycTasksCount,
    pendingProductIssuesCount,
    existingClosing: existingClosing || null,
    unvisitedShops: scope.assignedShops
      .filter((s) => !visitedShopIds.has(s.id))
      .map((s) => ({ id: s.id, shopName: s.shopName, ownerName: s.ownerName, village: s.village, phone: s.phone })),
    pendingCallbacks: myPendingFollowUps.filter((f) => f.followUpDate <= dateIso),
    todayCollections,
    todayOrders,
    todayVisits,
    todayKycReqs,
    todayProductIssues,
    todayExpiryReports,
  };
}

export function registerSalesmanFieldRoutes(app: Express, deps: SalesmanFieldRouteDeps): void {
  const { requireAuth, requireRoles, pushAudit, pushNotif } = deps;

  // =========================================================================
  // 1. START DAY / RESUME DAY (IDEMPOTENT PER DAY — ZERO DUPLICATES)
  // =========================================================================
  app.get('/api/salesman/day-session/today', requireAuth, requireRoles('SALESMAN', 'ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const targetSalesmanId = actor.role === 'SALESMAN' ? actor.id : String(req.query.salesmanId || actor.id);
    const dateIso = String(req.query.date || getTodayIso());
    const session = (state.salesmanDaySessions || []).find(
      (s) => s.salesmanId === targetSalesmanId && s.date === dateIso
    );
    const scope = resolveSalesmanBeatScope(state, targetSalesmanId, dateIso);
    res.json({ session: session || null, scope: { beatNames: scope.beatNames, villageNames: scope.villageNames, assignedShopCount: scope.assignedShopIds.length } });
  });

  app.post('/api/salesman/day-session/start', requireAuth, requireRoles('SALESMAN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const dateIso = getTodayIso();
    const nowIso = new Date().toISOString();
    const scope = resolveSalesmanBeatScope(state, actor.id, dateIso);

    if (!Array.isArray(state.salesmanDaySessions)) state.salesmanDaySessions = [];
    const existing = state.salesmanDaySessions.find((s) => s.salesmanId === actor.id && s.date === dateIso);

    const gpsRaw = req.body?.gps;
    let validGps: SalesmanDaySession['gpsStart'];
    if (gpsRaw && Number.isFinite(Number(gpsRaw.lat)) && Number.isFinite(Number(gpsRaw.lng))) {
      const lat = Number(gpsRaw.lat);
      const lng = Number(gpsRaw.lng);
      if ((lat !== 0 || lng !== 0) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        validGps = {
          lat,
          lng,
          accuracy: Number.isFinite(Number(gpsRaw.accuracy)) ? Math.round(Number(gpsRaw.accuracy)) : undefined,
          address: gpsRaw.address ? String(gpsRaw.address).slice(0, 180) : undefined,
        };
      }
    }

    let resumed = false;
    let session: SalesmanDaySession;
    if (existing) {
      resumed = true;
      existing.resumedCount = (existing.resumedCount || 0) + 1;
      existing.lastResumedAt = nowIso;
      existing.beatIds = scope.beatIds;
      existing.beatNames = scope.beatNames;
      existing.villageIds = scope.villageIds;
      existing.villageNames = scope.villageNames;
      existing.assignedShopIds = scope.assignedShopIds;
      if (!existing.gpsStart && validGps) existing.gpsStart = validGps;
      existing.updatedAt = nowIso;
      session = existing;
    } else {
      session = {
        id: `sday-${dateIso}-${actor.id}-${crypto.randomBytes(2).toString('hex')}`,
        salesmanId: actor.id,
        salesmanName: actor.name,
        employeeId: actor.employeeId,
        date: dateIso,
        startedAt: nowIso,
        resumedCount: 0,
        beatIds: scope.beatIds,
        beatNames: scope.beatNames,
        villageIds: scope.villageIds,
        villageNames: scope.villageNames,
        assignedShopIds: scope.assignedShopIds,
        gpsStart: validGps,
        status: 'ACTIVE',
        updatedAt: nowIso,
      };
      state.salesmanDaySessions.unshift(session);
    }

    // Also update live duty status on user record
    const storedUser = state.users.find((u) => u.id === actor.id);
    if (storedUser) {
      storedUser.dutyStatus = 'ON';
      if (validGps) {
        storedUser.currentLocation = {
          lat: validGps.lat,
          lng: validGps.lng,
          accuracy: validGps.accuracy,
          address: validGps.address || `GPS (${validGps.lat.toFixed(5)}, ${validGps.lng.toFixed(5)})`,
          updatedAt: nowIso,
        };
      }
    }

    recordEmployeeActivity(state, {
      employeeId: actor.id,
      employeeCode: actor.employeeId,
      employeeName: actor.name,
      employeeRole: 'SALESMAN',
      activityType: 'DUTY_STARTED',
      lat: validGps?.lat,
      lng: validGps?.lng,
      address: validGps?.address,
      remarks: resumed
        ? `Resumed field day #${session.resumedCount} (${scope.assignedShopIds.length} Beat Shops)`
        : `Started field day (${scope.beatNames.join(', ') || 'Assigned Beat'} · ${scope.assignedShopIds.length} Shops)`,
      timestamp: nowIso,
    });

    pushAudit(
      state,
      actor,
      'SALESMAN_DAY_SESSION',
      resumed ? `Resumed Day: ${actor.name}` : `Started Day: ${actor.name}`,
      `${dateIso} · Beats: ${scope.beatNames.join(', ') || 'Default'} · ${scope.assignedShopIds.length} Assigned Shops`
    );
    saveState(state);
    res.json({
      success: true,
      resumed,
      session,
      bootstrap: buildBootstrapForUser(state, storedUser || actor),
    });
  });

  // =========================================================================
  // 2. SHOP KYC & PROFILE UPDATE (SALESMAN SUBMISSION + ADMIN/BILLER APPROVAL + RE-VERIFICATION)
  // =========================================================================
  app.post('/api/salesman/shops/:id/kyc-update', requireAuth, requireRoles('SALESMAN', 'ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const retailer = state.retailers.find((r) => r.id === req.params.id);
    if (!retailer) {
      res.status(404).json({ error: 'Shopkeeper record not found.' });
      return;
    }

    // Backend conditional KYC enforcement: Salesman can submit KYC ONLY when Admin/Biller assigned a KYC request
    const b = req.body || {};
    let linkedKycRequest: ShopKycRequest | undefined;
    if (b.kycRequestId) {
      linkedKycRequest = (state.shopKycRequests || []).find(
        (kr) => kr.id === String(b.kycRequestId) && kr.retailerId === retailer.id
      );
    }
    if (!linkedKycRequest) {
      linkedKycRequest = (state.shopKycRequests || []).find(
        (kr) =>
          kr.retailerId === retailer.id &&
          (actor.role !== 'SALESMAN' || kr.assignedSalesmanId === actor.id) &&
          ['KYC_REQUESTED', 'IN_PROGRESS', 'REJECTED_CORRECTION_REQUIRED'].includes(kr.status)
      );
    }
    if (actor.role === 'SALESMAN') {
      if (!linkedKycRequest) {
        res.status(403).json({
          error: 'No active KYC request is assigned to you for this shop. Use Profile Update instead.',
        });
        return;
      }
      if (linkedKycRequest.assignedSalesmanId !== actor.id) {
        res.status(403).json({
          error: 'This KYC request is assigned to a different salesman.',
        });
        return;
      }
      if (!['KYC_REQUESTED', 'IN_PROGRESS', 'REJECTED_CORRECTION_REQUIRED'].includes(linkedKycRequest.status)) {
        res.status(400).json({
          error: `This KYC request is currently ${linkedKycRequest.status.replace(/_/g, ' ')} and cannot be resubmitted right now.`,
        });
        return;
      }
    }

    const nowIso = new Date().toISOString();

    // Validate village strictly from Admin/Biller Village Master (Salesman cannot invent villages)
    let resolvedVillageId = retailer.villageId;
    let resolvedVillageName = retailer.village;
    if (b.villageId !== undefined && String(b.villageId).trim()) {
      const targetVillage = state.villages.find((v) => v.id === String(b.villageId).trim() && v.isActive !== false);
      if (!targetVillage) {
        res.status(400).json({ error: 'Selected village must exist and be active in Admin Village Master.' });
        return;
      }
      resolvedVillageId = targetVillage.id;
      resolvedVillageName = targetVillage.name;
    }

    // Validate GPS if provided
    let nextLat: number | undefined;
    let nextLng: number | undefined;
    let nextAcc: number | undefined;
    if (b.lat !== undefined && b.lng !== undefined && b.lat !== '' && b.lng !== '') {
      const lat = Number(b.lat);
      const lng = Number(b.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
        res.status(400).json({ error: 'Invalid GPS coordinates provided.' });
        return;
      }
      nextLat = Number(lat.toFixed(6));
      nextLng = Number(lng.toFixed(6));
      if (Number.isFinite(Number(b.gpsAccuracy))) nextAcc = Math.round(Number(b.gpsAccuracy));
    }

    const isManualGpsCorrection = Boolean(b.isManualGpsCorrection);
    const gpsCorrectionReason = b.gpsCorrectionReason ? String(b.gpsCorrectionReason).trim() : undefined;
    if (isManualGpsCorrection && !gpsCorrectionReason) {
      res.status(400).json({ error: 'Manual GPS correction requires a brief reason.' });
      return;
    }

    // Validate & collect Shop Photographs (never silently overwrite old approved photos)
    const rawPhotos = Array.isArray(b.photos) ? b.photos : [];
    const proposedPhotos: ShopPhotoHistoryEntry[] = [];
    for (const item of rawPhotos) {
      const category = String(item?.category || 'FRONT_SHOP').toUpperCase() as ShopPhotoCategory;
      if (!VALID_PHOTO_CATEGORIES.includes(category)) continue;
      const checked = validateSafeDataUrl(item?.dataUrl, false);
      if ('error' in checked) {
        res.status(400).json({ error: `Shop photo (${category}): ${checked.error}` });
        return;
      }
      proposedPhotos.push({
        id: `sphoto-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        category,
        dataUrl: String(item.dataUrl),
        capturedAt: item.capturedAt ? String(item.capturedAt) : nowIso,
        capturedById: actor.id,
        capturedByName: actor.name,
        capturedByRole: actor.role,
        gpsLat: Number.isFinite(Number(item.gpsLat)) ? Number(item.gpsLat) : nextLat,
        gpsLng: Number.isFinite(Number(item.gpsLng)) ? Number(item.gpsLng) : nextLng,
        gpsAccuracy: Number.isFinite(Number(item.gpsAccuracy)) ? Math.round(Number(item.gpsAccuracy)) : nextAcc,
        status: 'PENDING_APPROVAL',
        remarks: item.remarks ? String(item.remarks).trim().slice(0, 200) : undefined,
      });
    }

    // Encrypt & save any uploaded KYC documents via existing AES-256-GCM kyc_documents table
    const rawDocs = Array.isArray(b.kycDocuments) ? b.kycDocuments : [];
    const uploadedDocIds: string[] = [];
    for (const docItem of rawDocs) {
      const docType = String(docItem?.docType || '').trim().toUpperCase() as KycDocType;
      if (!VALID_KYC_DOC_TYPES.includes(docType)) continue;
      const checked = validateSafeDataUrl(docItem?.dataUrl, true);
      if ('error' in checked) {
        res.status(400).json({ error: `KYC Document (${docType}): ${checked.error}` });
        return;
      }
      const saved = saveEncryptedKycDoc({
        retailerId: retailer.id,
        docType,
        originalName: String(docItem.originalName || `${docType.toLowerCase()}.${checked.mimeType.includes('pdf') ? 'pdf' : 'jpg'}`).slice(0, 120),
        mimeType: checked.mimeType,
        buffer: checked.buffer,
      });
      uploadedDocIds.push(saved.id);
    }
    if (uploadedDocIds.length > 0) {
      retailer.kycDocuments = listKycDocSummariesForRetailer(retailer.id);
    }

    const previousValues: ShopKycProposedProfile = {
      shopName: retailer.shopName,
      ownerName: retailer.ownerName,
      phone: retailer.phone,
      alternatePhone: retailer.alternatePhone,
      address: retailer.address,
      villageId: retailer.villageId,
      village: retailer.village,
      pincode: retailer.pincode,
      landmark: retailer.landmark,
      businessType: retailer.businessType,
      gstNumber: retailer.gstNumber,
      openingTime: retailer.openingTime,
      closingTime: retailer.closingTime,
      lat: retailer.lat,
      lng: retailer.lng,
      gpsAccuracy: retailer.gpsAccuracy,
    };

    const proposedValues: ShopKycProposedProfile = {
      shopName: b.shopName !== undefined ? String(b.shopName).trim() || retailer.shopName : retailer.shopName,
      ownerName: b.ownerName !== undefined ? String(b.ownerName).trim() || retailer.ownerName : retailer.ownerName,
      phone: b.phone !== undefined ? String(b.phone).trim() || retailer.phone : retailer.phone,
      alternatePhone: b.alternatePhone !== undefined ? String(b.alternatePhone).trim() : retailer.alternatePhone,
      address: b.address !== undefined ? String(b.address).trim() || retailer.address : retailer.address,
      villageId: resolvedVillageId,
      village: resolvedVillageName,
      pincode: b.pincode !== undefined ? String(b.pincode).trim() : retailer.pincode,
      landmark: b.landmark !== undefined ? String(b.landmark).trim() : retailer.landmark,
      businessType: b.businessType !== undefined ? String(b.businessType).trim() : retailer.businessType,
      gstNumber: b.gstNumber !== undefined ? String(b.gstNumber).trim().toUpperCase() : retailer.gstNumber,
      openingTime: b.openingTime !== undefined ? String(b.openingTime).trim() : retailer.openingTime,
      closingTime: b.closingTime !== undefined ? String(b.closingTime).trim() : retailer.closingTime,
      lat: nextLat ?? retailer.lat,
      lng: nextLng ?? retailer.lng,
      gpsAccuracy: nextAcc ?? retailer.gpsAccuracy,
      isManualGpsCorrection,
      gpsCorrectionReason,
    };

    const compareKeys: Array<keyof ShopKycProposedProfile> = [
      'shopName',
      'ownerName',
      'phone',
      'alternatePhone',
      'address',
      'village',
      'pincode',
      'landmark',
      'businessType',
      'gstNumber',
      'openingTime',
      'closingTime',
      'lat',
      'lng',
    ];
    const changedFields: string[] = compareKeys.filter(
      (k) => String(previousValues[k] ?? '') !== String(proposedValues[k] ?? '')
    );
    if (proposedPhotos.length > 0) changedFields.push('shopPhotos');
    if (uploadedDocIds.length > 0) changedFields.push('kycDocuments');

    // Append pending GPS audit entry if coordinates changed
    if (nextLat !== undefined && nextLng !== undefined && (nextLat !== retailer.lat || nextLng !== retailer.lng)) {
      if (!Array.isArray(retailer.gpsAuditHistory)) retailer.gpsAuditHistory = [];
      retailer.gpsAuditHistory.unshift({
        id: `gpsa-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        previousLat: retailer.lat,
        previousLng: retailer.lng,
        newLat: nextLat,
        newLng: nextLng,
        accuracy: nextAcc,
        isManualCorrection: isManualGpsCorrection,
        manualReason: gpsCorrectionReason,
        capturedAt: nowIso,
        capturedById: actor.id,
        capturedByName: actor.name,
        status: 'PENDING',
      });
    }

    // Append proposed photos as PENDING_APPROVAL to photo history (never replaces official photoUrl until approved)
    if (proposedPhotos.length > 0) {
      if (!Array.isArray(retailer.shopPhotoHistory)) retailer.shopPhotoHistory = [];
      retailer.shopPhotoHistory.unshift(...proposedPhotos);
    }

    const checklist = computeKycChecklist(
      retailer,
      proposedValues,
      proposedPhotos,
      state.companySettings.requiredShopKycDocs || ['SHOP_PHOTO', 'AADHAAR_FRONT']
    );

    const requestRecord: ShopKycUpdateRequest = {
      id: `kycreq-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      kycRequestId: linkedKycRequest?.id,
      retailerId: retailer.id,
      retailerCode: retailer.retailerCode,
      shopName: retailer.shopName,
      village: retailer.village,
      salesmanId: actor.id,
      salesmanName: actor.name,
      isReverification:
        linkedKycRequest?.requestType === 'RE_KYC' ||
        retailer.fieldKycStatus === 'REVERIFICATION_REQUIRED' ||
        Boolean(b.isReverification),
      status: 'SUBMITTED',
      previousValues,
      proposedValues,
      changedFields,
      proposedPhotos,
      uploadedDocIds,
      checklist,
      remarks: b.remarks ? String(b.remarks).trim().slice(0, 500) : undefined,
      submittedAt: nowIso,
    };

    if (!Array.isArray(state.shopKycUpdateRequests)) state.shopKycUpdateRequests = [];
    state.shopKycUpdateRequests.unshift(requestRecord);

    if (linkedKycRequest) {
      const submission: ShopKycRequestSubmission = {
        id: requestRecord.id,
        submissionNumber: (linkedKycRequest.submissions || []).length + 1,
        submittedById: actor.id,
        submittedByName: actor.name,
        submittedAt: nowIso,
        previousValues,
        proposedValues,
        changedFields,
        proposedPhotos,
        uploadedDocIds,
        checklist,
        remarks: requestRecord.remarks,
        reviewStatus: 'SUBMITTED_BY_SALESMAN',
      };
      if (!Array.isArray(linkedKycRequest.submissions)) linkedKycRequest.submissions = [];
      linkedKycRequest.submissions.unshift(submission);
      linkedKycRequest.latestSubmissionId = submission.id;
      linkedKycRequest.status = 'SUBMITTED_BY_SALESMAN';
      linkedKycRequest.updatedAt = nowIso;
    }

    // Update KYC workflow status WITHOUT silently overwriting official Retailer fields
    retailer.fieldKycStatus = 'SUBMITTED_BY_SALESMAN';
    if (!Array.isArray(retailer.kycHistory)) retailer.kycHistory = [];
    retailer.kycHistory.unshift({
      id: `kych-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      action: 'SUBMITTED',
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role,
      remarks: `Field KYC & Profile Update submitted (${changedFields.join(', ') || 'Verification Check'} · Checklist ${checklist.completedCount}/${checklist.totalCount})`,
      timestamp: nowIso,
    });

    (['ADMIN', 'BILLER'] as const).forEach((roleTarget) => {
      pushNotif(state, {
        title: `Shop KYC Submitted: ${retailer.shopName}`,
        message: `${actor.name} submitted KYC & profile updates (${changedFields.length} changes · ${checklist.completedCount}/${checklist.totalCount} checklist).`,
        hindiMessage: `${actor.name} ने ${retailer.shopName} का KYC एवं प्रोफ़ाइल अपडेट सत्यापन हेतु भेजा है।`,
        type: 'SHOPKEEPER_REQUEST',
        targetRole: roleTarget,
        relatedId: requestRecord.id,
      });
    });

    pushAudit(
      state,
      actor,
      'SHOP_KYC_UPDATE_SUBMIT',
      `Shop KYC Submitted: ${retailer.shopName}`,
      `Changed: ${changedFields.join(', ') || 'None'} · Checklist ${checklist.completedCount}/${checklist.totalCount}`,
      { retailerId: retailer.id, requestId: requestRecord.id }
    );
    saveState(state);
    res.status(201).json({
      success: true,
      request: requestRecord,
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  app.post('/api/admin/shop-kyc-updates/:id/review', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const kycReq = (state.shopKycUpdateRequests || []).find((r) => r.id === req.params.id);
    if (!kycReq) {
      res.status(404).json({ error: 'Shop KYC update request not found.' });
      return;
    }
    const retailer = state.retailers.find((r) => r.id === kycReq.retailerId);
    if (!retailer) {
      res.status(404).json({ error: 'Shopkeeper record not found.' });
      return;
    }

    const decision = String(req.body?.decision || '').trim().toUpperCase() as
      | 'UNDER_VERIFICATION'
      | 'APPROVE'
      | 'REJECT'
      | 'CORRECTION_REQUIRED';
    const reviewRemarks = String(req.body?.remarks || '').trim();
    if (!['UNDER_VERIFICATION', 'APPROVE', 'REJECT', 'CORRECTION_REQUIRED'].includes(decision)) {
      res.status(400).json({ error: 'Invalid review decision.' });
      return;
    }
    if ((decision === 'REJECT' || decision === 'CORRECTION_REQUIRED') && !reviewRemarks) {
      res.status(400).json({ error: 'Rejection or correction request requires a clear reason.' });
      return;
    }

    const nowIso = new Date().toISOString();
    kycReq.reviewedById = actor.id;
    kycReq.reviewedByName = actor.name;
    kycReq.reviewedByRole = actor.role;
    kycReq.reviewedAt = nowIso;
    kycReq.reviewRemarks = reviewRemarks || undefined;

    if (decision === 'UNDER_VERIFICATION') {
      kycReq.status = 'UNDER_VERIFICATION';
      retailer.fieldKycStatus = 'UNDER_VERIFICATION';
    } else if (decision === 'APPROVE') {
      kycReq.status = 'APPROVED';
      const p = kycReq.proposedValues;
      if (p.shopName) retailer.shopName = p.shopName;
      if (p.ownerName) retailer.ownerName = p.ownerName;
      if (p.phone) retailer.phone = p.phone;
      if (p.alternatePhone !== undefined) retailer.alternatePhone = p.alternatePhone;
      if (p.address) retailer.address = p.address;
      if (p.villageId) {
        const v = state.villages.find((vl) => vl.id === p.villageId);
        if (v) {
          retailer.villageId = v.id;
          retailer.village = v.name;
        }
      }
      if (p.pincode !== undefined) retailer.pincode = p.pincode;
      if (p.landmark !== undefined) retailer.landmark = p.landmark;
      if (p.businessType !== undefined) retailer.businessType = p.businessType;
      if (p.gstNumber !== undefined) retailer.gstNumber = p.gstNumber;
      if (p.openingTime !== undefined) retailer.openingTime = p.openingTime;
      if (p.closingTime !== undefined) retailer.closingTime = p.closingTime;

      if (p.lat !== undefined && p.lng !== undefined && Number.isFinite(p.lat) && Number.isFinite(p.lng)) {
        retailer.lat = p.lat;
        retailer.lng = p.lng;
        retailer.gpsAccuracy = p.gpsAccuracy;
        retailer.gpsVerifiedAt = nowIso;
        retailer.gpsVerifiedBy = actor.name;
        (retailer.gpsAuditHistory || []).forEach((g) => {
          if (g.status === 'PENDING' && g.newLat === p.lat && g.newLng === p.lng) {
            g.status = 'APPROVED';
            g.approvedById = actor.id;
            g.approvedByName = actor.name;
            g.approvedAt = nowIso;
          }
        });
      }

      // Archive previous approved front photo instead of deleting history, then promote new approved photo
      const reqPhotoIds = new Set((kycReq.proposedPhotos || []).map((ph) => ph.id));
      const approvedFront = (kycReq.proposedPhotos || []).find((ph) => ph.category === 'FRONT_SHOP');
      if (approvedFront) {
        if (retailer.photoUrl && retailer.photoUrl !== approvedFront.dataUrl) {
          if (!Array.isArray(retailer.shopPhotoHistory)) retailer.shopPhotoHistory = [];
          const alreadyArchived = retailer.shopPhotoHistory.some((h) => h.dataUrl === retailer.photoUrl);
          if (!alreadyArchived) {
            retailer.shopPhotoHistory.push({
              id: `sphoto-arch-${Date.now()}`,
              category: 'FRONT_SHOP',
              dataUrl: retailer.photoUrl,
              capturedAt: retailer.createdAt || nowIso,
              capturedById: 'system',
              capturedByName: 'Previous Approved Photo',
              capturedByRole: 'ADMIN',
              status: 'ARCHIVED',
            });
          }
        }
        retailer.photoUrl = approvedFront.dataUrl;
      }
      (retailer.shopPhotoHistory || []).forEach((ph) => {
        if (reqPhotoIds.has(ph.id)) ph.status = 'APPROVED';
      });
      (kycReq.proposedPhotos || []).forEach((ph) => {
        ph.status = 'APPROVED';
      });

      retailer.fieldKycStatus = 'APPROVED';
      retailer.kycStatus = 'APPROVED';
      retailer.kycRejectionReason = undefined;
      retailer.reverificationReason = undefined;
      retailer.reverificationDueDate = undefined;
    } else {
      kycReq.status = decision === 'REJECT' ? 'REJECTED' : 'CORRECTION_REQUIRED';
      retailer.fieldKycStatus = 'REJECTED_CORRECTION_REQUIRED';
      retailer.kycRejectionReason = reviewRemarks;
      const reqPhotoIds = new Set((kycReq.proposedPhotos || []).map((ph) => ph.id));
      (retailer.shopPhotoHistory || []).forEach((ph) => {
        if (reqPhotoIds.has(ph.id)) ph.status = 'REJECTED';
      });
      (retailer.gpsAuditHistory || []).forEach((g) => {
        if (g.status === 'PENDING') g.status = 'REJECTED';
      });
    }

    if (!Array.isArray(retailer.kycHistory)) retailer.kycHistory = [];
    retailer.kycHistory.unshift({
      id: `kych-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      action: decision === 'APPROVE' ? 'APPROVED' : decision === 'UNDER_VERIFICATION' ? 'UNDER_VERIFICATION' : 'REJECTED',
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role,
      remarks: reviewRemarks || `Field KYC ${decision}`,
      timestamp: nowIso,
    });

    pushNotif(state, {
      title: `Shop KYC ${decision}: ${retailer.shopName}`,
      message: `${actor.name} marked ${retailer.shopName} KYC update as ${decision}.${reviewRemarks ? ` Note: ${reviewRemarks}` : ''}`,
      hindiMessage: `${retailer.shopName} के KYC अपडेट पर ${actor.name} का निर्णय: ${decision}${reviewRemarks ? ` (${reviewRemarks})` : ''}`,
      type: 'SHOPKEEPER_REQUEST',
      targetUserId: kycReq.salesmanId,
      relatedId: kycReq.id,
    });

    pushAudit(
      state,
      actor,
      'SHOP_KYC_UPDATE_REVIEW',
      `Shop KYC ${decision}: ${retailer.shopName}`,
      reviewRemarks || `Reviewed ${kycReq.changedFields.join(', ')}`,
      { retailerId: retailer.id, requestId: kycReq.id }
    );
    saveState(state);
    res.json({ success: true, request: kycReq, bootstrap: buildBootstrapForUser(state, actor) });
  });

  app.post('/api/admin/shops/:id/assign-reverification', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const retailer = state.retailers.find((r) => r.id === req.params.id);
    if (!retailer) {
      res.status(404).json({ error: 'Shopkeeper record not found.' });
      return;
    }
    const reason = String(req.body?.reason || '').trim();
    if (!reason) {
      res.status(400).json({ error: 'Re-verification reason is mandatory.' });
      return;
    }
    const targetSalesmanId = String(req.body?.assignedSalesmanId || retailer.assignedSalesmanId || '').trim();
    const targetSalesman = state.users.find(
      (u) => u.id === targetSalesmanId && u.role === 'SALESMAN' && !u.isDisabled
    );
    const nowIso = new Date().toISOString();
    retailer.fieldKycStatus = 'KYC_REQUESTED';
    retailer.reverificationAssignedAt = nowIso;
    retailer.reverificationAssignedBy = actor.name;
    retailer.reverificationReason = reason;
    retailer.reverificationDueDate = req.body?.dueDate ? String(req.body.dueDate) : undefined;

    let createdKycRequest: ShopKycRequest | undefined;
    if (targetSalesman) {
      if (!Array.isArray(state.shopKycRequests)) state.shopKycRequests = [];
      const reqCount = state.shopKycRequests.length + 1;
      createdKycRequest = {
        id: `kyc-req-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        requestNumber: `KYC-${new Date().getFullYear()}-${String(reqCount).padStart(4, '0')}`,
        retailerId: retailer.id,
        retailerCode: retailer.retailerCode,
        shopName: retailer.shopName,
        village: retailer.village,
        requestType: 'RE_KYC',
        reason,
        requiredDocs: Array.isArray(req.body?.requiredDocs)
          ? req.body.requiredDocs.filter((d: unknown) => VALID_KYC_DOC_TYPES.includes(String(d) as KycDocType))
          : ['SHOP_PHOTO', 'AADHAAR_FRONT'],
        requiredFields: Array.isArray(req.body?.requiredFields)
          ? req.body.requiredFields.map((f: unknown) => String(f).trim()).filter(Boolean)
          : ['shopPhoto', 'gpsLocation', 'address'],
        dueDate: req.body?.dueDate ? String(req.body.dueDate) : undefined,
        requestedById: actor.id,
        requestedByName: actor.name,
        requestedByRole: actor.role,
        assignedSalesmanId: targetSalesman.id,
        assignedSalesmanName: targetSalesman.name,
        status: 'KYC_REQUESTED',
        submissions: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      state.shopKycRequests.unshift(createdKycRequest);
    }

    if (!Array.isArray(retailer.kycHistory)) retailer.kycHistory = [];
    retailer.kycHistory.unshift({
      id: `kych-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      action: 'REQUEST_MISSING_DOCS',
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role,
      remarks: `Re-KYC Requested: ${reason}`,
      timestamp: nowIso,
    });

    if (targetSalesman) {
      pushNotif(state, {
        title: `Shop KYC Request: ${retailer.shopName}`,
        message: `${actor.name} (${actor.role}) requested KYC/Re-KYC for ${retailer.shopName} (${retailer.village}). Reason: ${reason}`,
        hindiMessage: `${actor.name} ने ${retailer.shopName} (${retailer.village}) के लिए KYC अनुरोध भेजा है। कारण: ${reason}`,
        type: 'SHOPKEEPER_REQUEST',
        targetUserId: targetSalesman.id,
        relatedId: createdKycRequest?.id || retailer.id,
      });
    }

    pushAudit(state, actor, 'SHOP_REVERIFICATION_ASSIGN', `KYC Request Assigned: ${retailer.shopName}`, reason, {
      retailerId: retailer.id,
      kycRequestId: createdKycRequest?.id,
    });
    saveState(state);
    res.json({ success: true, retailer, request: createdKycRequest, bootstrap: buildBootstrapForUser(state, actor) });
  });

  // =========================================================================
  // 3. OFFICE MANUAL HARD BOOK ENTRY (LINKS TO PHOTO ORDER + PREVENTS DUPLICATES)
  // =========================================================================
  app.post('/api/salesman/hard-book-manual-order', requireAuth, requireRoles('SALESMAN', 'ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const b = req.body || {};
    const retailer = state.retailers.find((r) => r.id === String(b.retailerId || '').trim());
    if (!retailer) {
      res.status(404).json({ error: 'Selected Shopkeeper not found.' });
      return;
    }
    const rawItems = Array.isArray(b.items) ? b.items : [];
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'Please add at least one product item.' });
      return;
    }

    const formattedItems: OrderItem[] = [];
    for (const it of rawItems) {
      const prod = state.products.find((p) => p.id === String(it.productId || ''));
      const qty = Math.max(0, Number(it.quantity || 0));
      if (!prod || qty <= 0) continue;
      const unitRate = Number(prod.ratePerUnit || prod.mrp || 0);
      const lineTotal = Number((unitRate * qty).toFixed(2));
      formattedItems.push({
        productId: prod.id,
        productName: prod.name,
        company: prod.company,
        unit: prod.unit,
        casePack: prod.casePack,
        cartons: Number(it.cartons || 0),
        pieces: Number(it.pieces || qty),
        quantity: qty,
        originalQuantity: qty,
        rate: unitRate,
        total: lineTotal,
      });
    }
    if (formattedItems.length === 0) {
      res.status(400).json({ error: 'No valid product quantities provided.' });
      return;
    }

    const subtotal = Number(formattedItems.reduce((sum, item) => sum + item.total, 0).toFixed(2));
    const taxAmount = 0;
    const totalAmount = subtotal;

    const nowIso = new Date().toISOString();
    const todayIso = getTodayIso();
    const linkedPhotoOrderId = b.linkedPhotoOrderId ? String(b.linkedPhotoOrderId).trim() : '';

    // Case A: Convert/link an existing Hard Book Photo Order in-place (ZERO duplicate orders!)
    if (linkedPhotoOrderId) {
      const photoOrder = state.orders.find((o) => o.id === linkedPhotoOrderId);
      if (!photoOrder) {
        res.status(404).json({ error: 'Linked Hard Book Photo Order not found.' });
        return;
      }
      if (photoOrder.retailerId !== retailer.id) {
        res.status(400).json({ error: 'Linked Photo Order belongs to a different Shopkeeper.' });
        return;
      }
      if (photoOrder.convertedFromPhotoOrder || (photoOrder.items && photoOrder.items.length > 0 && photoOrder.orderMode === 'MANUAL')) {
        res.status(409).json({
          error: `Photo Order ${photoOrder.orderNumber} is already converted to a manual sales order. Duplicate entry blocked.`,
          existingOrderId: photoOrder.id,
          existingOrderNumber: photoOrder.orderNumber,
        });
        return;
      }

      // Preserve original photos visible to Biller & Packer while converting into common Packer workflow
      if (photoOrder.photoPages && !photoOrder.originalPhotoPages) {
        photoOrder.originalPhotoPages = [...photoOrder.photoPages];
      }
      photoOrder.items = formattedItems;
      photoOrder.orderMode = 'MANUAL';
      photoOrder.convertedFromPhotoOrder = true;
      photoOrder.convertedToSalesOrderAt = nowIso;
      photoOrder.convertedToSalesOrderById = actor.id;
      photoOrder.convertedToSalesOrderByName = actor.name;
      photoOrder.orderRemarks = [photoOrder.orderRemarks, '[HARD_BOOK_MANUAL]', b.remarks ? String(b.remarks).trim() : '']
        .filter(Boolean)
        .join(' · ');
      if (photoOrder.status === 'PENDING_APPROVAL') {
        photoOrder.status = 'PENDING_PACKING';
      }
      photoOrder.subtotal = subtotal;
      photoOrder.taxAmount = taxAmount;
      photoOrder.totalAmount = totalAmount;

      pushAudit(
        state,
        actor,
        'HARD_BOOK_MANUAL_LINK',
        `Hard Book Photo Converted: ${photoOrder.orderNumber}`,
        `${retailer.shopName} · ${formattedItems.length} items entered without creating duplicate order.`,
        { orderId: photoOrder.id, retailerId: retailer.id }
      );
      saveState(state);
      res.json({
        success: true,
        linkedExistingPhotoOrder: true,
        order: photoOrder,
        bootstrap: buildBootstrapForUser(state, actor),
      });
      return;
    }

    // Case B: New Manual Hard Book Entry — prevent accidental duplicate with today's open photo/manual order
    const duplicateCandidate = (state.orders || []).find(
      (o) =>
        o.retailerId === retailer.id &&
        o.status !== 'CANCELLED' &&
        (o.createdAt || '').slice(0, 10) === todayIso &&
        (o.orderMode === 'PHOTO' ||
          Boolean((o.orderRemarks || '').includes('[HARD_BOOK_MANUAL]')) ||
          (o.items.length === formattedItems.length &&
            o.items.every((it, idx) => it.productId === formattedItems[idx]?.productId && it.quantity === formattedItems[idx]?.quantity)))
    );

    if (duplicateCandidate && !b.confirmNotDuplicate) {
      res.status(409).json({
        error:
          duplicateCandidate.orderMode === 'PHOTO'
            ? `Today's Hard Book Photo Order (${duplicateCandidate.orderNumber}) already exists for ${retailer.shopName}. Link it instead of creating a duplicate order.`
            : `A matching order (${duplicateCandidate.orderNumber}) already exists today for ${retailer.shopName}. Confirm if this is a separate order.`,
        duplicateOrderId: duplicateCandidate.id,
        duplicateOrderNumber: duplicateCandidate.orderNumber,
        duplicateIsPhotoOrder: duplicateCandidate.orderMode === 'PHOTO',
      });
      return;
    }

    // Determine beat tag automatically without modifying shop's official beat assignment
    const scope = resolveSalesmanBeatScope(state, actor.id, todayIso);
    const inBeat = actor.role !== 'SALESMAN' || scope.assignedShopIds.includes(retailer.id);
    const orderCategory: Order['orderCategory'] =
      b.orderCategory === 'DIRECT_CALL' ? 'DIRECT_CALL' : inBeat ? 'BEAT_ORDER' : 'OUTSIDE_BEAT';

    const orderNumber = generateNextSeriesNumber('SALES_ORDER', 'ORD');
    const newOrder: Order = {
      id: `ord-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      orderNumber,
      retailerId: retailer.id,
      retailerName: retailer.shopName,
      retailerPhone: retailer.phone,
      village: retailer.village,
      beatId: retailer.beatId || '',
      salesmanId: actor.role === 'SALESMAN' ? actor.id : retailer.assignedSalesmanId || actor.id,
      salesmanName: actor.name,
      placedByRole: actor.role === 'SALESMAN' ? 'SALESMAN' : actor.role === 'BILLER' ? 'BILLER' : 'ADMIN',
      orderMode: 'MANUAL',
      orderSource: 'SALESMAN_MANUAL',
      orderSourceLabel: 'Salesman Order',
      orderCategory,
      items: formattedItems,
      photoPages: Array.isArray(b.photoPages) ? b.photoPages : undefined,
      originalPhotoPages: Array.isArray(b.photoPages) ? b.photoPages : undefined,
      orderRemarks: ['[HARD_BOOK_MANUAL]', b.remarks ? String(b.remarks).trim() : ''].filter(Boolean).join(' · '),
      subtotal,
      schemeDiscount: 0,
      taxAmount,
      totalAmount,
      status: 'PENDING_PACKING',
      isEmergency: Boolean(b.isEmergency),
      deliveryNotes: b.deliveryNotes ? String(b.deliveryNotes).trim() : undefined,
      createdAt: nowIso,
    };

    state.orders.unshift(newOrder);
    if (b.linkedCallbackId) {
      const fu = (state.followUps || []).find((f) => f.id === String(b.linkedCallbackId));
      if (fu) {
        fu.relatedOrderId = newOrder.id;
        fu.status = 'COMPLETED';
        fu.completionResult = 'ORDER_RECEIVED';
        fu.completedAt = nowIso;
        fu.completionNote = [fu.completionNote, `Linked Order ${newOrder.orderNumber}`].filter(Boolean).join(' · ');
      }
    }

    pushAudit(
      state,
      actor,
      'HARD_BOOK_MANUAL_ORDER',
      `Hard Book Manual Order: ${newOrder.orderNumber}`,
      `${retailer.shopName} · ${formattedItems.length} items · ${orderCategory}`,
      { orderId: newOrder.id, retailerId: retailer.id }
    );
    saveState(state);
    res.status(201).json({
      success: true,
      linkedExistingPhotoOrder: false,
      order: newOrder,
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  // =========================================================================
  // 4. SHOP PRODUCT ISSUE REPORTING (OLD ITEM / PRODUCT PROBLEM — NO STOCK/BILL MUTATION)
  // =========================================================================
  app.post('/api/salesman/product-issues', requireAuth, requireRoles('SALESMAN', 'ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const b = req.body || {};
    const retailer = state.retailers.find((r) => r.id === String(b.retailerId || '').trim());
    if (!retailer) {
      res.status(404).json({ error: 'Shopkeeper not found.' });
      return;
    }
    const issueType = String(b.issueType || 'OTHER').toUpperCase() as ShopProductIssueType;
    if (!VALID_ISSUE_TYPES.includes(issueType)) {
      res.status(400).json({ error: 'Invalid product issue type.' });
      return;
    }
    const product = b.productId ? state.products.find((p) => p.id === String(b.productId)) : undefined;
    const productName = String(b.productName || product?.name || '').trim();
    const description = String(b.description || '').trim();
    const qty = Math.max(1, Number(b.quantityAffected || 1));
    if (!productName || !description) {
      res.status(400).json({ error: 'Product name and issue description are required.' });
      return;
    }

    let safePhotoUrl: string | undefined;
    if (b.photoUrl) {
      const checked = validateSafeDataUrl(b.photoUrl, false);
      if ('error' in checked) {
        res.status(400).json({ error: `Issue photo: ${checked.error}` });
        return;
      }
      safePhotoUrl = String(b.photoUrl);
    }

    const nowIso = new Date().toISOString();
    const report: ShopProductIssueReport = {
      id: `iss-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      reportNumber: `MI-ISS-${nowIso.slice(0, 10).replace(/-/g, '')}-${String((state.shopProductIssues || []).length + 1).padStart(4, '0')}`,
      retailerId: retailer.id,
      retailerName: retailer.shopName,
      village: retailer.village,
      salesmanId: actor.id,
      salesmanName: actor.name,
      productId: product?.id,
      productName,
      companyBrand: String(b.companyBrand || product?.company || product?.brand || '').trim() || undefined,
      issueType,
      relatedOrderId: b.relatedOrderId ? String(b.relatedOrderId).trim() : undefined,
      relatedInvoiceNo: b.relatedInvoiceNo ? String(b.relatedInvoiceNo).trim() : undefined,
      quantityAffected: qty,
      unit: b.unit ? String(b.unit).trim() : product?.unit || 'Pcs',
      description,
      photoUrl: safePhotoUrl,
      remarks: b.remarks ? String(b.remarks).trim().slice(0, 400) : undefined,
      status: 'SUBMITTED',
      createdAt: nowIso,
    };

    if (!Array.isArray(state.shopProductIssues)) state.shopProductIssues = [];
    state.shopProductIssues.unshift(report);

    (['ADMIN', 'BILLER'] as const).forEach((roleTarget) => {
      pushNotif(state, {
        title: `Product Issue: ${retailer.shopName}`,
        message: `${actor.name} reported ${issueType.replace(/_/g, ' ')} on ${productName} (Qty: ${qty}).`,
        hindiMessage: `${actor.name} ने ${retailer.shopName} पर उत्पाद समस्या (${productName}) दर्ज की है।`,
        type: 'COMPLAINT',
        targetRole: roleTarget,
        relatedId: report.id,
      });
    });

    pushAudit(state, actor, 'SHOP_PRODUCT_ISSUE', `Product Issue: ${report.reportNumber}`, `${retailer.shopName} · ${productName} · ${issueType}`, {
      retailerId: retailer.id,
      reportId: report.id,
    });
    saveState(state);
    res.status(201).json({ success: true, report, bootstrap: buildBootstrapForUser(state, actor) });
  });

  app.patch('/api/admin/product-issues/:id', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const issue = (state.shopProductIssues || []).find((i) => i.id === req.params.id);
    if (!issue) {
      res.status(404).json({ error: 'Product issue report not found.' });
      return;
    }
    const nextStatus = String(req.body?.status || 'UNDER_REVIEW').toUpperCase() as ShopProductIssueReport['status'];
    if (!['SUBMITTED', 'UNDER_REVIEW', 'ACTION_TAKEN', 'CLOSED'].includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    issue.status = nextStatus;
    issue.reviewNote = req.body?.reviewNote ? String(req.body.reviewNote).trim() : issue.reviewNote;
    issue.reviewedById = actor.id;
    issue.reviewedByName = actor.name;
    issue.reviewedAt = new Date().toISOString();
    pushAudit(state, actor, 'SHOP_PRODUCT_ISSUE_REVIEW', `Issue ${issue.reportNumber}: ${nextStatus}`, issue.reviewNote || nextStatus, {
      reportId: issue.id,
    });
    saveState(state);
    res.json({ success: true, report: issue, bootstrap: buildBootstrapForUser(state, actor) });
  });

  // =========================================================================
  // 5. EXPIRY / NEAR EXPIRY REPORTING (MULTI-PRODUCT + AUTO REMAINING DAYS)
  // =========================================================================
  app.post('/api/salesman/expiry-reports', requireAuth, requireRoles('SALESMAN', 'ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const b = req.body || {};
    const retailer = state.retailers.find((r) => r.id === String(b.retailerId || '').trim());
    if (!retailer) {
      res.status(404).json({ error: 'Shopkeeper not found.' });
      return;
    }
    const rawItems = Array.isArray(b.items) ? b.items : [];
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'Please add at least one product to the Expiry Report.' });
      return;
    }

    const thresholdDays = Math.max(1, Number(state.companySettings.expirySoonThresholdDays || 30));
    const todayMs = new Date(getTodayIso()).getTime();
    const items: ShopExpiryItem[] = [];

    for (const row of rawItems) {
      const prod = row.productId ? state.products.find((p) => p.id === String(row.productId)) : undefined;
      const productName = String(row.productName || prod?.name || '').trim();
      const expiryDate = String(row.expiryDate || '').trim();
      if (!productName || !expiryDate || Number.isNaN(Date.parse(expiryDate))) {
        res.status(400).json({ error: 'Each expiry row requires a valid Product Name and Expiry Date.' });
        return;
      }
      let safePhoto: string | undefined;
      if (row.photoUrl) {
        const checked = validateSafeDataUrl(row.photoUrl, false);
        if ('error' in checked) {
          res.status(400).json({ error: `Expiry photo (${productName}): ${checked.error}` });
          return;
        }
        safePhoto = String(row.photoUrl);
      }
      const expMs = new Date(expiryDate.slice(0, 10)).getTime();
      const remainingDays = Math.ceil((expMs - todayMs) / 86400000);
      const expiryStatus: ShopExpiryItem['expiryStatus'] =
        remainingDays < 0 ? 'EXPIRED' : remainingDays <= thresholdDays ? 'EXPIRING_SOON' : 'SAFE';

      items.push({
        id: `expi-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        productId: prod?.id,
        productName,
        company: String(row.company || prod?.company || '').trim() || undefined,
        batchNumber: row.batchNumber ? String(row.batchNumber).trim() : undefined,
        mfgDate: row.mfgDate ? String(row.mfgDate).trim() : undefined,
        expiryDate: expiryDate.slice(0, 10),
        quantity: Math.max(1, Number(row.quantity || 1)),
        packSize: row.packSize ? String(row.packSize).trim() : prod?.packingSize || prod?.unit,
        photoUrl: safePhoto,
        remarks: row.remarks ? String(row.remarks).trim().slice(0, 240) : undefined,
        remainingDays,
        expiryStatus,
      });
    }

    const nowIso = new Date().toISOString();
    const report: ShopExpiryReport = {
      id: `exp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      reportNumber: `MI-EXP-${nowIso.slice(0, 10).replace(/-/g, '')}-${String((state.shopExpiryReports || []).length + 1).padStart(4, '0')}`,
      retailerId: retailer.id,
      retailerName: retailer.shopName,
      village: retailer.village,
      salesmanId: actor.id,
      salesmanName: actor.name,
      thresholdDaysUsed: thresholdDays,
      items,
      remarks: b.remarks ? String(b.remarks).trim().slice(0, 400) : undefined,
      status: 'SUBMITTED',
      createdAt: nowIso,
    };

    if (!Array.isArray(state.shopExpiryReports)) state.shopExpiryReports = [];
    state.shopExpiryReports.unshift(report);

    (['ADMIN', 'BILLER'] as const).forEach((roleTarget) => {
      pushNotif(state, {
        title: `Expiry Report: ${retailer.shopName}`,
        message: `${actor.name} submitted ${items.length} expiry/near-expiry item(s) for ${retailer.shopName}.`,
        hindiMessage: `${actor.name} ने ${retailer.shopName} से ${items.length} उत्पादों की एक्सपायरी रिपोर्ट भेजी है।`,
        type: 'RETURN',
        targetRole: roleTarget,
        relatedId: report.id,
      });
    });

    pushAudit(state, actor, 'SHOP_EXPIRY_REPORT', `Expiry Report: ${report.reportNumber}`, `${retailer.shopName} · ${items.length} items`, {
      retailerId: retailer.id,
      reportId: report.id,
    });
    saveState(state);
    res.status(201).json({ success: true, report, bootstrap: buildBootstrapForUser(state, actor) });
  });

  app.patch('/api/admin/expiry-reports/:id', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const report = (state.shopExpiryReports || []).find((e) => e.id === req.params.id);
    if (!report) {
      res.status(404).json({ error: 'Expiry report not found.' });
      return;
    }
    const nextStatus = String(req.body?.status || 'UNDER_REVIEW').toUpperCase() as ShopExpiryReport['status'];
    if (!['SUBMITTED', 'UNDER_REVIEW', 'ACTION_TAKEN', 'CLOSED'].includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    report.status = nextStatus;
    report.reviewNote = req.body?.reviewNote ? String(req.body.reviewNote).trim() : report.reviewNote;
    report.reviewedById = actor.id;
    report.reviewedByName = actor.name;
    report.reviewedAt = new Date().toISOString();
    pushAudit(state, actor, 'SHOP_EXPIRY_REPORT_REVIEW', `Expiry ${report.reportNumber}: ${nextStatus}`, report.reviewNote || nextStatus, {
      reportId: report.id,
    });
    saveState(state);
    res.json({ success: true, report, bootstrap: buildBootstrapForUser(state, actor) });
  });

  // =========================================================================
  // 6. SALESMAN FIELD DAY CLOSING & BILLER VERIFICATION
  // =========================================================================
  app.get('/api/salesman/field-day-closing/preview', requireAuth, requireRoles('SALESMAN', 'ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const dateIso = String(req.query.date || getTodayIso());
    const targetSalesmanId = actor.role === 'SALESMAN' ? actor.id : String(req.query.salesmanId || actor.id);
    const salesman = state.users.find((u) => u.id === targetSalesmanId) || actor;
    const summary = buildFieldDayClosingSummary(state, salesman, dateIso);
    res.json({ summary });
  });

  app.post('/api/salesman/field-day-closing', requireAuth, requireRoles('SALESMAN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const b = req.body || {};
    const dateIso = String(b.date || getTodayIso());
    const nowIso = new Date().toISOString();

    if (!Array.isArray(state.salesmanFieldDayClosings)) state.salesmanFieldDayClosings = [];
    const existing = state.salesmanFieldDayClosings.find(
      (c) => c.salesmanId === actor.id && c.date === dateIso
    );
    if (existing && existing.isLocked && existing.status !== 'REJECTED' && existing.status !== 'CORRECTION_REQUIRED') {
      res.status(409).json({
        error: `Day Closing ${existing.closingNumber} for ${dateIso} is already submitted and locked (${existing.status}).`,
        closing: existing,
      });
      return;
    }

    const summary = buildFieldDayClosingSummary(state, actor, dateIso);
    const cashPhysicallyAvailable = Math.max(0, Number(b.cashPhysicallyAvailable ?? summary.cashCollected));
    const cashSubmittedToBiller = Math.max(0, Number(b.cashSubmittedToBiller ?? cashPhysicallyAvailable));
    const cashDifference = Number((summary.cashCollected - cashSubmittedToBiller).toFixed(2));
    const unsubmittedDraftsCount = Math.max(0, Number(b.unsubmittedDraftsCount || 0));
    const carryForwardReason = b.carryForwardReason ? String(b.carryForwardReason).trim() : '';

    const hasPendingWork =
      summary.pendingCallbacksCount > 0 ||
      summary.overdueFollowUpsCount > 0 ||
      summary.unvisitedShopsCount > 0 ||
      unsubmittedDraftsCount > 0;
    if (hasPendingWork && !carryForwardReason) {
      res.status(400).json({
        error: 'Pending tasks / callbacks / unvisited shops exist. Please enter a carry-forward reason before submitting Day Closing.',
      });
      return;
    }
    if (Math.abs(cashDifference) > 0.01 && !String(b.handoverRemarks || b.remarks || '').trim()) {
      res.status(400).json({
        error: `Cash difference of ₹${Math.abs(cashDifference).toLocaleString('en-IN')} detected. Please explain in handover remarks.`,
      });
      return;
    }

    // Create a SEPARATE Cash Handover record if cash was collected or submitted (never counted as a 2nd customer payment!)
    let cashHandoverId = existing?.cashHandoverId;
    if ((summary.cashCollected > 0 || cashSubmittedToBiller > 0) && !cashHandoverId) {
      const handoverNum = `MI/HND/${dateIso.replace(/-/g, '')}/${String((state.cashHandoverRecords || []).length + 1).padStart(3, '0')}`;
      const newHandover = {
        id: `hnd-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        handoverNumber: handoverNum,
        employeeId: actor.id,
        employeeCode: actor.employeeId,
        employeeName: actor.name,
        employeeRole: 'SALESMAN' as const,
        date: dateIso,
        handoverDate: dateIso,
        collectionEntryIds: summary.todayCollections.filter((c) => c.mode === 'CASH').map((c) => c.id),
        expectedCashAmount: summary.cashCollected,
        submittedCashAmount: cashSubmittedToBiller,
        discrepancyAmount: Number((cashSubmittedToBiller - summary.cashCollected).toFixed(2)),
        remarks: String(b.handoverRemarks || b.remarks || 'Submitted with Salesman Field Day Closing'),
        status: 'SUBMITTED' as const,
        submittedAt: nowIso,
      };
      if (!Array.isArray(state.cashHandoverRecords)) state.cashHandoverRecords = [];
      state.cashHandoverRecords.unshift(newHandover);
      cashHandoverId = newHandover.id;
    }

    const closingNumber =
      existing?.closingNumber ||
      `MI-SDC-${dateIso.replace(/-/g, '')}-${String(state.salesmanFieldDayClosings.length + 1).padStart(4, '0')}`;

    const closingRecord: SalesmanFieldDayClosing = {
      id: existing?.id || `sdc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      closingNumber,
      salesmanId: actor.id,
      salesmanName: actor.name,
      employeeId: actor.employeeId,
      date: dateIso,
      beatNames: summary.beatNames,
      villageNames: summary.villageNames,
      dayStartTime: summary.dayStartTime,
      dayEndTime: nowIso,
      assignedShopsCount: summary.assignedShopsCount,
      visitedShopsCount: summary.visitedShopsCount,
      notVisitedCount: summary.notVisitedCount,
      ordersReceivedCount: summary.ordersReceivedCount,
      noOrderVisitsCount: summary.noOrderVisitsCount,
      shopClosedCount: summary.shopClosedCount,
      shopkeeperBusyCount: summary.shopkeeperBusyCount,
      outOfStationCount: summary.outOfStationCount,
      outsideBeatVisitsCount: summary.outsideBeatVisitsCount,
      kycCompletedCount: summary.kycCompletedCount,
      kycSubmittedCount: summary.kycSubmittedCount,
      pendingKycCount: summary.pendingKycCount,
      productIssuesCount: summary.productIssuesCount,
      expiryReportsCount: summary.expiryReportsCount,
      digitalOrdersCount: summary.digitalOrdersCount,
      quickOrdersCount: summary.quickOrdersCount,
      hardBookPhotoOrdersCount: summary.hardBookPhotoOrdersCount,
      hardBookManualOrdersCount: summary.hardBookManualOrdersCount,
      totalOrdersCount: summary.totalOrdersCount,
      cashCollected: summary.cashCollected,
      onlineCollected: summary.onlineCollected,
      chequeCollected: summary.chequeCollected,
      otherCollected: summary.otherCollected,
      totalCollected: summary.totalCollected,
      verifiedCollected: summary.verifiedCollected,
      pendingVerificationCollected: summary.pendingVerificationCollected,
      cashPhysicallyAvailable,
      cashSubmittedToBiller,
      cashDifference,
      cashHandoverId,
      handoverRemarks: b.handoverRemarks ? String(b.handoverRemarks).trim() : undefined,
      pendingCallbacksCount: summary.pendingCallbacksCount,
      overdueFollowUpsCount: summary.overdueFollowUpsCount,
      unvisitedShopsCount: summary.unvisitedShopsCount,
      unsubmittedDraftsCount,
      pendingPaymentEntriesCount: summary.pendingPaymentEntriesCount,
      pendingKycTasksCount: summary.pendingKycTasksCount,
      pendingProductIssuesCount: summary.pendingProductIssuesCount,
      carryForwardReason: carryForwardReason || undefined,
      remarks: b.remarks ? String(b.remarks).trim() : undefined,
      status: 'SUBMITTED',
      submittedAt: nowIso,
      isLocked: true,
    };

    if (existing) {
      Object.assign(existing, closingRecord);
    } else {
      state.salesmanFieldDayClosings.unshift(closingRecord);
    }

    // Close active day session for today
    const session = (state.salesmanDaySessions || []).find((s) => s.salesmanId === actor.id && s.date === dateIso);
    if (session) {
      session.status = 'CLOSED';
      session.endedAt = nowIso;
      session.dayClosingId = closingRecord.id;
      session.updatedAt = nowIso;
    }

    (['BILLER', 'ADMIN'] as const).forEach((roleTarget) => {
      pushNotif(state, {
        title: `Salesman Day Closing: ${actor.name}`,
        message: `${closingRecord.closingNumber} submitted · Visits ${summary.visitedShopsCount}/${summary.assignedShopsCount} · Orders ${summary.totalOrdersCount} · Cash Handover ₹${cashSubmittedToBiller.toLocaleString('en-IN')}.`,
        hindiMessage: `${actor.name} ने दैनिक क्लोज़िंग (${closingRecord.closingNumber}) बिलर सत्यापन हेतु भेजी है।`,
        type: 'PAYMENT',
        targetRole: roleTarget,
        relatedId: closingRecord.id,
      });
    });

    pushAudit(
      state,
      actor,
      'SALESMAN_FIELD_DAY_CLOSING',
      `Day Closing Submitted: ${closingRecord.closingNumber}`,
      `Visits ${summary.visitedShopsCount}/${summary.assignedShopsCount} · Orders ${summary.totalOrdersCount} · Cash ₹${cashSubmittedToBiller} / Online ₹${summary.onlineCollected} / Cheque ₹${summary.chequeCollected}`,
      { closingId: closingRecord.id }
    );
    saveState(state);
    res.status(201).json({
      success: true,
      closing: closingRecord,
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  app.post('/api/biller/field-day-closing/:id/verify', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const closing = (state.salesmanFieldDayClosings || []).find((c) => c.id === req.params.id);
    if (!closing) {
      res.status(404).json({ error: 'Salesman Day Closing report not found.' });
      return;
    }
    const decision = String(req.body?.decision || '').trim().toUpperCase() as
      | 'UNDER_VERIFICATION'
      | 'VERIFIED'
      | 'REJECTED'
      | 'CORRECTION_REQUIRED';
    if (!['UNDER_VERIFICATION', 'VERIFIED', 'REJECTED', 'CORRECTION_REQUIRED'].includes(decision)) {
      res.status(400).json({ error: 'Invalid verification decision.' });
      return;
    }
    const remarks = String(req.body?.remarks || '').trim();
    if ((decision === 'REJECTED' || decision === 'CORRECTION_REQUIRED') && !remarks) {
      res.status(400).json({ error: 'Remarks/reason is mandatory for Reject or Correction Required.' });
      return;
    }
    const nowIso = new Date().toISOString();
    closing.status = decision;
    closing.verifiedById = actor.id;
    closing.verifiedByName = actor.name;
    closing.verifiedAt = nowIso;
    closing.verificationRemarks = remarks || undefined;
    if (req.body?.actualCashVerifiedByBiller !== undefined) {
      closing.actualCashVerifiedByBiller = Math.max(0, Number(req.body.actualCashVerifiedByBiller) || 0);
    }
    closing.isLocked = decision === 'VERIFIED' || decision === 'UNDER_VERIFICATION';

    // Sync linked cash handover verification status cleanly if VERIFIED
    if (decision === 'VERIFIED' && closing.cashHandoverId) {
      const hnd = (state.cashHandoverRecords || []).find((h) => h.id === closing.cashHandoverId);
      if (hnd && hnd.status !== 'VERIFIED') {
        hnd.status = 'VERIFIED';
        hnd.receivedById = actor.id;
        hnd.receivedByName = actor.name;
        hnd.verifiedById = actor.id;
        hnd.verifiedByName = actor.name;
        hnd.verifiedAt = nowIso;
        if (closing.actualCashVerifiedByBiller !== undefined) {
          hnd.receivedCashAmount = closing.actualCashVerifiedByBiller;
        }
      }
    }

    pushNotif(state, {
      title: `Day Closing ${decision}: ${closing.closingNumber}`,
      message: `${actor.name} updated your Day Closing (${closing.date}) to ${decision}.${remarks ? ` Note: ${remarks}` : ''}`,
      hindiMessage: `आपकी दैनिक क्लोज़िंग (${closing.closingNumber}) पर ${actor.name} द्वारा स्थिति अपडेट: ${decision}`,
      type: 'PAYMENT',
      targetUserId: closing.salesmanId,
      relatedId: closing.id,
    });

    pushAudit(
      state,
      actor,
      'SALESMAN_DAY_CLOSING_VERIFY',
      `Day Closing ${decision}: ${closing.closingNumber}`,
      `${closing.salesmanName} (${closing.date}) · ${remarks || 'Verified'}`,
      { closingId: closing.id }
    );
    saveState(state);
    res.json({ success: true, closing, bootstrap: buildBootstrapForUser(state, actor) });
  });

  // =========================================================================
  // 7. ADMIN FIELD CONTROLS (ALL SHOPS GLOBAL / PER-SALESMAN + EXPIRY THRESHOLD)
  // =========================================================================
  app.patch('/api/admin/salesman-field-controls', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const b = req.body || {};

    if (typeof b.salesmanCanViewAllShops === 'boolean') {
      if (!state.companySettings.rolePermissions) {
        state.companySettings.rolePermissions = {} as NonNullable<DbState['companySettings']['rolePermissions']>;
      }
      state.companySettings.rolePermissions.salesmanCanViewAllShops = b.salesmanCanViewAllShops;
    }
    if (b.expirySoonThresholdDays !== undefined) {
      const d = Math.max(1, Math.min(365, Math.round(Number(b.expirySoonThresholdDays) || 30)));
      state.companySettings.expirySoonThresholdDays = d;
    }
    if (Array.isArray(b.requiredShopKycDocs)) {
      state.companySettings.requiredShopKycDocs = b.requiredShopKycDocs.filter((x: string) =>
        VALID_KYC_DOC_TYPES.includes(x as KycDocType)
      );
    }
    if (b.salesmanId && typeof b.allowAllShopsAccess === 'boolean') {
      const sm = state.users.find((u) => u.id === String(b.salesmanId) && u.role === 'SALESMAN');
      if (!sm) {
        res.status(404).json({ error: 'Salesman not found.' });
        return;
      }
      sm.allowAllShopsAccess = b.allowAllShopsAccess;
    }

    pushAudit(state, actor, 'SALESMAN_FIELD_CONTROLS', 'Updated Salesman Field Controls', JSON.stringify(b));
    saveState(state);
    res.json({ success: true, bootstrap: buildBootstrapForUser(state, actor) });
  });

  // =========================================================================
  // 8. DEDICATED SHOP PROFILE BY SHOP ID (FOR AUTO-OPEN ON VISIT CLICK)
  // =========================================================================
  app.get(
    '/api/salesman/shops/:id/profile',
    requireAuth,
    requireRoles('SALESMAN', 'ADMIN', 'BILLER'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const state = loadState();
      const shopId = String(req.params.id || '').trim();
      const retailer = state.retailers.find((r) => r.id === shopId);
      if (!retailer) {
        res.status(404).json({ error: 'Shop not found for the requested Shop ID.' });
        return;
      }
      if (actor.role === 'SALESMAN' && retailer.status === 'BLOCKED') {
        res.status(403).json({ error: 'This shop account is blocked and cannot be accessed.' });
        return;
      }

      const todayIso = getTodayIso();
      const scope = actor.role === 'SALESMAN' ? resolveSalesmanBeatScope(state, actor.id, todayIso) : null;
      const inTodayBeat =
        actor.role !== 'SALESMAN'
          ? true
          : Boolean(scope?.assignedShopIds.includes(retailer.id) || retailer.assignedSalesmanId === actor.id);

      if (actor.role === 'SALESMAN' && !inTodayBeat) {
        const globalEnabled = state.companySettings.rolePermissions?.salesmanCanViewAllShops !== false;
        const storedUser = state.users.find((u) => u.id === actor.id);
        const individualAllowed = storedUser?.allowAllShopsAccess !== false;
        if (!globalEnabled || !individualAllowed) {
          res.status(403).json({
            error: 'Outside-beat shop access is disabled for your account by Admin.',
            accessDisabled: true,
          });
          return;
        }
      }

      const sanitizedShop = sanitizeRetailerForViewer(
        {
          ...retailer,
          kycDocuments: listKycDocSummariesForRetailer(retailer.id),
        },
        actor.role,
        undefined,
        actor
      );

      const shopOrders = (state.orders || [])
        .filter((o) => o.retailerId === retailer.id)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      const shopPayments = (state.payments || [])
        .filter((p) => p.retailerId === retailer.id)
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

      const shopVisitsList = (state.shopVisits || [])
        .filter((v) => v.retailerId === retailer.id)
        .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());

      const shopFollowUps = (state.followUps || [])
        .filter((f) => f.retailerId === retailer.id)
        .sort((a, b) => a.followUpDate.localeCompare(b.followUpDate));

      const shopKycRequests = (state.shopKycUpdateRequests || [])
        .filter((r) => r.retailerId === retailer.id)
        .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());

      // Conditional KYC Visibility — strictly driven by real backend ShopKycRequest records
      const assignedKycRequests = (state.shopKycRequests || [])
        .filter(
          (kr) =>
            kr.retailerId === retailer.id &&
            (actor.role !== 'SALESMAN' || kr.assignedSalesmanId === actor.id)
        )
        .sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());

      const activeKycRequest =
        assignedKycRequests.find((kr) => kr.status !== 'APPROVED') || assignedKycRequests[0] || null;
      const showKycTab = assignedKycRequests.length > 0;

      // Separate Profile Update Request history for this shop
      const shopProfileUpdateRequests = (state.shopProfileUpdateRequests || [])
        .filter(
          (pr) =>
            pr.retailerId === retailer.id &&
            (actor.role !== 'SALESMAN' || pr.salesmanId === actor.id || pr.status === 'APPROVED')
        )
        .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());

      const shopProductIssues = (state.shopProductIssues || [])
        .filter((i) => i.retailerId === retailer.id)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      const shopExpiryReports = (state.shopExpiryReports || [])
        .filter((e) => e.retailerId === retailer.id)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      const shopReturns = (state.returns || []).filter((r) => r.retailerId === retailer.id);
      const shopComplaints = (state.complaints || []).filter((c) => c.retailerId === retailer.id);
      const shopNotes = (state.shopNotes || [])
        .filter((n) => n.retailerId === retailer.id)
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      const shopNotices = (state.shopkeeperNotices || []).filter(
        (n) => n.retailerId === retailer.id && (!n.expiryDate || n.expiryDate >= todayIso)
      );
      const shopRestrictions = (state.shopkeeperRestrictions || []).filter(
        (r) => r.retailerId === retailer.id && r.isActive && (!r.expiryDate || r.expiryDate >= todayIso)
      );

      // Compute FIFO aging summary strictly for this shop
      const validBusyOrders = shopOrders.filter((o) => o.status !== 'CANCELLED' && (o.busyInvoiceAmount || 0) > 0);
      const allocatedByOrder: Record<string, number> = {};
      let unallocatedPaidPool = 0;
      shopPayments
        .filter((p) => p.status === 'VERIFIED')
        .forEach((p) => {
          if (p.allocatedInvoices && p.allocatedInvoices.length > 0) {
            p.allocatedInvoices.forEach((al) => {
              if (al.orderId) {
                allocatedByOrder[al.orderId] = (allocatedByOrder[al.orderId] || 0) + al.amount;
              }
            });
          } else {
            unallocatedPaidPool += p.amount;
          }
        });

      let remainingPool = unallocatedPaidPool;
      let overdue15PlusAmount = 0;
      const oldestFirst = [...validBusyOrders].reverse();
      for (const o of oldestFirst) {
        const invAmt = o.busyInvoiceAmount || 0;
        const directPaid = allocatedByOrder[o.id] || 0;
        const baseRem = Math.max(0, invAmt - directPaid);
        const fifoApplied = Math.min(baseRem, remainingPool);
        remainingPool = Math.max(0, remainingPool - fifoApplied);
        const rem = Math.max(0, invAmt - (directPaid + fifoApplied));
        const dueDays = Math.max(0, Math.floor((Date.now() - new Date(o.createdAt).getTime()) / 86400000));
        if (dueDays > 15 && rem > 0) {
          overdue15PlusAmount += rem;
        }
      }

      const lastBusyBill = validBusyOrders[0] || null;
      const lastPayment = shopPayments[0] || null;
      const beatName = state.beats.find((b) => b.id === retailer.beatId)?.name || retailer.beatId || 'Unassigned';
      const assignedSalesmanName =
        state.users.find((u) => u.id === retailer.assignedSalesmanId)?.name ||
        (actor.role === 'SALESMAN' ? actor.name : 'Unassigned');

      res.json({
        shop: sanitizedShop,
        inTodayBeat,
        beatName,
        assignedSalesmanName,
        kycVisibility: {
          showKycTab,
          activeKycRequest,
          assignedKycRequests,
        },
        profileUpdateRequests: shopProfileUpdateRequests,
        summary: {
          totalDue: Number(sanitizedShop.currentDue || 0),
          totalOrdersCount: shopOrders.filter((o) => o.status !== 'CANCELLED').length,
          lastBusyBillNumber: lastBusyBill?.busyInvoiceNumber || null,
          lastBusyBillAmount: lastBusyBill?.busyInvoiceAmount || 0,
          lastBusyBillStatus: lastBusyBill?.status || null,
          lastBusyBillDate: lastBusyBill?.createdAt || null,
          lastPaymentAmount: lastPayment?.amount || 0,
          lastPaymentDate: lastPayment?.timestamp || null,
          lastPaymentMode: lastPayment?.mode || null,
          overdue15PlusAmount: Number(overdue15PlusAmount.toFixed(2)),
          lastVisit: shopVisitsList[0] || null,
        },
        orders: shopOrders,
        payments: shopPayments,
        visits: shopVisitsList,
        followUps: shopFollowUps,
        kycRequests: shopKycRequests,
        productIssues: shopProductIssues,
        expiryReports: shopExpiryReports,
        returns: shopReturns,
        complaints: shopComplaints,
        notes: shopNotes,
        notices: shopNotices,
        restrictions: shopRestrictions,
        fetchedAt: new Date().toISOString(),
      });
    }
  );

  // =========================================================================
  // 9. ADMIN / BILLER CONDITIONAL KYC REQUEST CREATION & APPROVAL WORKFLOW
  // =========================================================================
  app.post(
    '/api/admin/kyc-requests',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const state = loadState();
      const b = req.body || {};
      const retailerId = String(b.retailerId || '').trim();
      const retailer = state.retailers.find((r) => r.id === retailerId);
      if (!retailer) {
        res.status(404).json({ error: 'Selected shop not found.' });
        return;
      }

      const reason = String(b.reason || '').trim();
      if (!reason) {
        res.status(400).json({ error: 'KYC request reason is mandatory.' });
        return;
      }

      const targetSalesmanId = String(b.assignedSalesmanId || retailer.assignedSalesmanId || '').trim();
      const salesman = state.users.find(
        (u) => u.id === targetSalesmanId && u.role === 'SALESMAN' && !u.isDisabled
      );
      if (!salesman) {
        res.status(400).json({ error: 'Please assign a valid active Salesman to this KYC request.' });
        return;
      }

      const rawType = String(b.requestType || 'NEW_KYC').trim().toUpperCase() as ShopKycRequestType;
      const requestType: ShopKycRequestType = ['NEW_KYC', 'RE_KYC', 'DOCUMENT_UPDATE'].includes(rawType)
        ? rawType
        : 'NEW_KYC';

      const requiredDocs: KycDocType[] = Array.isArray(b.requiredDocs)
        ? (b.requiredDocs as unknown[])
            .map((d) => String(d).trim().toUpperCase() as KycDocType)
            .filter((d) => VALID_KYC_DOC_TYPES.includes(d))
        : [];
      const requiredFields: string[] = Array.isArray(b.requiredFields)
        ? (b.requiredFields as unknown[])
            .map((f) => String(f).trim())
            .filter(Boolean)
            .slice(0, 20)
        : [];
      const dueDate = b.dueDate ? String(b.dueDate).trim().slice(0, 10) : undefined;

      if (!Array.isArray(state.shopKycRequests)) state.shopKycRequests = [];
      const nowIso = new Date().toISOString();
      const reqNum = `KYC-${new Date().getFullYear()}-${String(state.shopKycRequests.length + 1).padStart(4, '0')}`;

      const kycRequest: ShopKycRequest = {
        id: `kyc-req-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        requestNumber: reqNum,
        retailerId: retailer.id,
        retailerCode: retailer.retailerCode,
        shopName: retailer.shopName,
        village: retailer.village,
        requestType,
        reason: reason.slice(0, 500),
        requiredDocs: requiredDocs.length > 0 ? requiredDocs : ['SHOP_PHOTO', 'AADHAAR_FRONT'],
        requiredFields,
        dueDate,
        requestedById: actor.id,
        requestedByName: actor.name,
        requestedByRole: actor.role,
        assignedSalesmanId: salesman.id,
        assignedSalesmanName: salesman.name,
        status: 'KYC_REQUESTED',
        submissions: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      state.shopKycRequests.unshift(kycRequest);
      retailer.fieldKycStatus = 'KYC_REQUESTED';
      retailer.reverificationReason = reason;
      retailer.reverificationDueDate = dueDate;
      retailer.reverificationAssignedAt = nowIso;
      retailer.reverificationAssignedBy = actor.name;

      if (!Array.isArray(retailer.kycHistory)) retailer.kycHistory = [];
      retailer.kycHistory.unshift({
        id: `kych-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        action: 'REQUEST_MISSING_DOCS',
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        remarks: `KYC Request (${reqNum} · ${requestType}) assigned to ${salesman.name}: ${reason}`,
        timestamp: nowIso,
      });

      pushNotif(state, {
        title: `KYC Request (${reqNum}): ${retailer.shopName}`,
        message: `${actor.name} (${actor.role}) sent a ${requestType.replace(/_/g, ' ')} request for ${retailer.shopName}. Reason: ${reason}${dueDate ? ` (Due: ${dueDate})` : ''}`,
        hindiMessage: `${actor.name} ने ${retailer.shopName} (${retailer.village}) के लिए KYC अनुरोध (${reqNum}) भेजा है। कारण: ${reason}`,
        type: 'SHOPKEEPER_REQUEST',
        targetUserId: salesman.id,
        relatedId: kycRequest.id,
      });

      pushAudit(
        state,
        actor,
        'SHOP_KYC_REQUEST_CREATED',
        `KYC Request ${reqNum}: ${retailer.shopName}`,
        `Assigned to ${salesman.name} · Reason: ${reason}`,
        { retailerId: retailer.id, kycRequestId: kycRequest.id }
      );

      saveState(state);
      res.status(201).json({
        success: true,
        request: kycRequest,
        bootstrap: buildBootstrapForUser(state, actor),
      });
    }
  );

  app.patch(
    '/api/salesman/kyc-requests/:id/progress',
    requireAuth,
    requireRoles('SALESMAN'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const state = loadState();
      const kycReq = (state.shopKycRequests || []).find((r) => r.id === req.params.id);
      if (!kycReq) {
        res.status(404).json({ error: 'KYC request not found.' });
        return;
      }
      if (kycReq.assignedSalesmanId !== actor.id) {
        res.status(403).json({ error: 'You are not assigned to this KYC request.' });
        return;
      }
      if (!['KYC_REQUESTED', 'REJECTED_CORRECTION_REQUIRED'].includes(kycReq.status)) {
        res.status(400).json({ error: `Cannot start progress when status is ${kycReq.status}.` });
        return;
      }
      const nowIso = new Date().toISOString();
      kycReq.status = 'IN_PROGRESS';
      kycReq.updatedAt = nowIso;
      const retailer = state.retailers.find((r) => r.id === kycReq.retailerId);
      if (retailer) retailer.fieldKycStatus = 'IN_PROGRESS';
      saveState(state);
      res.json({ success: true, request: kycReq, bootstrap: buildBootstrapForUser(state, actor) });
    }
  );

  app.post(
    '/api/salesman/kyc-requests/:id/submit',
    requireAuth,
    requireRoles('SALESMAN', 'ADMIN', 'BILLER'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const state = loadState();
      const kycReq = (state.shopKycRequests || []).find((r) => r.id === req.params.id);
      if (!kycReq) {
        res.status(404).json({ error: 'KYC request not found.' });
        return;
      }
      if (actor.role === 'SALESMAN' && kycReq.assignedSalesmanId !== actor.id) {
        res.status(403).json({ error: 'This KYC request is assigned to another salesman.' });
        return;
      }
      if (!['KYC_REQUESTED', 'IN_PROGRESS', 'REJECTED_CORRECTION_REQUIRED'].includes(kycReq.status)) {
        res.status(400).json({
          error: `KYC request is already ${kycReq.status.replace(/_/g, ' ')} and cannot be submitted again unless correction is requested.`,
        });
        return;
      }

      const retailer = state.retailers.find((r) => r.id === kycReq.retailerId);
      if (!retailer) {
        res.status(404).json({ error: 'Shopkeeper record not found.' });
        return;
      }

      const b = req.body || {};
      const nowIso = new Date().toISOString();

      let resolvedVillageId = retailer.villageId;
      let resolvedVillageName = retailer.village;
      if (b.villageId !== undefined && String(b.villageId).trim()) {
        const targetVillage = state.villages.find((v) => v.id === String(b.villageId).trim() && v.isActive !== false);
        if (!targetVillage) {
          res.status(400).json({ error: 'Selected village must exist and be active in Admin Village Master.' });
          return;
        }
        resolvedVillageId = targetVillage.id;
        resolvedVillageName = targetVillage.name;
      }

      let nextLat: number | undefined;
      let nextLng: number | undefined;
      let nextAcc: number | undefined;
      if (b.lat !== undefined && b.lng !== undefined && b.lat !== '' && b.lng !== '') {
        const lat = Number(b.lat);
        const lng = Number(b.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
          res.status(400).json({ error: 'Invalid GPS coordinates provided.' });
          return;
        }
        nextLat = Number(lat.toFixed(6));
        nextLng = Number(lng.toFixed(6));
        if (Number.isFinite(Number(b.gpsAccuracy))) nextAcc = Math.round(Number(b.gpsAccuracy));
      }

      const isManualGpsCorrection = Boolean(b.isManualGpsCorrection);
      const gpsCorrectionReason = b.gpsCorrectionReason ? String(b.gpsCorrectionReason).trim() : undefined;
      if (isManualGpsCorrection && !gpsCorrectionReason) {
        res.status(400).json({ error: 'Manual GPS correction requires a brief reason.' });
        return;
      }

      const rawPhotos = Array.isArray(b.photos) ? b.photos : [];
      const proposedPhotos: ShopPhotoHistoryEntry[] = [];
      for (const item of rawPhotos) {
        const category = String(item?.category || 'FRONT_SHOP').toUpperCase() as ShopPhotoCategory;
        if (!VALID_PHOTO_CATEGORIES.includes(category)) continue;
        const checked = validateSafeDataUrl(item?.dataUrl, false);
        if ('error' in checked) {
          res.status(400).json({ error: `Shop photo (${category}): ${checked.error}` });
          return;
        }
        proposedPhotos.push({
          id: `sphoto-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          category,
          dataUrl: String(item.dataUrl),
          capturedAt: item.capturedAt ? String(item.capturedAt) : nowIso,
          capturedById: actor.id,
          capturedByName: actor.name,
          capturedByRole: actor.role,
          gpsLat: Number.isFinite(Number(item.gpsLat)) ? Number(item.gpsLat) : nextLat,
          gpsLng: Number.isFinite(Number(item.gpsLng)) ? Number(item.gpsLng) : nextLng,
          gpsAccuracy: Number.isFinite(Number(item.gpsAccuracy)) ? Math.round(Number(item.gpsAccuracy)) : nextAcc,
          status: 'PENDING_APPROVAL',
          remarks: item.remarks ? String(item.remarks).trim().slice(0, 200) : undefined,
        });
      }

      const rawDocs = Array.isArray(b.kycDocuments) ? b.kycDocuments : [];
      const uploadedDocIds: string[] = [];
      for (const docItem of rawDocs) {
        const docType = String(docItem?.docType || '').trim().toUpperCase() as KycDocType;
        if (!VALID_KYC_DOC_TYPES.includes(docType)) continue;
        const checked = validateSafeDataUrl(docItem?.dataUrl, true);
        if ('error' in checked) {
          res.status(400).json({ error: `KYC Document (${docType}): ${checked.error}` });
          return;
        }
        const saved = saveEncryptedKycDoc({
          retailerId: retailer.id,
          docType,
          originalName: String(docItem.originalName || `${docType.toLowerCase()}.${checked.mimeType.includes('pdf') ? 'pdf' : 'jpg'}`).slice(0, 120),
          mimeType: checked.mimeType,
          buffer: checked.buffer,
        });
        uploadedDocIds.push(saved.id);
      }
      if (uploadedDocIds.length > 0) {
        retailer.kycDocuments = listKycDocSummariesForRetailer(retailer.id);
      }

      const previousValues: ShopKycProposedProfile = {
        shopName: retailer.shopName,
        ownerName: retailer.ownerName,
        phone: retailer.phone,
        alternatePhone: retailer.alternatePhone,
        address: retailer.address,
        villageId: retailer.villageId,
        village: retailer.village,
        pincode: retailer.pincode,
        landmark: retailer.landmark,
        businessType: retailer.businessType,
        category: retailer.category,
        gstNumber: retailer.gstNumber,
        openingTime: retailer.openingTime,
        closingTime: retailer.closingTime,
        lat: retailer.lat,
        lng: retailer.lng,
        gpsAccuracy: retailer.gpsAccuracy,
      };

      const proposedValues: ShopKycProposedProfile = {
        shopName: b.shopName !== undefined ? String(b.shopName).trim() || retailer.shopName : retailer.shopName,
        ownerName: b.ownerName !== undefined ? String(b.ownerName).trim() || retailer.ownerName : retailer.ownerName,
        phone: b.phone !== undefined ? String(b.phone).trim() || retailer.phone : retailer.phone,
        alternatePhone: b.alternatePhone !== undefined ? String(b.alternatePhone).trim() : retailer.alternatePhone,
        address: b.address !== undefined ? String(b.address).trim() || retailer.address : retailer.address,
        villageId: resolvedVillageId,
        village: resolvedVillageName,
        pincode: b.pincode !== undefined ? String(b.pincode).trim() : retailer.pincode,
        landmark: b.landmark !== undefined ? String(b.landmark).trim() : retailer.landmark,
        businessType: b.businessType !== undefined ? String(b.businessType).trim() : retailer.businessType,
        category: b.category !== undefined ? String(b.category).trim() : retailer.category,
        gstNumber: b.gstNumber !== undefined ? String(b.gstNumber).trim().toUpperCase() : retailer.gstNumber,
        openingTime: b.openingTime !== undefined ? String(b.openingTime).trim() : retailer.openingTime,
        closingTime: b.closingTime !== undefined ? String(b.closingTime).trim() : retailer.closingTime,
        lat: nextLat ?? retailer.lat,
        lng: nextLng ?? retailer.lng,
        gpsAccuracy: nextAcc ?? retailer.gpsAccuracy,
        isManualGpsCorrection,
        gpsCorrectionReason,
      };

      const compareKeys: Array<keyof ShopKycProposedProfile> = [
        'shopName', 'ownerName', 'phone', 'alternatePhone', 'address', 'village',
        'pincode', 'landmark', 'businessType', 'category', 'gstNumber', 'openingTime', 'closingTime', 'lat', 'lng',
      ];
      const changedFields: string[] = compareKeys.filter(
        (k) => String(previousValues[k] ?? '') !== String(proposedValues[k] ?? '')
      );
      if (proposedPhotos.length > 0) changedFields.push('shopPhotos');
      if (uploadedDocIds.length > 0) changedFields.push('kycDocuments');

      if (proposedPhotos.length > 0) {
        if (!Array.isArray(retailer.shopPhotoHistory)) retailer.shopPhotoHistory = [];
        retailer.shopPhotoHistory.unshift(...proposedPhotos);
      }

      const checklist = computeKycChecklist(
        retailer,
        proposedValues,
        proposedPhotos,
        kycReq.requiredDocs.length > 0 ? kycReq.requiredDocs : ['SHOP_PHOTO', 'AADHAAR_FRONT']
      );

      const submissionId = `kycsub-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const submission: ShopKycRequestSubmission = {
        id: submissionId,
        submissionNumber: (kycReq.submissions || []).length + 1,
        submittedById: actor.id,
        submittedByName: actor.name,
        submittedAt: nowIso,
        previousValues,
        proposedValues,
        changedFields,
        proposedPhotos,
        uploadedDocIds,
        checklist,
        remarks: b.remarks ? String(b.remarks).trim().slice(0, 500) : undefined,
        reviewStatus: 'SUBMITTED_BY_SALESMAN',
      };

      if (!Array.isArray(kycReq.submissions)) kycReq.submissions = [];
      kycReq.submissions.unshift(submission);
      kycReq.latestSubmissionId = submissionId;
      kycReq.status = 'SUBMITTED_BY_SALESMAN';
      kycReq.updatedAt = nowIso;

      // Also record linked ShopKycUpdateRequest for legacy reporting compatibility
      if (!Array.isArray(state.shopKycUpdateRequests)) state.shopKycUpdateRequests = [];
      state.shopKycUpdateRequests.unshift({
        id: submissionId,
        kycRequestId: kycReq.id,
        retailerId: retailer.id,
        retailerCode: retailer.retailerCode,
        shopName: retailer.shopName,
        village: retailer.village,
        salesmanId: actor.id,
        salesmanName: actor.name,
        isReverification: kycReq.requestType === 'RE_KYC',
        status: 'SUBMITTED',
        previousValues,
        proposedValues,
        changedFields,
        proposedPhotos,
        uploadedDocIds,
        checklist,
        remarks: submission.remarks,
        submittedAt: nowIso,
      });

      // NEVER overwrite official retailer details until approved!
      retailer.fieldKycStatus = 'SUBMITTED_BY_SALESMAN';
      if (!Array.isArray(retailer.kycHistory)) retailer.kycHistory = [];
      retailer.kycHistory.unshift({
        id: `kych-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        action: 'SUBMITTED',
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        remarks: `KYC Request ${kycReq.requestNumber} submitted (#${submission.submissionNumber})`,
        timestamp: nowIso,
      });

      (['ADMIN', 'BILLER'] as const).forEach((roleTarget) => {
        pushNotif(state, {
          title: `KYC Submitted (${kycReq.requestNumber}): ${retailer.shopName}`,
          message: `${actor.name} submitted KYC for ${retailer.shopName} (${uploadedDocIds.length} doc(s), ${proposedPhotos.length} photo(s)).`,
          hindiMessage: `${actor.name} ने ${retailer.shopName} का KYC (${kycReq.requestNumber}) सत्यापन हेतु सबमिट कर दिया है।`,
          type: 'SHOPKEEPER_REQUEST',
          targetRole: roleTarget,
          relatedId: kycReq.id,
        });
      });

      pushAudit(
        state,
        actor,
        'SHOP_KYC_REQUEST_SUBMITTED',
        `KYC Submitted ${kycReq.requestNumber}: ${retailer.shopName}`,
        `Submission #${submission.submissionNumber} · Changed: ${changedFields.join(', ') || 'Docs/Verification'}`,
        { retailerId: retailer.id, kycRequestId: kycReq.id, submissionId }
      );

      saveState(state);
      res.status(201).json({
        success: true,
        request: kycReq,
        submission,
        bootstrap: buildBootstrapForUser(state, actor),
      });
    }
  );

  app.post(
    '/api/admin/kyc-requests/:id/review',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const state = loadState();
      const kycReq = (state.shopKycRequests || []).find((r) => r.id === req.params.id);
      if (!kycReq) {
        res.status(404).json({ error: 'KYC request not found.' });
        return;
      }
      const retailer = state.retailers.find((r) => r.id === kycReq.retailerId);
      if (!retailer) {
        res.status(404).json({ error: 'Shopkeeper record not found.' });
        return;
      }

      const rawDecision = String(req.body?.decision || '').trim().toUpperCase();
      const allowedDecisions = [
        'UNDER_BILLER_VERIFICATION',
        'UNDER_ADMIN_VERIFICATION',
        'APPROVE',
        'REJECT_CORRECTION',
        'REJECT',
      ];
      if (!allowedDecisions.includes(rawDecision)) {
        res.status(400).json({ error: 'Invalid KYC review decision.' });
        return;
      }

      const reviewRemarks = String(req.body?.remarks || '').trim().slice(0, 500);
      if ((rawDecision === 'REJECT_CORRECTION' || rawDecision === 'REJECT') && !reviewRemarks) {
        res.status(400).json({ error: 'Rejection / Correction reason is mandatory.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const latestSub = (kycReq.submissions || [])[0];
      kycReq.reviewedById = actor.id;
      kycReq.reviewedByName = actor.name;
      kycReq.reviewedByRole = actor.role;
      kycReq.reviewedAt = nowIso;
      kycReq.reviewRemarks = reviewRemarks || undefined;
      kycReq.updatedAt = nowIso;

      let nextStatus: ShopKycRequestStatus = 'SUBMITTED_BY_SALESMAN';
      if (rawDecision === 'UNDER_BILLER_VERIFICATION') {
        nextStatus = 'UNDER_BILLER_VERIFICATION';
        retailer.fieldKycStatus = 'UNDER_BILLER_VERIFICATION';
      } else if (rawDecision === 'UNDER_ADMIN_VERIFICATION') {
        nextStatus = 'UNDER_ADMIN_VERIFICATION';
        retailer.fieldKycStatus = 'UNDER_ADMIN_VERIFICATION';
      } else if (rawDecision === 'APPROVE') {
        nextStatus = 'APPROVED';
        if (latestSub) {
          const p = latestSub.proposedValues;
          if (p.shopName) retailer.shopName = p.shopName;
          if (p.ownerName) retailer.ownerName = p.ownerName;
          if (p.phone) retailer.phone = p.phone;
          if (p.alternatePhone !== undefined) retailer.alternatePhone = p.alternatePhone;
          if (p.address) retailer.address = p.address;
          if (p.villageId) {
            const v = state.villages.find((vl) => vl.id === p.villageId);
            if (v) {
              retailer.villageId = v.id;
              retailer.village = v.name;
            }
          }
          if (p.pincode !== undefined) retailer.pincode = p.pincode;
          if (p.landmark !== undefined) retailer.landmark = p.landmark;
          if (p.businessType !== undefined) retailer.businessType = p.businessType;
          if (p.category) retailer.category = p.category as Retailer['category'];
          if (p.gstNumber !== undefined) retailer.gstNumber = p.gstNumber;
          if (p.openingTime !== undefined) retailer.openingTime = p.openingTime;
          if (p.closingTime !== undefined) retailer.closingTime = p.closingTime;
          if (p.lat !== undefined && p.lng !== undefined && Number.isFinite(p.lat) && Number.isFinite(p.lng)) {
            retailer.lat = p.lat;
            retailer.lng = p.lng;
            retailer.gpsAccuracy = p.gpsAccuracy;
            retailer.gpsVerifiedAt = nowIso;
            retailer.gpsVerifiedBy = actor.name;
          }
          const approvedFront = (latestSub.proposedPhotos || []).find((ph) => ph.category === 'FRONT_SHOP');
          if (approvedFront) {
            if (retailer.photoUrl && retailer.photoUrl !== approvedFront.dataUrl) {
              if (!Array.isArray(retailer.shopPhotoHistory)) retailer.shopPhotoHistory = [];
              if (!retailer.shopPhotoHistory.some((h) => h.dataUrl === retailer.photoUrl)) {
                retailer.shopPhotoHistory.push({
                  id: `sphoto-arch-${Date.now()}`,
                  category: 'FRONT_SHOP',
                  dataUrl: retailer.photoUrl,
                  capturedAt: retailer.createdAt || nowIso,
                  capturedById: 'system',
                  capturedByName: 'Previous Approved Photo',
                  capturedByRole: 'ADMIN',
                  status: 'ARCHIVED',
                });
              }
            }
            retailer.photoUrl = approvedFront.dataUrl;
          }
          const reqPhotoIds = new Set((latestSub.proposedPhotos || []).map((ph) => ph.id));
          (retailer.shopPhotoHistory || []).forEach((ph) => {
            if (reqPhotoIds.has(ph.id)) ph.status = 'APPROVED';
          });
        }
        retailer.fieldKycStatus = 'APPROVED';
        retailer.kycStatus = 'APPROVED';
        retailer.kycRejectionReason = undefined;
        retailer.reverificationReason = undefined;
        retailer.reverificationDueDate = undefined;
      } else {
        nextStatus = 'REJECTED_CORRECTION_REQUIRED';
        retailer.fieldKycStatus = 'REJECTED_CORRECTION_REQUIRED';
        retailer.kycRejectionReason = reviewRemarks;
      }

      kycReq.status = nextStatus;
      if (latestSub) {
        latestSub.reviewStatus = nextStatus;
        latestSub.reviewedById = actor.id;
        latestSub.reviewedByName = actor.name;
        latestSub.reviewedByRole = actor.role;
        latestSub.reviewedAt = nowIso;
        latestSub.reviewRemarks = reviewRemarks || undefined;

        const linkedLegacy = (state.shopKycUpdateRequests || []).find((u) => u.id === latestSub.id);
        if (linkedLegacy) {
          linkedLegacy.status =
            nextStatus === 'APPROVED'
              ? 'APPROVED'
              : nextStatus === 'REJECTED_CORRECTION_REQUIRED'
              ? 'CORRECTION_REQUIRED'
              : 'UNDER_VERIFICATION';
          linkedLegacy.reviewedById = actor.id;
          linkedLegacy.reviewedByName = actor.name;
          linkedLegacy.reviewedByRole = actor.role;
          linkedLegacy.reviewedAt = nowIso;
          linkedLegacy.reviewRemarks = reviewRemarks || undefined;
        }
      }

      if (!Array.isArray(retailer.kycHistory)) retailer.kycHistory = [];
      retailer.kycHistory.unshift({
        id: `kych-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        action: nextStatus === 'APPROVED' ? 'APPROVED' : nextStatus === 'REJECTED_CORRECTION_REQUIRED' ? 'REJECTED' : 'UNDER_VERIFICATION',
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        remarks: `${kycReq.requestNumber} → ${nextStatus.replace(/_/g, ' ')}${reviewRemarks ? `: ${reviewRemarks}` : ''}`,
        timestamp: nowIso,
      });

      pushNotif(state, {
        title: `KYC ${nextStatus.replace(/_/g, ' ')}: ${retailer.shopName}`,
        message: `${actor.name} updated ${kycReq.requestNumber} (${retailer.shopName}) to ${nextStatus.replace(/_/g, ' ')}.${reviewRemarks ? ` Reason: ${reviewRemarks}` : ''}`,
        hindiMessage: `${retailer.shopName} के KYC अनुरोध (${kycReq.requestNumber}) की स्थिति: ${nextStatus.replace(/_/g, ' ')}${reviewRemarks ? ` (${reviewRemarks})` : ''}`,
        type: 'SHOPKEEPER_REQUEST',
        targetUserId: kycReq.assignedSalesmanId,
        relatedId: kycReq.id,
      });

      pushAudit(
        state,
        actor,
        'SHOP_KYC_REQUEST_REVIEW',
        `KYC ${nextStatus} (${kycReq.requestNumber}): ${retailer.shopName}`,
        reviewRemarks || `Updated status to ${nextStatus}`,
        { retailerId: retailer.id, kycRequestId: kycReq.id }
      );

      saveState(state);
      res.json({ success: true, request: kycReq, bootstrap: buildBootstrapForUser(state, actor) });
    }
  );

  // =========================================================================
  // 10. SEPARATE SHOP PROFILE UPDATE REQUESTS (ALWAYS AVAILABLE, APPROVAL ONLY)
  // =========================================================================
  app.post(
    '/api/salesman/shops/:id/profile-update',
    requireAuth,
    requireRoles('SALESMAN', 'ADMIN', 'BILLER'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const state = loadState();
      const retailer = state.retailers.find((r) => r.id === req.params.id);
      if (!retailer) {
        res.status(404).json({ error: 'Shopkeeper record not found.' });
        return;
      }
      if (actor.role === 'SALESMAN' && retailer.status === 'BLOCKED') {
        res.status(403).json({ error: 'This shop account is blocked.' });
        return;
      }

      if (actor.role === 'SALESMAN') {
        const scope = resolveSalesmanBeatScope(state, actor.id, getTodayIso());
        const inBeat = scope.assignedShopIds.includes(retailer.id) || retailer.assignedSalesmanId === actor.id;
        if (!inBeat) {
          const globalEnabled = state.companySettings.rolePermissions?.salesmanCanViewAllShops !== false;
          const storedUser = state.users.find((u) => u.id === actor.id);
          const individualAllowed = storedUser?.allowAllShopsAccess !== false;
          if (!globalEnabled || !individualAllowed) {
            res.status(403).json({ error: 'Outside-beat shop access is disabled by Admin.' });
            return;
          }
        }
      }

      const b = req.body || {};
      const nowIso = new Date().toISOString();

      // Strictly validate village from Admin Village Master
      let resolvedVillageId = retailer.villageId;
      let resolvedVillageName = retailer.village;
      if (b.villageId !== undefined && String(b.villageId).trim()) {
        const targetVillage = state.villages.find((v) => v.id === String(b.villageId).trim() && v.isActive !== false);
        if (!targetVillage) {
          res.status(400).json({ error: 'Selected village must exist and be active in Admin Village Master.' });
          return;
        }
        resolvedVillageId = targetVillage.id;
        resolvedVillageName = targetVillage.name;
      }

      // Validate GPS if provided
      let nextLat: number | undefined;
      let nextLng: number | undefined;
      let nextAcc: number | undefined;
      if (b.lat !== undefined && b.lng !== undefined && b.lat !== '' && b.lng !== '') {
        const lat = Number(b.lat);
        const lng = Number(b.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
          res.status(400).json({ error: 'Invalid GPS coordinates provided.' });
          return;
        }
        nextLat = Number(lat.toFixed(6));
        nextLng = Number(lng.toFixed(6));
        if (Number.isFinite(Number(b.gpsAccuracy))) nextAcc = Math.round(Number(b.gpsAccuracy));
      }

      const isManualGpsCorrection = Boolean(b.isManualGpsCorrection);
      const gpsCorrectionReason = b.gpsCorrectionReason ? String(b.gpsCorrectionReason).trim().slice(0, 250) : undefined;
      if (isManualGpsCorrection && !gpsCorrectionReason) {
        res.status(400).json({ error: 'Manual GPS correction requires a brief reason.' });
        return;
      }

      let proposedPhoto: ShopPhotoHistoryEntry | undefined;
      if (b.shopPhotoDataUrl) {
        const checked = validateSafeDataUrl(b.shopPhotoDataUrl, false);
        if ('error' in checked) {
          res.status(400).json({ error: `Shop Photo: ${checked.error}` });
          return;
        }
        proposedPhoto = {
          id: `sphoto-prof-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          category: 'FRONT_SHOP',
          dataUrl: String(b.shopPhotoDataUrl),
          capturedAt: nowIso,
          capturedById: actor.id,
          capturedByName: actor.name,
          capturedByRole: actor.role,
          gpsLat: nextLat,
          gpsLng: nextLng,
          gpsAccuracy: nextAcc,
          status: 'PENDING_APPROVAL',
          remarks: 'Proposed via Shop Profile Update',
        };
      }

      const gstStatusRaw = b.gstStatus ? String(b.gstStatus).trim().toUpperCase() : undefined;
      const gstStatus =
        gstStatusRaw === 'REGISTERED' || gstStatusRaw === 'UNREGISTERED' || gstStatusRaw === 'COMPOSITION'
          ? gstStatusRaw
          : undefined;

      const previousValues: ShopKycProposedProfile = {
        shopName: retailer.shopName,
        ownerName: retailer.ownerName,
        phone: retailer.phone,
        alternatePhone: retailer.alternatePhone,
        address: retailer.address,
        villageId: retailer.villageId,
        village: retailer.village,
        pincode: retailer.pincode,
        landmark: retailer.landmark,
        businessType: retailer.businessType,
        category: retailer.category,
        gstNumber: retailer.gstNumber,
        gstStatus: retailer.gstNumber ? 'REGISTERED' : 'UNREGISTERED',
        openingTime: retailer.openingTime,
        closingTime: retailer.closingTime,
        lat: retailer.lat,
        lng: retailer.lng,
        gpsAccuracy: retailer.gpsAccuracy,
      };

      const proposedValues: ShopKycProposedProfile = {
        shopName: b.shopName !== undefined ? String(b.shopName).trim() || retailer.shopName : retailer.shopName,
        ownerName: b.ownerName !== undefined ? String(b.ownerName).trim() || retailer.ownerName : retailer.ownerName,
        phone: b.phone !== undefined ? String(b.phone).trim() || retailer.phone : retailer.phone,
        alternatePhone: b.alternatePhone !== undefined ? String(b.alternatePhone).trim() : retailer.alternatePhone,
        address: b.address !== undefined ? String(b.address).trim() || retailer.address : retailer.address,
        villageId: resolvedVillageId,
        village: resolvedVillageName,
        pincode: b.pincode !== undefined ? String(b.pincode).trim() : retailer.pincode,
        landmark: b.landmark !== undefined ? String(b.landmark).trim() : retailer.landmark,
        businessType: b.businessType !== undefined ? String(b.businessType).trim() : retailer.businessType,
        category: b.category !== undefined ? String(b.category).trim() || retailer.category : retailer.category,
        gstNumber: b.gstNumber !== undefined ? String(b.gstNumber).trim().toUpperCase() : retailer.gstNumber,
        gstStatus: gstStatus || (b.gstNumber ? 'REGISTERED' : previousValues.gstStatus),
        openingTime: b.openingTime !== undefined ? String(b.openingTime).trim() : retailer.openingTime,
        closingTime: b.closingTime !== undefined ? String(b.closingTime).trim() : retailer.closingTime,
        shopPhotoDataUrl: proposedPhoto?.dataUrl,
        lat: nextLat ?? retailer.lat,
        lng: nextLng ?? retailer.lng,
        gpsAccuracy: nextAcc ?? retailer.gpsAccuracy,
        isManualGpsCorrection,
        gpsCorrectionReason,
        customFields:
          b.customFields && typeof b.customFields === 'object' && !Array.isArray(b.customFields)
            ? Object.fromEntries(
                Object.entries(b.customFields as Record<string, unknown>)
                  .slice(0, 15)
                  .map(([k, v]) => [String(k).slice(0, 60), String(v ?? '').slice(0, 200)])
              )
            : undefined,
      };

      const compareKeys: Array<keyof ShopKycProposedProfile> = [
        'shopName', 'ownerName', 'phone', 'alternatePhone', 'address', 'village',
        'pincode', 'landmark', 'businessType', 'category', 'gstNumber', 'gstStatus',
        'openingTime', 'closingTime', 'lat', 'lng',
      ];
      const changedFields: string[] = compareKeys.filter(
        (k) => String(previousValues[k] ?? '') !== String(proposedValues[k] ?? '')
      );
      if (proposedPhoto) changedFields.push('shopPhoto');
      if (proposedValues.customFields && Object.keys(proposedValues.customFields).length > 0) {
        changedFields.push('customFields');
      }

      if (changedFields.length === 0 && !String(b.remarks || '').trim()) {
        res.status(400).json({ error: 'Please modify at least one shop profile field or enter update remarks.' });
        return;
      }

      if (!Array.isArray(state.shopProfileUpdateRequests)) state.shopProfileUpdateRequests = [];
      const reqNum = `PROF-${new Date().getFullYear()}-${String(state.shopProfileUpdateRequests.length + 1).padStart(4, '0')}`;

      const profileReq: ShopProfileUpdateRequest = {
        id: `prof-req-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        requestNumber: reqNum,
        retailerId: retailer.id,
        retailerCode: retailer.retailerCode,
        shopName: retailer.shopName,
        village: retailer.village,
        salesmanId: actor.id,
        salesmanName: actor.name,
        status: 'PENDING_APPROVAL',
        previousValues,
        proposedValues,
        changedFields,
        proposedPhoto,
        remarks: b.remarks ? String(b.remarks).trim().slice(0, 500) : undefined,
        submittedAt: nowIso,
        updatedAt: nowIso,
      };

      // IMPORTANT: NEVER modify official retailer fields here — saved strictly as a separate pending approval record!
      state.shopProfileUpdateRequests.unshift(profileReq);

      (['ADMIN', 'BILLER'] as const).forEach((roleTarget) => {
        pushNotif(state, {
          title: `Profile Update Approval (${reqNum}): ${retailer.shopName}`,
          message: `${actor.name} proposed ${changedFields.length} profile change(s) for ${retailer.shopName} (${changedFields.join(', ')}).`,
          hindiMessage: `${actor.name} ने ${retailer.shopName} की प्रोफ़ाइल अपडेट (${reqNum}) स्वीकृति हेतु भेजी है।`,
          type: 'SHOPKEEPER_REQUEST',
          targetRole: roleTarget,
          relatedId: profileReq.id,
        });
      });

      pushAudit(
        state,
        actor,
        'SHOP_PROFILE_UPDATE_SUBMITTED',
        `Profile Update ${reqNum}: ${retailer.shopName}`,
        `Proposed changes: ${changedFields.join(', ') || 'Remarks only'} (Official profile unchanged until approved)`,
        { retailerId: retailer.id, profileRequestId: profileReq.id }
      );

      saveState(state);
      res.status(201).json({
        success: true,
        request: profileReq,
        bootstrap: buildBootstrapForUser(state, actor),
      });
    }
  );

  app.post(
    '/api/admin/profile-update-requests/:id/review',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const state = loadState();
      const profReq = (state.shopProfileUpdateRequests || []).find((r) => r.id === req.params.id);
      if (!profReq) {
        res.status(404).json({ error: 'Shop profile update request not found.' });
        return;
      }
      const retailer = state.retailers.find((r) => r.id === profReq.retailerId);
      if (!retailer) {
        res.status(404).json({ error: 'Shopkeeper record not found.' });
        return;
      }

      const rawDecision = String(req.body?.decision || '').trim().toUpperCase();
      if (!['UNDER_REVIEW', 'APPROVE', 'REJECT', 'CORRECTION_REQUIRED'].includes(rawDecision)) {
        res.status(400).json({ error: 'Invalid review decision.' });
        return;
      }
      const reviewRemarks = String(req.body?.remarks || '').trim().slice(0, 500);
      if ((rawDecision === 'REJECT' || rawDecision === 'CORRECTION_REQUIRED') && !reviewRemarks) {
        res.status(400).json({ error: 'Rejection or correction request requires a clear reason.' });
        return;
      }

      const nowIso = new Date().toISOString();
      profReq.reviewedById = actor.id;
      profReq.reviewedByName = actor.name;
      profReq.reviewedByRole = actor.role;
      profReq.reviewedAt = nowIso;
      profReq.reviewRemarks = reviewRemarks || undefined;
      profReq.updatedAt = nowIso;

      if (rawDecision === 'UNDER_REVIEW') {
        profReq.status = 'UNDER_REVIEW';
      } else if (rawDecision === 'APPROVE') {
        profReq.status = 'APPROVED';
        const p = profReq.proposedValues;
        if (p.shopName) retailer.shopName = p.shopName;
        if (p.ownerName) retailer.ownerName = p.ownerName;
        if (p.phone) retailer.phone = p.phone;
        if (p.alternatePhone !== undefined) retailer.alternatePhone = p.alternatePhone;
        if (p.address) retailer.address = p.address;
        if (p.villageId) {
          const v = state.villages.find((vl) => vl.id === p.villageId);
          if (v) {
            retailer.villageId = v.id;
            retailer.village = v.name;
          }
        }
        if (p.pincode !== undefined) retailer.pincode = p.pincode;
        if (p.landmark !== undefined) retailer.landmark = p.landmark;
        if (p.businessType !== undefined) retailer.businessType = p.businessType;
        if (p.category) retailer.category = p.category as Retailer['category'];
        if (p.gstNumber !== undefined) retailer.gstNumber = p.gstNumber;
        if (p.openingTime !== undefined) retailer.openingTime = p.openingTime;
        if (p.closingTime !== undefined) retailer.closingTime = p.closingTime;

        if (p.lat !== undefined && p.lng !== undefined && Number.isFinite(p.lat) && Number.isFinite(p.lng)) {
          if (!Array.isArray(retailer.gpsAuditHistory)) retailer.gpsAuditHistory = [];
          retailer.gpsAuditHistory.unshift({
            id: `gpsa-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            previousLat: retailer.lat,
            previousLng: retailer.lng,
            newLat: p.lat,
            newLng: p.lng,
            accuracy: p.gpsAccuracy,
            isManualCorrection: p.isManualGpsCorrection,
            manualReason: p.gpsCorrectionReason,
            capturedAt: profReq.submittedAt,
            capturedById: profReq.salesmanId,
            capturedByName: profReq.salesmanName,
            approvedById: actor.id,
            approvedByName: actor.name,
            approvedAt: nowIso,
            status: 'APPROVED',
          });
          retailer.lat = p.lat;
          retailer.lng = p.lng;
          retailer.gpsAccuracy = p.gpsAccuracy;
          retailer.gpsVerifiedAt = nowIso;
          retailer.gpsVerifiedBy = actor.name;
        }

        if (profReq.proposedPhoto?.dataUrl) {
          if (!Array.isArray(retailer.shopPhotoHistory)) retailer.shopPhotoHistory = [];
          if (retailer.photoUrl && retailer.photoUrl !== profReq.proposedPhoto.dataUrl) {
            if (!retailer.shopPhotoHistory.some((h) => h.dataUrl === retailer.photoUrl)) {
              retailer.shopPhotoHistory.push({
                id: `sphoto-arch-${Date.now()}`,
                category: 'FRONT_SHOP',
                dataUrl: retailer.photoUrl,
                capturedAt: retailer.createdAt || nowIso,
                capturedById: 'system',
                capturedByName: 'Previous Approved Photo',
                capturedByRole: 'ADMIN',
                status: 'ARCHIVED',
              });
            }
          }
          profReq.proposedPhoto.status = 'APPROVED';
          retailer.shopPhotoHistory.unshift({ ...profReq.proposedPhoto, status: 'APPROVED' });
          retailer.photoUrl = profReq.proposedPhoto.dataUrl;
        }

        // Preserve audit history on the retailer record so old data is never silently overwritten
        if (!Array.isArray(retailer.kycHistory)) retailer.kycHistory = [];
        retailer.kycHistory.unshift({
          id: `kych-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          action: 'APPROVED',
          actorId: actor.id,
          actorName: actor.name,
          actorRole: actor.role,
          remarks: `Profile Update ${profReq.requestNumber} Approved (${profReq.changedFields.join(', ')})${reviewRemarks ? ` · ${reviewRemarks}` : ''}`,
          timestamp: nowIso,
        });
      } else {
        profReq.status = rawDecision === 'REJECT' ? 'REJECTED' : 'CORRECTION_REQUIRED';
        if (profReq.proposedPhoto) profReq.proposedPhoto.status = 'REJECTED';
        if (!Array.isArray(retailer.kycHistory)) retailer.kycHistory = [];
        retailer.kycHistory.unshift({
          id: `kych-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          action: 'REJECTED',
          actorId: actor.id,
          actorName: actor.name,
          actorRole: actor.role,
          remarks: `Profile Update ${profReq.requestNumber} ${profReq.status}: ${reviewRemarks}`,
          timestamp: nowIso,
        });
      }

      pushNotif(state, {
        title: `Profile Update ${profReq.status.replace(/_/g, ' ')}: ${retailer.shopName}`,
        message: `${actor.name} marked Profile Update ${profReq.requestNumber} as ${profReq.status.replace(/_/g, ' ')}.${reviewRemarks ? ` Note: ${reviewRemarks}` : ''}`,
        hindiMessage: `${retailer.shopName} का प्रोफ़ाइल अपडेट (${profReq.requestNumber}) ${profReq.status.replace(/_/g, ' ')} किया गया।${reviewRemarks ? ` कारण: ${reviewRemarks}` : ''}`,
        type: 'SHOPKEEPER_REQUEST',
        targetUserId: profReq.salesmanId,
        relatedId: profReq.id,
      });

      pushAudit(
        state,
        actor,
        'SHOP_PROFILE_UPDATE_REVIEW',
        `Profile Update ${profReq.status} (${profReq.requestNumber}): ${retailer.shopName}`,
        reviewRemarks || `Changed fields: ${profReq.changedFields.join(', ')}`,
        {
          retailerId: retailer.id,
          profileRequestId: profReq.id,
          previousValues: profReq.previousValues,
          proposedValues: profReq.proposedValues,
        }
      );

      saveState(state);
      res.json({ success: true, request: profReq, bootstrap: buildBootstrapForUser(state, actor) });
    }
  );
}

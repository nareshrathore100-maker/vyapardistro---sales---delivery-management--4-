import crypto from 'node:crypto';
import type { Express, Request, Response, NextFunction } from 'express';
import {
  db,
  loadState,
  saveState,
  buildBootstrapForUser,
  listKycDocSummariesForRetailer,
  updateKycDocReviewStatus,
  createPasswordResetToken,
  revokeAllUserSessions,
  sanitizeRetailerForViewer,
  getEffectiveKycDocRequirements,
  saveKycDocRequirements,
  computeShopKycVerificationStatus,
  suggestUniqueUsername,
  checkUserIdAvailability,
  claimUniqueUserIdAtomic,
  normalizeUserId,
  DUPLICATE_USER_ID_MESSAGE,
  type DbState,
} from './db.ts';
import { hashPassword, type StoredUser } from './seedData.ts';
import { isAdminRole } from './rbac.ts';
import { issueAndSendShopkeeperWelcomeEmail } from './kycAndTrackingRoutes.ts';
import type {
  UserRole,
  AuditLogEntry,
  AppNotification,
  KycDocType,
  KycDocRequirementMode,
  Order,
  Retailer,
} from '../src/types/index.ts';

type AuthedRequest = Request & { authUser?: StoredUser };

export interface AdminMasterControlRouteContext {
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
}

function initMasterControlTables(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS shop_approval_history (
      id TEXT PRIMARY KEY,
      retailer_id TEXT NOT NULL,
      shop_name TEXT NOT NULL,
      action TEXT NOT NULL,
      previous_status TEXT NOT NULL,
      new_status TEXT NOT NULL,
      remarks TEXT DEFAULT '',
      missing_docs_json TEXT DEFAULT '[]',
      missing_fields_json TEXT DEFAULT '[]',
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS shop_internal_remarks (
      id TEXT PRIMARY KEY,
      retailer_id TEXT NOT NULL,
      remark TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_audit_events (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      step_key TEXT NOT NULL,
      old_status TEXT DEFAULT '',
      new_status TEXT DEFAULT '',
      actor_id TEXT DEFAULT '',
      actor_name TEXT DEFAULT '',
      actor_role TEXT DEFAULT '',
      remarks TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_shop_approval_hist_ret ON shop_approval_history(retailer_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_order_audit_events_order ON order_audit_events(order_id, created_at ASC);
  `);
}

function parseIsoDay(raw?: string | null): string {
  if (!raw) return '';
  return String(raw).slice(0, 10);
}

function resolveDateRange(preset: string, customFrom?: string, customTo?: string): { from: string; to: string } {
  const now = new Date();
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const today = fmt(now);
  const p = String(preset || 'THIS_MONTH').toUpperCase();

  if (p === 'TODAY') return { from: today, to: today };
  if (p === 'YESTERDAY') {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    const ys = fmt(y);
    return { from: ys, to: ys };
  }
  if (p === 'THIS_WEEK') {
    const start = new Date(now);
    const day = start.getDay();
    start.setDate(start.getDate() - (day === 0 ? 6 : day - 1));
    return { from: fmt(start), to: today };
  }
  if (p === 'THIS_MONTH') {
    return { from: `${today.slice(0, 7)}-01`, to: today };
  }
  if (p === 'PREV_MONTH') {
    const firstPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastPrev = new Date(now.getFullYear(), now.getMonth(), 0);
    return { from: fmt(firstPrev), to: fmt(lastPrev) };
  }
  if (p === 'YEAR') {
    return { from: `${today.slice(0, 4)}-01-01`, to: today };
  }
  if (p === 'ALL') {
    return { from: '', to: '' };
  }
  return {
    from: parseIsoDay(customFrom),
    to: parseIsoDay(customTo),
  };
}

function isWithinRange(iso?: string | null, from?: string, to?: string): boolean {
  const d = parseIsoDay(iso);
  if (!from && !to) return true;
  if (!d) return false;
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
}

function isOrderCountedForSales(status: string): boolean {
  return status !== 'CANCELLED' && status !== 'REJECTED';
}

function calcDurationMinutes(startIso?: string, endIso?: string): number | null {
  if (!startIso || !endIso) return null;
  const s = Date.parse(startIso);
  const e = Date.parse(endIso);
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return null;
  return Math.round((e - s) / 60000);
}

const ALL_EXPECTED_DOC_SLOTS: Array<{
  docType: KycDocType;
  label: string;
  required: boolean;
  category: 'PHOTO' | 'DOCUMENT';
}> = [
  { docType: 'SHOP_PHOTO', label: 'Shop Front Photo', required: true, category: 'PHOTO' },
  { docType: 'SHOP_INTERIOR_PHOTO', label: 'Shop Interior Photo', required: false, category: 'PHOTO' },
  { docType: 'OWNER_PHOTO', label: 'Owner Photo', required: true, category: 'PHOTO' },
  { docType: 'GST_CERTIFICATE', label: 'GST Certificate', required: false, category: 'DOCUMENT' },
  { docType: 'SHOP_REGISTRATION_DOC', label: 'Shop Registration Document', required: false, category: 'DOCUMENT' },
  { docType: 'ADDRESS_PROOF', label: 'Address Proof', required: false, category: 'DOCUMENT' },
  { docType: 'AADHAAR_FRONT', label: 'Identity Proof — Aadhaar Front', required: true, category: 'DOCUMENT' },
  { docType: 'AADHAAR_BACK', label: 'Identity Proof — Aadhaar Back', required: true, category: 'DOCUMENT' },
  { docType: 'PAN_CARD', label: 'Identity Proof — PAN Card', required: true, category: 'DOCUMENT' },
  { docType: 'IDENTITY_PROOF', label: 'Other Identity Proof', required: false, category: 'DOCUMENT' },
  { docType: 'ADDITIONAL_DOC', label: 'Additional Uploaded Document', required: false, category: 'DOCUMENT' },
];

export function registerAdminMasterControlRoutes(
  app: Express,
  deps: AdminMasterControlRouteContext
): void {
  initMasterControlTables();
  const { requireAuth, requireRoles, pushAudit, pushNotif } = deps;

  // =========================================================================
  // 0. ADMIN KYC DOCUMENT REQUIREMENT POLICY (OPTIONAL / REQUIRED / RE-KYC)
  // =========================================================================
  app.get(
    '/api/admin/kyc-requirements',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (_req: AuthedRequest, res: Response) => {
      res.json({ requirements: getEffectiveKycDocRequirements() });
    }
  );

  app.put(
    '/api/admin/kyc-requirements',
    requireAuth,
    requireRoles('ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const updates = (req.body?.requirements || req.body || {}) as Partial<Record<KycDocType, KycDocRequirementMode>>;
      const updated = saveKycDocRequirements(updates, actor.name);
      const state = loadState();
      pushAudit(
        state,
        actor,
        'KYC_VERIFICATION',
        'Updated Shop KYC Document Requirement Policy',
        `Updated document policy (${updated.filter((u) => u.requiredAtRegistration).length} required at registration, ${updated.filter((u) => u.mode === 'OPTIONAL_REGISTRATION').length} optional).`,
        { module: 'KYC_POLICY' }
      );
      saveState(state);
      res.json({ success: true, requirements: updated });
    }
  );

  // =========================================================================
  // 1. NEW SHOP APPROVAL — COMPLETE KYC & APPLICATION REVIEW
  // =========================================================================
  app.get(
    '/api/admin/shop-approvals/:retailerId/full',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const state = loadState();
      const ret = state.retailers.find((r) => r.id === req.params.retailerId);
      if (!ret) {
        res.status(404).json({ error: 'Shop application not found.' });
        return;
      }

      const encryptedDocs = listKycDocSummariesForRetailer(ret.id);
      const beat = state.beats.find((b) => b.id === ret.beatId);
      const salesman = state.users.find((u) => u.id === ret.assignedSalesmanId);
      const village = state.villages.find((v) => v.id === ret.villageId || v.name.toLowerCase() === (ret.village || '').toLowerCase());

      // Collect any real legacy uploaded references (never fabricate placeholders!)
      const legacyDocs: Array<{
        slotType: string;
        label: string;
        url: string;
        source: 'LEGACY_URL';
      }> = [];
      const isValidMediaUrl = (u?: string) =>
        Boolean(u && /^(https?:\/\/|\/api\/media\/|\/assets\/|data:image\/|data:application\/pdf)/i.test(u.trim()));

      if (isValidMediaUrl(ret.photoUrl) && !encryptedDocs.some((d) => d.docType === 'SHOP_PHOTO')) {
        legacyDocs.push({ slotType: 'SHOP_PHOTO', label: 'Shop Front Photo (Legacy Upload)', url: ret.photoUrl!, source: 'LEGACY_URL' });
      }
      if (ret.kycDocs?.aadharUrl && isValidMediaUrl(ret.kycDocs.aadharUrl) && !encryptedDocs.some((d) => d.docType === 'AADHAAR_FRONT')) {
        legacyDocs.push({ slotType: 'AADHAAR_FRONT', label: 'Aadhaar Document (Legacy Upload)', url: ret.kycDocs.aadharUrl, source: 'LEGACY_URL' });
      }
      if (ret.kycDocs?.panUrl && isValidMediaUrl(ret.kycDocs.panUrl) && !encryptedDocs.some((d) => d.docType === 'PAN_CARD')) {
        legacyDocs.push({ slotType: 'PAN_CARD', label: 'PAN Card (Legacy Upload)', url: ret.kycDocs.panUrl, source: 'LEGACY_URL' });
      }
      if (ret.kycDocs?.gstUrl && isValidMediaUrl(ret.kycDocs.gstUrl) && !encryptedDocs.some((d) => d.docType === 'GST_CERTIFICATE')) {
        legacyDocs.push({ slotType: 'GST_CERTIFICATE', label: 'GST Certificate (Legacy Upload)', url: ret.kycDocs.gstUrl, source: 'LEGACY_URL' });
      }
      if (ret.kycDocs?.otherUrl && isValidMediaUrl(ret.kycDocs.otherUrl)) {
        legacyDocs.push({ slotType: 'ADDITIONAL_DOC', label: 'Additional Document (Legacy Upload)', url: ret.kycDocs.otherUrl, source: 'LEGACY_URL' });
      }

      const kycRequirements = getEffectiveKycDocRequirements();
      const disabledCount = kycRequirements.filter((slot) => slot.mode === 'DISABLED').length;
      const enabledRequirements = kycRequirements.filter((slot) => slot.mode !== 'DISABLED');
      const documentChecklist = enabledRequirements.map((slot) => {
        const enc = encryptedDocs.find((d) => d.docType === slot.docType);
        const leg = legacyDocs.find((d) => d.slotType === slot.docType);
        return {
          docType: slot.docType,
          label: slot.label,
          category: slot.category,
          mode: slot.mode,
          required: slot.requiredAtRegistration,
          present: Boolean(enc || leg),
          encryptedDoc: enc || null,
          legacyUrl: leg?.url || null,
          requestedForCorrection: (ret.missingDocumentsRequested || []).includes(slot.docType),
        };
      });

      const uploadedDocs = documentChecklist.filter((d) => d.present);
      const uploadedCount = uploadedDocs.length;
      const requiredDocs = documentChecklist.filter((d) => d.required);
      const requiredUploadedCount = requiredDocs.filter((d) => d.present).length;
      const requiredMissingCount = requiredDocs.length - requiredUploadedCount;
      const optionalDocs = documentChecklist.filter((d) => !d.required);
      const optionalUploadedCount = optionalDocs.filter((d) => d.present).length;
      const optionalMissingCount = optionalDocs.length - optionalUploadedCount;
      const approvedCount = uploadedDocs.filter((d) => d.encryptedDoc?.status === 'VERIFIED').length;
      const rejectedCount = uploadedDocs.filter(
        (d) => d.encryptedDoc?.status === 'REJECTED' || d.encryptedDoc?.status === 'RESUBMIT_REQUIRED'
      ).length;
      const pendingVerificationCount = uploadedDocs.filter(
        (d) => !d.encryptedDoc || d.encryptedDoc.status === 'UPLOADED'
      ).length;

      const summaryText =
        requiredDocs.length === 0
          ? uploadedCount === 0
            ? `0 Uploaded · 0 Required Missing · ${optionalMissingCount} Optional Missing`
            : `${uploadedCount} Uploaded · 0 Required Missing · ${approvedCount} Approved · ${pendingVerificationCount} Pending`
          : requiredMissingCount === 0
          ? `${uploadedCount} Uploaded · All ${requiredDocs.length} Required Present · ${approvedCount} Approved`
          : `${uploadedCount} Uploaded · ${requiredMissingCount} Required Missing · ${optionalMissingCount} Optional Missing`;

      const dbHistory = db
        .prepare(`SELECT * FROM shop_approval_history WHERE retailer_id = ? ORDER BY created_at DESC`)
        .all(ret.id) as Array<{
        id: string;
        action: string;
        previous_status: string;
        new_status: string;
        remarks: string;
        missing_docs_json: string;
        missing_fields_json: string;
        actor_id: string;
        actor_name: string;
        actor_role: string;
        created_at: string;
      }>;

      const internalRemarks = db
        .prepare(`SELECT * FROM shop_internal_remarks WHERE retailer_id = ? ORDER BY created_at DESC`)
        .all(ret.id) as Array<{
        id: string;
        remark: string;
        actor_id: string;
        actor_name: string;
        created_at: string;
      }>;

      const combinedHistory = [
        ...dbHistory.map((h) => ({
          id: h.id,
          action: h.action,
          previousStatus: h.previous_status,
          newStatus: h.new_status,
          remarks: h.remarks,
          missingDocs: JSON.parse(h.missing_docs_json || '[]') as string[],
          missingFields: JSON.parse(h.missing_fields_json || '[]') as string[],
          actorName: h.actor_name,
          actorRole: h.actor_role,
          timestamp: h.created_at,
        })),
        ...(ret.kycHistory || [])
          .filter((kh) => !dbHistory.some((dh) => dh.created_at === kh.timestamp && dh.action === kh.action))
          .map((kh) => ({
            id: kh.id,
            action: kh.action,
            previousStatus: kh.previousStatus || '',
            newStatus: kh.newStatus || '',
            remarks: kh.remarks || '',
            missingDocs: (kh.missingDocs || []) as string[],
            missingFields: (kh.missingFields || []) as string[],
            actorName: kh.actorName,
            actorRole: kh.actorRole,
            timestamp: kh.timestamp,
          })),
      ].sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));

      const retUser = state.users.find((u) => u.retailerId === ret.id);
      const kycVerificationStatus = computeShopKycVerificationStatus(ret, encryptedDocs);
      const suggestedUsername =
        ret.loginId || retUser?.username || ret.requestedUsername || suggestUniqueUsername(ret.shopName, ret.phone, state);

      res.json({
        retailer: sanitizeRetailerForViewer(ret, actor.role, undefined, actor),
        basicDetails: {
          id: ret.id,
          retailerCode: ret.retailerCode || ret.id,
          shopName: ret.shopName,
          ownerName: ret.ownerName,
          phone: ret.phone,
          alternatePhone: ret.alternatePhone || '',
          whatsappNumber: ret.whatsappNumber || '',
          email: ret.email || '',
          address: ret.address || '',
          billingAddress: ret.billingAddress || '',
          deliveryAddress: ret.deliveryAddress || '',
          village: ret.village || village?.name || '',
          villageId: ret.villageId || village?.id || '',
          pincode: ret.pincode || village?.pincode || '',
          district: ret.district || village?.district || '',
          state: ret.state || 'Rajasthan',
          gstNumber: ret.gstNumber || '',
          gstRegistrationType: ret.gstRegistrationType || (ret.gstNumber ? 'REGULAR' : 'UNREGISTERED'),
          panCard: ret.panCard || ret.panNumber || '',
          aadharCard: ret.aadharCard || ret.aadharNumber || '',
          shopType: ret.businessType || ret.category || 'RETAILER',
          category: ret.category,
          assignedBeatId: ret.beatId || '',
          assignedBeatName: beat?.name || '',
          defaultRoute: ret.defaultRoute || '',
          assignedSalesmanId: ret.assignedSalesmanId || '',
          assignedSalesmanName: salesman?.name || '',
          registrationDateTime: ret.createdAt || null,
          registrationSource: ret.registrationSource || 'SELF',
          status: ret.status,
          kycStatus: ret.kycStatus || (ret.status === 'APPROVED' ? 'APPROVED' : 'NEW_REGISTRATION'),
          kycVerificationStatus,
          applicationStatus: ret.applicationStatus || 'PENDING',
          creditLimit: ret.creditLimit,
          requestedCreditLimit: ret.requestedCreditLimit ?? ret.creditLimit,
          loginId: ret.loginId || retUser?.username || '',
          requestedUsername: ret.requestedUsername || '',
          suggestedUsername,
          accountActive: retUser ? retUser.status === 'ACTIVE' && !retUser.isDisabled : false,
          reviewNote: ret.reviewNote || '',
          kycRejectionReason: ret.kycRejectionReason || '',
          missingDocumentsRequested: ret.missingDocumentsRequested || [],
        },
        documentSummary: {
          uploadedCount,
          requiredCount: requiredDocs.length,
          requiredUploadedCount,
          requiredMissingCount,
          optionalCount: optionalDocs.length,
          optionalUploadedCount,
          optionalMissingCount,
          pendingVerificationCount,
          approvedCount,
          rejectedCount,
          disabledCount,
          readyForApproval: requiredMissingCount === 0,
          summaryText,
        },
        documentChecklist,
        encryptedDocuments: encryptedDocs,
        legacyDocuments: legacyDocs,
        internalRemarks,
        approvalHistory: combinedHistory,
        canDownloadDocs: isAdminRole(actor.role),
        canUploadDocs:
          isAdminRole(actor.role) ||
          Boolean(actor.billerPermissions?.uploadReplaceKycDocs || actor.billerPermissions?.verifyKycDocs || actor.billerPermissions?.manageRetailerApprovals),
        canVerifyDocs:
          isAdminRole(actor.role) ||
          Boolean(actor.billerPermissions?.verifyKycDocs || actor.billerPermissions?.manageRetailerApprovals),
        canEditUsername:
          isAdminRole(actor.role) ||
          Boolean(actor.billerPermissions?.editBasicShopDetails || actor.billerPermissions?.manageRetailerApprovals),
      });
    }
  );

  // Admin & Authorized Biller complete shop approval action handler
  app.post(
    '/api/admin/shop-approvals/:retailerId/action',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    async (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const state = loadState();
      if (actor.role === 'BILLER') {
        const canApprove =
          actor.billerPermissions?.manageRetailerApprovals !== false &&
          (actor.billerPermissions?.manageRetailerApprovals === true ||
            Boolean(state.companySettings.rolePermissions?.billerCanApproveRetailers));
        if (!canApprove) {
          res.status(403).json({ error: 'Biller does not have permission to perform Shop Approval / KYC verification actions.' });
          return;
        }
      }
      const ret = state.retailers.find((r) => r.id === req.params.retailerId);
      if (!ret) {
        res.status(404).json({ error: 'Shop application not found.' });
        return;
      }

      const action = String(req.body?.action || '').trim().toUpperCase();
      const remarks = String(req.body?.remarks || '').trim().slice(0, 600);
      const missingDocs = Array.isArray(req.body?.missingDocs) ? req.body.missingDocs.map(String) : [];
      const missingFields = Array.isArray(req.body?.missingFields) ? req.body.missingFields.map(String) : [];
      const assignedBeatId = req.body?.assignedBeatId !== undefined ? String(req.body.assignedBeatId).trim() : undefined;
      const assignedSalesmanId =
        req.body?.assignedSalesmanId !== undefined ? String(req.body.assignedSalesmanId).trim() : undefined;
      const defaultRoute = req.body?.defaultRoute !== undefined ? String(req.body.defaultRoute).trim() : undefined;
      const villageId = req.body?.villageId !== undefined ? String(req.body.villageId).trim() : undefined;
      const approvedCreditLimit =
        req.body?.approvedCreditLimit !== undefined ? Number(req.body.approvedCreditLimit) : undefined;
      const loginId = req.body?.loginId ? String(req.body.loginId).trim().toLowerCase() : undefined;

      const allowedActions = [
        'APPROVE',
        'REJECT',
        'REQUEST_CORRECTION',
        'REQUEST_REKYC',
        'HOLD_FOR_VERIFICATION',
        'ASSIGN_BEAT_SALESMAN',
        'ADD_INTERNAL_REMARK',
      ];
      if (!allowedActions.includes(action)) {
        res.status(400).json({ error: `Invalid action. Allowed: ${allowedActions.join(', ')}` });
        return;
      }

      const prevStatus = `${ret.status}/${ret.kycStatus || ret.applicationStatus || 'NEW_REGISTRATION'}`;
      const nowIso = new Date().toISOString();
      if (!Array.isArray(ret.kycHistory)) ret.kycHistory = [];
      if (!Array.isArray(ret.approvalHistory)) ret.approvalHistory = [];

      const recordHistory = (
        histAction: string,
        nextStatus: string,
        noteText: string,
        mDocs: string[] = [],
        mFields: string[] = []
      ) => {
        const hid = `sah-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
        db.prepare(
          `INSERT INTO shop_approval_history (
            id, retailer_id, shop_name, action, previous_status, new_status, remarks,
            missing_docs_json, missing_fields_json, actor_id, actor_name, actor_role, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          hid,
          ret.id,
          ret.shopName,
          histAction,
          prevStatus,
          nextStatus,
          noteText,
          JSON.stringify(mDocs),
          JSON.stringify(mFields),
          actor.id,
          actor.name,
          actor.role,
          nowIso
        );
      };

      // Handle internal remark
      if (action === 'ADD_INTERNAL_REMARK') {
        if (!remarks) {
          res.status(400).json({ error: 'Internal remark text is required.' });
          return;
        }
        const rid = `srem-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
        db.prepare(
          `INSERT INTO shop_internal_remarks (id, retailer_id, remark, actor_id, actor_name, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(rid, ret.id, remarks, actor.id, actor.name, nowIso);
        ret.kycHistory.unshift({
          id: rid,
          action: 'INTERNAL_REMARK',
          previousStatus: prevStatus,
          newStatus: prevStatus,
          actorId: actor.id,
          actorName: actor.name,
          actorRole: actor.role,
          remarks,
          timestamp: nowIso,
        });
        recordHistory('INTERNAL_REMARK', prevStatus, remarks);
        pushAudit(state, actor, 'KYC_VERIFICATION', `Internal Remark Added: ${ret.shopName}`, remarks, {
          shopkeeperName: ret.shopName,
        });
        saveState(state);
        res.json({ success: true, action, retailer: sanitizeRetailerForViewer(ret, actor.role, undefined, actor) });
        return;
      }

      // Optional Village / Beat / Salesman updates
      if (villageId && villageId !== ret.villageId) {
        const vRec = state.villages.find((v) => v.id === villageId);
        if (vRec) {
          ret.villageId = vRec.id;
          ret.village = vRec.name;
          if (vRec.district) ret.district = vRec.district;
          if (vRec.pincode && !ret.pincode) ret.pincode = vRec.pincode;
        }
      }
      if (assignedBeatId !== undefined) ret.beatId = assignedBeatId;
      if (assignedSalesmanId !== undefined) ret.assignedSalesmanId = assignedSalesmanId || undefined;
      if (defaultRoute !== undefined) ret.defaultRoute = defaultRoute || undefined;

      if (action === 'ASSIGN_BEAT_SALESMAN') {
        const beatName = state.beats.find((b) => b.id === ret.beatId)?.name || 'Unassigned';
        const smName = state.users.find((u) => u.id === ret.assignedSalesmanId)?.name || 'Unassigned';
        const note = `Assigned Beat: ${beatName}, Salesman: ${smName}. ${remarks}`.trim();
        ret.kycHistory.unshift({
          id: `kych-${Date.now()}`,
          action: 'ASSIGNMENT_UPDATED',
          previousStatus: prevStatus,
          newStatus: prevStatus,
          actorId: actor.id,
          actorName: actor.name,
          actorRole: actor.role,
          remarks: note,
          timestamp: nowIso,
        });
        recordHistory('ASSIGNMENT_UPDATED', prevStatus, note);
        pushAudit(state, actor, 'KYC_VERIFICATION', `Shop Assignment Updated: ${ret.shopName}`, note, {
          shopkeeperName: ret.shopName,
        });
        saveState(state);
        res.json({
          success: true,
          action,
          retailer: sanitizeRetailerForViewer(ret, actor.role, undefined, actor),
          bootstrap: buildBootstrapForUser(state, actor),
        });
        return;
      }

      if (action === 'HOLD_FOR_VERIFICATION') {
        ret.kycStatus = 'UNDER_VERIFICATION';
        ret.applicationStatus = 'UNDER_REVIEW';
        ret.reviewNote = remarks || 'Placed on hold for Admin verification.';
        const nextStatus = `${ret.status}/UNDER_VERIFICATION`;
        ret.kycHistory.unshift({
          id: `kych-${Date.now()}`,
          action: 'UNDER_VERIFICATION',
          previousStatus: prevStatus,
          newStatus: nextStatus,
          actorId: actor.id,
          actorName: actor.name,
          actorRole: actor.role,
          remarks: ret.reviewNote,
          timestamp: nowIso,
        });
        recordHistory('HOLD_FOR_VERIFICATION', nextStatus, ret.reviewNote);
        pushAudit(state, actor, 'KYC_VERIFICATION', `Shop Held for Verification: ${ret.shopName}`, ret.reviewNote, {
          shopkeeperName: ret.shopName,
          oldValue: prevStatus,
          newValue: nextStatus,
        });
        saveState(state);
        res.json({
          success: true,
          action,
          retailer: sanitizeRetailerForViewer(ret, actor.role, undefined, actor),
          bootstrap: buildBootstrapForUser(state, actor),
        });
        return;
      }

      if (action === 'REJECT') {
        if (!remarks) {
          res.status(400).json({ error: 'Mandatory rejection reason is required.' });
          return;
        }
        ret.kycStatus = 'REJECTED';
        ret.applicationStatus = 'REJECTED';
        ret.status = 'BLOCKED';
        ret.kycRejectionReason = remarks;
        ret.reviewNote = remarks;
        updateKycDocReviewStatus(ret.id, 'ALL', 'REJECTED', actor.id, actor.name, remarks);
        ret.kycDocuments = listKycDocSummariesForRetailer(ret.id);
        const nextStatus = 'BLOCKED/REJECTED';
        ret.kycHistory.unshift({
          id: `kych-${Date.now()}`,
          action: 'REJECTED',
          previousStatus: prevStatus,
          newStatus: nextStatus,
          actorId: actor.id,
          actorName: actor.name,
          actorRole: actor.role,
          remarks,
          timestamp: nowIso,
        });
        ret.approvalHistory.unshift({
          id: `ah-${Date.now()}-rej`,
          action: 'REJECTED',
          villageId: ret.villageId,
          villageName: ret.village,
          note: remarks,
          actorId: actor.id,
          actorName: actor.name,
          actorRole: actor.role,
          timestamp: nowIso,
        });
        recordHistory('REJECTED', nextStatus, remarks);
        const existingUser = state.users.find((u) => u.retailerId === ret.id);
        if (existingUser) {
          existingUser.status = 'INACTIVE';
          existingUser.isDisabled = true;
          revokeAllUserSessions(existingUser.id);
        }
        pushNotif(state, {
          title: `Shop Application Rejected: ${ret.shopName}`,
          message: `Application rejected by ${actor.name}. Reason: ${remarks}. Application & documents preserved for policy-based resubmission.`,
          hindiMessage: `${ret.shopName} का आवेदन अस्वीकृत किया गया। कारण: ${remarks}`,
          targetRole: 'RETAILER',
          targetUserId: existingUser?.id,
          type: 'SHOPKEEPER_REQUEST',
          relatedId: ret.id,
        });
        pushAudit(state, actor, 'KYC_VERIFICATION', `Shop Application Rejected: ${ret.shopName}`, remarks, {
          shopkeeperName: ret.shopName,
          oldValue: prevStatus,
          newValue: nextStatus,
          reason: remarks,
        });
        saveState(state);
        res.json({
          success: true,
          action,
          retailer: sanitizeRetailerForViewer(ret, actor.role, undefined, actor),
          bootstrap: buildBootstrapForUser(state, actor),
        });
        return;
      }

      if (action === 'REQUEST_CORRECTION') {
        if (!remarks && missingDocs.length === 0 && missingFields.length === 0) {
          res.status(400).json({ error: 'Select missing/incorrect fields or documents and provide remarks.' });
          return;
        }
        const summaryNote = [
          remarks,
          missingFields.length > 0 ? `Fields needing correction: ${missingFields.join(', ')}` : '',
          missingDocs.length > 0 ? `Documents requested: ${missingDocs.join(', ')}` : '',
        ]
          .filter(Boolean)
          .join(' | ');

        ret.kycStatus = 'INCOMPLETE_DOCUMENTS';
        ret.applicationStatus = 'MORE_INFO_REQUIRED';
        ret.missingDocumentsRequested = missingDocs as KycDocType[];
        ret.reviewNote = summaryNote;
        for (const dt of missingDocs) {
          updateKycDocReviewStatus(ret.id, dt as KycDocType, 'RESUBMIT_REQUIRED', actor.id, actor.name, summaryNote);
        }
        ret.kycDocuments = listKycDocSummariesForRetailer(ret.id);
        const nextStatus = `${ret.status}/INCOMPLETE_DOCUMENTS`;

        ret.kycHistory.unshift({
          id: `kych-${Date.now()}`,
          action: 'REQUEST_MISSING_DOCS',
          previousStatus: prevStatus,
          newStatus: nextStatus,
          actorId: actor.id,
          actorName: actor.name,
          actorRole: actor.role,
          remarks: summaryNote,
          missingDocs: missingDocs as KycDocType[],
          missingFields,
          timestamp: nowIso,
        });
        ret.approvalHistory.unshift({
          id: `ah-${Date.now()}-corr`,
          action: 'MORE_INFO_REQUIRED',
          villageId: ret.villageId,
          villageName: ret.village,
          note: summaryNote,
          actorId: actor.id,
          actorName: actor.name,
          actorRole: actor.role,
          timestamp: nowIso,
        });
        recordHistory('REQUEST_CORRECTION', nextStatus, summaryNote, missingDocs, missingFields);

        const existingUser = state.users.find((u) => u.retailerId === ret.id);
        pushNotif(state, {
          title: `Correction Requested for ${ret.shopName}`,
          message: summaryNote,
          hindiMessage: `${ret.shopName} के आवेदन में सुधार आवश्यक है: ${summaryNote}`,
          targetRole: 'RETAILER',
          targetUserId: existingUser?.id,
          type: 'SHOPKEEPER_REQUEST',
          relatedId: ret.id,
        });
        pushAudit(state, actor, 'KYC_VERIFICATION', `Shop Correction Requested: ${ret.shopName}`, summaryNote, {
          shopkeeperName: ret.shopName,
          oldValue: prevStatus,
          newValue: nextStatus,
          missingFields,
          missingDocs,
        });
        saveState(state);
        res.json({
          success: true,
          action,
          retailer: sanitizeRetailerForViewer(ret, actor.role, undefined, actor),
          bootstrap: buildBootstrapForUser(state, actor),
        });
        return;
      }

      if (action === 'REQUEST_REKYC') {
        const rekycNote = [
          remarks || 'Re-KYC requested by Monika Industries Administration.',
          missingDocs.length > 0 ? `Requested documents: ${missingDocs.join(', ')}` : '',
        ]
          .filter(Boolean)
          .join(' | ');
        ret.kycVerificationStatus = 'PENDING_VERIFICATION';
        ret.missingDocumentsRequested = missingDocs as KycDocType[];
        ret.reviewNote = rekycNote;
        for (const dt of missingDocs) {
          updateKycDocReviewStatus(ret.id, dt as KycDocType, 'RESUBMIT_REQUIRED', actor.id, actor.name, rekycNote);
        }
        ret.kycDocuments = listKycDocSummariesForRetailer(ret.id);
        const nextStatus = `${ret.status}/REKYC_REQUESTED`;
        ret.kycHistory.unshift({
          id: `kych-${Date.now()}`,
          action: 'REQUEST_MISSING_DOCS',
          previousStatus: prevStatus,
          newStatus: nextStatus,
          actorId: actor.id,
          actorName: actor.name,
          actorRole: actor.role,
          remarks: rekycNote,
          missingDocs: missingDocs as KycDocType[],
          timestamp: nowIso,
        });
        recordHistory('REQUEST_REKYC', nextStatus, rekycNote, missingDocs);
        const existingUser = state.users.find((u) => u.retailerId === ret.id);
        pushNotif(state, {
          title: `Re-KYC Requested: ${ret.shopName}`,
          message: rekycNote,
          hindiMessage: `${ret.shopName} के लिए Re-KYC दस्तावेज मांगे गए हैं: ${rekycNote}`,
          targetRole: 'RETAILER',
          targetUserId: existingUser?.id,
          type: 'SHOPKEEPER_REQUEST',
          relatedId: ret.id,
        });
        pushAudit(state, actor, 'KYC_VERIFICATION', `Re-KYC Requested: ${ret.shopName}`, rekycNote, {
          shopkeeperName: ret.shopName,
          missingDocs,
        });
        saveState(state);
        res.json({
          success: true,
          action,
          retailer: sanitizeRetailerForViewer(ret, actor.role, undefined, actor),
          bootstrap: buildBootstrapForUser(state, actor),
        });
        return;
      }

      // APPROVE FLOW (Village is mandatory; Beat & Salesman are NEVER mandatory; Admin KYC policy enforced!)
      if (!ret.villageId && !ret.village) {
        res.status(400).json({
          error: 'Registered Village is mandatory before approving a shop account.',
          missingVillage: true,
        });
        return;
      }

      const currentEncDocs = listKycDocSummariesForRetailer(ret.id);
      const effectiveKycPolicy = getEffectiveKycDocRequirements();
      const uploadedTypes = new Set(currentEncDocs.map((d) => d.docType));
      const isValidLegacyUrl = (v?: string) =>
        Boolean(v && /^(https?:\/\/|\/api\/media\/|\/assets\/|data:image\/)/i.test(v));
      if (isValidLegacyUrl(ret.photoUrl)) uploadedTypes.add('SHOP_PHOTO');
      if (isValidLegacyUrl(ret.kycDocs?.aadharUrl)) uploadedTypes.add('AADHAAR_FRONT');
      if (isValidLegacyUrl(ret.kycDocs?.panUrl)) uploadedTypes.add('PAN_CARD');
      if (isValidLegacyUrl(ret.kycDocs?.gstUrl)) uploadedTypes.add('GST_CERTIFICATE');
      const missingRequiredPolicyDocs = effectiveKycPolicy.filter(
        (p) => p.requiredAtRegistration && !uploadedTypes.has(p.docType)
      );
      const allowAdminOverride = isAdminRole(actor.role) && req.body?.overrideMissingRequired === true;
      if (missingRequiredPolicyDocs.length > 0 && !allowAdminOverride) {
        res.status(400).json({
          error: `Mandatory KYC document(s) missing as per Admin KYC Policy: ${missingRequiredPolicyDocs
            .map((m) => m.label)
            .join(', ')}. Please upload them first${isAdminRole(actor.role) ? ' or confirm Admin Policy Override.' : '.'}`,
          missingRequiredDocs: missingRequiredPolicyDocs.map((m) => m.docType),
          missingRequiredLabels: missingRequiredPolicyDocs.map((m) => m.label),
        });
        return;
      }

      const wasAlreadyApproved = ret.status === 'APPROVED' && ret.kycStatus === 'APPROVED';
      const existingRetUser = state.users.find((u) => u.retailerId === ret.id || u.phone === ret.phone);
      const rawLoginCandidate = String(loginId || ret.requestedUsername || ret.loginId || '').trim();
      const desiredLoginId = rawLoginCandidate
        ? normalizeUserId(rawLoginCandidate)
        : suggestUniqueUsername(ret.shopName, ret.phone, state);

      const avail = checkUserIdAvailability(desiredLoginId, existingRetUser?.id, state);
      if (!avail.available && loginId) {
        res.status(409).json({ error: avail.error || DUPLICATE_USER_ID_MESSAGE });
        return;
      }

      const assignedUserId = existingRetUser ? existingRetUser.id : `u-ret-${Date.now()}`;
      let claimedLoginId = desiredLoginId;
      let atomicClaim = claimUniqueUserIdAtomic(assignedUserId, claimedLoginId);
      if (!atomicClaim.ok) {
        if (loginId) {
          res.status(409).json({ error: DUPLICATE_USER_ID_MESSAGE });
          return;
        }
        for (let suffix = 2; suffix <= 99; suffix++) {
          const candidate = `${claimedLoginId}-${suffix}`;
          const retry = claimUniqueUserIdAtomic(assignedUserId, candidate);
          if (retry.ok) {
            claimedLoginId = retry.normalized;
            atomicClaim = retry;
            break;
          }
        }
        if (!atomicClaim.ok) {
          res.status(409).json({ error: DUPLICATE_USER_ID_MESSAGE });
          return;
        }
      }

      if (currentEncDocs.length > 0 && req.body?.verifyUploadedDocs !== false) {
        updateKycDocReviewStatus(ret.id, 'ALL', 'VERIFIED', actor.id, actor.name, remarks || 'Verified during shop approval');
      }
      ret.kycDocuments = listKycDocSummariesForRetailer(ret.id);
      const resolvedKycVerificationStatus = computeShopKycVerificationStatus(ret, ret.kycDocuments);

      ret.kycStatus = 'APPROVED';
      ret.kycVerificationStatus = resolvedKycVerificationStatus;
      ret.applicationStatus = 'APPROVED';
      ret.status = 'APPROVED';
      ret.missingDocumentsRequested = [];
      ret.kycRejectionReason = undefined;
      if (isAdminRole(actor.role)) {
        if (approvedCreditLimit !== undefined && !Number.isNaN(approvedCreditLimit)) {
          ret.creditLimit = Math.max(0, approvedCreditLimit);
        } else if (!ret.creditLimit) {
          ret.creditLimit = Number(ret.requestedCreditLimit || 50000);
        }
      } else if (!ret.creditLimit) {
        ret.creditLimit = Number(ret.requestedCreditLimit || 30000);
      }
      ret.loginId = claimedLoginId;
      ret.mustChangePassword = !ret.pendingPasswordHash;
      ret.reviewNote =
        remarks ||
        (resolvedKycVerificationStatus === 'NOT_SUBMITTED'
          ? 'Shop account approved (KYC optional / Not Submitted).'
          : 'Shop account & uploaded KYC documents reviewed and approved.');
      ret.retailerCode = ret.retailerCode || `MI-RET-${String(state.retailers.indexOf(ret) + 1).padStart(4, '0')}`;

      const nextStatus = `APPROVED/${resolvedKycVerificationStatus}`;
      ret.kycHistory.unshift({
        id: `kych-${Date.now()}-ok`,
        action: 'APPROVED',
        previousStatus: prevStatus,
        newStatus: nextStatus,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        remarks: ret.reviewNote,
        timestamp: nowIso,
      });
      ret.approvalHistory.unshift({
        id: `ah-${Date.now()}-ok`,
        action: 'APPROVED',
        villageId: ret.villageId,
        villageName: ret.village,
        note: ret.reviewNote,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        timestamp: nowIso,
      });
      recordHistory('APPROVED', nextStatus, ret.reviewNote);

      const initialSecret = crypto.randomBytes(12).toString('base64url');
      let retUser = existingRetUser;
      if (retUser) {
        retUser.username = claimedLoginId;
        retUser.email = ret.email || retUser.email;
        retUser.status = 'ACTIVE';
        retUser.isDisabled = false;
        retUser.retailerId = ret.id;
        if (!wasAlreadyApproved) {
          retUser.passwordHash = ret.pendingPasswordHash || hashPassword(initialSecret);
          retUser.mustChangePassword = !ret.pendingPasswordHash;
        }
      } else {
        retUser = {
          id: assignedUserId,
          name: `${ret.ownerName} (${ret.shopName})`,
          phone: ret.phone,
          email: ret.email,
          username: claimedLoginId,
          passwordHash: ret.pendingPasswordHash || hashPassword(initialSecret),
          role: 'RETAILER',
          retailerId: ret.id,
          mustChangePassword: !ret.pendingPasswordHash,
          status: 'ACTIVE',
        };
        state.users.push(retUser);
      }
      ret.pendingPasswordHash = undefined;

      let welcomeEmailLog;
      try {
        welcomeEmailLog = await issueAndSendShopkeeperWelcomeEmail({
          state,
          retailer: ret,
          retUser,
          actor,
          originHeader: String(req.headers.origin || ''),
          isResend: false,
          pushAudit,
        });
      } catch {
        // Non-fatal if SMTP is unconfigured; status is truthfully recorded in welcomeEmailLogs
      }

      pushNotif(state, {
        title: `Shop Account Approved: ${ret.shopName}`,
        message: `Welcome! Your shopkeeper account (${claimedLoginId}) has been approved by ${actor.name}.`,
        hindiMessage: `बधाई हो! आपका दुकानदार खाता (${claimedLoginId}) स्वीकृत हो गया है।`,
        targetRole: 'RETAILER',
        targetUserId: retUser.id,
        type: 'SHOPKEEPER_REQUEST',
        relatedId: ret.id,
      });
      pushAudit(state, actor, 'KYC_VERIFICATION', `Shop Approved: ${ret.shopName}`, ret.reviewNote, {
        shopkeeperName: ret.shopName,
        oldValue: prevStatus,
        newValue: nextStatus,
        loginId: claimedLoginId,
      });
      saveState(state);

      res.json({
        success: true,
        action: 'APPROVE',
        username: claimedLoginId,
        kycVerificationStatus: resolvedKycVerificationStatus,
        retailer: sanitizeRetailerForViewer(ret, actor.role, undefined, actor),
        welcomeEmailLog,
        bootstrap: buildBootstrapForUser(state, actor),
      });
    }
  );

  // =========================================================================
  // 2. COMPLETE EMPLOYEE PERFORMANCE & HISTORY CENTRE (ADMIN)
  // =========================================================================
  app.get(
    '/api/admin/employee-history/reports',
    requireAuth,
    requireRoles('ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const state = loadState();
      const roleTab = String(req.query.role || 'SALESMAN').toUpperCase();
      const preset = String(req.query.preset || 'THIS_MONTH').toUpperCase();
      const { from, to } = resolveDateRange(preset, String(req.query.from || ''), String(req.query.to || ''));
      const employeeId = String(req.query.employeeId || '').trim();
      const q = String(req.query.q || '').trim().toLowerCase();
      const villageFilter = String(req.query.village || '').trim().toLowerCase();
      const beatFilter = String(req.query.beat || '').trim();
      const statusFilter = String(req.query.status || '').trim().toUpperCase();
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.min(100, Math.max(5, Number(req.query.limit || 20)));

      const retailerMap = new Map(state.retailers.map((r) => [r.id, r]));
      const productMap = new Map(state.products.map((p) => [p.id, p]));
      const beatMap = new Map(state.beats.map((b) => [b.id, b]));
      const userMap = new Map(state.users.map((u) => [u.id, u]));

      // Load real incentive payouts & targets from SQLite
      const incentivePayouts = db
        .prepare(`SELECT * FROM staff_incentive_payouts ORDER BY created_at DESC`)
        .all() as Array<{ user_id: string; calculated_amount: number; status: string; month: string; rule_name: string }>;
      const salesTargets = db
        .prepare(`SELECT * FROM sales_targets WHERE status = 'ACTIVE' AND scope_type = 'EMPLOYEE'`)
        .all() as Array<{ target_entity_id: string; target_amount: number; period_key: string }>;

      const matchOrderSearch = (o: Order): boolean => {
        const ret = retailerMap.get(o.retailerId);
        if (villageFilter && villageFilter !== 'all' && (ret?.village || o.village || '').toLowerCase() !== villageFilter) {
          return false;
        }
        if (beatFilter && beatFilter !== 'ALL' && (ret?.beatId || o.beatId || '') !== beatFilter) {
          return false;
        }
        if (statusFilter && statusFilter !== 'ALL' && o.status !== statusFilter) return false;
        if (!q) return true;
        const sm = userMap.get(o.salesmanId);
        const pk = o.packerId ? userMap.get(o.packerId) : undefined;
        const dbUser = o.deliveryBoyId ? userMap.get(o.deliveryBoyId) : undefined;
        const haystack = [
          o.orderNumber,
          o.id,
          o.busyInvoiceNumber || '',
          o.retailerName,
          o.village,
          beatMap.get(o.beatId)?.name || '',
          o.salesmanName,
          sm?.employeeId || '',
          sm?.phone || '',
          o.packerName || '',
          pk?.employeeId || '',
          o.deliveryBoyName || '',
          dbUser?.employeeId || '',
          o.status,
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      };

      // ---- A. SALESMAN REPORTS ----
      if (roleTab === 'SALESMAN') {
        const salesmen = state.users.filter((u) => u.role === 'SALESMAN');
        const filteredOrders = state.orders.filter(
          (o) =>
            isWithinRange(o.createdAt, from, to) &&
            (!employeeId || employeeId === 'ALL' || o.salesmanId === employeeId) &&
            matchOrderSearch(o)
        );
        const filteredVisits = (state.shopVisits || []).filter(
          (v) =>
            isWithinRange(v.visitDate, from, to) &&
            (!employeeId || employeeId === 'ALL' || v.salesmanId === employeeId) &&
            (!villageFilter || villageFilter === 'all' || (v.village || '').toLowerCase() === villageFilter) &&
            (!beatFilter || beatFilter === 'ALL' || v.beatId === beatFilter)
        );
        const filteredPayments = state.payments.filter(
          (p) =>
            p.status !== 'REJECTED' &&
            p.status !== 'REVERSED' &&
            isWithinRange(p.paymentDate || p.timestamp, from, to) &&
            (!employeeId || employeeId === 'ALL' || p.collectorId === employeeId)
        );

        const employeeSummaries = salesmen
          .filter((sm) => {
            if (employeeId && employeeId !== 'ALL' && sm.id !== employeeId) return false;
            if (statusFilter === 'ACTIVE' && sm.status !== 'ACTIVE') return false;
            if (statusFilter === 'INACTIVE' && sm.status === 'ACTIVE') return false;
            if (q) {
              const hay = `${sm.name} ${sm.employeeId || ''} ${sm.phone}`.toLowerCase();
              if (!hay.includes(q) && !filteredOrders.some((o) => o.salesmanId === sm.id)) return false;
            }
            return true;
          })
          .map((sm) => {
            const smOrders = filteredOrders.filter((o) => o.salesmanId === sm.id);
            const validOrders = smOrders.filter((o) => isOrderCountedForSales(o.status));
            const cancelledOrders = smOrders.filter((o) => o.status === 'CANCELLED');
            const pendingOrders = validOrders.filter((o) => o.status !== 'DELIVERED');
            const salesAmount = validOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
            const smVisits = filteredVisits.filter((v) => v.salesmanId === sm.id);
            const newShopsAdded = state.retailers.filter(
              (r) => r.registeredBySalesmanId === sm.id && isWithinRange(r.createdAt, from, to)
            ).length;
            const smPays = filteredPayments.filter((p) => p.collectorId === sm.id);
            const collectionReceived = smPays.reduce((s, p) => s + Number(p.amount || 0), 0);
            const assignedDue = state.retailers
              .filter((r) => r.assignedSalesmanId === sm.id)
              .reduce((s, r) => s + Math.max(0, Number(r.currentDue || 0)), 0);
            const targetAmount =
              salesTargets
                .filter((t) => t.target_entity_id === sm.id)
                .reduce((s, t) => s + Number(t.target_amount || 0), 0) || Number(sm.monthlyTarget || 0);
            const targetPct = targetAmount > 0 ? Math.round((salesAmount / targetAmount) * 100) : 0;
            const incentivesApproved = incentivePayouts
              .filter((i) => i.user_id === sm.id && (i.status === 'APPROVED' || i.status === 'PAID'))
              .reduce((s, i) => s + Number(i.calculated_amount || 0), 0);
            const smClosings = [
              ...(state.dayClosings || []).filter((c) => c.salesmanId === sm.id && isWithinRange(c.date, from, to)),
              ...(state.employeeCollectionClosings || []).filter(
                (c) => c.employeeId === sm.id && isWithinRange(c.closingDate, from, to)
              ),
            ];
            const smAtt = state.attendance.filter((a) => a.userId === sm.id && isWithinRange(a.date, from, to));
            const presentDays = smAtt.filter((a) => a.status === 'PRESENT').length;
            const halfDays = smAtt.filter((a) => a.status === 'HALF_DAY').length;
            const dutyHoursEstimate = smAtt.reduce((h, a) => {
              if (a.checkInTime && a.checkOutTime) {
                const m = calcDurationMinutes(`${a.date}T${a.checkInTime}:00`, `${a.date}T${a.checkOutTime}:00`);
                return h + (m ? m / 60 : 0);
              }
              return h;
            }, 0);

            // Company, Product, Village, Beat breakdown for profile drawer
            const byCompany = new Map<string, number>();
            const byProduct = new Map<string, { name: string; sales: number; qty: number }>();
            const byVillage = new Map<string, number>();
            const byBeat = new Map<string, number>();
            for (const o of validOrders) {
              const vName = o.village || retailerMap.get(o.retailerId)?.village || 'General';
              byVillage.set(vName, (byVillage.get(vName) || 0) + Number(o.totalAmount || 0));
              const bName = beatMap.get(o.beatId)?.name || 'Unassigned Beat';
              byBeat.set(bName, (byBeat.get(bName) || 0) + Number(o.totalAmount || 0));
              for (const it of o.items || []) {
                const prod = productMap.get(it.productId);
                const co = prod?.company || prod?.brand || 'Monika Industries';
                const amt = Number(it.total || Number(it.rate || 0) * Number(it.quantity || 0));
                byCompany.set(co, (byCompany.get(co) || 0) + amt);
                const pe = byProduct.get(it.productId) || { name: prod?.name || it.productName, sales: 0, qty: 0 };
                pe.sales += amt;
                pe.qty += Number(it.quantity || 0);
                byProduct.set(it.productId, pe);
              }
            }

            return {
              userId: sm.id,
              employeeId: sm.employeeId || sm.id,
              name: sm.name,
              phone: sm.phone,
              status: sm.status,
              salesAmount: Math.round(salesAmount),
              ordersCreated: smOrders.length,
              ordersCancelled: cancelledOrders.length,
              pendingOrdersCount: pendingOrders.length,
              shopVisitsCount: smVisits.length,
              newShopsAdded,
              collectionReceived: Math.round(collectionReceived),
              outstandingAssigned: Math.round(assignedDue),
              targetAmount,
              targetPct,
              incentivesApproved: Math.round(incentivesApproved),
              closingsSubmitted: smClosings.length,
              presentDays,
              halfDays,
              recordedDutyHours: Number(dutyHoursEstimate.toFixed(1)),
              byCompany: Array.from(byCompany.entries()).map(([name, sales]) => ({ name, sales: Math.round(sales) })),
              byProduct: Array.from(byProduct.values())
                .sort((a, b) => b.sales - a.sales)
                .slice(0, 15),
              byVillage: Array.from(byVillage.entries()).map(([name, sales]) => ({ name, sales: Math.round(sales) })),
              byBeat: Array.from(byBeat.entries()).map(([name, sales]) => ({ name, sales: Math.round(sales) })),
              recentAttendance: smAtt.slice(0, 15),
            };
          })
          .sort((a, b) => b.salesAmount - a.salesAmount);

        const totalRecords = filteredOrders.length;
        const pagedOrders = filteredOrders
          .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
          .slice((page - 1) * limit, page * limit)
          .map((o) => ({
            id: o.id,
            orderNumber: o.orderNumber,
            billNumber: o.busyInvoiceNumber || 'Not Billed',
            date: o.createdAt,
            shopName: o.retailerName,
            village: o.village,
            beatName: beatMap.get(o.beatId)?.name || '—',
            employeeName: o.salesmanName,
            employeeId: userMap.get(o.salesmanId)?.employeeId || o.salesmanId,
            totalAmount: o.totalAmount,
            status: o.status,
          }));

        res.json({
          role: 'SALESMAN',
          range: { preset, from, to },
          summary: {
            totalEmployees: employeeSummaries.length,
            totalSales: employeeSummaries.reduce((s, e) => s + e.salesAmount, 0),
            totalOrders: employeeSummaries.reduce((s, e) => s + e.ordersCreated, 0),
            totalCancelled: employeeSummaries.reduce((s, e) => s + e.ordersCancelled, 0),
            totalVisits: employeeSummaries.reduce((s, e) => s + e.shopVisitsCount, 0),
            totalNewShops: employeeSummaries.reduce((s, e) => s + e.newShopsAdded, 0),
            totalCollections: employeeSummaries.reduce((s, e) => s + e.collectionReceived, 0),
          },
          employees: employeeSummaries,
          records: pagedOrders,
          pagination: { page, limit, total: totalRecords, totalPages: Math.max(1, Math.ceil(totalRecords / limit)) },
        });
        return;
      }

      // ---- B. DELIVERY BOY REPORTS ----
      if (roleTab === 'DELIVERY_BOY') {
        const deliveryBoys = state.users.filter((u) => u.role === 'DELIVERY_BOY');
        const deliveryOrders = state.orders.filter(
          (o) =>
            Boolean(o.deliveryBoyId) &&
            isWithinRange(o.deliveredAt || o.deliveryStartedAt || o.createdAt, from, to) &&
            (!employeeId || employeeId === 'ALL' || o.deliveryBoyId === employeeId) &&
            matchOrderSearch(o)
        );

        const employeeSummaries = deliveryBoys
          .filter((dbUser) => {
            if (employeeId && employeeId !== 'ALL' && dbUser.id !== employeeId) return false;
            if (q) {
              const hay = `${dbUser.name} ${dbUser.employeeId || ''} ${dbUser.phone}`.toLowerCase();
              if (!hay.includes(q) && !deliveryOrders.some((o) => o.deliveryBoyId === dbUser.id)) return false;
            }
            return true;
          })
          .map((dbUser) => {
            const myOrders = deliveryOrders.filter((o) => o.deliveryBoyId === dbUser.id);
            const completed = myOrders.filter((o) => o.status === 'DELIVERED');
            const partial = myOrders.filter((o) => o.status === 'PARTIALLY_DELIVERED');
            const failed = myOrders.filter((o) => o.status === 'FAILED_DELIVERY');
            const pending = myOrders.filter((o) =>
              ['BILLED_DISPATCHED', 'DELIVERY_SCHEDULED', 'OUT_FOR_DELIVERY'].includes(o.status)
            );
            const reassignedCount = (state.deliveryAssignmentHistory || []).filter(
              (h) =>
                (h.previousDeliveryBoyId === dbUser.id || h.newDeliveryBoyId === dbUser.id) &&
                h.action === 'REASSIGN' &&
                isWithinRange(h.timestamp, from, to)
            ).length;
            const returnedCount = state.returns.filter(
              (r) =>
                myOrders.some((o) => o.id === r.orderId) && isWithinRange(r.timestamp, from, to)
            ).length;

            const durations = completed
              .map((o) => calcDurationMinutes(o.deliveryStartedAt, o.deliveredAt))
              .filter((m): m is number => m !== null);
            const avgDeliveryMins =
              durations.length > 0 ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null;

            const myCollections = [
              ...(state.deliveryCollectionEntries || []).filter(
                (c) => c.deliveryBoyId === dbUser.id && c.verificationStatus !== 'REJECTED' && isWithinRange(c.collectedAt, from, to)
              ),
            ];
            const myDirectPayments = state.payments.filter(
              (p) =>
                p.collectorId === dbUser.id &&
                p.status !== 'REJECTED' &&
                p.status !== 'REVERSED' &&
                isWithinRange(p.paymentDate || p.timestamp, from, to)
            );
            const cashCollection =
              myCollections.filter((c) => c.method === 'CASH').reduce((s, c) => s + Number(c.amountCollected || 0), 0) +
              myDirectPayments.filter((p) => p.mode === 'CASH').reduce((s, p) => s + Number(p.amount || 0), 0);
            const onlineCollection =
              myCollections.filter((c) => c.method !== 'CASH').reduce((s, c) => s + Number(c.amountCollected || 0), 0) +
              myDirectPayments.filter((p) => p.mode !== 'CASH').reduce((s, p) => s + Number(p.amount || 0), 0);

            const closings = (state.deliveryDayClosings || []).filter(
              (c) => c.deliveryBoyId === dbUser.id && isWithinRange(c.date, from, to)
            );
            const att = state.attendance.filter((a) => a.userId === dbUser.id && isWithinRange(a.date, from, to));

            return {
              userId: dbUser.id,
              employeeId: dbUser.employeeId || dbUser.id,
              name: dbUser.name,
              phone: dbUser.phone,
              status: dbUser.status,
              totalAssigned: myOrders.length,
              completedDeliveries: completed.length,
              partialDeliveries: partial.length,
              failedDeliveries: failed.length,
              returnedOrders: returnedCount,
              reassignedOrders: reassignedCount,
              pendingDeliveries: pending.length,
              avgDeliveryMinutes: avgDeliveryMins,
              cashCollection: Math.round(cashCollection),
              onlineCollection: Math.round(onlineCollection),
              closingsCount: closings.length,
              presentDays: att.filter((a) => a.status === 'PRESENT').length,
              recentAttendance: att.slice(0, 15),
            };
          });

        const totalRecords = deliveryOrders.length;
        const pagedRecords = deliveryOrders
          .sort((a, b) => String(b.deliveredAt || b.createdAt).localeCompare(String(a.deliveredAt || a.createdAt)))
          .slice((page - 1) * limit, page * limit)
          .map((o) => {
            const otpAttempt = (state.deliveryOtpAttempts || []).find((a) => a.orderId === o.id);
            const proof = (state.deliveryProofs || []).find((pr) => pr.orderId === o.id);
            return {
              id: o.id,
              orderNumber: o.orderNumber,
              billNumber: o.busyInvoiceNumber || '—',
              date: o.deliveredAt || o.deliveryStartedAt || o.createdAt,
              shopName: o.retailerName,
              village: o.village,
              deliveryBoyName: o.deliveryBoyName || '—',
              deliveryBoyEmployeeId: o.deliveryBoyId ? userMap.get(o.deliveryBoyId)?.employeeId || o.deliveryBoyId : '—',
              status: o.status,
              receiverName: o.receiverName || proof?.receiverName || '—',
              otpStatus: proof?.otpVerified ? 'VERIFIED' : otpAttempt?.status || 'NOT_USED',
              deliveryDurationMins: calcDurationMinutes(o.deliveryStartedAt, o.deliveredAt),
              hasProofPhoto: Boolean(proof?.photoUrl),
              totalAmount: o.totalAmount,
            };
          });

        res.json({
          role: 'DELIVERY_BOY',
          range: { preset, from, to },
          summary: {
            totalEmployees: employeeSummaries.length,
            totalAssigned: employeeSummaries.reduce((s, e) => s + e.totalAssigned, 0),
            completedDeliveries: employeeSummaries.reduce((s, e) => s + e.completedDeliveries, 0),
            partialDeliveries: employeeSummaries.reduce((s, e) => s + e.partialDeliveries, 0),
            failedDeliveries: employeeSummaries.reduce((s, e) => s + e.failedDeliveries, 0),
            pendingDeliveries: employeeSummaries.reduce((s, e) => s + e.pendingDeliveries, 0),
            cashCollection: employeeSummaries.reduce((s, e) => s + e.cashCollection, 0),
            onlineCollection: employeeSummaries.reduce((s, e) => s + e.onlineCollection, 0),
          },
          employees: employeeSummaries,
          records: pagedRecords,
          pagination: { page, limit, total: totalRecords, totalPages: Math.max(1, Math.ceil(totalRecords / limit)) },
        });
        return;
      }

      // ---- C. PACKER REPORTS ----
      const packers = state.users.filter((u) => u.role === 'PACKER');
      const nowMs = Date.now();
      const packerOrders = state.orders.filter((o) => {
        const refDate = o.packingCompletedAt || o.packedAt || o.packingStartedAt || o.packingClaimedAt || o.createdAt;
        if (!isWithinRange(refDate, from, to)) return false;
        const pid = o.packerId || o.assignedPackerId || '';
        if (employeeId && employeeId !== 'ALL' && pid !== employeeId) return false;
        return matchOrderSearch(o);
      });

      const employeeSummaries = packers
        .filter((pk) => {
          if (employeeId && employeeId !== 'ALL' && pk.id !== employeeId) return false;
          if (q) {
            const hay = `${pk.name} ${pk.employeeId || ''} ${pk.phone}`.toLowerCase();
            if (!hay.includes(q) && !packerOrders.some((o) => o.packerId === pk.id || o.assignedPackerId === pk.id)) {
              return false;
            }
          }
          return true;
        })
        .map((pk) => {
          const myOrders = packerOrders.filter((o) => o.packerId === pk.id || o.assignedPackerId === pk.id);
          const claimed = myOrders.filter((o) => Boolean(o.packingClaimedAt || o.packerId === pk.id));
          const started = myOrders.filter((o) => Boolean(o.packingStartedAt));
          const completed = myOrders.filter((o) => Boolean(o.packingCompletedAt || o.packedAt));
          const onHold = myOrders.filter((o) => o.packingLockStatus === 'ON_HOLD' || o.packingPriority === 'HOLD');
          const pending = myOrders.filter((o) =>
            ['PENDING_PACKING', 'PACKING_IN_PROGRESS', 'PACKING_CORRECTION_PENDING'].includes(o.status)
          );
          const overdue = pending.filter((o) => {
            const createdMs = Date.parse(o.createdAt);
            return !Number.isNaN(createdMs) && nowMs - createdMs > 48 * 3600 * 1000;
          });
          const correctionCount = myOrders.reduce(
            (s, o) => s + (o.correctionQueryHistory?.length || 0) + (o.packingCorrections?.length || 0),
            0
          );
          const repackingCount = myOrders.reduce((s, o) => s + (o.returnedForPackingHistory?.length || 0), 0);
          const reassignedCount = myOrders.reduce((s, o) => s + (o.packingForwardHistory?.length || 0), 0);
          const durations = completed
            .map((o) =>
              o.packingDurationSeconds
                ? Math.round(o.packingDurationSeconds / 60)
                : calcDurationMinutes(o.packingStartedAt || o.packingClaimedAt, o.packingCompletedAt || o.packedAt)
            )
            .filter((m): m is number => m !== null);
          const avgPackMins =
            durations.length > 0 ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null;

          const totalQty = completed.reduce(
            (s, o) => s + (o.items || []).reduce((qs, it) => qs + Number(it.quantity || 0), 0),
            0
          );
          const totalCartons = completed.reduce(
            (s, o) => s + Number(o.packedBoxesPackageCount || o.cartonPackageCount || o.packedBoxesCount || 0),
            0
          );
          const totalPackets = completed.reduce(
            (s, o) => s + Number(o.packedPacketsPackageCount || o.thailaPackageCount || o.packedTheliCount || 0),
            0
          );
          const totalPieces = completed.reduce(
            (s, o) => s + Number(o.packedPiecesPackageCount || o.loosePackageCount || 0),
            0
          );
          const att = state.attendance.filter((a) => a.userId === pk.id && isWithinRange(a.date, from, to));

          return {
            userId: pk.id,
            employeeId: pk.employeeId || pk.id,
            name: pk.name,
            phone: pk.phone,
            status: pk.status,
            ordersClaimed: claimed.length,
            packingStarted: started.length,
            packingCompleted: completed.length,
            packingOnHold: onHold.length,
            pendingPacking: pending.length,
            overduePacking: overdue.length,
            correctionRequests: correctionCount,
            repackingCount,
            reassignedOrders: reassignedCount,
            avgPackingMinutes: avgPackMins,
            totalQuantityPacked: totalQty,
            totalCartons,
            totalPackets,
            totalPieces,
            presentDays: att.filter((a) => a.status === 'PRESENT').length,
            recentAttendance: att.slice(0, 15),
          };
        });

      const totalRecords = packerOrders.length;
      const pagedRecords = packerOrders
        .sort((a, b) => String(b.packingCompletedAt || b.createdAt).localeCompare(String(a.packingCompletedAt || a.createdAt)))
        .slice((page - 1) * limit, page * limit)
        .map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          shopName: o.retailerName,
          village: o.village,
          packerName: o.packerName || o.assignedPackerName || 'Unassigned',
          packerEmployeeId: o.packerEmployeeId || (o.packerId ? userMap.get(o.packerId)?.employeeId : '') || '—',
          claimedAt: o.packingClaimedAt || null,
          startedAt: o.packingStartedAt || null,
          completedAt: o.packingCompletedAt || o.packedAt || null,
          durationMins: o.packingDurationSeconds
            ? Math.round(o.packingDurationSeconds / 60)
            : calcDurationMinutes(o.packingStartedAt || o.packingClaimedAt, o.packingCompletedAt || o.packedAt),
          itemsCount: (o.items || []).length,
          totalQty: (o.items || []).reduce((s, it) => s + Number(it.quantity || 0), 0),
          cartons: Number(o.packedBoxesPackageCount || o.cartonPackageCount || o.packedBoxesCount || 0),
          packets: Number(o.packedPacketsPackageCount || o.thailaPackageCount || o.packedTheliCount || 0),
          pieces: Number(o.packedPiecesPackageCount || o.loosePackageCount || 0),
          corrections: (o.correctionQueryHistory?.length || 0) + (o.packingCorrections?.length || 0),
          status: o.status,
        }));

      res.json({
        role: 'PACKER',
        range: { preset, from, to },
        summary: {
          totalEmployees: employeeSummaries.length,
          ordersClaimed: employeeSummaries.reduce((s, e) => s + e.ordersClaimed, 0),
          packingCompleted: employeeSummaries.reduce((s, e) => s + e.packingCompleted, 0),
          pendingPacking: employeeSummaries.reduce((s, e) => s + e.pendingPacking, 0),
          overduePacking: employeeSummaries.reduce((s, e) => s + e.overduePacking, 0),
          correctionRequests: employeeSummaries.reduce((s, e) => s + e.correctionRequests, 0),
          totalCartons: employeeSummaries.reduce((s, e) => s + e.totalCartons, 0),
        },
        employees: employeeSummaries,
        records: pagedRecords,
        pagination: { page, limit, total: totalRecords, totalPages: Math.max(1, Math.ceil(totalRecords / limit)) },
      });
    }
  );

  // =========================================================================
  // 3. COMPLETE 12-STEP CHRONOLOGICAL ORDER LIFECYCLE TIMELINE
  // =========================================================================
  app.get(
    '/api/admin/orders/:orderId/timeline',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (req: AuthedRequest, res: Response) => {
      const state = loadState();
      const order = state.orders.find((o) => o.id === req.params.orderId || o.orderNumber === req.params.orderId);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      const retailer = state.retailers.find((r) => r.id === order.retailerId);
      const beat = state.beats.find((b) => b.id === (order.beatId || retailer?.beatId));
      const userMap = new Map(state.users.map((u) => [u.id, u]));
      const statusEntries = order.statusTimeline || [];

      const findTimelineEntry = (matchFn: (e: { step: string; label?: string; note?: string }) => boolean) =>
        statusEntries.find((e) => matchFn({ step: e.step, label: e.label, note: e.note }));

      const relatedPayments = [
        ...state.payments
          .filter((p) => p.orderId === order.id || (order.busyInvoiceNumber && p.invoiceNumber === order.busyInvoiceNumber))
          .map((p) => ({
            id: p.id,
            amount: p.amount,
            mode: p.mode,
            receiptNumber: p.receiptNumber,
            utrRef: p.upiTxnId || p.chequeNumber || '—',
            recordedBy: p.collectorName,
            verificationStatus: p.verificationStatus || p.status,
            timestamp: p.timestamp || p.paymentDate || null,
          })),
        ...(state.deliveryCollectionEntries || [])
          .filter((c) => c.orderId === order.id)
          .map((c) => ({
            id: c.id,
            amount: c.amountCollected,
            mode: c.method,
            receiptNumber: c.receiptNumber || 'Delivery Receipt',
            utrRef: c.utrRef || c.chequeNumber || '—',
            recordedBy: c.deliveryBoyName,
            verificationStatus: c.verificationStatus || 'PENDING_VERIFICATION',
            timestamp: c.collectedAt || null,
          })),
      ];

      const deliveryAssigns = (state.deliveryAssignmentHistory || []).filter((h) => h.orderId === order.id);
      const deliveryProofs = (state.deliveryProofs || []).filter((p) => p.orderId === order.id);
      const otpAttempts = (state.deliveryOtpAttempts || []).filter((a) => a.orderId === order.id);
      const invoiceUpdates = (state.invoiceUpdateHistory || []).filter((h) => h.orderId === order.id);

      const hasPackingPassed = [
        'PACKED',
        'PENDING_BILLING',
        'BILLING_IN_PROGRESS',
        'BILLED_DISPATCHED',
        'DELIVERY_SCHEDULED',
        'OUT_FOR_DELIVERY',
        'DELIVERED',
        'PARTIALLY_DELIVERED',
        'FAILED_DELIVERY',
      ].includes(order.status);

      const hasBilled = Boolean(order.busyInvoiceNumber || order.busyBilledDate || order.busyInvoiceDate || invoiceUpdates.length > 0);
      const hasDeliveryAssigned = Boolean(order.deliveryBoyId || deliveryAssigns.length > 0);
      const hasOutForDelivery = Boolean(
        order.deliveryStartedAt ||
          ['OUT_FOR_DELIVERY', 'DELIVERED', 'PARTIALLY_DELIVERED', 'FAILED_DELIVERY'].includes(order.status)
      );
      const hasDeliveryEnded = ['DELIVERED', 'PARTIALLY_DELIVERED', 'FAILED_DELIVERY'].includes(order.status);
      const isCancelled = order.status === 'CANCELLED';

      // Step 2 lookup
      const acceptedEntry = findTimelineEntry(
        (e) => e.step === 'APPROVED' || e.step === 'PENDING_PACKING'
      );
      const step2Done = Boolean(order.approvedAt || acceptedEntry || order.status !== 'PENDING_APPROVAL');

      // Step 3 lookup (Packing Claimed)
      const claimEntry = findTimelineEntry((e) => (e.note || e.label || '').toLowerCase().includes('claim'));
      const step3Done = Boolean(order.packingClaimedAt || order.packerId || order.assignedPackerId || hasPackingPassed);

      // Step 4 lookup (Packing Started)
      const startEntry = findTimelineEntry((e) => e.step === 'PACKING_IN_PROGRESS');
      const step4Done = Boolean(order.packingStartedAt || startEntry || hasPackingPassed);

      // Step 5 lookup (Packing Completed)
      const packDoneEntry = findTimelineEntry((e) => e.step === 'PACKED' || e.step === 'PENDING_BILLING');
      const step5Done = Boolean(order.packingCompletedAt || order.packedAt || hasPackingPassed);

      // Step 6 lookup (Corrections)
      const correctionsList = [
        ...(order.correctionQueryHistory || []).map((q) => ({
          requestedBy: q.raisedByName || 'Biller/Admin',
          reason: q.reason || q.message || 'Packing correction requested',
          requestedAt: q.raisedAt || null,
          resolvedBy: q.resolvedByName || null,
          resolvedAt: q.resolvedAt || null,
          status: q.status,
        })),
        ...(order.returnedForPackingHistory || []).map((r) => ({
          requestedBy: r.returnedByName,
          reason: r.reason,
          requestedAt: r.returnedAt,
          resolvedBy: order.packerName || null,
          resolvedAt: order.correctionResubmittedAt || null,
          status: 'RETURNED_FOR_REPACKING',
        })),
        ...(order.packingCorrections || []).map((c) => ({
          requestedBy: c.requestedBy || 'Staff',
          reason: c.reason,
          requestedAt: c.timestamp,
          resolvedBy: c.approvedBy || null,
          resolvedAt: c.timestamp,
          status: 'CORRECTED',
        })),
      ];

      // Step 8 lookup (Delivery Assigned)
      const firstAssign = deliveryAssigns[0];
      const assignEntry = findTimelineEntry((e) => e.step === 'DELIVERY_SCHEDULED');

      // Step 9 lookup (Out for Delivery)
      const outEntry = findTimelineEntry((e) => e.step === 'OUT_FOR_DELIVERY');

      // Step 10 lookup (Delivery Completed / Failed / Partial)
      const delEndEntry = findTimelineEntry((e) =>
        ['DELIVERED', 'PARTIALLY_DELIVERED', 'FAILED_DELIVERY'].includes(e.step)
      );

      // Step 12 lookup (Final Order Status)
      const lastEntry = statusEntries[statusEntries.length - 1];
      const isFinalState = ['DELIVERED', 'PARTIALLY_DELIVERED', 'FAILED_DELIVERY', 'CANCELLED'].includes(order.status);

      const steps = [
        {
          stepNumber: 1,
          key: 'ORDER_CREATED',
          title: 'Order Created',
          status: 'COMPLETED',
          employeeName: order.salesmanName || order.itemsEnteredByName || order.placedByRole || 'Recorded Creator',
          employeeId: userMap.get(order.salesmanId)?.employeeId || '',
          timestamp: order.createdAt || null,
          availabilityNote: order.createdAt ? null : 'Historical information not recorded',
          actionDescription: `Order ${order.orderNumber} created via ${order.orderSourceLabel || order.orderSource || order.placedByRole || 'ERP'}`,
          oldStatus: 'NEW',
          newStatus: statusEntries[0]?.step || 'PENDING_APPROVAL',
          remarks: order.orderRemarks || '',
          details: {
            orderNumber: order.orderNumber,
            shopName: order.retailerName,
            orderSource: order.orderSourceLabel || order.orderSource || order.placedByRole || 'Not recorded',
            createdBy: order.itemsEnteredByName || order.salesmanName || 'Not recorded',
            assignedSalesman: order.salesmanName || 'Unassigned',
            village: order.village || retailer?.village || 'Not recorded',
            beat: beat?.name || 'Not recorded',
            orderedItems: (order.items || []).map((it) => ({
              productName: it.productName,
              quantity: it.quantity,
              unit: it.unit || 'PCS',
              cartons: it.cartons || 0,
              total: it.total,
            })),
          },
          attachments: (order.photoPages || []).map((p, idx) => ({
            label: `Order Photo Page ${idx + 1}`,
            url: p.imageDataUrl,
          })),
        },
        {
          stepNumber: 2,
          key: 'ORDER_ACCEPTED',
          title: 'Order Accepted / Available for Packing',
          status: isCancelled && !step2Done ? 'CANCELLED' : step2Done ? 'COMPLETED' : 'PENDING',
          employeeName: order.approvedBy || acceptedEntry?.actorName || (step2Done ? 'System / Auto-Approved' : 'Pending'),
          employeeId: '',
          timestamp: order.approvedAt || acceptedEntry?.timestamp || null,
          availabilityNote:
            step2Done && !order.approvedAt && !acceptedEntry?.timestamp
              ? 'Historical information not recorded'
              : null,
          actionDescription: step2Done
            ? 'Order approved and queued for warehouse packing'
            : 'Awaiting Admin / Biller acceptance',
          oldStatus: 'PENDING_APPROVAL',
          newStatus: step2Done ? 'PENDING_PACKING' : 'PENDING_APPROVAL',
          remarks: acceptedEntry?.note || '',
          details: {
            stageStatus: step2Done ? 'AVAILABLE_FOR_PACKING' : order.status,
            movedBy: order.approvedBy || acceptedEntry?.actorName || (step2Done ? 'Historical information not recorded' : 'Pending'),
          },
          attachments: [],
        },
        {
          stepNumber: 3,
          key: 'PACKING_CLAIMED',
          title: 'Packing Claimed',
          status: step3Done ? 'COMPLETED' : isCancelled ? 'CANCELLED' : 'NOT_STARTED',
          employeeName: order.packerName || order.assignedPackerName || claimEntry?.actorName || (step3Done ? 'Historical information not recorded' : 'Not Claimed'),
          employeeId: order.packerEmployeeId || (order.packerId ? userMap.get(order.packerId)?.employeeId || '' : ''),
          timestamp: order.packingClaimedAt || claimEntry?.timestamp || null,
          availabilityNote:
            step3Done && !order.packingClaimedAt && !claimEntry?.timestamp
              ? 'Historical information not recorded'
              : null,
          actionDescription: step3Done
            ? `Claimed by ${order.packerName || order.assignedPackerName || 'Packer'}`
            : 'Not yet claimed by any packer',
          oldStatus: 'PENDING_PACKING',
          newStatus: step3Done ? 'PACKING_CLAIMED' : 'PENDING_PACKING',
          remarks: claimEntry?.note || '',
          details: {
            packerName: order.packerName || order.assignedPackerName || 'Not assigned',
            packerEmployeeId: order.packerEmployeeId || (order.packerId ? userMap.get(order.packerId)?.employeeId : 'Not recorded'),
            packingLockStatus: order.packingLockStatus || 'Not recorded',
          },
          attachments: [],
        },
        {
          stepNumber: 4,
          key: 'PACKING_STARTED',
          title: 'Packing Started',
          status: step4Done ? 'COMPLETED' : isCancelled ? 'CANCELLED' : 'NOT_STARTED',
          employeeName: order.packerName || startEntry?.actorName || (step4Done ? 'Historical information not recorded' : 'Not Started'),
          employeeId: order.packerEmployeeId || '',
          timestamp: order.packingStartedAt || startEntry?.timestamp || null,
          availabilityNote:
            step4Done && !order.packingStartedAt && !startEntry?.timestamp
              ? 'Historical information not recorded'
              : null,
          actionDescription: step4Done ? 'Physical warehouse packing started' : 'Packing not started yet',
          oldStatus: 'PENDING_PACKING',
          newStatus: step4Done ? 'PACKING_IN_PROGRESS' : order.status,
          remarks: startEntry?.note || '',
          details: {
            itemsBeingPackedCount: (order.items || []).length,
            packingMethod: order.packingMethod || 'DIGITAL_ITEMS',
            packingPriority: order.packingPriority || 'NORMAL',
          },
          attachments: [],
        },
        {
          stepNumber: 5,
          key: 'PACKING_COMPLETED',
          title: 'Packing Completed',
          status: step5Done ? 'COMPLETED' : order.status === 'PACKING_IN_PROGRESS' ? 'IN_PROGRESS' : isCancelled ? 'CANCELLED' : 'NOT_STARTED',
          employeeName:
            order.packingAccountability?.packedBy ||
            order.packerName ||
            packDoneEntry?.actorName ||
            (step5Done ? 'Historical information not recorded' : 'Pending'),
          employeeId: order.packingAccountability?.packerEmployeeId || order.packerEmployeeId || '',
          timestamp: order.packingCompletedAt || order.packedAt || packDoneEntry?.timestamp || null,
          availabilityNote:
            step5Done && !order.packingCompletedAt && !order.packedAt && !packDoneEntry?.timestamp
              ? 'Historical information not recorded'
              : null,
          actionDescription: step5Done ? 'Warehouse packing completed and package count recorded' : 'Packing not completed yet',
          oldStatus: 'PACKING_IN_PROGRESS',
          newStatus: step5Done ? 'PACKED' : order.status,
          remarks: order.packerRemarks || order.packingNotes || '',
          details: {
            cartons: Number(order.packedBoxesPackageCount || order.cartonPackageCount || order.packedBoxesCount || 0),
            packets: Number(order.packedPacketsPackageCount || order.thailaPackageCount || order.packedTheliCount || 0),
            pieces: Number(order.packedPiecesPackageCount || order.loosePackageCount || 0),
            totalNagCount: Number(order.totalNagCount || 0),
            durationMinutes: order.packingDurationSeconds
              ? Math.round(order.packingDurationSeconds / 60)
              : calcDurationMinutes(order.packingStartedAt || order.packingClaimedAt, order.packingCompletedAt || order.packedAt),
            packedProducts: (order.items || []).map((it) => ({
              productName: it.productName,
              orderedQty: it.originalQuantity ?? it.quantity,
              packedQty: it.quantity,
            })),
          },
          attachments: order.packingPhotoUrl ? [{ label: 'Packing Proof Photo', url: order.packingPhotoUrl }] : [],
        },
        {
          stepNumber: 6,
          key: 'CORRECTION',
          title: 'Correction (If Any)',
          status: correctionsList.length > 0 ? (order.correctionRequired ? 'IN_PROGRESS' : 'COMPLETED') : 'NO_CORRECTION',
          employeeName: correctionsList[0]?.requestedBy || '—',
          employeeId: '',
          timestamp: correctionsList[0]?.requestedAt || null,
          availabilityNote: correctionsList.length === 0 ? 'No correction required' : null,
          actionDescription:
            correctionsList.length === 0
              ? 'No correction required'
              : `${correctionsList.length} correction / repacking event(s) logged`,
          oldStatus: correctionsList.length > 0 ? 'PACKED' : '—',
          newStatus: correctionsList.length > 0 ? (order.correctionRequired ? 'PACKING_CORRECTION_PENDING' : 'PACKED') : '—',
          remarks: correctionsList.map((c) => c.reason).join('; '),
          details: {
            corrections: correctionsList,
          },
          attachments: [],
        },
        {
          stepNumber: 7,
          key: 'BILL_GENERATED',
          title: 'Bill Generated',
          status: hasBilled ? 'COMPLETED' : isCancelled ? 'CANCELLED' : 'PENDING',
          employeeName: order.billerName || invoiceUpdates[0]?.actorName || (hasBilled ? 'Historical information not recorded' : 'Pending'),
          employeeId: order.billerId ? userMap.get(order.billerId)?.employeeId || '' : '',
          timestamp: order.busyBilledDate || order.busyInvoiceDate || invoiceUpdates[0]?.timestamp || null,
          availabilityNote:
            hasBilled && !order.busyBilledDate && !order.busyInvoiceDate && !invoiceUpdates[0]?.timestamp
              ? 'Historical information not recorded'
              : null,
          actionDescription: hasBilled
            ? `Invoice ${order.busyInvoiceNumber || 'Generated'} linked from BUSY Enterprises 21`
            : 'Invoice not generated yet',
          oldStatus: 'PENDING_BILLING',
          newStatus: hasBilled ? 'BILLED_DISPATCHED' : order.status,
          remarks: order.billRemarks || order.busyBillingRemarks || '',
          details: {
            billNumber: order.busyInvoiceNumber || 'Not billed yet',
            subtotal: order.subtotal,
            discount: order.schemeDiscount,
            taxAmount: order.taxAmount || order.gstAmount || 0,
            finalAmount: order.busyInvoiceAmount || order.totalAmount,
            paymentTerms: order.paymentTerms || 'Standard Credit / Cash',
            busyReference: order.busyInvoiceNumber || 'Not linked',
          },
          attachments: [
            ...(order.invoicePdfUrl ? [{ label: 'Invoice PDF', url: order.invoicePdfUrl }] : []),
            ...(order.busySupportingDocUrl ? [{ label: order.busySupportingDocName || 'Supporting Bill Doc', url: order.busySupportingDocUrl }] : []),
          ],
        },
        {
          stepNumber: 8,
          key: 'DELIVERY_ASSIGNED',
          title: 'Delivery Assigned',
          status: hasDeliveryAssigned ? 'COMPLETED' : isCancelled ? 'CANCELLED' : 'NOT_STARTED',
          employeeName: firstAssign?.actorName || assignEntry?.actorName || (hasDeliveryAssigned ? 'Historical information not recorded' : 'Not Assigned'),
          employeeId: firstAssign?.actorEmployeeId || '',
          timestamp: firstAssign?.timestamp || assignEntry?.timestamp || null,
          availabilityNote:
            hasDeliveryAssigned && !firstAssign?.timestamp && !assignEntry?.timestamp
              ? 'Historical information not recorded'
              : null,
          actionDescription: hasDeliveryAssigned
            ? `Assigned to Delivery Boy: ${order.deliveryBoyName || firstAssign?.newDeliveryBoyName || 'Recorded'}`
            : 'Not assigned for delivery yet',
          oldStatus: 'BILLED_DISPATCHED',
          newStatus: hasDeliveryAssigned ? 'DELIVERY_SCHEDULED' : order.status,
          remarks: firstAssign?.reason || order.deliveryRemarks || '',
          details: {
            deliveryBoyName: order.deliveryBoyName || firstAssign?.newDeliveryBoyName || 'Unassigned',
            assignedBy: firstAssign?.actorName || 'Historical information not recorded',
            itemsCount: (order.items || []).length,
            cartonsCount: Number(order.packedBoxesPackageCount || order.cartonPackageCount || order.packedBoxesCount || 0),
            assignmentHistoryCount: deliveryAssigns.length,
          },
          attachments: [],
        },
        {
          stepNumber: 9,
          key: 'OUT_FOR_DELIVERY',
          title: 'Out for Delivery',
          status: hasOutForDelivery ? 'COMPLETED' : isCancelled ? 'CANCELLED' : 'NOT_STARTED',
          employeeName: order.deliveryBoyName || outEntry?.actorName || (hasOutForDelivery ? 'Historical information not recorded' : 'Not Started'),
          employeeId: order.deliveryBoyId ? userMap.get(order.deliveryBoyId)?.employeeId || '' : '',
          timestamp: order.deliveryStartedAt || outEntry?.timestamp || null,
          availabilityNote:
            hasOutForDelivery && !order.deliveryStartedAt && !outEntry?.timestamp
              ? 'Historical information not recorded'
              : null,
          actionDescription: hasOutForDelivery
            ? `${order.deliveryBoyName || 'Delivery Boy'} started delivery route`
            : 'Delivery not started yet',
          oldStatus: 'DELIVERY_SCHEDULED',
          newStatus: hasOutForDelivery ? 'OUT_FOR_DELIVERY' : order.status,
          remarks: outEntry?.note || '',
          details: {
            deliveryBoyName: order.deliveryBoyName || '—',
            shopReachedAt: order.shopReachedAt || 'Not recorded',
            vehicle: order.assignedVehicle || 'Not recorded',
          },
          attachments: [],
        },
        {
          stepNumber: 10,
          key: 'DELIVERY_OUTCOME',
          title: 'Delivery Completed / Failed / Partial',
          status:
            order.status === 'DELIVERED'
              ? 'COMPLETED'
              : order.status === 'PARTIALLY_DELIVERED'
              ? 'PARTIAL'
              : order.status === 'FAILED_DELIVERY'
              ? 'FAILED'
              : isCancelled
              ? 'CANCELLED'
              : 'PENDING',
          employeeName: order.deliveryBoyName || delEndEntry?.actorName || (hasDeliveryEnded ? 'Historical information not recorded' : 'Pending'),
          employeeId: order.deliveryBoyId ? userMap.get(order.deliveryBoyId)?.employeeId || '' : '',
          timestamp: order.deliveredAt || delEndEntry?.timestamp || null,
          availabilityNote:
            hasDeliveryEnded && !order.deliveredAt && !delEndEntry?.timestamp
              ? 'Historical information not recorded'
              : null,
          actionDescription: hasDeliveryEnded
            ? `Delivery marked ${order.status.replace(/_/g, ' ')}`
            : 'Awaiting delivery completion',
          oldStatus: 'OUT_FOR_DELIVERY',
          newStatus: hasDeliveryEnded ? order.status : 'PENDING',
          remarks: order.deliveryHoldReason || order.deliveryRemarks || delEndEntry?.note || '',
          details: {
            receiverName: order.receiverName || deliveryProofs[0]?.receiverName || 'Not recorded',
            deliveredQuantity: (order.items || []).reduce((s, it) => s + Number(it.packedQuantity ?? it.quantity ?? 0), 0),
            returnedQuantity: state.returns
              .filter((r) => r.orderId === order.id)
              .reduce((s, r) => s + Number(r.quantity || 0), 0),
            otpVerification: deliveryProofs[0]?.otpVerified ? 'VERIFIED' : otpAttempts[0]?.status || 'Not enabled / Not recorded',
            failedReason: order.deliveryHoldReason || order.deliveryRemarks || 'None',
          },
          attachments: [
            ...deliveryProofs
              .filter((p) => p.photoUrl)
              .map((p, idx) => ({ label: `Delivery Proof ${idx + 1}`, url: p.photoUrl! })),
          ],
        },
        {
          stepNumber: 11,
          key: 'PAYMENT_HISTORY',
          title: 'Payment History',
          status: relatedPayments.length > 0 ? 'COMPLETED' : 'PENDING',
          employeeName: relatedPayments[0]?.recordedBy || 'No Payment Linked',
          employeeId: '',
          timestamp: relatedPayments[0]?.timestamp || null,
          availabilityNote: relatedPayments.length === 0 ? 'No order-linked payment recorded yet' : null,
          actionDescription:
            relatedPayments.length > 0
              ? `${relatedPayments.length} payment entry(s) totaling ₹${relatedPayments
                  .reduce((s, p) => s + Number(p.amount || 0), 0)
                  .toLocaleString('en-IN')}`
              : 'No direct payment recorded against this order yet',
          oldStatus: 'DUE',
          newStatus: relatedPayments.length > 0 ? 'PAYMENT_RECORDED' : 'DUE',
          remarks: '',
          details: {
            payments: relatedPayments,
            totalPaidAgainstOrder: relatedPayments.reduce((s, p) => s + Number(p.amount || 0), 0),
          },
          attachments: [],
        },
        {
          stepNumber: 12,
          key: 'FINAL_STATUS',
          title: 'Final Order Status',
          status:
            order.status === 'DELIVERED'
              ? 'COMPLETED'
              : order.status === 'PARTIALLY_DELIVERED'
              ? 'PARTIAL'
              : order.status === 'FAILED_DELIVERY'
              ? 'FAILED'
              : order.status === 'CANCELLED'
              ? 'CANCELLED'
              : 'IN_PROGRESS',
          employeeName: lastEntry?.actorName || order.deliveryBoyName || order.billerName || order.salesmanName || '—',
          employeeId: '',
          timestamp: lastEntry?.timestamp || order.deliveredAt || order.createdAt || null,
          availabilityNote: null,
          actionDescription: isFinalState
            ? `Order finalized as ${order.status.replace(/_/g, ' ')}`
            : `Order currently active in stage: ${order.status.replace(/_/g, ' ')}`,
          oldStatus: statusEntries.length > 1 ? statusEntries[statusEntries.length - 2]?.step : 'CREATED',
          newStatus: order.status,
          remarks: lastEntry?.note || order.deliveryRemarks || '',
          details: {
            finalStatus: order.status,
            isFinalized: isFinalState,
            rawTimelineEventsCount: statusEntries.length,
          },
          attachments: [],
        },
      ];

      res.json({
        order: {
          id: order.id,
          orderNumber: order.orderNumber,
          busyInvoiceNumber: order.busyInvoiceNumber || '',
          retailerId: order.retailerId,
          retailerName: order.retailerName,
          village: order.village,
          beatName: beat?.name || '—',
          totalAmount: order.totalAmount,
          status: order.status,
          createdAt: order.createdAt,
        },
        steps,
        rawAuditEvents: statusEntries,
      });
    }
  );

  // =========================================================================
  // 4. ADMIN MASTER CONTROL CENTRE — ALL 7 PORTALS & ACCESS CONTROL
  // =========================================================================
  app.get(
    '/api/admin/master-control/overview',
    requireAuth,
    requireRoles('ADMIN'),
    (_req: AuthedRequest, res: Response) => {
      const state = loadState();
      const nowMs = Date.now();

      // Fetch real active session counts and last login per user from SQLite
      const sessionCounts = new Map<string, number>();
      const activeSessionsRows = db
        .prepare(`SELECT user_id, COUNT(*) as cnt FROM sessions WHERE expires_at > ? GROUP BY user_id`)
        .all(new Date().toISOString()) as Array<{ user_id: string; cnt: number }>;
      for (const row of activeSessionsRows) sessionCounts.set(row.user_id, Number(row.cnt || 0));

      const loginLogsByUser = new Map<string, Array<{ timestamp: string; status: string; device?: string }>>();
      for (const u of state.users) {
        const arr = (u.loginHistory || []).slice(0, 5).map((lh) => ({
          timestamp: lh.timestamp,
          status: lh.method || 'PASSWORD',
          device: lh.device,
        }));
        if (arr.length > 0) loginLogsByUser.set(u.id, arr);
      }

      const lastActivityByRole = (role: UserRole): string | null => {
        const log = state.auditLogs.find((a) => a.actorRole === role);
        return log?.timestamp || null;
      };

      const roleCount = (role: UserRole) => {
        const list = state.users.filter((u) => u.role === role);
        return {
          activeUsers: list.filter((u) => u.status === 'ACTIVE' && !u.isDisabled).length,
          inactiveUsers: list.filter((u) => u.status !== 'ACTIVE' || u.isDisabled).length,
        };
      };

      const pendingApprovalsAll =
        state.retailers.filter((r) => r.status === 'PENDING_APPROVAL').length +
        state.orders.filter((o) => o.status === 'PENDING_APPROVAL').length +
        state.payments.filter((p) => p.status === 'PENDING_APPROVAL').length +
        state.staffExpenses.filter((e) => e.status === 'PENDING').length +
        state.leaveRequests.filter((l) => l.status === 'PENDING').length;

      const overduePackingOrders = state.orders.filter(
        (o) =>
          ['PENDING_PACKING', 'PACKING_IN_PROGRESS', 'PACKING_CORRECTION_PENDING'].includes(o.status) &&
          nowMs - Date.parse(o.createdAt) > 48 * 3600 * 1000
      );

      const salaryPendingCount =
        Number(
          (db.prepare(`SELECT COUNT(*) as c FROM salary_payments WHERE status = 'PENDING_APPROVAL'`).get() as { c: number })?.c || 0
        ) +
        Number(
          (db.prepare(`SELECT COUNT(*) as c FROM salary_deductions WHERE status = 'PENDING_APPROVAL'`).get() as { c: number })?.c || 0
        ) +
        Number(
          (db.prepare(`SELECT COUNT(*) as c FROM salary_advance_meta WHERE approval_status = 'PENDING_APPROVAL'`).get() as { c: number })?.c || 0
        );

      const portals = [
        {
          role: 'ADMIN',
          title: 'Admin Portal',
          ...roleCount('ADMIN'),
          pendingWork: pendingApprovalsAll,
          completedWork: state.auditLogs.filter((a) => a.actorRole === 'ADMIN').length,
          lastActivity: lastActivityByRole('ADMIN'),
          errorsAlerts: state.welcomeEmailLogs.filter((w) => w.status === 'FAILED').length,
          pendingApprovals: pendingApprovalsAll,
          targetSection: 'SEC_DASHBOARD',
          targetSubTab: 'PENDING_WORK',
        },
        {
          role: 'BILLER',
          title: 'Biller Portal',
          ...roleCount('BILLER'),
          pendingWork: state.orders.filter((o) => o.status === 'PACKED' || o.status === 'PENDING_BILLING').length,
          completedWork: state.orders.filter((o) => Boolean(o.busyInvoiceNumber)).length,
          lastActivity: lastActivityByRole('BILLER'),
          errorsAlerts: state.payments.filter((p) => p.status === 'PENDING_APPROVAL').length,
          pendingApprovals: salaryPendingCount,
          targetSection: 'SEC_ORDERS',
          targetSubTab: 'BILLING_SYNC',
        },
        {
          role: 'SALESMAN',
          title: 'Salesman Portal',
          ...roleCount('SALESMAN'),
          pendingWork: (state.followUps || []).filter((f) => f.status !== 'COMPLETED').length,
          completedWork: state.orders.filter((o) => o.placedByRole === 'SALESMAN' || Boolean(o.salesmanId)).length,
          lastActivity: lastActivityByRole('SALESMAN'),
          errorsAlerts: (state.missedVisits || []).length,
          pendingApprovals: (state.dayClosings || []).filter((c) => c.status !== 'VERIFIED_BY_ADMIN').length,
          targetSection: 'SEC_SALESMAN_BEAT',
          targetSubTab: 'STAFF_SALES',
        },
        {
          role: 'PACKER',
          title: 'Packer Portal',
          ...roleCount('PACKER'),
          pendingWork: state.orders.filter((o) =>
            ['PENDING_PACKING', 'PACKING_IN_PROGRESS', 'PACKING_CORRECTION_PENDING'].includes(o.status)
          ).length,
          completedWork: state.orders.filter((o) => Boolean(o.packingCompletedAt || o.packedAt)).length,
          lastActivity: lastActivityByRole('PACKER'),
          errorsAlerts: overduePackingOrders.length,
          pendingApprovals: state.packingRequests.filter((r) => r.status === 'PENDING').length,
          targetSection: 'SEC_ORDERS',
          targetSubTab: 'PACKER_CONTROL',
        },
        {
          role: 'DELIVERY_BOY',
          title: 'Delivery Boy Portal',
          ...roleCount('DELIVERY_BOY'),
          pendingWork: state.orders.filter((o) =>
            ['BILLED_DISPATCHED', 'DELIVERY_SCHEDULED', 'OUT_FOR_DELIVERY'].includes(o.status)
          ).length,
          completedWork: state.orders.filter((o) => o.status === 'DELIVERED').length,
          lastActivity: lastActivityByRole('DELIVERY_BOY'),
          errorsAlerts: state.orders.filter((o) => o.status === 'FAILED_DELIVERY').length,
          pendingApprovals: (state.deliveryDayClosings || []).filter((c) => c.status !== 'VERIFIED_BY_ADMIN').length,
          targetSection: 'SEC_DELIVERY',
          targetSubTab: 'DELIVERY_CONTROL',
        },
        {
          role: 'RETAILER',
          title: 'Shopkeeper Portal',
          activeUsers: state.retailers.filter((r) => r.status === 'APPROVED').length,
          inactiveUsers: state.retailers.filter((r) => r.status !== 'APPROVED').length,
          pendingWork: state.retailers.filter((r) => r.status === 'PENDING_APPROVAL').length,
          completedWork: state.orders.filter((o) => o.placedByRole === 'RETAILER').length,
          lastActivity: lastActivityByRole('RETAILER'),
          errorsAlerts: state.complaints.filter((c) => c.status !== 'RESOLVED' && c.status !== 'CLOSED').length,
          pendingApprovals: state.retailers.filter((r) => r.status === 'PENDING_APPROVAL' || Boolean(r.pendingEditRequest)).length,
          targetSection: 'SEC_SHOPS',
          targetSubTab: 'KYC_VERIFICATION',
        },
        {
          role: 'DESIGN_MANAGER',
          title: 'Website Manager Portal',
          ...roleCount('DESIGN_MANAGER'),
          pendingWork:
            state.websiteBanners.filter((b) => b.approvalStatus === 'PENDING_APPROVAL').length +
            state.cataloguePdfs.filter((c) => c.approvalStatus === 'PENDING_APPROVAL').length +
            state.schemeTemplates.filter((s) => s.status === 'PENDING_APPROVAL').length,
          completedWork:
            state.websiteBanners.filter((b) => b.approvalStatus === 'APPROVED').length +
            state.cataloguePdfs.filter((c) => c.approvalStatus === 'PUBLISHED').length,
          lastActivity: lastActivityByRole('DESIGN_MANAGER'),
          errorsAlerts: state.customerEnquiries.filter((e) => e.status === 'NEW').length,
          pendingApprovals:
            state.websiteBanners.filter((b) => b.approvalStatus === 'PENDING_APPROVAL').length +
            state.cataloguePdfs.filter((c) => c.approvalStatus === 'PENDING_APPROVAL').length,
          targetSection: 'SEC_WEBSITE',
          targetSubTab: 'CMS_POLICIES',
        },
      ];

      // Employee Access Control List (NEVER expose passwordHash, loginPassword, or OTPs)
      const employeesAccess = state.users
        .filter((u) => u.role !== 'RETAILER')
        .map((u) => {
          const assignedBeats = state.beats.filter((b) => b.assignedSalesmanId === u.id).map((b) => b.name);
          const assignedVillages = state.villages.filter((v) => v.assignedSalesmanId === u.id).map((v) => v.name);
          const recentLogins = loginLogsByUser.get(u.id) || [];
          const lastAudit = state.auditLogs.find((a) => a.actorId === u.id);
          return {
            id: u.id,
            employeeId: u.employeeId || u.id,
            name: u.name,
            username: u.username,
            phone: u.phone,
            email: u.email || '',
            role: u.role,
            status: u.isDisabled ? 'SUSPENDED' : u.status,
            isDisabled: Boolean(u.isDisabled),
            mustChangePassword: Boolean(u.mustChangePassword),
            activeSessionsCount: sessionCounts.get(u.id) || 0,
            lastLoginAt: recentLogins[0]?.timestamp || null,
            lastActivityAt: lastAudit?.timestamp || recentLogins[0]?.timestamp || null,
            lastActivityDesc: lastAudit?.targetTitle || '',
            assignedBeats,
            assignedVillages,
            recentLogins,
          };
        });

      // Cross-Portal Work Monitoring live queues with direct IDs
      const crossPortalWork = {
        salesman: {
          ordersCreated: state.orders.filter((o) => Boolean(o.salesmanId)).length,
          visitsCompleted: (state.shopVisits || []).length,
          totalCollection: state.payments
            .filter((p) => p.collectedByRole === 'SALESMAN' && p.status !== 'REJECTED' && p.status !== 'REVERSED')
            .reduce((s, p) => s + Number(p.amount || 0), 0),
          pendingClosings: (state.dayClosings || []).filter((c) => c.status !== 'VERIFIED_BY_ADMIN').length,
          recentOrderIds: state.orders.slice(0, 5).map((o) => ({ id: o.id, label: `${o.orderNumber} (${o.retailerName})` })),
        },
        packer: {
          ordersClaimed: state.orders.filter((o) => Boolean(o.packingClaimedAt || o.packerId)).length,
          packingInProgress: state.orders.filter((o) => o.status === 'PACKING_IN_PROGRESS').length,
          packingCompleted: state.orders.filter((o) => Boolean(o.packingCompletedAt || o.packedAt)).length,
          overdueWork: overduePackingOrders.length,
          overdueOrderIds: overduePackingOrders.slice(0, 5).map((o) => ({ id: o.id, label: `${o.orderNumber} (${o.retailerName})` })),
        },
        biller: {
          awaitingBilling: state.orders.filter((o) => o.status === 'PACKED' || o.status === 'PENDING_BILLING').length,
          billsGenerated: state.orders.filter((o) => Boolean(o.busyInvoiceNumber)).length,
          paymentEntries: state.payments.length,
          pendingVerification: state.payments.filter((p) => p.status === 'PENDING_APPROVAL').length,
          salaryPendingApprovals: salaryPendingCount,
        },
        deliveryBoy: {
          assignedDeliveries: state.orders.filter((o) => o.status === 'DELIVERY_SCHEDULED').length,
          outForDelivery: state.orders.filter((o) => o.status === 'OUT_FOR_DELIVERY').length,
          completed: state.orders.filter((o) => o.status === 'DELIVERED').length,
          failed: state.orders.filter((o) => o.status === 'FAILED_DELIVERY').length,
          pendingClosing: (state.deliveryDayClosings || []).filter((c) => c.status !== 'VERIFIED_BY_ADMIN').length,
        },
        shopkeeper: {
          pendingRegistration: state.retailers.filter((r) => r.status === 'PENDING_APPROVAL').length,
          approvedShops: state.retailers.filter((r) => r.status === 'APPROVED').length,
          totalOrders: state.orders.length,
          totalOutstanding: state.retailers.reduce((s, r) => s + Math.max(0, Number(r.currentDue || 0)), 0),
          openComplaints: state.complaints.filter((c) => c.status !== 'RESOLVED' && c.status !== 'CLOSED').length,
          restrictedShops: state.retailers.filter((r) => r.holdMode && r.holdMode !== 'ACTIVE').length,
        },
      };

      res.json({
        portals,
        employeesAccess,
        crossPortalWork,
      });
    }
  );

  // Admin Employee Access Control & Safe Operational Actions (Immutable Audit Trail)
  app.post(
    '/api/admin/master-control/employee-action',
    requireAuth,
    requireRoles('ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const action = String(req.body?.action || '').trim().toUpperCase();
      const targetUserId = String(req.body?.userId || '').trim();
      const orderId = String(req.body?.orderId || '').trim();
      const reason = String(req.body?.reason || '').trim().slice(0, 300);
      const newRole = String(req.body?.newRole || '').trim().toUpperCase() as UserRole;

      const state = loadState();
      const nowIso = new Date().toISOString();

      if (action === 'CANCEL_ORDER_WITH_REASON') {
        if (!orderId || !reason) {
          res.status(400).json({ error: 'Order ID and mandatory cancellation reason are required.' });
          return;
        }
        const order = state.orders.find((o) => o.id === orderId || o.orderNumber === orderId);
        if (!order) {
          res.status(404).json({ error: 'Order not found.' });
          return;
        }
        const oldStatus = order.status;
        order.status = 'CANCELLED';
        if (!Array.isArray(order.statusTimeline)) order.statusTimeline = [];
        order.statusTimeline.push({
          step: 'CANCELLED',
          label: 'Order Cancelled by Admin',
          timestamp: nowIso,
          actorName: actor.name,
          note: `Cancelled by Admin. Reason: ${reason}`,
        });
        db.prepare(
          `INSERT INTO order_audit_events (id, order_id, step_key, old_status, new_status, actor_id, actor_name, actor_role, remarks, created_at)
           VALUES (?, ?, 'CANCELLED', ?, 'CANCELLED', ?, ?, ?, ?, ?)`
        ).run(`oae-${Date.now()}`, order.id, oldStatus, actor.id, actor.name, actor.role, reason, nowIso);

        pushAudit(state, actor, 'ORDER_MODIFY', `Order Cancelled: ${order.orderNumber}`, reason, {
          orderNumber: order.orderNumber,
          oldValue: oldStatus,
          newValue: 'CANCELLED',
          reason,
        });
        saveState(state);
        res.json({ success: true, orderId: order.id, oldStatus, newStatus: 'CANCELLED' });
        return;
      }

      const target = state.users.find((u) => u.id === targetUserId);
      if (!target) {
        res.status(404).json({ error: 'Employee user not found.' });
        return;
      }
      if (target.id === actor.id && ['DEACTIVATE', 'SUSPEND', 'CHANGE_ROLE'].includes(action)) {
        res.status(400).json({ error: 'Admin cannot deactivate, suspend, or demote their own active account.' });
        return;
      }

      if (action === 'ACTIVATE') {
        const oldVal = `${target.status}/${target.isDisabled ? 'DISABLED' : 'ENABLED'}`;
        target.status = 'ACTIVE';
        target.isDisabled = false;
        pushAudit(state, actor, 'ACCOUNT_STATUS', `Employee Activated: ${target.name}`, reason || 'Activated via Master Control', {
          oldValue: oldVal,
          newValue: 'ACTIVE/ENABLED',
          reason,
        });
        saveState(state);
        res.json({ success: true, userId: target.id, status: 'ACTIVE' });
        return;
      }

      if (action === 'DEACTIVATE' || action === 'SUSPEND') {
        if (!reason) {
          res.status(400).json({ error: 'Reason is required to deactivate or suspend employee access.' });
          return;
        }
        const oldVal = target.status;
        target.status = 'INACTIVE';
        target.isDisabled = action === 'SUSPEND';
        revokeAllUserSessions(target.id);
        pushAudit(state, actor, 'ACCOUNT_STATUS', `Employee ${action}: ${target.name}`, reason, {
          oldValue: oldVal,
          newValue: action === 'SUSPEND' ? 'SUSPENDED' : 'INACTIVE',
          reason,
        });
        saveState(state);
        res.json({ success: true, userId: target.id, status: action === 'SUSPEND' ? 'SUSPENDED' : 'INACTIVE' });
        return;
      }

      if (action === 'CHANGE_ROLE') {
        const validRoles: UserRole[] = ['ADMIN', 'BILLER', 'SALESMAN', 'PACKER', 'DELIVERY_BOY', 'DESIGN_MANAGER'];
        if (!validRoles.includes(newRole) || !reason) {
          res.status(400).json({ error: 'Valid target role and mandatory reason are required.' });
          return;
        }
        const oldRole = target.role;
        target.role = newRole;
        revokeAllUserSessions(target.id);
        pushAudit(state, actor, 'ACCOUNT_STATUS', `Role Changed: ${target.name}`, `${oldRole} → ${newRole}. Reason: ${reason}`, {
          oldValue: oldRole,
          newValue: newRole,
          reason,
        });
        saveState(state);
        res.json({ success: true, userId: target.id, oldRole, newRole });
        return;
      }

      if (action === 'SECURE_PASSWORD_RESET') {
        // Secure reset workflow: revokes sessions, requires password change, issues one-time reset token (never exposes old password)
        revokeAllUserSessions(target.id);
        target.mustChangePassword = true;
        const { token, expiresAt } = createPasswordResetToken(target.id, target.email, actor.name);
        pushAudit(
          state,
          actor,
          'PASSWORD_RESET',
          `Secure Reset Triggered: ${target.name}`,
          `Sessions revoked & one-time reset token issued (expires ${expiresAt}). ${reason}`,
          { reason }
        );
        saveState(state);
        res.json({
          success: true,
          userId: target.id,
          resetInitiated: true,
          expiresAt,
          // Return masked token confirmation only; never existing password
          tokenIssuedPrefix: `${token.slice(0, 6)}••••`,
        });
        return;
      }

      res.status(400).json({ error: 'Unsupported employee action.' });
    }
  );

  // =========================================================================
  // 5. CENTRALIZED ADMIN ALERT & PENDING WORK CENTRE (15 LIVE CATEGORIES)
  // =========================================================================
  app.get(
    '/api/admin/alerts-centre',
    requireAuth,
    requireRoles('ADMIN'),
    (_req: AuthedRequest, res: Response) => {
      const state = loadState();
      const nowMs = Date.now();

      const newShopPending = state.retailers.filter(
        (r) => r.status === 'PENDING_APPROVAL' && r.kycStatus !== 'INCOMPLETE_DOCUMENTS'
      );
      const kycCorrectionPending = state.retailers.filter(
        (r) => r.kycStatus === 'INCOMPLETE_DOCUMENTS' || r.applicationStatus === 'MORE_INFO_REQUIRED'
      );
      const overduePacking = state.orders.filter(
        (o) =>
          ['PENDING_PACKING', 'PACKING_IN_PROGRESS', 'PACKING_CORRECTION_PENDING'].includes(o.status) &&
          nowMs - Date.parse(o.createdAt) > 48 * 3600 * 1000
      );
      const readyToBill = state.orders.filter((o) => o.status === 'PACKED' || o.status === 'PENDING_BILLING');
      const deliveryAssignPending = state.orders.filter(
        (o) => o.status === 'BILLED_DISPATCHED' && !o.deliveryBoyId
      );
      const failedDeliveries = state.orders.filter((o) => o.status === 'FAILED_DELIVERY');
      const pendingClosings = [
        ...(state.dayClosings || []).filter((c) => c.status !== 'VERIFIED_BY_ADMIN'),
        ...(state.employeeCollectionClosings || []).filter(
          (c) => c.status === 'SUBMITTED_BY_SALESMAN' || c.status === 'PENDING_BILLER_VERIFICATION'
        ),
        ...(state.deliveryDayClosings || []).filter((c) => c.status !== 'VERIFIED_BY_ADMIN'),
      ];
      const paymentVerifyPending = state.payments.filter((p) => {
        const st = p.verificationStatus || p.status;
        return st === 'PENDING_APPROVAL' || st === 'UNDER_VERIFICATION' || st === 'INFO_REQUESTED';
      });
      const expenseApprovalPending = state.staffExpenses.filter((e) => e.status === 'PENDING');

      const salaryPaymentsPending = Number(
        (db.prepare(`SELECT COUNT(*) as c FROM salary_payments WHERE status = 'PENDING_APPROVAL'`).get() as { c: number })?.c || 0
      );
      const salaryDedPending = Number(
        (db.prepare(`SELECT COUNT(*) as c FROM salary_deductions WHERE status = 'PENDING_APPROVAL'`).get() as { c: number })?.c || 0
      );
      const salaryAdvPending = Number(
        (db.prepare(`SELECT COUNT(*) as c FROM salary_advance_meta WHERE approval_status = 'PENDING_APPROVAL'`).get() as { c: number })?.c || 0
      );
      const incentivePending = Number(
        (db.prepare(`SELECT COUNT(*) as c FROM staff_incentive_payouts WHERE status = 'PENDING_APPROVAL'`).get() as { c: number })?.c || 0
      );
      const salaryApprovalPendingCount = salaryPaymentsPending + salaryDedPending + salaryAdvPending + incentivePending;

      const beatChangeReqs = (state.genericApprovalRequests || []).filter(
        (g) => g.status === 'PENDING' && String(g.requestType || '').toUpperCase().includes('BEAT')
      );
      const pendingComplaints = state.complaints.filter(
        (c) => c.status !== 'RESOLVED' && c.status !== 'REJECTED' && c.status !== 'CLOSED'
      );
      const lowStockProducts = state.products.filter(
        (p) => (p.stockCases ?? 0) <= (p.minStockCases ?? 10)
      );
      const outstandingAlerts = state.retailers.filter(
        (r) => r.creditLimit > 0 && Number(r.currentDue || 0) >= r.creditLimit * 0.9
      );
      const failedEmails = (state.welcomeEmailLogs || []).filter((w) => w.status === 'FAILED');
      const unconfiguredCommCount = Number(
        (db.prepare(`SELECT COUNT(*) as c FROM communication_logs WHERE delivery_status = 'QUEUED_PROVIDER_NOT_CONFIGURED'`).get() as { c: number })?.c || 0
      );
      const integrationErrorsCount = failedEmails.length + (unconfiguredCommCount > 0 ? 1 : 0);

      const alerts = [
        {
          id: 'NEW_SHOP_APPROVAL',
          title: 'New Shop Approval Pending',
          count: newShopPending.length,
          severity: newShopPending.length >= 3 ? 'CRITICAL' : newShopPending.length > 0 ? 'HIGH' : 'NORMAL',
          threshold: 'Any new shop waiting KYC review',
          targetSection: 'SEC_SHOPS',
          targetSubTab: 'KYC_VERIFICATION',
          items: newShopPending.slice(0, 8).map((r) => ({ id: r.id, label: `${r.shopName} (${r.village})`, meta: r.phone })),
        },
        {
          id: 'KYC_CORRECTION_PENDING',
          title: 'KYC Correction Pending',
          count: kycCorrectionPending.length,
          severity: kycCorrectionPending.length > 0 ? 'MEDIUM' : 'NORMAL',
          threshold: 'Applications awaiting shopkeeper resubmission',
          targetSection: 'SEC_SHOPS',
          targetSubTab: 'KYC_VERIFICATION',
          items: kycCorrectionPending.slice(0, 8).map((r) => ({ id: r.id, label: `${r.shopName}`, meta: r.reviewNote || 'Correction requested' })),
        },
        {
          id: 'OVERDUE_PACKING',
          title: 'Overdue Packing (>48 hrs)',
          count: overduePacking.length,
          severity: overduePacking.length > 0 ? 'CRITICAL' : 'NORMAL',
          threshold: 'Pending packing older than 48 hours',
          targetSection: 'SEC_ORDERS',
          targetSubTab: 'PACKER_CONTROL',
          items: overduePacking.slice(0, 8).map((o) => ({ id: o.id, label: `${o.orderNumber} — ${o.retailerName}`, meta: o.status })),
        },
        {
          id: 'READY_TO_BILL',
          title: 'Ready to Bill',
          count: readyToBill.length,
          severity: readyToBill.length >= 5 ? 'HIGH' : readyToBill.length > 0 ? 'MEDIUM' : 'NORMAL',
          threshold: 'Packed orders awaiting BUSY invoice',
          targetSection: 'SEC_ORDERS',
          targetSubTab: 'BILLING_SYNC',
          items: readyToBill.slice(0, 8).map((o) => ({ id: o.id, label: `${o.orderNumber} — ${o.retailerName}`, meta: `₹${o.totalAmount}` })),
        },
        {
          id: 'DELIVERY_ASSIGNMENT_PENDING',
          title: 'Delivery Assignment Pending',
          count: deliveryAssignPending.length,
          severity: deliveryAssignPending.length > 0 ? 'HIGH' : 'NORMAL',
          threshold: 'Billed orders with no delivery boy assigned',
          targetSection: 'SEC_DELIVERY',
          targetSubTab: 'DELIVERY_BOYS',
          items: deliveryAssignPending.slice(0, 8).map((o) => ({ id: o.id, label: `${o.orderNumber} — ${o.village}`, meta: o.busyInvoiceNumber || 'Billed' })),
        },
        {
          id: 'FAILED_DELIVERY',
          title: 'Failed Delivery',
          count: failedDeliveries.length,
          severity: failedDeliveries.length > 0 ? 'CRITICAL' : 'NORMAL',
          threshold: 'Any order marked Failed Delivery',
          targetSection: 'SEC_DELIVERY',
          targetSubTab: 'DELIVERY_CONTROL',
          items: failedDeliveries.slice(0, 8).map((o) => ({ id: o.id, label: `${o.orderNumber} — ${o.retailerName}`, meta: o.deliveryHoldReason || o.deliveryRemarks || 'Failed' })),
        },
        {
          id: 'PENDING_EMPLOYEE_CLOSING',
          title: 'Pending Employee Closing',
          count: pendingClosings.length,
          severity: pendingClosings.length > 0 ? 'HIGH' : 'NORMAL',
          threshold: 'Unverified salesman / delivery daily closings',
          targetSection: 'SEC_ACCOUNTS',
          targetSubTab: 'CASH_HANDOVER_CLOSING',
          items: [],
        },
        {
          id: 'PAYMENT_VERIFICATION_PENDING',
          title: 'Payment Verification Pending',
          count: paymentVerifyPending.length,
          severity: paymentVerifyPending.length > 0 ? 'HIGH' : 'NORMAL',
          threshold: 'Payments awaiting UTR / cheque / cash verification',
          targetSection: 'SEC_ACCOUNTS',
          targetSubTab: 'PAYMENT_VERIFICATION',
          items: paymentVerifyPending.slice(0, 8).map((p) => ({ id: p.id, label: `${p.receiptNumber} — ${p.retailerName}`, meta: `₹${p.amount}` })),
        },
        {
          id: 'EXPENSE_APPROVAL_PENDING',
          title: 'Expense Approval Pending',
          count: expenseApprovalPending.length,
          severity: expenseApprovalPending.length > 0 ? 'MEDIUM' : 'NORMAL',
          threshold: 'Employee expense claims awaiting decision',
          targetSection: 'SEC_ACCOUNTS',
          targetSubTab: 'EXPENSES',
          items: expenseApprovalPending.slice(0, 8).map((e) => ({ id: e.id, label: `${e.userName} (${e.category})`, meta: `₹${e.amount}` })),
        },
        {
          id: 'SALARY_APPROVAL_PENDING',
          title: 'Salary & Incentive Approval Pending',
          count: salaryApprovalPendingCount,
          severity: salaryApprovalPendingCount > 0 ? 'HIGH' : 'NORMAL',
          threshold: 'Biller salary advances, deductions, payments, or calculated incentives awaiting Admin approval',
          targetSection: 'SEC_EMPLOYEES',
          targetSubTab: 'PAYROLL',
          items: [],
        },
        {
          id: 'BEAT_CHANGE_REQUEST',
          title: 'Beat Change Request',
          count: beatChangeReqs.length,
          severity: beatChangeReqs.length > 0 ? 'MEDIUM' : 'NORMAL',
          threshold: 'Pending beat/route modification requests',
          targetSection: 'SEC_SALESMAN_BEAT',
          targetSubTab: 'BEAT_COVERAGE',
          items: beatChangeReqs.slice(0, 5).map((g) => ({ id: g.id, label: g.title || g.requestType, meta: g.requestedByName })),
        },
        {
          id: 'PENDING_COMPLAINT',
          title: 'Pending Complaint',
          count: pendingComplaints.length,
          severity: pendingComplaints.length >= 3 ? 'HIGH' : pendingComplaints.length > 0 ? 'MEDIUM' : 'NORMAL',
          threshold: 'Unresolved shopkeeper complaints',
          targetSection: 'SEC_COMPLAINTS',
          targetSubTab: 'ALL_COMPLAINTS',
          items: pendingComplaints.slice(0, 8).map((c) => ({ id: c.id, label: `${c.retailerName} — ${c.category}`, meta: c.status })),
        },
        {
          id: 'LOW_STOCK',
          title: 'Low / Out of Stock Products',
          count: lowStockProducts.length,
          severity: lowStockProducts.some((p) => (p.stockCases ?? 0) <= 0) ? 'CRITICAL' : lowStockProducts.length > 0 ? 'HIGH' : 'NORMAL',
          threshold: 'Stock at or below Min Stock Level',
          targetSection: 'SEC_PRODUCTS',
          targetSubTab: 'INVENTORY',
          items: lowStockProducts.slice(0, 8).map((p) => ({ id: p.id, label: p.name, meta: `${p.stockCases ?? 0} cases left` })),
        },
        {
          id: 'OUTSTANDING_ALERTS',
          title: 'Outstanding Credit Limit Alerts (>=90%)',
          count: outstandingAlerts.length,
          severity: outstandingAlerts.length > 0 ? 'HIGH' : 'NORMAL',
          threshold: 'Shop outstanding >= 90% of approved credit limit',
          targetSection: 'SEC_ACCOUNTS',
          targetSubTab: 'OUTSTANDING',
          items: outstandingAlerts.slice(0, 8).map((r) => ({
            id: r.id,
            label: `${r.shopName} (${r.village})`,
            meta: `₹${r.currentDue.toLocaleString('en-IN')} / ₹${r.creditLimit.toLocaleString('en-IN')}`,
          })),
        },
        {
          id: 'SYSTEM_INTEGRATION_ERRORS',
          title: 'System & Integration Warnings',
          count: integrationErrorsCount,
          severity: failedEmails.length > 0 ? 'MEDIUM' : integrationErrorsCount > 0 ? 'NORMAL' : 'NORMAL',
          threshold: 'Failed welcome emails or unconfigured external messaging providers',
          targetSection: 'SEC_SYSTEM',
          targetSubTab: 'INTEGRATIONS',
          items: failedEmails.slice(0, 5).map((w) => ({ id: w.id, label: `Email Failed: ${w.retailerName}`, meta: w.errorReason || 'SMTP not configured' })),
        },
      ];

      res.json({
        generatedAt: new Date().toISOString(),
        counts: {
          critical: alerts.filter((a) => a.severity === 'CRITICAL' && a.count > 0).length,
          high: alerts.filter((a) => a.severity === 'HIGH' && a.count > 0).length,
          medium: alerts.filter((a) => a.severity === 'MEDIUM' && a.count > 0).length,
          totalItems: alerts.reduce((s, a) => s + a.count, 0),
        },
        alerts,
      });
    }
  );

  // =========================================================================
  // 6. ADVANCED GLOBAL HISTORICAL SEARCH (ALL 9 ENTITIES, INCL. INACTIVE/BLOCKED)
  // =========================================================================
  app.get(
    '/api/admin/historical-search',
    requireAuth,
    requireRoles('ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const state = loadState();
      const q = String(req.query.q || '').trim().toLowerCase();
      const entityType = String(req.query.type || 'ALL').toUpperCase();
      const from = parseIsoDay(String(req.query.from || ''));
      const to = parseIsoDay(String(req.query.to || ''));
      const statusFilter = String(req.query.status || '').trim().toUpperCase();
      const employeeFilter = String(req.query.employeeId || '').trim();
      const shopFilter = String(req.query.shopId || '').trim();
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.min(100, Math.max(5, Number(req.query.limit || 25)));

      const results: Array<{
        uid: string;
        entityType: 'SHOP' | 'EMPLOYEE' | 'ORDER' | 'INVOICE' | 'PAYMENT' | 'COMPLAINT' | 'PRODUCT' | 'VILLAGE' | 'BEAT';
        recordId: string;
        code: string;
        title: string;
        subtitle: string;
        status: string;
        date: string;
        amount?: number;
        isInactiveOrBlocked?: boolean;
        targetSection: string;
        targetSubTab: string;
      }> = [];

      const matchText = (...fields: Array<string | number | undefined | null>) =>
        !q || fields.map((f) => String(f ?? '')).join(' ').toLowerCase().includes(q);

      if (entityType === 'ALL' || entityType === 'SHOP') {
        for (const r of state.retailers) {
          if (shopFilter && r.id !== shopFilter) continue;
          if (employeeFilter && r.assignedSalesmanId !== employeeFilter) continue;
          if (statusFilter && statusFilter !== 'ALL' && r.status !== statusFilter && r.kycStatus !== statusFilter) continue;
          if ((from || to) && !isWithinRange(r.createdAt, from, to)) continue;
          if (!matchText(r.id, r.retailerCode, r.shopName, r.ownerName, r.phone, r.village, r.gstNumber)) continue;
          results.push({
            uid: `SHOP:${r.id}`,
            entityType: 'SHOP',
            recordId: r.id,
            code: r.retailerCode || r.id,
            title: r.shopName,
            subtitle: `${r.ownerName} • ${r.phone} • ${r.village}`,
            status: `${r.status}${r.kycStatus ? ` / ${r.kycStatus}` : ''}`,
            date: parseIsoDay(r.createdAt),
            amount: r.currentDue,
            isInactiveOrBlocked: r.status === 'BLOCKED',
            targetSection: 'SEC_SHOPS',
            targetSubTab: r.status === 'PENDING_APPROVAL' ? 'KYC_VERIFICATION' : 'ALL_SHOPS',
          });
        }
      }

      if (entityType === 'ALL' || entityType === 'EMPLOYEE') {
        for (const u of state.users.filter((x) => x.role !== 'RETAILER')) {
          if (employeeFilter && u.id !== employeeFilter) continue;
          if (statusFilter && statusFilter !== 'ALL' && u.status !== statusFilter && u.role !== statusFilter) continue;
          if (!matchText(u.id, u.employeeId, u.name, u.username, u.phone, u.role, u.email)) continue;
          results.push({
            uid: `EMP:${u.id}`,
            entityType: 'EMPLOYEE',
            recordId: u.id,
            code: u.employeeId || u.id,
            title: u.name,
            subtitle: `${u.role} • ${u.phone} • Login: ${u.username}`,
            status: u.isDisabled ? 'SUSPENDED' : u.status,
            date: parseIsoDay(u.joiningDate),
            isInactiveOrBlocked: u.status !== 'ACTIVE' || Boolean(u.isDisabled),
            targetSection: 'SEC_EMPLOYEES',
            targetSubTab: 'DIRECTORY',
          });
        }
      }

      if (entityType === 'ALL' || entityType === 'ORDER') {
        for (const o of state.orders) {
          if (shopFilter && o.retailerId !== shopFilter) continue;
          if (
            employeeFilter &&
            o.salesmanId !== employeeFilter &&
            o.packerId !== employeeFilter &&
            o.deliveryBoyId !== employeeFilter &&
            o.billerId !== employeeFilter
          ) {
            continue;
          }
          if (statusFilter && statusFilter !== 'ALL' && o.status !== statusFilter) continue;
          if ((from || to) && !isWithinRange(o.createdAt, from, to)) continue;
          if (!matchText(o.id, o.orderNumber, o.busyInvoiceNumber, o.retailerName, o.village, o.salesmanName, o.packerName, o.deliveryBoyName)) continue;
          results.push({
            uid: `ORD:${o.id}`,
            entityType: 'ORDER',
            recordId: o.id,
            code: o.orderNumber,
            title: `${o.orderNumber} — ${o.retailerName}`,
            subtitle: `${o.village} • Salesman: ${o.salesmanName}${o.busyInvoiceNumber ? ` • Bill: ${o.busyInvoiceNumber}` : ''}`,
            status: o.status,
            date: parseIsoDay(o.createdAt),
            amount: o.totalAmount,
            targetSection: 'SEC_ORDERS',
            targetSubTab: 'ORDER_TIMELINE',
          });
        }
      }

      if (entityType === 'ALL' || entityType === 'INVOICE') {
        for (const o of state.orders.filter((x) => Boolean(x.busyInvoiceNumber))) {
          if (shopFilter && o.retailerId !== shopFilter) continue;
          if (employeeFilter && o.billerId !== employeeFilter && o.salesmanId !== employeeFilter) continue;
          if ((from || to) && !isWithinRange(o.busyBilledDate || o.busyInvoiceDate || o.createdAt, from, to)) continue;
          if (!matchText(o.busyInvoiceNumber, o.orderNumber, o.retailerName, o.billerName)) continue;
          results.push({
            uid: `INV:${o.id}`,
            entityType: 'INVOICE',
            recordId: o.id,
            code: o.busyInvoiceNumber || o.orderNumber,
            title: `Invoice ${o.busyInvoiceNumber} — ${o.retailerName}`,
            subtitle: `Order ${o.orderNumber} • Biller: ${o.billerName || 'Recorded'}`,
            status: o.invoiceStatus || 'GENERATED',
            date: parseIsoDay(o.busyBilledDate || o.busyInvoiceDate || o.createdAt),
            amount: o.busyInvoiceAmount || o.totalAmount,
            targetSection: 'SEC_ORDERS',
            targetSubTab: 'ORDER_TIMELINE',
          });
        }
      }

      if (entityType === 'ALL' || entityType === 'PAYMENT') {
        for (const p of state.payments) {
          if (shopFilter && p.retailerId !== shopFilter) continue;
          if (employeeFilter && p.collectorId !== employeeFilter) continue;
          if (statusFilter && statusFilter !== 'ALL' && p.status !== statusFilter) continue;
          if ((from || to) && !isWithinRange(p.paymentDate || p.timestamp, from, to)) continue;
          if (!matchText(p.id, p.receiptNumber, p.retailerName, p.collectorName, p.upiTxnId, p.chequeNumber, p.mode)) continue;
          results.push({
            uid: `PAY:${p.id}`,
            entityType: 'PAYMENT',
            recordId: p.id,
            code: p.receiptNumber,
            title: `${p.receiptNumber} — ${p.retailerName}`,
            subtitle: `${p.mode} • Collector: ${p.collectorName} • Ref: ${p.upiTxnId || p.chequeNumber || 'Cash'}`,
            status: p.verificationStatus || p.status,
            date: parseIsoDay(p.paymentDate || p.timestamp),
            amount: p.amount,
            targetSection: 'SEC_ACCOUNTS',
            targetSubTab: 'PAYMENTS_LEDGER',
          });
        }
      }

      if (entityType === 'ALL' || entityType === 'COMPLAINT') {
        for (const c of state.complaints) {
          if (shopFilter && c.retailerId !== shopFilter) continue;
          if (statusFilter && statusFilter !== 'ALL' && c.status !== statusFilter) continue;
          if ((from || to) && !isWithinRange(c.createdAt, from, to)) continue;
          if (!matchText(c.id, c.retailerName, c.category, c.description, c.relatedOrderId)) continue;
          results.push({
            uid: `CMP:${c.id}`,
            entityType: 'COMPLAINT',
            recordId: c.id,
            code: c.id,
            title: `${c.retailerName} — ${c.category}`,
            subtitle: c.description.slice(0, 90),
            status: c.status,
            date: parseIsoDay(c.createdAt),
            targetSection: 'SEC_COMPLAINTS',
            targetSubTab: 'ALL_COMPLAINTS',
          });
        }
      }

      if (entityType === 'ALL' || entityType === 'PRODUCT') {
        for (const p of state.products) {
          if (!matchText(p.id, p.productCode, p.name, p.company, p.brand, p.category)) continue;
          results.push({
            uid: `PRD:${p.id}`,
            entityType: 'PRODUCT',
            recordId: p.id,
            code: p.productCode || p.id,
            title: p.name,
            subtitle: `${p.company || p.brand || 'Monika'} • Stock: ${p.stockCases ?? 0} cases`,
            status: p.availability || 'AVAILABLE',
            date: '',
            amount: p.ratePerUnit || p.mrp,
            targetSection: 'SEC_PRODUCTS',
            targetSubTab: 'PRODUCTS',
          });
        }
      }

      if (entityType === 'ALL' || entityType === 'VILLAGE') {
        for (const v of state.villages) {
          if (employeeFilter && v.assignedSalesmanId !== employeeFilter) continue;
          if (!matchText(v.id, v.villageCode, v.name, v.district, v.pincode, v.assignedSalesmanName)) continue;
          results.push({
            uid: `VIL:${v.id}`,
            entityType: 'VILLAGE',
            recordId: v.id,
            code: v.villageCode || v.id,
            title: v.name,
            subtitle: `${v.district || ''} • PIN ${v.pincode || '—'} • Salesman: ${v.assignedSalesmanName || 'Unassigned'}`,
            status: v.isActive ? 'ACTIVE' : 'INACTIVE',
            date: parseIsoDay(v.createdAt),
            isInactiveOrBlocked: !v.isActive,
            targetSection: 'SEC_SALESMAN_BEAT',
            targetSubTab: 'VILLAGES_BEATS',
          });
        }
      }

      if (entityType === 'ALL' || entityType === 'BEAT') {
        for (const b of state.beats) {
          if (employeeFilter && b.assignedSalesmanId !== employeeFilter) continue;
          if (!matchText(b.id, b.beatCode, b.name, b.dayOfWeek, (b.villageList || []).join(' '), b.assignedSalesmanName)) continue;
          results.push({
            uid: `BEAT:${b.id}`,
            entityType: 'BEAT',
            recordId: b.id,
            code: b.beatCode || b.id,
            title: b.name,
            subtitle: `${b.dayOfWeek} • ${(b.villageList || []).join(', ')}`,
            status: b.isActive === false ? 'INACTIVE' : 'ACTIVE',
            date: '',
            isInactiveOrBlocked: b.isActive === false,
            targetSection: 'SEC_SALESMAN_BEAT',
            targetSubTab: 'BEAT_COVERAGE',
          });
        }
      }

      results.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
      const total = results.length;
      const paged = results.slice((page - 1) * limit, page * limit);

      res.json({
        results: paged,
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    }
  );
}

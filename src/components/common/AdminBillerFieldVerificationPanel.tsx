import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  MapPin,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  isAdminRole,
  type KycDocType,
  type ShopKycRequest,
  type ShopKycRequestType,
  type ShopProfileUpdateRequest,
} from '../../types';
import {
  exportSalesmanDailyReportExcel,
  exportSalesmanDailyReportPdf,
  type SalesmanDailyReportDataset,
} from '../../utils/salesmanReportExporter';
import {
  formatDateShort,
  formatInr,
  getKycRequestStatusMeta,
  getProfileUpdateStatusMeta,
} from '../salesman/salesmanNavTypes';

type PanelSubTab = 'KYC_AND_PROFILE' | 'ISSUES_EXPIRY' | 'DAY_CLOSING' | 'FIELD_CONTROLS';

type ApprovalSectionKey =
  | 'PENDING_KYC_REQUESTS'
  | 'SUBMITTED_KYC'
  | 'PENDING_PROFILE_UPDATES'
  | 'REJECTED_CORRECTION'
  | 'APPROVED_HISTORY';

const DOC_OPTIONS: Array<{ key: KycDocType; label: string }> = [
  { key: 'SHOP_PHOTO', label: 'Shop Photo' },
  { key: 'OWNER_PHOTO', label: 'Owner Photo' },
  { key: 'AADHAAR_FRONT', label: 'Aadhaar Front' },
  { key: 'AADHAAR_BACK', label: 'Aadhaar Back' },
  { key: 'PAN_CARD', label: 'PAN Card' },
  { key: 'GST_CERTIFICATE', label: 'GST Certificate' },
];

const FIELD_OPTIONS: Array<{ key: string; label: string }> = [
  { key: 'shopName', label: 'Shop Name' },
  { key: 'ownerName', label: 'Owner Name' },
  { key: 'phone', label: 'Mobile Number' },
  { key: 'address', label: 'Address' },
  { key: 'village', label: 'Village' },
  { key: 'pincode', label: 'PIN Code' },
  { key: 'gstNumber', label: 'GST Details' },
  { key: 'shopPhoto', label: 'Shop Photo' },
  { key: 'gpsLocation', label: 'GPS Location' },
  { key: 'shopTiming', label: 'Shop Timing' },
];

interface AdminBillerFieldVerificationPanelProps {
  initialKycShopId?: string;
}

export const AdminBillerFieldVerificationPanel: React.FC<AdminBillerFieldVerificationPanelProps> = ({
  initialKycShopId,
}) => {
  const {
    currentUser,
    users,
    retailers,
    beats,
    villages,
    orders,
    shopVisits,
    followUps,
    salesmanCollectionEntries,
    cashHandoverRecords,
    salesmanDaySessions,
    shopKycUpdateRequests,
    shopKycRequests,
    shopProfileUpdateRequests,
    shopProductIssues,
    shopExpiryReports,
    salesmanFieldDayClosings,
    companySettings,
    createAdminKycRequest,
    reviewAdminKycRequest,
    reviewShopProfileUpdate,
    reviewShopProductIssue,
    reviewShopExpiryReport,
    verifySalesmanFieldDayClosing,
    updateSalesmanFieldControls,
  } = useApp();

  const isAdmin = isAdminRole(currentUser.role);
  const [subTab, setSubTab] = useState<PanelSubTab>('KYC_AND_PROFILE');
  const [approvalSection, setApprovalSection] = useState<ApprovalSectionKey>('SUBMITTED_KYC');
  const [reviewRemarks, setReviewRemarks] = useState<Record<string, string>>({});
  const [actualCashMap, setActualCashMap] = useState<Record<string, string>>({});

  // Search & Filters for the 5 Approval Sections
  const [filterSearch, setFilterSearch] = useState('');
  const [filterSalesmanId, setFilterSalesmanId] = useState('');
  const [filterVillage, setFilterVillage] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  // Create KYC Request Form State (Admin & Biller)
  const [kycShopId, setKycShopId] = useState(initialKycShopId || '');
  const [kycRequestType, setKycRequestType] = useState<ShopKycRequestType>('NEW_KYC');
  const [kycAssignedSalesmanId, setKycAssignedSalesmanId] = useState('');
  const [kycReason, setKycReason] = useState('');
  const [kycDueDate, setKycDueDate] = useState('');
  const [kycRequiredDocs, setKycRequiredDocs] = useState<KycDocType[]>([
    'SHOP_PHOTO',
    'OWNER_PHOTO',
    'AADHAAR_FRONT',
  ]);
  const [kycRequiredFields, setKycRequiredFields] = useState<string[]>([
    'shopPhoto',
    'gpsLocation',
    'address',
  ]);

  // Admin Field Controls state
  const [expiryDaysInput, setExpiryDaysInput] = useState(
    String(companySettings.expirySoonThresholdDays || 30)
  );
  const [globalAllShops, setGlobalAllShops] = useState(
    companySettings.rolePermissions?.salesmanCanViewAllShops ?? true
  );

  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const salesmen = useMemo(
    () => users.filter((u) => u.role === 'SALESMAN' && !u.isDisabled),
    [users]
  );

  // Auto-select shop's assigned salesman when shop changes or initialKycShopId is passed
  useEffect(() => {
    if (initialKycShopId) {
      setSubTab('KYC_AND_PROFILE');
      setKycShopId(initialKycShopId);
    }
  }, [initialKycShopId]);

  useEffect(() => {
    if (!kycShopId) return;
    const shop = retailers.find((r) => r.id === kycShopId);
    if (shop) {
      const beatSalesman = beats.find((b) => b.id === shop.beatId)?.assignedSalesmanId;
      const defaultSm = shop.assignedSalesmanId || beatSalesman || salesmen[0]?.id || '';
      if (defaultSm) setKycAssignedSalesmanId(defaultSm);
    }
  }, [kycShopId, retailers, beats, salesmen]);

  const toggleDoc = (doc: KycDocType) => {
    setKycRequiredDocs((prev) => (prev.includes(doc) ? prev.filter((x) => x !== doc) : [...prev, doc]));
  };

  const toggleField = (field: string) => {
    setKycRequiredFields((prev) =>
      prev.includes(field) ? prev.filter((x) => x !== field) : [...prev, field]
    );
  };

  // Counts for the 5 exact sections
  const sectionCounts = useMemo(() => {
    const pendingKyc = shopKycRequests.filter((r) =>
      ['KYC_REQUESTED', 'IN_PROGRESS'].includes(r.status)
    ).length;
    const submittedKyc = shopKycRequests.filter((r) =>
      ['SUBMITTED_BY_SALESMAN', 'UNDER_BILLER_VERIFICATION', 'UNDER_ADMIN_VERIFICATION'].includes(
        r.status
      )
    ).length;
    const pendingProfile = shopProfileUpdateRequests.filter((r) =>
      ['PENDING_APPROVAL', 'UNDER_REVIEW'].includes(r.status)
    ).length;
    const rejectedOrCorrection =
      shopKycRequests.filter((r) => r.status === 'REJECTED_CORRECTION_REQUIRED').length +
      shopProfileUpdateRequests.filter((r) =>
        ['REJECTED', 'CORRECTION_REQUIRED'].includes(r.status)
      ).length;
    const approvedHistory =
      shopKycRequests.filter((r) => r.status === 'APPROVED').length +
      shopProfileUpdateRequests.filter((r) => r.status === 'APPROVED').length;
    return {
      pendingKyc,
      submittedKyc,
      pendingProfile,
      rejectedOrCorrection,
      approvedHistory,
      totalOpen: pendingKyc + submittedKyc + pendingProfile,
    };
  }, [shopKycRequests, shopProfileUpdateRequests]);

  const uniqueVillages = useMemo(() => {
    const set = new Set<string>();
    villages.forEach((v) => {
      if (v.name) set.add(v.name);
    });
    shopKycRequests.forEach((r) => {
      if (r.village) set.add(r.village);
    });
    shopProfileUpdateRequests.forEach((r) => {
      if (r.village) set.add(r.village);
    });
    return Array.from(set).sort();
  }, [villages, shopKycRequests, shopProfileUpdateRequests]);

  const matchesKycFilter = (req: ShopKycRequest) => {
    const q = filterSearch.trim().toLowerCase();
    if (
      q &&
      !(
        req.shopName.toLowerCase().includes(q) ||
        req.requestNumber.toLowerCase().includes(q) ||
        (req.village || '').toLowerCase().includes(q) ||
        req.assignedSalesmanName.toLowerCase().includes(q) ||
        req.reason.toLowerCase().includes(q)
      )
    ) {
      return false;
    }
    if (filterSalesmanId && req.assignedSalesmanId !== filterSalesmanId) return false;
    if (filterVillage && (req.village || '') !== filterVillage) return false;
    if (filterDate && !(req.updatedAt || req.createdAt).startsWith(filterDate)) return false;
    if (filterStatus && req.status !== filterStatus) return false;
    return true;
  };

  const matchesProfileFilter = (req: ShopProfileUpdateRequest) => {
    const q = filterSearch.trim().toLowerCase();
    if (
      q &&
      !(
        req.shopName.toLowerCase().includes(q) ||
        req.requestNumber.toLowerCase().includes(q) ||
        (req.village || '').toLowerCase().includes(q) ||
        req.salesmanName.toLowerCase().includes(q)
      )
    ) {
      return false;
    }
    if (filterSalesmanId && req.salesmanId !== filterSalesmanId) return false;
    if (filterVillage && (req.village || '') !== filterVillage) return false;
    if (filterDate && !req.submittedAt.startsWith(filterDate)) return false;
    if (filterStatus && req.status !== filterStatus) return false;
    return true;
  };

  const visibleKycRequests = useMemo(() => {
    const list = shopKycRequests.filter((req) => {
      if (approvalSection === 'PENDING_KYC_REQUESTS') {
        if (!['KYC_REQUESTED', 'IN_PROGRESS'].includes(req.status)) return false;
      } else if (approvalSection === 'SUBMITTED_KYC') {
        if (
          !['SUBMITTED_BY_SALESMAN', 'UNDER_BILLER_VERIFICATION', 'UNDER_ADMIN_VERIFICATION'].includes(
            req.status
          )
        ) {
          return false;
        }
      } else if (approvalSection === 'REJECTED_CORRECTION') {
        if (req.status !== 'REJECTED_CORRECTION_REQUIRED') return false;
      } else if (approvalSection === 'APPROVED_HISTORY') {
        if (req.status !== 'APPROVED') return false;
      } else {
        return false;
      }
      return matchesKycFilter(req);
    });
    return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [shopKycRequests, approvalSection, filterSearch, filterSalesmanId, filterVillage, filterDate, filterStatus]);

  const visibleProfileRequests = useMemo(() => {
    const list = shopProfileUpdateRequests.filter((req) => {
      if (approvalSection === 'PENDING_PROFILE_UPDATES') {
        if (!['PENDING_APPROVAL', 'UNDER_REVIEW'].includes(req.status)) return false;
      } else if (approvalSection === 'REJECTED_CORRECTION') {
        if (!['REJECTED', 'CORRECTION_REQUIRED'].includes(req.status)) return false;
      } else if (approvalSection === 'APPROVED_HISTORY') {
        if (req.status !== 'APPROVED') return false;
      } else {
        return false;
      }
      return matchesProfileFilter(req);
    });
    return list.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  }, [
    shopProfileUpdateRequests,
    approvalSection,
    filterSearch,
    filterSalesmanId,
    filterVillage,
    filterDate,
    filterStatus,
  ]);

  const handleCreateKycRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kycShopId || !kycAssignedSalesmanId || !kycReason.trim()) {
      setFeedback({
        ok: false,
        msg: 'Please select a Shop, Assigned Salesman, and enter a KYC Request Reason.',
      });
      return;
    }
    setBusyId('create-kyc');
    const res = await createAdminKycRequest({
      retailerId: kycShopId,
      requestType: kycRequestType,
      reason: kycReason.trim(),
      requiredDocs: kycRequiredDocs,
      requiredFields: kycRequiredFields,
      dueDate: kycDueDate || undefined,
      assignedSalesmanId: kycAssignedSalesmanId,
    });
    setBusyId(null);
    if (res.success) {
      setKycReason('');
      setKycDueDate('');
      setApprovalSection('PENDING_KYC_REQUESTS');
    }
    setFeedback({
      ok: res.success,
      msg: res.success
        ? `KYC Request (${res.request?.requestNumber || 'created'}) sent to Salesman. KYC & Docs tab is now unlocked for this shop.`
        : res.error || 'Failed to create KYC request.',
    });
  };

  const handleReviewKycRequest = async (
    requestId: string,
    decision: 'UNDER_BILLER_VERIFICATION' | 'UNDER_ADMIN_VERIFICATION' | 'APPROVE' | 'REJECT_CORRECTION'
  ) => {
    const remarks = (reviewRemarks[requestId] || '').trim();
    if (decision === 'REJECT_CORRECTION' && !remarks) {
      setFeedback({ ok: false, msg: 'Rejection / Correction reason is mandatory.' });
      return;
    }
    setBusyId(requestId);
    const res = await reviewAdminKycRequest(requestId, {
      decision,
      remarks: remarks || undefined,
    });
    setBusyId(null);
    setFeedback({
      ok: res.success,
      msg: res.success
        ? `KYC Request updated (${decision.replace(/_/g, ' ')}).`
        : res.error || 'Action failed.',
    });
  };

  const handleReviewProfileUpdate = async (
    requestId: string,
    decision: 'UNDER_REVIEW' | 'APPROVE' | 'REJECT' | 'CORRECTION_REQUIRED'
  ) => {
    const remarks = (reviewRemarks[requestId] || '').trim();
    if ((decision === 'REJECT' || decision === 'CORRECTION_REQUIRED') && !remarks) {
      setFeedback({ ok: false, msg: 'Rejection / Correction reason is mandatory.' });
      return;
    }
    setBusyId(requestId);
    const res = await reviewShopProfileUpdate(requestId, {
      decision,
      remarks: remarks || undefined,
    });
    setBusyId(null);
    setFeedback({
      ok: res.success,
      msg: res.success
        ? `Profile Update Request ${decision === 'APPROVE' ? 'approved and applied to official shop record' : `marked ${decision.replace(/_/g, ' ')}`}.`
        : res.error || 'Action failed.',
    });
  };

  const handleVerifyClosing = async (
    closingId: string,
    decision: 'UNDER_VERIFICATION' | 'VERIFIED' | 'REJECTED' | 'CORRECTION_REQUIRED',
    defaultCash: number
  ) => {
    const remarks = (reviewRemarks[closingId] || '').trim();
    if ((decision === 'REJECTED' || decision === 'CORRECTION_REQUIRED') && !remarks) {
      setFeedback({ ok: false, msg: 'Remarks are required when rejecting or requesting correction.' });
      return;
    }
    const rawCash = actualCashMap[closingId];
    const actualCashVerifiedByBiller =
      rawCash !== undefined && rawCash !== '' ? Number(rawCash) : defaultCash;
    setBusyId(closingId);
    const res = await verifySalesmanFieldDayClosing(closingId, {
      decision,
      remarks: remarks || undefined,
      actualCashVerifiedByBiller,
    });
    setBusyId(null);
    setFeedback({
      ok: res.success,
      msg: res.success ? `Day Closing marked ${decision}.` : res.error || 'Verification failed.',
    });
  };

  const buildDatasetForSalesmanDate = (salesmanId: string, date: string): SalesmanDailyReportDataset => {
    const sm = users.find((u) => u.id === salesmanId);
    const smBeats = beats.filter((b) => b.assignedSalesmanId === salesmanId);
    const beatIds = smBeats.map((b) => b.id);
    const smShops = retailers.filter(
      (r) => r.assignedSalesmanId === salesmanId || (r.beatId ? beatIds.includes(r.beatId) : false)
    );
    const session = salesmanDaySessions.find((s) => s.salesmanId === salesmanId && s.date === date);
    const closing = salesmanFieldDayClosings.find(
      (c) => c.salesmanId === salesmanId && c.date === date
    );
    return {
      date,
      salesmanName: sm?.name || 'Salesman',
      employeeId: sm?.employeeId || salesmanId,
      beatNames: smBeats.map((b) => b.name),
      villageNames: Array.from(
        new Set(
          villages
            .filter((v) => v.assignedSalesmanId === salesmanId || (v.beatId && beatIds.includes(v.beatId)))
            .map((v) => v.name)
        )
      ),
      dayStartTime: session?.startedAt,
      dayEndTime: closing?.submittedAt,
      assignedShops: smShops,
      visits: shopVisits.filter((v) => v.salesmanId === salesmanId && v.visitDate === date),
      orders: orders.filter((o) => o.salesmanId === salesmanId && o.createdAt.slice(0, 10) === date),
      collections: salesmanCollectionEntries.filter(
        (c) => c.salesmanId === salesmanId && (c.collectionDate || c.collectedAt.slice(0, 10)) === date
      ),
      handovers: cashHandoverRecords.filter(
        (h) => h.employeeId === salesmanId && (h.handoverDate || h.date) === date
      ),
      followUps: followUps.filter(
        (f) => f.salesmanId === salesmanId && (f.followUpDate === date || f.status === 'PENDING')
      ),
      kycRequests: shopKycUpdateRequests.filter(
        (k) => k.salesmanId === salesmanId && k.submittedAt.slice(0, 10) === date
      ),
      productIssues: shopProductIssues.filter(
        (i) => i.salesmanId === salesmanId && i.createdAt.slice(0, 10) === date
      ),
      expiryReports: shopExpiryReports.filter(
        (e) => e.salesmanId === salesmanId && e.createdAt.slice(0, 10) === date
      ),
      closing: closing || null,
    };
  };

  const renderKycRequestCard = (req: ShopKycRequest) => {
    const meta = getKycRequestStatusMeta(req.status);
    const latestSub = req.submissions[0] || null;
    const shop = retailers.find((r) => r.id === req.retailerId);
    const canReviewSubmission = [
      'SUBMITTED_BY_SALESMAN',
      'UNDER_BILLER_VERIFICATION',
      'UNDER_ADMIN_VERIFICATION',
    ].includes(req.status);

    return (
      <div key={req.id} className="mi-card p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-bold text-[#1D4ED8] dark:text-blue-400">
                {req.requestNumber}
              </span>
              <span className="text-sm font-bold text-[var(--erp-text)]">{req.shopName}</span>
              <span className="text-[11px] text-[var(--erp-muted)]">
                · {req.requestType.replace(/_/g, ' ')}
              </span>
            </div>
            <div className="text-[11px] text-[var(--erp-muted)]">
              Village: <strong className="text-[var(--erp-text)]">{req.village || shop?.village || '—'}</strong>
              {' · '}Assigned Salesman:{' '}
              <strong className="text-[var(--erp-text)]">{req.assignedSalesmanName}</strong>
              {' · '}Requested By: {req.requestedByName} ({req.requestedByRole}) ·{' '}
              {formatDateShort(req.createdAt)}
              {req.dueDate ? ` · Due: ${req.dueDate}` : ''}
            </div>
            <div className="text-xs text-[var(--erp-text)] pt-0.5">
              <strong>Reason:</strong> {req.reason}
            </div>
            <div className="text-[11px] text-[var(--erp-muted)]">
              Required Docs:{' '}
              <strong>
                {req.requiredDocs.length > 0
                  ? req.requiredDocs.map((d) => d.replace(/_/g, ' ')).join(', ')
                  : 'Standard'}
              </strong>
              {req.requiredFields.length > 0 ? ` · Fields: ${req.requiredFields.join(', ')}` : ''}
            </div>
          </div>
          <span className={`font-bold text-xs shrink-0 ${meta.tone}`}>{meta.labelEn}</span>
        </div>

        {/* Old Official vs Proposed Submission Diff */}
        {latestSub && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-[var(--erp-border)] p-3 bg-[var(--erp-surface-2)] space-y-1">
              <div className="font-bold text-[11px] uppercase text-[var(--erp-muted)]">
                Official Approved Record
              </div>
              <div>Shop: {latestSub.previousValues.shopName || shop?.shopName || req.shopName}</div>
              <div>
                Owner: {latestSub.previousValues.ownerName || shop?.ownerName || '—'} (
                {latestSub.previousValues.phone || shop?.phone || '—'})
              </div>
              <div>
                Address: {latestSub.previousValues.address || shop?.address || '—'} ·{' '}
                {latestSub.previousValues.village || shop?.village || '—'}
              </div>
              <div className="tabular-nums">
                GPS: {latestSub.previousValues.lat ?? shop?.lat ?? '—'},{' '}
                {latestSub.previousValues.lng ?? shop?.lng ?? '—'}
              </div>
            </div>
            <div className="rounded-xl border border-blue-200 dark:border-blue-900 p-3 bg-blue-50/50 dark:bg-blue-950/20 space-y-1">
              <div className="font-bold text-[11px] uppercase text-[#1D4ED8] dark:text-blue-400">
                Salesman KYC Submission ({formatDateShort(latestSub.submittedAt)})
              </div>
              <div>Shop: {latestSub.proposedValues.shopName || latestSub.previousValues.shopName || req.shopName}</div>
              <div>
                Owner: {latestSub.proposedValues.ownerName || latestSub.previousValues.ownerName || '—'} (
                {latestSub.proposedValues.phone || latestSub.previousValues.phone || '—'})
              </div>
              <div>
                Address: {latestSub.proposedValues.address || latestSub.previousValues.address || '—'} ·{' '}
                {latestSub.proposedValues.village || latestSub.previousValues.village || '—'}
              </div>
              <div className="tabular-nums flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-teal-600" />
                <span>
                  GPS: {latestSub.proposedValues.lat ?? '—'}, {latestSub.proposedValues.lng ?? '—'}
                  {latestSub.proposedValues.isManualGpsCorrection ? ' (MANUAL)' : ''}
                </span>
              </div>
              <div className="text-[11px] text-[var(--erp-muted)]">
                {latestSub.proposedPhotos.length} photo(s) · {latestSub.uploadedDocIds.length} encrypted doc(s)
                {latestSub.remarks ? ` · Note: ${latestSub.remarks}` : ''}
              </div>
            </div>
          </div>
        )}

        {latestSub && latestSub.proposedPhotos.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {latestSub.proposedPhotos.map((ph) => (
              <div key={ph.id} className="space-y-1">
                <img
                  src={ph.dataUrl}
                  alt={ph.category}
                  className="w-24 h-20 object-cover rounded-lg border border-[var(--erp-border)]"
                />
                <div className="text-[10px] text-[var(--erp-muted)] text-center">{ph.category}</div>
              </div>
            ))}
          </div>
        )}

        {req.reviewRemarks && (
          <div className="rounded-lg px-3 py-2 bg-[var(--erp-surface-2)] border border-[var(--erp-border)] text-[11px]">
            <strong>Review Note ({req.reviewedByName || 'Reviewer'}):</strong>{' '}
            {req.reviewRemarks}
          </div>
        )}

        {canReviewSubmission && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <input
              type="text"
              value={reviewRemarks[req.id] || ''}
              onChange={(e) =>
                setReviewRemarks((prev) => ({ ...prev, [req.id]: e.target.value }))
              }
              placeholder="Verification note (mandatory for Reject / Correction)"
              className="flex-1 min-w-[200px] min-h-[38px] px-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
            />
            {req.status === 'SUBMITTED_BY_SALESMAN' && (
              <button
                type="button"
                disabled={busyId === req.id}
                onClick={() => handleReviewKycRequest(req.id, 'UNDER_BILLER_VERIFICATION')}
                className="min-h-[38px] px-3 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/30 text-indigo-800 dark:text-indigo-200 font-bold cursor-pointer"
              >
                Biller Verification
              </button>
            )}
            {isAdmin && req.status !== 'UNDER_ADMIN_VERIFICATION' && (
              <button
                type="button"
                disabled={busyId === req.id}
                onClick={() => handleReviewKycRequest(req.id, 'UNDER_ADMIN_VERIFICATION')}
                className="min-h-[38px] px-3 rounded-xl border border-violet-300 dark:border-violet-700 bg-violet-50 dark:bg-violet-950/30 text-violet-800 dark:text-violet-200 font-bold cursor-pointer"
              >
                Admin Verification
              </button>
            )}
            <button
              type="button"
              disabled={busyId === req.id}
              onClick={() => handleReviewKycRequest(req.id, 'APPROVE')}
              className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Approve</span>
            </button>
            <button
              type="button"
              disabled={busyId === req.id}
              onClick={() => handleReviewKycRequest(req.id, 'REJECT_CORRECTION')}
              className="min-h-[38px] px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Reject / Correction</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderProfileUpdateCard = (req: ShopProfileUpdateRequest) => {
    const meta = getProfileUpdateStatusMeta(req.status);
    const isActionable = req.status === 'PENDING_APPROVAL' || req.status === 'UNDER_REVIEW';
    const prev = req.previousValues;
    const prop = req.proposedValues;

    return (
      <div key={req.id} className="mi-card p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-bold text-[#0D9488]">{req.requestNumber}</span>
              <span className="text-sm font-bold text-[var(--erp-text)]">{req.shopName}</span>
              <span className="text-[11px] text-[var(--erp-muted)]">· Profile Update Request</span>
            </div>
            <div className="text-[11px] text-[var(--erp-muted)]">
              Village: <strong className="text-[var(--erp-text)]">{req.village || '—'}</strong>
              {' · '}Salesman: <strong className="text-[var(--erp-text)]">{req.salesmanName}</strong>
              {' · '}Submitted: {formatDateShort(req.submittedAt)}
            </div>
            {req.changedFields.length > 0 && (
              <div className="text-[11px] text-[var(--erp-text)]">
                Changed Fields: <strong>{req.changedFields.join(', ')}</strong>
              </div>
            )}
            {req.remarks && (
              <div className="text-[11px] text-[var(--erp-muted)]">Remarks: {req.remarks}</div>
            )}
          </div>
          <span className={`font-bold text-xs shrink-0 ${meta.tone}`}>{meta.labelEn}</span>
        </div>

        {/* Side-by-side Old Official Record vs Proposed Profile Update */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-[var(--erp-border)] p-3 bg-[var(--erp-surface-2)] space-y-1">
            <div className="font-bold text-[11px] uppercase text-[var(--erp-muted)]">
              Current Official Shop Record
            </div>
            <div>Shop: {prev.shopName || '—'}</div>
            <div>
              Owner: {prev.ownerName || '—'} · Mobile: {prev.phone || '—'}
              {prev.alternatePhone ? ` / ${prev.alternatePhone}` : ''}
            </div>
            <div>
              Address: {prev.address || '—'} · {prev.village || '—'} {prev.pincode ? `(${prev.pincode})` : ''}
            </div>
            <div>
              Category: {prev.category || 'RETAILER'} · Type: {prev.businessType || '—'} · GST:{' '}
              {prev.gstNumber || 'Unregistered'}
            </div>
            <div>
              Timing: {prev.openingTime || '—'} – {prev.closingTime || '—'} · GPS: {prev.lat ?? '—'},{' '}
              {prev.lng ?? '—'}
            </div>
          </div>
          <div className="rounded-xl border border-teal-200 dark:border-teal-900 p-3 bg-teal-50/40 dark:bg-teal-950/20 space-y-1">
            <div className="font-bold text-[11px] uppercase text-[#0D9488]">
              Proposed Profile Update (Pending Approval)
            </div>
            <div>Shop: {prop.shopName || prev.shopName || '—'}</div>
            <div>
              Owner: {prop.ownerName || prev.ownerName || '—'} · Mobile: {prop.phone || prev.phone || '—'}
              {prop.alternatePhone ? ` / ${prop.alternatePhone}` : ''}
            </div>
            <div>
              Address: {prop.address || prev.address || '—'} · {prop.village || prev.village || '—'}{' '}
              {prop.pincode ? `(${prop.pincode})` : ''}
            </div>
            <div>
              Category: {prop.category || prev.category || 'RETAILER'} · Type:{' '}
              {prop.businessType || prev.businessType || '—'} · GST:{' '}
              {prop.gstStatus || 'UNREGISTERED'} {prop.gstNumber ? `(${prop.gstNumber})` : ''}
            </div>
            <div className="tabular-nums">
              Timing: {prop.openingTime || prev.openingTime || '—'} –{' '}
              {prop.closingTime || prev.closingTime || '—'} · GPS: {prop.lat ?? prev.lat ?? '—'},{' '}
              {prop.lng ?? prev.lng ?? '—'}
              {prop.isManualGpsCorrection ? ' (MANUAL)' : ''}
            </div>
          </div>
        </div>

        {(prev.shopPhotoDataUrl || prop.shopPhotoDataUrl) && (
          <div className="flex flex-wrap items-center gap-3">
            {prev.shopPhotoDataUrl && (
              <div className="space-y-1">
                <img
                  src={prev.shopPhotoDataUrl}
                  alt="Old shop photo"
                  className="w-24 h-20 object-cover rounded-lg border border-[var(--erp-border)]"
                />
                <div className="text-[10px] text-[var(--erp-muted)] text-center">Previous Photo</div>
              </div>
            )}
            {prop.shopPhotoDataUrl && (
              <div className="space-y-1">
                <img
                  src={prop.shopPhotoDataUrl}
                  alt="Proposed shop photo"
                  className="w-24 h-20 object-cover rounded-lg border border-teal-400"
                />
                <div className="text-[10px] font-semibold text-[#0D9488] text-center">Proposed Photo</div>
              </div>
            )}
          </div>
        )}

        {req.reviewRemarks && (
          <div className="rounded-lg px-3 py-2 bg-[var(--erp-surface-2)] border border-[var(--erp-border)] text-[11px]">
            <strong>Review Note ({req.reviewedByName || 'Reviewer'}):</strong> {req.reviewRemarks}
          </div>
        )}

        {isActionable && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <input
              type="text"
              value={reviewRemarks[req.id] || ''}
              onChange={(e) =>
                setReviewRemarks((prev) => ({ ...prev, [req.id]: e.target.value }))
              }
              placeholder="Review remarks (mandatory for Reject / Correction)"
              className="flex-1 min-w-[200px] min-h-[38px] px-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
            />
            {req.status === 'PENDING_APPROVAL' && (
              <button
                type="button"
                disabled={busyId === req.id}
                onClick={() => handleReviewProfileUpdate(req.id, 'UNDER_REVIEW')}
                className="min-h-[38px] px-3 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/30 text-indigo-800 dark:text-indigo-200 font-bold cursor-pointer"
              >
                Under Review
              </button>
            )}
            <button
              type="button"
              disabled={busyId === req.id}
              onClick={() => handleReviewProfileUpdate(req.id, 'APPROVE')}
              className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Approve &amp; Update Shop</span>
            </button>
            <button
              type="button"
              disabled={busyId === req.id}
              onClick={() => handleReviewProfileUpdate(req.id, 'CORRECTION_REQUIRED')}
              className="min-h-[38px] px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
            >
              Request Correction
            </button>
            <button
              type="button"
              disabled={busyId === req.id}
              onClick={() => handleReviewProfileUpdate(req.id, 'REJECT')}
              className="min-h-[38px] px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Reject</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Sub-Tabs Bar */}
      <div className="mi-card p-3 flex flex-wrap items-center gap-2">
        {(
          [
            {
              id: 'KYC_AND_PROFILE',
              label: `KYC Requests & Profile Approvals (${sectionCounts.totalOpen})`,
              icon: ShieldCheck,
            },
            {
              id: 'ISSUES_EXPIRY',
              label: `Product Issues & Expiry (${shopProductIssues.length + shopExpiryReports.length})`,
              icon: AlertOctagon,
            },
            {
              id: 'DAY_CLOSING',
              label: `Salesman Day Closing & Handover (${salesmanFieldDayClosings.length})`,
              icon: ClipboardCheck,
            },
            ...(isAdmin
              ? [
                  {
                    id: 'FIELD_CONTROLS' as const,
                    label: 'Field App Controls (All Shops & Expiry)',
                    icon: Settings,
                  },
                ]
              : []),
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setSubTab(t.id);
                setFeedback(null);
              }}
              className={`min-h-[38px] px-3 rounded-xl font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                active
                  ? 'bg-[#0B1F3A] text-white'
                  : 'bg-[var(--erp-surface-2)] text-[var(--erp-muted)] border border-[var(--erp-border)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-2.5 font-semibold border ${
            feedback.ok
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 1: SEND KYC REQUEST + 5 DEDICATED KYC & PROFILE APPROVAL QUEUES  */}
      {/* ==================================================================== */}
      {subTab === 'KYC_AND_PROFILE' && (
        <div className="space-y-4">
          {/* Send KYC / Re-KYC / Document Update Request Form (Admin & Biller) */}
          <form onSubmit={handleCreateKycRequest} className="mi-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-sm text-[var(--erp-text)] flex items-center gap-1.5">
                  <Send className="w-4 h-4 text-[#1D4ED8]" />
                  <span>Send Shop KYC Request to Salesman</span>
                </h3>
                <p className="text-[11px] text-[var(--erp-muted)] mt-0.5">
                  The Salesman&apos;s Shop Details &quot;KYC &amp; Docs&quot; tab stays hidden by default and automatically unlocks ONLY for the selected shop &amp; assigned salesman once you send a request.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-[var(--erp-muted)] mb-1">
                  Select Shop *
                </label>
                <select
                  value={kycShopId}
                  onChange={(e) => setKycShopId(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
                  required
                >
                  <option value="">-- Select Shop --</option>
                  {retailers.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.shopName} ({r.village || r.ownerName})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--erp-muted)] mb-1">
                  Request Type *
                </label>
                <select
                  value={kycRequestType}
                  onChange={(e) => setKycRequestType(e.target.value as ShopKycRequestType)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
                >
                  <option value="NEW_KYC">New KYC</option>
                  <option value="RE_KYC">Re-KYC / Re-verification</option>
                  <option value="DOCUMENT_UPDATE">Document Update</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--erp-muted)] mb-1">
                  Assign Salesman *
                </label>
                <select
                  value={kycAssignedSalesmanId}
                  onChange={(e) => setKycAssignedSalesmanId(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
                  required
                >
                  <option value="">-- Select Salesman --</option>
                  {salesmen.map((sm) => (
                    <option key={sm.id} value={sm.id}>
                      {sm.name} (@{sm.username})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--erp-muted)] mb-1">
                  Due Date (Optional)
                </label>
                <input
                  type="date"
                  value={kycDueDate}
                  onChange={(e) => setKycDueDate(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--erp-muted)] mb-1">
                KYC Reason / Instructions *
              </label>
              <input
                type="text"
                value={kycReason}
                onChange={(e) => setKycReason(e.target.value)}
                placeholder="e.g. Collect clear Aadhaar & GST certificate and verify GPS location on next beat visit"
                className="w-full min-h-[40px] px-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
                required
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <span className="block text-[11px] font-semibold text-[var(--erp-muted)]">
                  Required Documents to Collect
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {DOC_OPTIONS.map((doc) => {
                    const active = kycRequiredDocs.includes(doc.key);
                    return (
                      <button
                        key={doc.key}
                        type="button"
                        onClick={() => toggleDoc(doc.key)}
                        className={`px-2.5 py-1.5 rounded-lg border font-semibold cursor-pointer transition ${
                          active
                            ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                            : 'bg-[var(--erp-surface-2)] text-[var(--erp-muted)] border-[var(--erp-border)]'
                        }`}
                      >
                        {doc.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-[11px] font-semibold text-[var(--erp-muted)]">
                  Required Shop Info Fields to Verify / Update
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {FIELD_OPTIONS.map((fld) => {
                    const active = kycRequiredFields.includes(fld.key);
                    return (
                      <button
                        key={fld.key}
                        type="button"
                        onClick={() => toggleField(fld.key)}
                        className={`px-2.5 py-1.5 rounded-lg border font-semibold cursor-pointer transition ${
                          active
                            ? 'bg-[#0D9488] text-white border-[#0D9488]'
                            : 'bg-[var(--erp-surface-2)] text-[var(--erp-muted)] border-[var(--erp-border)]'
                        }`}
                      >
                        {fld.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busyId === 'create-kyc'}
                className="min-h-[42px] px-5 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{busyId === 'create-kyc' ? 'Sending...' : 'Send KYC Request to Salesman'}</span>
              </button>
            </div>
          </form>

          {/* Exact 5 Sections Switcher + Search & Filter Bar */}
          <div className="mi-card p-4 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  {
                    key: 'PENDING_KYC_REQUESTS',
                    label: `Pending KYC Requests (${sectionCounts.pendingKyc})`,
                  },
                  {
                    key: 'SUBMITTED_KYC',
                    label: `Submitted KYC (${sectionCounts.submittedKyc})`,
                  },
                  {
                    key: 'PENDING_PROFILE_UPDATES',
                    label: `Pending Profile Update Approvals (${sectionCounts.pendingProfile})`,
                  },
                  {
                    key: 'REJECTED_CORRECTION',
                    label: `Rejected / Correction Required (${sectionCounts.rejectedOrCorrection})`,
                  },
                  {
                    key: 'APPROVED_HISTORY',
                    label: `Approved Requests History (${sectionCounts.approvedHistory})`,
                  },
                ] as Array<{ key: ApprovalSectionKey; label: string }>
              ).map((sec) => (
                <button
                  key={sec.key}
                  type="button"
                  onClick={() => {
                    setApprovalSection(sec.key);
                    setFilterStatus('');
                  }}
                  className={`min-h-[38px] px-3 rounded-xl font-bold border transition cursor-pointer ${
                    approvalSection === sec.key
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-[var(--erp-surface-2)] text-[var(--erp-muted)] border-[var(--erp-border)] hover:text-[var(--erp-text)]'
                  }`}
                >
                  {sec.label}
                </button>
              ))}
            </div>

            {/* Search & Multi-Filters (Shop, Salesman, Village, Date, Status) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--erp-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={filterSearch}
                  onChange={(e) => setFilterSearch(e.target.value)}
                  placeholder="Search shop, request #..."
                  className="w-full min-h-[38px] pl-8 pr-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
                />
              </div>
              <select
                value={filterSalesmanId}
                onChange={(e) => setFilterSalesmanId(e.target.value)}
                className="min-h-[38px] px-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
              >
                <option value="">All Salesmen</option>
                {salesmen.map((sm) => (
                  <option key={sm.id} value={sm.id}>
                    {sm.name}
                  </option>
                ))}
              </select>
              <select
                value={filterVillage}
                onChange={(e) => setFilterVillage(e.target.value)}
                className="min-h-[38px] px-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
              >
                <option value="">All Villages</option>
                {uniqueVillages.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
                className="min-h-[38px] px-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
              />
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="min-h-[38px] px-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
              >
                <option value="">All Statuses</option>
                <option value="KYC_REQUESTED">KYC Requested</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="SUBMITTED_BY_SALESMAN">Submitted by Salesman</option>
                <option value="UNDER_BILLER_VERIFICATION">Under Biller Verification</option>
                <option value="UNDER_ADMIN_VERIFICATION">Under Admin Verification</option>
                <option value="PENDING_APPROVAL">Profile Pending Approval</option>
                <option value="UNDER_REVIEW">Profile Under Review</option>
                <option value="REJECTED_CORRECTION_REQUIRED">KYC Correction Required</option>
                <option value="CORRECTION_REQUIRED">Profile Correction Required</option>
                <option value="REJECTED">Profile Rejected</option>
                <option value="APPROVED">Approved</option>
              </select>
            </div>
          </div>

          {/* Section Results List */}
          <div className="space-y-3">
            {visibleKycRequests.map((req) => renderKycRequestCard(req))}
            {visibleProfileRequests.map((req) => renderProfileUpdateCard(req))}

            {visibleKycRequests.length === 0 && visibleProfileRequests.length === 0 && (
              <div className="mi-card p-8 text-center text-[var(--erp-muted)] space-y-1">
                <UserCheck className="w-7 h-7 mx-auto opacity-50" />
                <p className="font-semibold text-[var(--erp-text)]">No records in this section</p>
                <p className="text-[11px]">
                  Try clearing search/filters or switch to another section above.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: PRODUCT ISSUES & EXPIRY REPORTS REVIEW                        */}
      {/* ==================================================================== */}
      {subTab === 'ISSUES_EXPIRY' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Product Issues */}
          <div className="mi-card p-4 space-y-3">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <AlertOctagon className="w-4 h-4 text-amber-600" />
              <span>Shop Product Issue Reports ({shopProductIssues.length})</span>
            </h3>
            {shopProductIssues.length === 0 ? (
              <p className="text-[var(--erp-muted)] py-4 text-center">No product issues submitted.</p>
            ) : (
              shopProductIssues.map((iss) => (
                <div
                  key={iss.id}
                  className="rounded-xl border border-[var(--erp-border)] p-3 space-y-2 bg-[var(--erp-surface-2)]"
                >
                  <div className="flex justify-between gap-2 font-bold">
                    <span>
                      {iss.retailerName} · {iss.productName} ({iss.quantityAffected} {iss.unit || 'Pcs'})
                    </span>
                    <span className="text-[#1D4ED8]">{iss.status.replace(/_/g, ' ')}</span>
                  </div>
                  <div className="text-[var(--erp-muted)]">
                    {iss.issueType.replace(/_/g, ' ')} · By {iss.salesmanName} · {formatDateShort(iss.createdAt)}
                  </div>
                  <div>{iss.description}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(['UNDER_REVIEW', 'ACTION_TAKEN', 'CLOSED'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={busyId === iss.id}
                        onClick={async () => {
                          setBusyId(iss.id);
                          const res = await reviewShopProductIssue(iss.id, {
                            status: st,
                            reviewNote: reviewRemarks[iss.id] || `Marked ${st}`,
                          });
                          setBusyId(null);
                          setFeedback({
                            ok: res.success,
                            msg: res.success ? `Issue marked ${st}.` : res.error || 'Failed.',
                          });
                        }}
                        className="px-2.5 py-1 rounded-lg border border-[var(--erp-border)] bg-white dark:bg-slate-900 font-semibold hover:bg-slate-100"
                      >
                        {st.replace(/_/g, ' ')}
                      </button>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Expiry Reports */}
          <div className="mi-card p-4 space-y-3">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-rose-600" />
              <span>Shop Expiry / Near-Expiry Reports ({shopExpiryReports.length})</span>
            </h3>
            {shopExpiryReports.length === 0 ? (
              <p className="text-[var(--erp-muted)] py-4 text-center">No expiry reports submitted.</p>
            ) : (
              shopExpiryReports.map((rep) => (
                <div
                  key={rep.id}
                  className="rounded-xl border border-[var(--erp-border)] p-3 space-y-2 bg-[var(--erp-surface-2)]"
                >
                  <div className="flex justify-between gap-2 font-bold">
                    <span>
                      {rep.retailerName} · {rep.items.length} item(s)
                    </span>
                    <span className="text-[#1D4ED8]">{rep.status.replace(/_/g, ' ')}</span>
                  </div>
                  <div className="space-y-1">
                    {rep.items.map((it) => (
                      <div key={it.id} className="flex justify-between text-[11px]">
                        <span>
                          {it.productName} {it.batchNumber ? `(${it.batchNumber})` : ''} × {it.quantity}
                        </span>
                        <span className="font-bold">
                          Exp {it.expiryDate} ({it.expiryStatus})
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(['UNDER_REVIEW', 'ACTION_TAKEN', 'CLOSED'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={busyId === rep.id}
                        onClick={async () => {
                          setBusyId(rep.id);
                          const res = await reviewShopExpiryReport(rep.id, {
                            status: st,
                            reviewNote: `Marked ${st} by ${currentUser.name}`,
                          });
                          setBusyId(null);
                          setFeedback({
                            ok: res.success,
                            msg: res.success ? `Expiry report marked ${st}.` : res.error || 'Failed.',
                          });
                        }}
                        className="px-2.5 py-1 rounded-lg border border-[var(--erp-border)] bg-white dark:bg-slate-900 font-semibold hover:bg-slate-100"
                      >
                        {st.replace(/_/g, ' ')}
                      </button>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 3: SALESMAN FIELD DAY CLOSING & CASH HANDOVER VERIFICATION       */}
      {/* ==================================================================== */}
      {subTab === 'DAY_CLOSING' && (
        <div className="space-y-3">
          {salesmanFieldDayClosings.length === 0 ? (
            <div className="mi-card p-6 text-center text-[var(--erp-muted)]">
              No Salesman Day Closings submitted yet.
            </div>
          ) : (
            [...salesmanFieldDayClosings]
              .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
              .map((cl) => (
                <div key={cl.id} className="mi-card p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-[var(--erp-text)]">
                        {cl.closingNumber} · {cl.salesmanName} · {formatDateShort(cl.date)}
                      </div>
                      <div className="text-[11px] text-[var(--erp-muted)]">
                        Visited {cl.visitedShopsCount}/{cl.assignedShopsCount} · Orders:{' '}
                        {cl.totalOrdersCount} · Collected: {formatInr(cl.totalCollected)} · Cash Handover:{' '}
                        {formatInr(cl.cashSubmittedToBiller)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[#1D4ED8] dark:text-blue-400">
                        {cl.status.replace(/_/g, ' ')}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          exportSalesmanDailyReportPdf(
                            buildDatasetForSalesmanDate(cl.salesmanId, cl.date)
                          )
                        }
                        className="min-h-[34px] px-2.5 rounded-lg border border-[var(--erp-border)] font-bold inline-flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          exportSalesmanDailyReportExcel(
                            buildDatasetForSalesmanDate(cl.salesmanId, cl.date)
                          )
                        }
                        className="min-h-[34px] px-2.5 rounded-lg border border-[var(--erp-border)] font-bold inline-flex items-center gap-1"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-[#0D9488]" />
                        <span>13-Sheet Excel</span>
                      </button>
                    </div>
                  </div>

                  {cl.status !== 'VERIFIED' && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="number"
                        step="0.01"
                        value={
                          actualCashMap[cl.id] ?? String(cl.cashSubmittedToBiller)
                        }
                        onChange={(e) =>
                          setActualCashMap((prev) => ({ ...prev, [cl.id]: e.target.value }))
                        }
                        placeholder="Verified Cash (₹)"
                        className="w-40 min-h-[38px] px-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] tabular-nums font-bold"
                      />
                      <input
                        type="text"
                        value={reviewRemarks[cl.id] || ''}
                        onChange={(e) =>
                          setReviewRemarks((prev) => ({ ...prev, [cl.id]: e.target.value }))
                        }
                        placeholder="Biller verification remarks"
                        className="flex-1 min-w-[180px] min-h-[38px] px-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
                      />
                      <button
                        type="button"
                        disabled={busyId === cl.id}
                        onClick={() =>
                          handleVerifyClosing(
                            cl.id,
                            'VERIFIED',
                            cl.cashSubmittedToBiller
                          )
                        }
                        className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 text-white font-bold"
                      >
                        Verify Closing &amp; Cash
                      </button>
                      <button
                        type="button"
                        disabled={busyId === cl.id}
                        onClick={() =>
                          handleVerifyClosing(
                            cl.id,
                            'CORRECTION_REQUIRED',
                            cl.cashSubmittedToBiller
                          )
                        }
                        className="min-h-[38px] px-3 rounded-xl bg-amber-600 text-white font-bold"
                      >
                        Request Correction
                      </button>
                    </div>
                  )}
                </div>
              ))
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 4: ADMIN FIELD APP CONTROLS (All Shops & Expiry Threshold)       */}
      {/* ==================================================================== */}
      {subTab === 'FIELD_CONTROLS' && isAdmin && (
        <div className="mi-card p-4 space-y-4">
          <div className="font-bold text-sm text-[var(--erp-text)]">
            Global &amp; Per-Salesman Field App Controls
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--erp-border)] p-3 bg-[var(--erp-surface-2)] cursor-pointer">
              <div>
                <div className="font-bold">Global &quot;All Shops&quot; Outside-Beat Access</div>
                <div className="text-[11px] text-[var(--erp-muted)]">
                  Allow salesmen to search and visit shops outside their assigned beat
                </div>
              </div>
              <input
                type="checkbox"
                checked={globalAllShops}
                onChange={(e) => setGlobalAllShops(e.target.checked)}
                className="w-5 h-5 accent-[#1D4ED8]"
              />
            </label>

            <div className="rounded-xl border border-[var(--erp-border)] p-3 bg-[var(--erp-surface-2)] flex items-center justify-between gap-3">
              <div>
                <div className="font-bold">Near-Expiry Warning Threshold (Days)</div>
                <div className="text-[11px] text-[var(--erp-muted)]">
                  Auto-flags stock as EXPIRING_SOON within these many days
                </div>
              </div>
              <input
                type="number"
                min="1"
                max="365"
                value={expiryDaysInput}
                onChange={(e) => setExpiryDaysInput(e.target.value)}
                className="w-20 min-h-[38px] px-2 rounded-lg border border-[var(--erp-border)] bg-white dark:bg-slate-900 text-center font-bold tabular-nums"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={busyId === 'global-controls'}
            onClick={async () => {
              setBusyId('global-controls');
              const res = await updateSalesmanFieldControls({
                salesmanCanViewAllShops: globalAllShops,
                expirySoonThresholdDays: Math.max(1, Number(expiryDaysInput) || 30),
              });
              setBusyId(null);
              setFeedback({
                ok: res.success,
                msg: res.success ? 'Global Field App controls saved.' : res.error || 'Failed to save.',
              });
            }}
            className="min-h-[40px] px-5 rounded-xl bg-[#1D4ED8] text-white font-bold inline-flex items-center gap-2"
          >
            {busyId === 'global-controls' && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
            <span>Save Global Field Settings</span>
          </button>

          {/* Per-Salesman All-Shops Access Overrides */}
          <div className="space-y-2 pt-2 border-t border-[var(--erp-border)]">
            <div className="font-bold text-xs text-[var(--erp-text)]">
              Per-Salesman &quot;All Shops&quot; Access Toggle
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {salesmen.map((sm) => {
                const enabled = sm.allowAllShopsAccess !== false;
                return (
                  <div
                    key={sm.id}
                    className="rounded-xl border border-[var(--erp-border)] p-3 flex items-center justify-between gap-2 bg-[var(--erp-surface-2)]"
                  >
                    <div>
                      <div className="font-bold">{sm.name}</div>
                      <div className="text-[11px] text-[var(--erp-muted)]">@{sm.username}</div>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === sm.id}
                      onClick={async () => {
                        setBusyId(sm.id);
                        const res = await updateSalesmanFieldControls({
                          salesmanId: sm.id,
                          allowAllShopsAccess: !enabled,
                        });
                        setBusyId(null);
                        setFeedback({
                          ok: res.success,
                          msg: res.success
                            ? `Updated All Shops access for ${sm.name} (${!enabled ? 'Enabled' : 'Disabled'}).`
                            : res.error || 'Failed.',
                        });
                      }}
                      className={`min-h-[34px] px-3 rounded-lg font-bold ${
                        enabled
                          ? 'bg-emerald-600 text-white'
                          : 'bg-rose-600 text-white'
                      }`}
                    >
                      {enabled ? 'All Shops: ON' : 'All Shops: OFF'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

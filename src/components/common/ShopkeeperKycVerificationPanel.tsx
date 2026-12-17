import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  History,
  Image as ImageIcon,
  Mail,
  MapPin,
  MessageSquarePlus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  UserCheck,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { KycDocType, KycDocumentSummary, Retailer } from '../../types';
import { isAdminRole } from '../../types';
import { erpApiFetch } from '../../utils/erpApi';
import { AdminBillerFieldVerificationPanel } from './AdminBillerFieldVerificationPanel';

type KycTab =
  | 'NEW_REGISTRATION'
  | 'PENDING_KYC'
  | 'UNDER_VERIFICATION'
  | 'APPROVED'
  | 'REJECTED'
  | 'INCOMPLETE_DOCUMENTS';

const KYC_DOC_LABELS: Record<KycDocType, string> = {
  SHOP_PHOTO: 'Shop Front Photo',
  SHOP_INTERIOR_PHOTO: 'Shop Interior Photo',
  OWNER_PHOTO: 'Owner Photo',
  GST_CERTIFICATE: 'GST Certificate',
  SHOP_REGISTRATION_DOC: 'Shop Registration Document',
  ADDRESS_PROOF: 'Address Proof',
  AADHAAR_FRONT: 'Aadhaar Front (Identity Proof)',
  AADHAAR_BACK: 'Aadhaar Back (Identity Proof)',
  PAN_CARD: 'PAN Card (Identity Proof)',
  IDENTITY_PROOF: 'Other Identity Proof',
  ADDITIONAL_DOC: 'Additional Document',
};

const ALL_DOC_TYPES: KycDocType[] = [
  'SHOP_PHOTO',
  'SHOP_INTERIOR_PHOTO',
  'OWNER_PHOTO',
  'GST_CERTIFICATE',
  'SHOP_REGISTRATION_DOC',
  'ADDRESS_PROOF',
  'AADHAAR_FRONT',
  'AADHAAR_BACK',
  'PAN_CARD',
  'IDENTITY_PROOF',
  'ADDITIONAL_DOC',
];

const CORRECTION_FIELD_OPTIONS: string[] = [
  'Shop Name',
  'Owner Name',
  'Mobile Number',
  'Alternate Mobile',
  'Email Address',
  'Full Shop Address',
  'Village / PIN Code / District',
  'GST Number',
  'PAN / Aadhaar Details',
  'Shop Type / Category',
];

interface FullShopApprovalPayload {
  basicDetails: {
    id: string;
    retailerCode: string;
    shopName: string;
    ownerName: string;
    phone: string;
    alternatePhone: string;
    whatsappNumber: string;
    email: string;
    address: string;
    billingAddress: string;
    deliveryAddress: string;
    village: string;
    villageId: string;
    pincode: string;
    district: string;
    state: string;
    gstNumber: string;
    gstRegistrationType: string;
    panCard: string;
    aadharCard: string;
    shopType: string;
    category: string;
    assignedBeatId: string;
    assignedBeatName: string;
    assignedSalesmanId: string;
    assignedSalesmanName: string;
    registrationDateTime: string | null;
    registrationSource: string;
    status: string;
    kycStatus: string;
    applicationStatus: string;
    creditLimit: number;
    requestedCreditLimit: number;
    loginId: string;
    accountActive: boolean;
    reviewNote: string;
    kycRejectionReason: string;
    missingDocumentsRequested: string[];
  };
  documentChecklist: Array<{
    docType: KycDocType;
    label: string;
    category: 'PHOTO' | 'DOCUMENT';
    required: boolean;
    present: boolean;
    encryptedDoc: KycDocumentSummary | null;
    legacyUrl: string | null;
    requestedForCorrection: boolean;
  }>;
  internalRemarks: Array<{
    id: string;
    remark: string;
    actor_id: string;
    actor_name: string;
    created_at: string;
  }>;
  approvalHistory: Array<{
    id: string;
    action: string;
    previousStatus: string;
    newStatus: string;
    remarks: string;
    missingDocs: string[];
    missingFields: string[];
    actorName: string;
    actorRole: string;
    timestamp: string;
  }>;
  canDownloadDocs: boolean;
}

function resolveKycTabForRetailer(r: Retailer): KycTab {
  if (r.kycStatus) return r.kycStatus;
  if (r.status === 'APPROVED') return 'APPROVED';
  if (r.status === 'BLOCKED' || r.applicationStatus === 'REJECTED') return 'REJECTED';
  if (r.applicationStatus === 'MORE_INFO_REQUIRED') return 'INCOMPLETE_DOCUMENTS';
  if (r.applicationStatus === 'UNDER_REVIEW') return 'UNDER_VERIFICATION';
  if (r.kycDocuments && r.kycDocuments.length > 0) return 'PENDING_KYC';
  return 'NEW_REGISTRATION';
}

function getKycBadgeStyle(status: string): string {
  switch (status) {
    case 'APPROVED':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800';
    case 'UNDER_VERIFICATION':
    case 'UNDER_REVIEW':
      return 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/30 dark:text-sky-300 dark:border-sky-800';
    case 'INCOMPLETE_DOCUMENTS':
    case 'MORE_INFO_REQUIRED':
      return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800';
    case 'REJECTED':
    case 'BLOCKED':
      return 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-800';
    default:
      return 'bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-950/30 dark:text-teal-300 dark:border-teal-800';
  }
}

export const ShopkeeperKycVerificationPanel: React.FC = () => {
  const {
    currentUser,
    retailers,
    villages,
    beats,
    users,
    verifyShopkeeperKyc,
    resendWelcomeEmail,
    fetchProtectedKycBlobUrl,
    refreshBootstrap,
  } = useApp();

  const isAdmin = isAdminRole(currentUser.role);
  const [panelMode, setPanelMode] = useState<'REGISTRATION_KYC' | 'SALESMAN_FIELD_QUEUE'>('REGISTRATION_KYC');
  const [preselectedKycShopId, setPreselectedKycShopId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<KycTab>('NEW_REGISTRATION');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRetailerId, setSelectedRetailerId] = useState<string>('');

  // Full application review state fetched from backend
  const [fullData, setFullData] = useState<FullShopApprovalPayload | null>(null);
  const [loadingFull, setLoadingFull] = useState(false);

  // Auto-loaded decrypted image thumbnail cache (per retailer)
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});
  const thumbUrlsRef = useRef<Record<string, string>>({});

  // Configuration inputs
  const [villageIdInput, setVillageIdInput] = useState('');
  const [creditLimitInput, setCreditLimitInput] = useState('50000');
  const [beatIdInput, setBeatIdInput] = useState('');
  const [salesmanIdInput, setSalesmanIdInput] = useState('');
  const [loginIdInput, setLoginIdInput] = useState('');
  const [remarksInput, setRemarksInput] = useState('');
  const [internalRemarkText, setInternalRemarkText] = useState('');

  // Action Modals
  const [showApproveConfirm, setShowApproveConfirm] = useState(false);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectReasonInput, setRejectReasonInput] = useState('');
  const [showCorrectionModal, setShowCorrectionModal] = useState(false);
  const [missingDocsSelected, setMissingDocsSelected] = useState<KycDocType[]>([]);
  const [missingFieldsSelected, setMissingFieldsSelected] = useState<string[]>([]);
  const [correctionRemarksInput, setCorrectionRemarksInput] = useState('');

  const [actionBusy, setActionBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Authenticated Lightbox Preview with Zoom (Admin-only Download)
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    fileName: string;
    uploadedAt?: string;
    status?: string;
    docId?: string;
    blobUrl: string;
    mimeType: string;
    isBlob: boolean;
  } | null>(null);
  const [zoomScale, setZoomScale] = useState(1);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);

  const tabCounts = useMemo(() => {
    const counts: Record<KycTab, number> = {
      NEW_REGISTRATION: 0,
      PENDING_KYC: 0,
      UNDER_VERIFICATION: 0,
      APPROVED: 0,
      REJECTED: 0,
      INCOMPLETE_DOCUMENTS: 0,
    };
    retailers.forEach((r) => {
      counts[resolveKycTabForRetailer(r)] += 1;
    });
    return counts;
  }, [retailers]);

  const filteredRetailers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return retailers.filter((r) => {
      if (resolveKycTabForRetailer(r) !== activeTab) return false;
      if (!q) return true;
      return (
        r.shopName.toLowerCase().includes(q) ||
        r.ownerName.toLowerCase().includes(q) ||
        r.phone.includes(q) ||
        (r.village || '').toLowerCase().includes(q) ||
        (r.email || '').toLowerCase().includes(q) ||
        (r.retailerCode || '').toLowerCase().includes(q) ||
        (r.gstNumber || '').toLowerCase().includes(q)
      );
    });
  }, [retailers, activeTab, searchQuery]);

  const selectedRetailer = useMemo(() => {
    return (
      filteredRetailers.find((r) => r.id === selectedRetailerId) ||
      retailers.find((r) => r.id === selectedRetailerId) ||
      filteredRetailers[0] ||
      null
    );
  }, [filteredRetailers, retailers, selectedRetailerId]);

  const revokeAllThumbs = useCallback(() => {
    Object.values(thumbUrlsRef.current).forEach((u) => {
      if (u.startsWith('blob:')) URL.revokeObjectURL(u);
    });
    thumbUrlsRef.current = {};
    setThumbUrls({});
  }, []);

  const loadFullDetails = useCallback(
    async (retId: string) => {
      setLoadingFull(true);
      revokeAllThumbs();
      try {
        const res = await erpApiFetch<FullShopApprovalPayload>(
          `/api/admin/shop-approvals/${encodeURIComponent(retId)}/full`
        );
        setFullData(res);
        const bd = res.basicDetails;
        setVillageIdInput(bd.villageId || '');
        setCreditLimitInput(String(bd.requestedCreditLimit || bd.creditLimit || 50000));
        setBeatIdInput(bd.assignedBeatId || '');
        setSalesmanIdInput(bd.assignedSalesmanId || '');
        setLoginIdInput(bd.loginId || `ret_${bd.phone.replace(/\D/g, '').slice(-6)}`);
        setMissingDocsSelected((bd.missingDocumentsRequested as KycDocType[]) || []);

        // Auto-fetch real decrypted thumbnails for uploaded image documents
        const imageDocs = res.documentChecklist
          .map((slot) => slot.encryptedDoc)
          .filter((d): d is KycDocumentSummary => Boolean(d && d.mimeType && d.mimeType.startsWith('image/')));

        const loadedMap: Record<string, string> = {};
        await Promise.all(
          imageDocs.map(async (doc) => {
            const blob = await fetchProtectedKycBlobUrl(doc.id, false);
            if (blob?.url) {
              loadedMap[doc.id] = blob.url;
            }
          })
        );
        thumbUrlsRef.current = loadedMap;
        setThumbUrls(loadedMap);
      } catch (err) {
        setFeedback({ ok: false, msg: err instanceof Error ? err.message : 'Failed to load full application details.' });
      } finally {
        setLoadingFull(false);
      }
    },
    [fetchProtectedKycBlobUrl, revokeAllThumbs]
  );

  useEffect(() => {
    if (!selectedRetailer?.id) {
      setFullData(null);
      return;
    }
    setRemarksInput('');
    setInternalRemarkText('');
    void loadFullDetails(selectedRetailer.id);
  }, [selectedRetailer?.id, loadFullDetails]);

  useEffect(() => {
    return () => {
      revokeAllThumbs();
      if (previewDoc?.isBlob && previewDoc.blobUrl) {
        URL.revokeObjectURL(previewDoc.blobUrl);
      }
    };
  }, [revokeAllThumbs, previewDoc]);

  const handleOpenPreview = async (
    label: string,
    doc: KycDocumentSummary | null,
    legacyUrl: string | null
  ) => {
    setZoomScale(1);
    if (doc) {
      setLoadingPreviewId(doc.id);
      const res = await fetchProtectedKycBlobUrl(doc.id, false);
      setLoadingPreviewId(null);
      if (!res) {
        setFeedback({ ok: false, msg: 'Unable to decrypt/load KYC document. Please check permissions.' });
        return;
      }
      if (previewDoc?.isBlob && previewDoc.blobUrl) URL.revokeObjectURL(previewDoc.blobUrl);
      setPreviewDoc({
        title: label,
        fileName: doc.originalName,
        uploadedAt: doc.uploadedAt,
        status: doc.status,
        docId: doc.id,
        blobUrl: res.url,
        mimeType: res.mimeType,
        isBlob: true,
      });
      return;
    }
    if (legacyUrl) {
      if (previewDoc?.isBlob && previewDoc.blobUrl) URL.revokeObjectURL(previewDoc.blobUrl);
      setPreviewDoc({
        title: label,
        fileName: `${label} (Legacy Upload)`,
        status: 'UPLOADED',
        blobUrl: legacyUrl,
        mimeType: legacyUrl.toLowerCase().includes('.pdf') || legacyUrl.startsWith('data:application/pdf')
          ? 'application/pdf'
          : 'image/jpeg',
        isBlob: false,
      });
    }
  };

  const handleDownloadDoc = async (docId: string, fileName: string) => {
    if (!isAdmin || !fullData?.canDownloadDocs) {
      setFeedback({ ok: false, msg: 'KYC document downloads are restricted to Admin only.' });
      return;
    }
    const res = await fetchProtectedKycBlobUrl(docId, true);
    if (!res) {
      setFeedback({ ok: false, msg: 'Document download failed (Admin permission required).' });
      return;
    }
    const a = document.createElement('a');
    a.href = res.url;
    a.download = fileName || 'kyc-document.bin';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(res.url), 1500);
  };

  const submitAdminAction = async (
    action:
      | 'APPROVE'
      | 'REJECT'
      | 'REQUEST_CORRECTION'
      | 'HOLD_FOR_VERIFICATION'
      | 'ASSIGN_BEAT_SALESMAN'
      | 'ADD_INTERNAL_REMARK',
    extraPayload?: Record<string, unknown>
  ) => {
    if (!selectedRetailer) return;
    setActionBusy(true);
    setFeedback(null);
    try {
      if (isAdmin) {
        const res = await erpApiFetch<{ success?: boolean; error?: string; welcomeEmailLog?: { status: string; toEmail: string } }>(
          `/api/admin/shop-approvals/${encodeURIComponent(selectedRetailer.id)}/action`,
          {
            method: 'POST',
            body: JSON.stringify({
              action,
              remarks: remarksInput.trim() || undefined,
              villageId: villageIdInput || undefined,
              assignedBeatId: beatIdInput,
              assignedSalesmanId: salesmanIdInput,
              approvedCreditLimit: Number(creditLimitInput || 50000),
              loginId: loginIdInput.trim() || undefined,
              ...extraPayload,
            }),
          }
        );
        if (!res?.success) {
          setFeedback({ ok: false, msg: res?.error || 'Shop approval action failed.' });
          return false;
        }
        const emailMsg =
          action === 'APPROVE' && res.welcomeEmailLog
            ? ` · Welcome Email: ${res.welcomeEmailLog.status} (${res.welcomeEmailLog.toEmail})`
            : '';
        setFeedback({
          ok: true,
          msg: `${action.replace(/_/g, ' ')} saved successfully${emailMsg}`,
        });
        await refreshBootstrap();
        await loadFullDetails(selectedRetailer.id);
        return true;
      } else {
        // Biller workflow uses standard verifyShopkeeperKyc for non-admin actions
        const mapped =
          action === 'HOLD_FOR_VERIFICATION'
            ? 'UNDER_VERIFICATION'
            : action === 'REQUEST_CORRECTION'
            ? 'REQUEST_MISSING_DOCS'
            : action === 'REJECT'
            ? 'REJECT'
            : 'APPROVE';
        const res = await verifyShopkeeperKyc(selectedRetailer.id, {
          decision: mapped,
          remarks: String(extraPayload?.remarks || remarksInput || '').trim() || undefined,
          missingDocs: (extraPayload?.missingDocs as KycDocType[]) || undefined,
          villageId: villageIdInput || undefined,
          loginId: loginIdInput.trim() || undefined,
          assignedBeatId: beatIdInput || undefined,
          assignedSalesmanId: salesmanIdInput || undefined,
        });
        if (!res.success) {
          setFeedback({ ok: false, msg: res.error || 'KYC action failed.' });
          return false;
        }
        setFeedback({ ok: true, msg: `KYC ${mapped.replace(/_/g, ' ')} saved.` });
        await loadFullDetails(selectedRetailer.id);
        return true;
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmApprove = async () => {
    const ok = await submitAdminAction('APPROVE');
    if (ok) {
      setShowApproveConfirm(false);
      setRemarksInput('');
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectReasonInput.trim()) {
      setFeedback({ ok: false, msg: 'Rejection reason is mandatory.' });
      return;
    }
    const ok = await submitAdminAction('REJECT', { remarks: rejectReasonInput.trim() });
    if (ok) {
      setShowRejectModal(false);
      setRejectReasonInput('');
    }
  };

  const handleConfirmCorrection = async () => {
    if (missingDocsSelected.length === 0 && missingFieldsSelected.length === 0 && !correctionRemarksInput.trim()) {
      setFeedback({ ok: false, msg: 'Select at least one field/document or enter correction remarks.' });
      return;
    }
    const ok = await submitAdminAction('REQUEST_CORRECTION', {
      missingDocs: missingDocsSelected,
      missingFields: missingFieldsSelected,
      remarks: correctionRemarksInput.trim(),
    });
    if (ok) {
      setShowCorrectionModal(false);
      setCorrectionRemarksInput('');
      setMissingFieldsSelected([]);
    }
  };

  const handleAddInternalRemark = async () => {
    if (!internalRemarkText.trim()) return;
    const ok = await submitAdminAction('ADD_INTERNAL_REMARK', { remarks: internalRemarkText.trim() });
    if (ok) setInternalRemarkText('');
  };

  const handleResendWelcome = async () => {
    if (!selectedRetailer) return;
    setActionBusy(true);
    const res = await resendWelcomeEmail(selectedRetailer.id);
    setActionBusy(false);
    if (!res.success) {
      setFeedback({ ok: false, msg: res.error || 'Failed to resend welcome email' });
      return;
    }
    setFeedback({
      ok: true,
      msg: `Welcome Email Status: ${res.welcomeEmailLog?.status} (${res.welcomeEmailLog?.toEmail})${
        res.welcomeEmailLog?.errorReason ? ` — ${res.welcomeEmailLog.errorReason}` : ''
      }`,
    });
  };

  const toggleMissingDoc = (dt: KycDocType) => {
    setMissingDocsSelected((prev) => (prev.includes(dt) ? prev.filter((x) => x !== dt) : [...prev, dt]));
  };

  const toggleMissingField = (field: string) => {
    setMissingFieldsSelected((prev) => (prev.includes(field) ? prev.filter((x) => x !== field) : [...prev, field]));
  };

  const activeSalesmen = useMemo(() => users.filter((u) => u.role === 'SALESMAN' && !u.isDisabled), [users]);
  const uploadedDocsCount = useMemo(
    () => (fullData?.documentChecklist || []).filter((d) => d.present).length,
    [fullData]
  );
  const missingRequiredCount = useMemo(
    () => (fullData?.documentChecklist || []).filter((d) => d.required && !d.present).length,
    [fullData]
  );

  const selectedVillageName = villages.find((v) => v.id === villageIdInput)?.name || fullData?.basicDetails.village || 'Not Set';
  const selectedBeatName = beats.find((b) => b.id === beatIdInput)?.name || fullData?.basicDetails.assignedBeatName || 'Unassigned';
  const selectedSalesmanName =
    activeSalesmen.find((s) => s.id === salesmanIdInput)?.name || fullData?.basicDetails.assignedSalesmanName || 'Unassigned';

  return (
    <div className="space-y-4 text-xs">
      {/* Top Mode Switcher */}
      <div className="mi-card p-2.5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setPanelMode('REGISTRATION_KYC')}
          className={`min-h-[40px] px-4 rounded-xl font-bold transition cursor-pointer ${
            panelMode === 'REGISTRATION_KYC'
              ? 'bg-[#0B1F3A] text-white'
              : 'bg-[var(--erp-surface-2)] text-[var(--erp-muted)] border border-[var(--erp-border)]'
          }`}
        >
          New Shop Approval &amp; Complete KYC Review
        </button>
        <button
          type="button"
          onClick={() => setPanelMode('SALESMAN_FIELD_QUEUE')}
          className={`min-h-[40px] px-4 rounded-xl font-bold transition cursor-pointer ${
            panelMode === 'SALESMAN_FIELD_QUEUE'
              ? 'bg-[#1D4ED8] text-white'
              : 'bg-[var(--erp-surface-2)] text-[var(--erp-muted)] border border-[var(--erp-border)]'
          }`}
        >
          Salesman Field Queue (KYC · Issues · Expiry · Day Closing · Controls)
        </button>
      </div>

      {panelMode === 'SALESMAN_FIELD_QUEUE' ? (
        <AdminBillerFieldVerificationPanel initialKycShopId={preselectedKycShopId || undefined} />
      ) : (
        <>
          {/* Header & Status Queue Tabs */}
          <div className="mi-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-black text-[var(--erp-text)] flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#13A89E]" />
                  <span>New Shop Approval — Complete KYC &amp; Document Review</span>
                </h2>
                <p className="text-[11px] text-[var(--erp-muted)] mt-0.5">
                  Review complete shop registration details, inspect all encrypted photos &amp; documents, request field/document corrections, or approve with confirmation summary.
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--erp-muted)]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search shop, owner, phone, GST, village..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'NEW_REGISTRATION', label: 'New Registrations' },
                  { id: 'PENDING_KYC', label: 'Pending KYC' },
                  { id: 'UNDER_VERIFICATION', label: 'Held / Under Verification' },
                  { id: 'INCOMPLETE_DOCUMENTS', label: 'Correction Requested' },
                  { id: 'APPROVED', label: 'Approved' },
                  { id: 'REJECTED', label: 'Rejected (Preserved)' },
                ] as Array<{ id: KycTab; label: string }>
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(t.id);
                    setSelectedRetailerId('');
                  }}
                  className={`px-3 py-1.5 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                    activeTab === t.id
                      ? 'bg-[#142B3B] text-white dark:bg-[#13A89E]'
                      : 'bg-[var(--erp-surface-2)] text-[var(--erp-muted)] border border-[var(--erp-border)] hover:text-[var(--erp-text)]'
                  }`}
                >
                  <span>{t.label}</span>
                  <span className="px-1.5 py-0.5 rounded-md text-[10px] bg-black/15 dark:bg-white/15">
                    {tabCounts[t.id]}
                  </span>
                </button>
              ))}
            </div>

            {feedback && (
              <div
                className={`p-3 rounded-xl border font-semibold flex items-center justify-between gap-2 ${
                  feedback.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-200'
                    : 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/30 dark:border-rose-800 dark:text-rose-200'
                }`}
              >
                <span>{feedback.msg}</span>
                <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Master-Detail Workspace */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left Queue */}
            <div className="lg:col-span-4 mi-card p-3 space-y-2 max-h-[820px] overflow-y-auto">
              <div className="px-1 py-1 font-bold text-[11px] uppercase text-[var(--erp-muted)] flex items-center justify-between">
                <span>Applications ({filteredRetailers.length})</span>
              </div>
              {filteredRetailers.length === 0 ? (
                <div className="p-6 text-center text-[var(--erp-muted)] rounded-xl bg-[var(--erp-surface-2)]">
                  No shop applications in this category.
                </div>
              ) : (
                filteredRetailers.map((r) => {
                  const status = resolveKycTabForRetailer(r);
                  const isSelected = selectedRetailer?.id === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelectedRetailerId(r.id)}
                      className={`w-full text-left p-3 rounded-xl border transition cursor-pointer space-y-1 ${
                        isSelected
                          ? 'border-[#13A89E] bg-[#13A89E]/10'
                          : 'border-[var(--erp-border)] bg-[var(--erp-surface-2)] hover:border-[#13A89E]/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-[var(--erp-text)] truncate">{r.shopName}</div>
                        <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold shrink-0 ${getKycBadgeStyle(status)}`}>
                          {status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--erp-muted)]">
                        {r.ownerName} · {r.phone}
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-[var(--erp-muted)]">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-[#13A89E]" />
                          {r.village || 'No Village'}
                        </span>
                        <span className="font-mono">{(r.kycDocuments || []).length} docs</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Right Complete KYC Review Panel */}
            <div className="lg:col-span-8">
              {!selectedRetailer ? (
                <div className="mi-card p-10 text-center text-[var(--erp-muted)]">
                  Select a shop application from the left queue to review complete details and documents.
                </div>
              ) : loadingFull && !fullData ? (
                <div className="mi-card p-10 text-center text-[var(--erp-muted)] flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-[#13A89E]" />
                  <span>Loading complete shop application &amp; encrypted documents...</span>
                </div>
              ) : (
                <div className="mi-card p-5 space-y-5">
                  {/* Top Header */}
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--erp-border)] pb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-black text-[var(--erp-text)]">
                          {fullData?.basicDetails.shopName || selectedRetailer.shopName}
                        </h3>
                        <span className="px-2 py-0.5 rounded bg-[var(--erp-surface-2)] border border-[var(--erp-border)] font-mono text-[10px] font-bold">
                          {fullData?.basicDetails.retailerCode || selectedRetailer.retailerCode || selectedRetailer.id}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-bold ${getKycBadgeStyle(
                            fullData?.basicDetails.kycStatus || resolveKycTabForRetailer(selectedRetailer)
                          )}`}
                        >
                          {(fullData?.basicDetails.kycStatus || resolveKycTabForRetailer(selectedRetailer)).replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--erp-muted)] mt-1">
                        Registered:{' '}
                        <strong className="text-[var(--erp-text)]">
                          {fullData?.basicDetails.registrationDateTime
                            ? new Date(fullData.basicDetails.registrationDateTime).toLocaleString('en-IN')
                            : 'Historical date not recorded'}
                        </strong>{' '}
                        · Source:{' '}
                        <strong className="text-[var(--erp-text)]">
                          {fullData?.basicDetails.registrationSource || 'SELF'}
                        </strong>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void loadFullDetails(selectedRetailer.id)}
                        className="px-2.5 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] hover:bg-[var(--erp-surface)] cursor-pointer inline-flex items-center gap-1"
                        title="Refresh Details"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${loadingFull ? 'animate-spin' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPreselectedKycShopId(selectedRetailer.id);
                          setPanelMode('SALESMAN_FIELD_QUEUE');
                        }}
                        className="min-h-[36px] px-3 py-2 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Field Verification Queue</span>
                      </button>
                      {selectedRetailer.status === 'APPROVED' && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleResendWelcome()}
                          className="mi-btn-outline px-3 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5 text-[#13A89E]" />
                          <span>Resend Welcome Email</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Correction / Rejection Notice Banner if active */}
                  {(fullData?.basicDetails.reviewNote || fullData?.basicDetails.kycRejectionReason) && (
                    <div className="p-3 rounded-xl border border-amber-300 bg-amber-50/70 dark:bg-amber-950/20 dark:border-amber-800 space-y-1">
                      <div className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Latest Review / Correction Note</span>
                      </div>
                      <p className="text-[11px] text-amber-800 dark:text-amber-300">
                        {fullData.basicDetails.kycRejectionReason || fullData.basicDetails.reviewNote}
                      </p>
                    </div>
                  )}

                  {/* SECTION A: COMPLETE SHOP BASIC DETAILS (ALL 16+ FIELDS) */}
                  <div className="space-y-2.5">
                    <h4 className="font-bold text-xs uppercase text-[var(--erp-muted)] flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-[#13A89E]" />
                      <span>A. Complete Shop Basic Details</span>
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                      {[
                        { label: 'Shop Name', value: fullData?.basicDetails.shopName || selectedRetailer.shopName },
                        { label: 'Owner Name', value: fullData?.basicDetails.ownerName || selectedRetailer.ownerName },
                        { label: 'Mobile Number', value: fullData?.basicDetails.phone || selectedRetailer.phone, mono: true },
                        { label: 'Alternate Mobile', value: fullData?.basicDetails.alternatePhone || fullData?.basicDetails.whatsappNumber || 'Not Provided', mono: true },
                        { label: 'Email', value: fullData?.basicDetails.email || 'Not Provided' },
                        { label: 'Shop Type', value: fullData?.basicDetails.shopType || selectedRetailer.category || 'RETAILER' },
                        { label: 'Village', value: fullData?.basicDetails.village || 'Not Provided' },
                        { label: 'PIN Code', value: fullData?.basicDetails.pincode || 'Not Provided', mono: true },
                        { label: 'District', value: fullData?.basicDetails.district || 'Not Provided' },
                        { label: 'State', value: fullData?.basicDetails.state || 'Rajasthan' },
                        { label: 'GST Number', value: fullData?.basicDetails.gstNumber || 'Unregistered / Not Provided', mono: true },
                        { label: 'PAN / Aadhaar (Masked)', value: `${fullData?.basicDetails.panCard || '—'} / ${fullData?.basicDetails.aadharCard || '—'}`, mono: true },
                        { label: 'Assigned Beat', value: fullData?.basicDetails.assignedBeatName || 'Unassigned' },
                        { label: 'Assigned Salesman', value: fullData?.basicDetails.assignedSalesmanName || 'Unassigned' },
                        { label: 'Login ID', value: fullData?.basicDetails.loginId || 'Pending Assignment', mono: true },
                        {
                          label: 'Welcome Email',
                          value: selectedRetailer.welcomeEmailStatus || 'NOT_SENT',
                        },
                      ].map((item) => (
                        <div
                          key={item.label}
                          className="p-2.5 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)]"
                        >
                          <div className="text-[10px] font-bold uppercase text-[var(--erp-muted)]">{item.label}</div>
                          <div className={`font-semibold text-[var(--erp-text)] mt-0.5 break-words ${item.mono ? 'font-mono text-[11px]' : ''}`}>
                            {item.value}
                          </div>
                        </div>
                      ))}
                      <div className="col-span-2 sm:col-span-3 lg:col-span-4 p-2.5 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)]">
                        <div className="text-[10px] font-bold uppercase text-[var(--erp-muted)]">Full Shop Address</div>
                        <div className="font-semibold text-[var(--erp-text)] mt-0.5">
                          {fullData?.basicDetails.address || selectedRetailer.address || 'Not Provided'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* SECTION B: UPLOADED PHOTOS & DOCUMENTS GALLERY (NEVER FAKE IMAGES) */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-bold text-xs uppercase text-[var(--erp-muted)] flex items-center gap-1.5">
                        <ImageIcon className="w-3.5 h-3.5 text-[#13A89E]" />
                        <span>
                          B. Uploaded Shop Photos &amp; KYC Documents ({uploadedDocsCount} Uploaded
                          {missingRequiredCount > 0 ? ` · ${missingRequiredCount} Required Missing` : ' · All Required Present'})
                        </span>
                      </h4>
                      <span className="text-[10px] font-bold text-[#13A89E]">
                        AES-256 Encrypted · {isAdmin ? 'Admin Zoom & Download Enabled' : 'View-Only (Admin Download Only)'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {(fullData?.documentChecklist || []).map((slot) => {
                        const doc = slot.encryptedDoc;
                        const previewThumb = doc ? thumbUrls[doc.id] : slot.legacyUrl || undefined;
                        const isPdf = Boolean(
                          (doc && doc.mimeType?.includes('pdf')) ||
                            (slot.legacyUrl && slot.legacyUrl.toLowerCase().includes('.pdf'))
                        );

                        return (
                          <div
                            key={slot.docType}
                            className={`p-3 rounded-xl border flex flex-col justify-between gap-2 ${
                              slot.present
                                ? 'border-[var(--erp-border)] bg-[var(--erp-surface-2)]'
                                : slot.required
                                ? 'border-dashed border-amber-400/70 bg-amber-50/30 dark:bg-amber-950/10'
                                : 'border-dashed border-[var(--erp-border)] bg-[var(--erp-surface)] opacity-80'
                            }`}
                          >
                            <div className="space-y-2">
                              <div className="flex items-start justify-between gap-1.5">
                                <div>
                                  <div className="font-bold text-[11px] text-[var(--erp-text)]">{slot.label}</div>
                                  <div className="text-[9px] uppercase text-[var(--erp-muted)]">
                                    {slot.required ? 'Required' : 'Optional'} · {slot.category}
                                  </div>
                                </div>
                                {slot.present ? (
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                      doc?.status === 'VERIFIED'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : doc?.status === 'REJECTED' || doc?.status === 'RESUBMIT_REQUIRED'
                                        ? 'bg-rose-100 text-rose-800'
                                        : 'bg-sky-100 text-sky-800'
                                    }`}
                                  >
                                    {doc?.status || 'UPLOADED'}
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[9px] font-bold">
                                    Missing Document
                                  </span>
                                )}
                              </div>

                              {/* Real Thumbnail OR Clean Missing Indicator */}
                              {slot.present ? (
                                <button
                                  type="button"
                                  onClick={() => void handleOpenPreview(slot.label, doc, slot.legacyUrl)}
                                  className="w-full h-28 rounded-lg border border-[var(--erp-border)] bg-slate-900/10 dark:bg-slate-950/50 overflow-hidden flex items-center justify-center cursor-pointer group relative"
                                >
                                  {previewThumb && !isPdf ? (
                                    <img
                                      src={previewThumb}
                                      alt={slot.label}
                                      className="w-full h-full object-cover group-hover:scale-105 transition"
                                    />
                                  ) : isPdf ? (
                                    <div className="flex flex-col items-center gap-1 text-[var(--erp-muted)]">
                                      <FileText className="w-7 h-7 text-[#13A89E]" />
                                      <span className="text-[10px] font-bold">PDF Document — Click to Inspect</span>
                                    </div>
                                  ) : (
                                    <div className="flex flex-col items-center gap-1 text-[var(--erp-muted)]">
                                      <Eye className="w-5 h-5 text-[#13A89E]" />
                                      <span className="text-[10px] font-bold">Click to Decrypt &amp; View</span>
                                    </div>
                                  )}
                                </button>
                              ) : (
                                <div className="w-full h-20 rounded-lg border border-dashed border-[var(--erp-border)] flex flex-col items-center justify-center text-[var(--erp-muted)] text-[10px] px-2 text-center">
                                  <span>Not uploaded by shopkeeper</span>
                                  {slot.requestedForCorrection && (
                                    <span className="text-amber-600 font-bold mt-0.5">Correction Requested</span>
                                  )}
                                </div>
                              )}
                            </div>

                            {slot.present && (
                              <div className="space-y-1.5">
                                {doc && (
                                  <div className="text-[10px] text-[var(--erp-muted)] truncate">
                                    {doc.originalName} · {Math.max(1, Math.round(doc.sizeBytes / 1024))} KB
                                    {doc.uploadedAt ? ` · ${new Date(doc.uploadedAt).toLocaleDateString('en-IN')}` : ''}
                                  </div>
                                )}
                                <div className="flex gap-1.5">
                                  <button
                                    type="button"
                                    disabled={Boolean(doc && loadingPreviewId === doc.id)}
                                    onClick={() => void handleOpenPreview(slot.label, doc, slot.legacyUrl)}
                                    className="flex-1 px-2 py-1.5 rounded-lg bg-[#142B3B] hover:bg-[#13A89E] text-white font-bold text-[10px] inline-flex items-center justify-center gap-1 cursor-pointer"
                                  >
                                    <Eye className="w-3 h-3" />
                                    <span>{doc && loadingPreviewId === doc.id ? 'Decrypting...' : 'Full View'}</span>
                                  </button>
                                  {isAdmin && fullData?.canDownloadDocs && doc && (
                                    <button
                                      type="button"
                                      onClick={() => void handleDownloadDoc(doc.id, doc.originalName)}
                                      className="px-2 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] hover:bg-[var(--erp-surface-2)] font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer"
                                      title="Download Original Document (Admin Only)"
                                    >
                                      <Download className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* SECTION C: ASSIGNMENT, CREDIT LIMIT & ADMIN APPROVAL ACTIONS */}
                  <div className="p-4 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] space-y-3">
                    <h4 className="font-bold text-xs text-[var(--erp-text)] flex items-center gap-1.5">
                      <UserCheck className="w-4 h-4 text-[#13A89E]" />
                      <span>C. Assignment, Verification &amp; Approval Decision</span>
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                      <div>
                        <label className="text-[10px] font-bold uppercase text-[var(--erp-muted)] block mb-1">
                          Village Master *
                        </label>
                        <select
                          value={villageIdInput}
                          onChange={(e) => setVillageIdInput(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)]"
                        >
                          <option value="">-- Select Village --</option>
                          {villages
                            .filter((v) => v.isActive !== false)
                            .map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.name} {v.pincode ? `(${v.pincode})` : ''}
                              </option>
                            ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold uppercase text-[var(--erp-muted)] block mb-1">
                          Assign Beat
                        </label>
                        <select
                          value={beatIdInput}
                          onChange={(e) => setBeatIdInput(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)]"
                        >
                          <option value="">-- Select Beat --</option>
                          {beats.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold uppercase text-[var(--erp-muted)] block mb-1">
                          Assign Salesman
                        </label>
                        <select
                          value={salesmanIdInput}
                          onChange={(e) => setSalesmanIdInput(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)]"
                        >
                          <option value="">-- Select Salesman --</option>
                          {activeSalesmen.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold uppercase text-[var(--erp-muted)] block mb-1">
                          Login ID
                        </label>
                        <input
                          type="text"
                          value={loginIdInput}
                          onChange={(e) => setLoginIdInput(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] font-mono"
                        />
                      </div>
                      {isAdmin && (
                        <div>
                          <label className="text-[10px] font-bold uppercase text-[var(--erp-muted)] block mb-1">
                            Approved Credit Limit (₹)
                          </label>
                          <input
                            type="number"
                            value={creditLimitInput}
                            onChange={(e) => setCreditLimitInput(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] font-mono"
                          />
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="text-[10px] font-bold uppercase text-[var(--erp-muted)] block mb-1">
                        Approval / Verification Remarks
                      </label>
                      <textarea
                        rows={2}
                        value={remarksInput}
                        onChange={(e) => setRemarksInput(e.target.value)}
                        placeholder="Add remarks for hold, assignment, or final approval..."
                        className="w-full px-3 py-2 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)]"
                      />
                    </div>

                    {/* Complete Admin Action Bar */}
                    <div className="flex flex-wrap gap-2 pt-1">
                      {isAdmin && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void submitAdminAction('ASSIGN_BEAT_SALESMAN')}
                          className="px-3 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] hover:bg-[var(--erp-surface-2)] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <UserCheck className="w-3.5 h-3.5 text-[#13A89E]" />
                          <span>Save Beat / Salesman Assignment</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void submitAdminAction('HOLD_FOR_VERIFICATION')}
                        className="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>Hold for Verification</span>
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => {
                          setCorrectionRemarksInput(remarksInput);
                          setShowCorrectionModal(true);
                        }}
                        className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Request Correction</span>
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => {
                          setRejectReasonInput(remarksInput);
                          setShowRejectModal(true);
                        }}
                        className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => setShowApproveConfirm(true)}
                        className="ml-auto px-4 py-2 rounded-xl bg-[#13A89E] hover:bg-[#0F8E85] text-white font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Review &amp; Approve Shop</span>
                      </button>
                    </div>
                  </div>

                  {/* SECTION D: ADMIN INTERNAL REMARKS */}
                  {isAdmin && (
                    <div className="space-y-2">
                      <h4 className="font-bold text-xs uppercase text-[var(--erp-muted)] flex items-center gap-1.5">
                        <MessageSquarePlus className="w-3.5 h-3.5 text-[#13A89E]" />
                        <span>D. Internal Admin Remarks ({(fullData?.internalRemarks || []).length})</span>
                      </h4>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={internalRemarkText}
                          onChange={(e) => setInternalRemarkText(e.target.value)}
                          placeholder="Add internal verification note (not visible publicly)..."
                          className="flex-1 px-3 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
                        />
                        <button
                          type="button"
                          disabled={actionBusy || !internalRemarkText.trim()}
                          onClick={() => void handleAddInternalRemark()}
                          className="px-3.5 py-2 rounded-xl bg-[#142B3B] text-white font-bold cursor-pointer disabled:opacity-50"
                        >
                          Add Remark
                        </button>
                      </div>
                      {(fullData?.internalRemarks || []).length > 0 && (
                        <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                          {(fullData?.internalRemarks || []).map((r) => (
                            <div
                              key={r.id}
                              className="p-2.5 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] flex items-start justify-between gap-2"
                            >
                              <div>
                                <div className="text-[11px] font-semibold text-[var(--erp-text)]">{r.remark}</div>
                                <div className="text-[10px] text-[var(--erp-muted)]">Added by {r.actor_name}</div>
                              </div>
                              <span className="font-mono text-[10px] text-[var(--erp-muted)] shrink-0">
                                {new Date(r.created_at).toLocaleString('en-IN')}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* SECTION E: COMPLETE SHOP APPROVAL HISTORY */}
                  <div className="space-y-2">
                    <h4 className="font-bold text-xs uppercase text-[var(--erp-muted)] flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-[#13A89E]" />
                      <span>E. Complete Shop Approval History ({(fullData?.approvalHistory || []).length})</span>
                    </h4>
                    <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                      {(fullData?.approvalHistory || []).map((h) => (
                        <div
                          key={h.id}
                          className="p-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] space-y-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-black text-[var(--erp-text)]">{h.action.replace(/_/g, ' ')}</span>
                              {h.previousStatus && h.newStatus && (
                                <span className="px-1.5 py-0.5 rounded bg-[var(--erp-surface)] border border-[var(--erp-border)] font-mono text-[10px]">
                                  {h.previousStatus} → {h.newStatus}
                                </span>
                              )}
                              <span className="text-[10px] text-[var(--erp-muted)]">
                                by {h.actorName} ({h.actorRole})
                              </span>
                            </div>
                            <span className="font-mono text-[10px] text-[var(--erp-muted)] shrink-0">
                              {new Date(h.timestamp).toLocaleString('en-IN')}
                            </span>
                          </div>
                          {h.remarks && <div className="text-[11px] text-[var(--erp-text)]">{h.remarks}</div>}
                          {h.missingFields && h.missingFields.length > 0 && (
                            <div className="text-[10px] text-amber-700 dark:text-amber-300 font-semibold">
                              Fields flagged: {h.missingFields.join(', ')}
                            </div>
                          )}
                          {h.missingDocs && h.missingDocs.length > 0 && (
                            <div className="text-[10px] text-amber-700 dark:text-amber-300 font-semibold">
                              Documents requested: {h.missingDocs.join(', ')}
                            </div>
                          )}
                        </div>
                      ))}
                      {(fullData?.approvalHistory || []).length === 0 && (
                        <div className="p-3 rounded-xl bg-[var(--erp-surface-2)] text-[var(--erp-muted)]">
                          Application submitted. No admin review actions recorded yet.
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* FINAL APPROVAL CONFIRMATION SUMMARY MODAL */}
          {showApproveConfirm && selectedRetailer && (
            <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/70 p-4">
              <div className="w-full max-w-lg rounded-2xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-5 space-y-4 shadow-2xl">
                <div className="flex items-center justify-between border-b border-[var(--erp-border)] pb-3">
                  <h3 className="text-sm font-black text-[var(--erp-text)] flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#13A89E]" />
                    <span>Final Shop Approval Confirmation Summary</span>
                  </h3>
                  <button type="button" onClick={() => setShowApproveConfirm(false)} className="cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)]">
                    <div className="text-[10px] text-[var(--erp-muted)] uppercase font-bold">Shop &amp; Owner</div>
                    <div className="font-bold">{fullData?.basicDetails.shopName || selectedRetailer.shopName}</div>
                    <div className="text-[var(--erp-muted)]">{fullData?.basicDetails.ownerName || selectedRetailer.ownerName}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)]">
                    <div className="text-[10px] text-[var(--erp-muted)] uppercase font-bold">Contact &amp; GST</div>
                    <div className="font-mono font-bold">{fullData?.basicDetails.phone || selectedRetailer.phone}</div>
                    <div className="text-[var(--erp-muted)] font-mono">{fullData?.basicDetails.gstNumber || 'Unregistered'}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)]">
                    <div className="text-[10px] text-[var(--erp-muted)] uppercase font-bold">Village / Beat / Salesman</div>
                    <div className="font-bold">{selectedVillageName}</div>
                    <div className="text-[var(--erp-muted)]">
                      {selectedBeatName} · {selectedSalesmanName}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)]">
                    <div className="text-[10px] text-[var(--erp-muted)] uppercase font-bold">Account &amp; Credit Limit</div>
                    <div className="font-mono font-bold">{loginIdInput}</div>
                    <div className="font-mono text-emerald-700 dark:text-emerald-300 font-bold">
                      Credit Limit: ₹{Number(creditLimitInput || 0).toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[11px] flex items-center justify-between">
                  <span>Documents Uploaded &amp; Reviewed:</span>
                  <strong className="font-mono">
                    {uploadedDocsCount} uploaded ({missingRequiredCount} required missing)
                  </strong>
                </div>

                {missingRequiredCount > 0 && (
                  <div className="p-2.5 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 text-[11px] font-semibold">
                    Note: {missingRequiredCount} standard KYC document(s) are missing. Confirm only if physical verification is complete.
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2 border-t border-[var(--erp-border)]">
                  <button
                    type="button"
                    onClick={() => setShowApproveConfirm(false)}
                    className="px-4 py-2 rounded-xl border border-[var(--erp-border)] font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleConfirmApprove()}
                    className="px-4 py-2 rounded-xl bg-[#13A89E] hover:bg-[#0F8E85] text-white font-black cursor-pointer disabled:opacity-50"
                  >
                    {actionBusy ? 'Approving...' : 'Confirm & Activate Shop Account'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* REJECT APPLICATION MODAL (MANDATORY REASON, PRESERVES DATA) */}
          {showRejectModal && selectedRetailer && (
            <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/70 p-4">
              <div className="w-full max-w-md rounded-2xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-5 space-y-3 shadow-2xl">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
                    <XCircle className="w-4 h-4" />
                    <span>Reject Shop Application</span>
                  </h3>
                  <button type="button" onClick={() => setShowRejectModal(false)} className="cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-[11px] text-[var(--erp-muted)]">
                  The application and all uploaded documents will be preserved in Rejected History (never permanently deleted).
                </p>
                <textarea
                  rows={3}
                  value={rejectReasonInput}
                  onChange={(e) => setRejectReasonInput(e.target.value)}
                  placeholder="Enter mandatory rejection reason..."
                  className="w-full px-3 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowRejectModal(false)}
                    className="px-3.5 py-2 rounded-xl border border-[var(--erp-border)] font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy || !rejectReasonInput.trim()}
                    onClick={() => void handleConfirmReject()}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black cursor-pointer disabled:opacity-50"
                  >
                    {actionBusy ? 'Rejecting...' : 'Confirm Rejection'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* REQUEST CORRECTION MODAL (FIELDS + DOCUMENTS + REMARKS) */}
          {showCorrectionModal && selectedRetailer && (
            <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/70 p-4">
              <div className="w-full max-w-2xl rounded-2xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between border-b border-[var(--erp-border)] pb-2">
                  <h3 className="text-sm font-black text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    <span>Request Correction from Shopkeeper</span>
                  </h3>
                  <button type="button" onClick={() => setShowCorrectionModal(false)} className="cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div>
                  <label className="text-[10px] font-bold uppercase text-[var(--erp-muted)] block mb-1.5">
                    Select Missing or Incorrect Form Fields
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {CORRECTION_FIELD_OPTIONS.map((field) => (
                      <label
                        key={field}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] cursor-pointer text-[11px]"
                      >
                        <input
                          type="checkbox"
                          checked={missingFieldsSelected.includes(field)}
                          onChange={() => toggleMissingField(field)}
                        />
                        <span>{field}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-bold uppercase text-[var(--erp-muted)] block mb-1.5">
                    Select Missing or Unclear Documents to Re-upload
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {ALL_DOC_TYPES.map((dt) => (
                      <label
                        key={dt}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] cursor-pointer text-[11px]"
                      >
                        <input
                          type="checkbox"
                          checked={missingDocsSelected.includes(dt)}
                          onChange={() => toggleMissingDoc(dt)}
                        />
                        <span>{KYC_DOC_LABELS[dt]}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-bold uppercase text-[var(--erp-muted)] block mb-1">
                    Correction Instructions for Shopkeeper *
                  </label>
                  <textarea
                    rows={3}
                    value={correctionRemarksInput}
                    onChange={(e) => setCorrectionRemarksInput(e.target.value)}
                    placeholder="Clearly explain what needs to be corrected or re-uploaded..."
                    className="w-full px-3 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-[var(--erp-border)]">
                  <button
                    type="button"
                    onClick={() => setShowCorrectionModal(false)}
                    className="px-3.5 py-2 rounded-xl border border-[var(--erp-border)] font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleConfirmCorrection()}
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black cursor-pointer disabled:opacity-50"
                  >
                    {actionBusy ? 'Sending...' : 'Send Correction Request'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* SECURE LIGHTBOX PREVIEW MODAL WITH ZOOM & ADMIN-ONLY DOWNLOAD */}
          {previewDoc && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4">
              <div className="w-full max-w-5xl bg-[var(--erp-surface)] rounded-2xl border border-[var(--erp-border)] overflow-hidden flex flex-col max-h-[92vh]">
                <div className="p-3.5 border-b border-[var(--erp-border)] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm text-[var(--erp-text)]">
                      {previewDoc.title} — {previewDoc.fileName}
                    </div>
                    <div className="text-[10px] text-[var(--erp-muted)]">
                      Status: <strong>{previewDoc.status || 'UPLOADED'}</strong>
                      {previewDoc.uploadedAt ? ` · Uploaded: ${new Date(previewDoc.uploadedAt).toLocaleString('en-IN')}` : ''}
                      {' · '}Decrypted session stream
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {!previewDoc.mimeType.includes('pdf') && (
                      <>
                        <button
                          type="button"
                          onClick={() => setZoomScale((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                          className="p-1.5 rounded-lg border border-[var(--erp-border)] cursor-pointer"
                          title="Zoom Out"
                        >
                          <ZoomOut className="w-4 h-4" />
                        </button>
                        <span className="font-mono text-[11px] px-1.5">{Math.round(zoomScale * 100)}%</span>
                        <button
                          type="button"
                          onClick={() => setZoomScale((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                          className="p-1.5 rounded-lg border border-[var(--erp-border)] cursor-pointer"
                          title="Zoom In"
                        >
                          <ZoomIn className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setZoomScale(1)}
                          className="p-1.5 rounded-lg border border-[var(--erp-border)] cursor-pointer"
                          title="Reset Zoom"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    {isAdmin && fullData?.canDownloadDocs && previewDoc.docId && (
                      <button
                        type="button"
                        onClick={() => void handleDownloadDoc(previewDoc.docId!, previewDoc.fileName)}
                        className="mi-btn-outline px-3 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download (Admin)</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPreviewDoc(null)}
                      className="p-1.5 rounded-lg border border-[var(--erp-border)] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="p-4 flex-1 overflow-auto flex items-center justify-center bg-slate-950/75">
                  {previewDoc.mimeType.includes('pdf') ? (
                    <iframe
                      src={previewDoc.blobUrl}
                      title={previewDoc.fileName}
                      className="w-full h-[74vh] rounded-lg bg-white"
                    />
                  ) : (
                    <img
                      src={previewDoc.blobUrl}
                      alt={previewDoc.fileName}
                      style={{ transform: `scale(${zoomScale})`, transformOrigin: 'center center' }}
                      className="max-h-[74vh] max-w-full object-contain rounded-lg shadow-lg transition-transform"
                    />
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

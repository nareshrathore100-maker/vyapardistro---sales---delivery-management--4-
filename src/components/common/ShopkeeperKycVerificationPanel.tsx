import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  History,
  Image as ImageIcon,
  MapPin,
  MessageSquarePlus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Upload,
  UserCheck,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { KycDocRequirementMode, KycDocType, KycDocumentSummary, Retailer } from '../../types';
import { isAdminRole } from '../../types';
import { erpApiFetch } from '../../utils/erpApi';
import { AdminBillerFieldVerificationPanel } from './AdminBillerFieldVerificationPanel';

type KycTab =
  | 'NEW_REGISTRATION'
  | 'PENDING_KYC'
  | 'UNDER_VERIFICATION'
  | 'APPROVED'
  | 'REJECTED'
  | 'INCOMPLETE_DOCUMENTS'
  | 'SUSPENDED';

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
    registrationDateTime: string | null;
    registrationSource: string;
    status: string;
    kycStatus: string;
    kycVerificationStatus?: string;
    applicationStatus: string;
    creditLimit: number;
    requestedCreditLimit: number;
    loginId: string;
    requestedUsername?: string;
    suggestedUsername?: string;
    usernameAvailable?: boolean;
    accountCreated?: boolean;
    accountActive: boolean;
    reviewNote: string;
    kycRejectionReason: string;
    missingDocumentsRequested: string[];
  };
  documentSummary?: {
    uploadedCount: number;
    requiredCount: number;
    requiredUploadedCount?: number;
    requiredMissingCount: number;
    optionalCount?: number;
    optionalUploadedCount?: number;
    optionalMissingCount?: number;
    pendingVerificationCount?: number;
    approvedCount?: number;
    rejectedCount?: number;
    disabledCount?: number;
    readyForApproval: boolean;
    summaryText?: string;
  };
  documentChecklist: Array<{
    docType: KycDocType;
    label: string;
    category: 'PHOTO' | 'DOCUMENT';
    mode?: KycDocRequirementMode;
    requirementMode?: KycDocRequirementMode;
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
  canUploadDocs?: boolean;
  canVerifyDocs?: boolean;
  canEditUsername?: boolean;
}

function resolveKycTabForRetailer(r: Retailer): KycTab {
  if (r.status === 'BLOCKED' && r.kycStatus !== 'REJECTED' && r.applicationStatus !== 'REJECTED') {
    return 'SUSPENDED';
  }
  if (r.kycStatus === 'PENDING_VERIFICATION' || r.kycStatus === 'RE_KYC_SUBMITTED') {
    return 'UNDER_VERIFICATION';
  }
  if (r.kycStatus === 'RE_KYC_REQUIRED') {
    return 'INCOMPLETE_DOCUMENTS';
  }
  if (
    r.kycStatus === 'NEW_REGISTRATION' ||
    r.kycStatus === 'PENDING_KYC' ||
    r.kycStatus === 'UNDER_VERIFICATION' ||
    r.kycStatus === 'APPROVED' ||
    r.kycStatus === 'REJECTED' ||
    r.kycStatus === 'INCOMPLETE_DOCUMENTS'
  ) {
    return r.kycStatus;
  }
  if (r.status === 'APPROVED') return 'APPROVED';
  if (r.applicationStatus === 'REJECTED') return 'REJECTED';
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

  // Permanent Registered Village & Account Setup inputs (NO Beat / Salesman / Route in Shop Approval)
  const [villageIdInput, setVillageIdInput] = useState('');
  const [creditLimitInput, setCreditLimitInput] = useState('50000');
  const [loginIdInput, setLoginIdInput] = useState('');
  const [usernameCheck, setUsernameCheck] = useState<{
    checking: boolean;
    available: boolean | null;
    message: string;
  }>({ checking: false, available: null, message: '' });
  const [remarksInput, setRemarksInput] = useState('');
  const [internalRemarkText, setInternalRemarkText] = useState('');
  const [overrideMissingRequired, setOverrideMissingRequired] = useState(false);

  // Direct KYC Document Upload & Per-Document Verification state
  const [uploadingDocType, setUploadingDocType] = useState<KycDocType | null>(null);
  const [reviewingDocId, setReviewingDocId] = useState<string | null>(null);
  const [docDecisionModal, setDocDecisionModal] = useState<{
    docId: string;
    docType: KycDocType;
    label: string;
    decision: 'REJECTED' | 'RESUBMIT_REQUIRED';
  } | null>(null);
  const [docDecisionReason, setDocDecisionReason] = useState('');

  // Admin KYC Document Policy Configurator
  const [showPolicyPanel, setShowPolicyPanel] = useState(false);
  const [kycPolicy, setKycPolicy] = useState<Partial<Record<KycDocType, KycDocRequirementMode>>>({});
  const [savingPolicy, setSavingPolicy] = useState(false);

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
      SUSPENDED: 0,
    };
    retailers.forEach((r) => {
      counts[resolveKycTabForRetailer(r)] += 1;
    });
    return counts;
  }, [retailers]);

  useEffect(() => {
    if (!isAdmin) return;
    erpApiFetch<{ requirements: Partial<Record<KycDocType, KycDocRequirementMode>> }>('/api/admin/kyc-requirements')
      .then((res) => {
        if (res?.requirements) setKycPolicy(res.requirements);
      })
      .catch(() => {});
  }, [isAdmin]);

  const handleSaveKycPolicy = async () => {
    setSavingPolicy(true);
    try {
      const res = await erpApiFetch<{ success?: boolean; requirements?: Partial<Record<KycDocType, KycDocRequirementMode>> }>(
        '/api/admin/kyc-requirements',
        {
          method: 'PUT',
          body: JSON.stringify({ requirements: kycPolicy }),
        }
      );
      if (res?.requirements) setKycPolicy(res.requirements);
      setFeedback({ ok: true, msg: 'KYC Document Requirement Policy updated across registration & approval screens.' });
      if (selectedRetailer?.id) await loadFullDetails(selectedRetailer.id);
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : 'Failed to update KYC policy.' });
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleCheckUsernameLive = async (candidate: string) => {
    const clean = candidate.trim();
    if (clean.length < 3) {
      setUsernameCheck({ checking: false, available: false, message: 'Enter at least 3 characters.' });
      return;
    }
    setUsernameCheck({ checking: true, available: null, message: 'Checking...' });
    try {
      const qs = new URLSearchParams({ userId: clean });
      if (selectedRetailer?.id) qs.set('excludeRetailerId', selectedRetailer.id);
      const data = await erpApiFetch<{ available?: boolean; message?: string }>(`/api/user-ids/check?${qs.toString()}`);
      setUsernameCheck({
        checking: false,
        available: Boolean(data?.available),
        message: data?.message || (data?.available ? 'Username is unique and available.' : 'Username is already taken.'),
      });
    } catch (err) {
      setUsernameCheck({
        checking: false,
        available: false,
        message: err instanceof Error ? err.message : 'Could not verify username.',
      });
    }
  };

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
        setLoginIdInput(bd.loginId || bd.requestedUsername || bd.suggestedUsername || '');
        setUsernameCheck({ checking: false, available: bd.usernameAvailable ?? null, message: '' });
        setMissingDocsSelected((bd.missingDocumentsRequested as KycDocType[]) || []);
        setOverrideMissingRequired(false);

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

  const handleDirectDocUpload = async (docType: KycDocType, file: File | null) => {
    if (!file || !selectedRetailer) return;
    const isPhotoOnly =
      docType === 'SHOP_PHOTO' || docType === 'SHOP_INTERIOR_PHOTO' || docType === 'OWNER_PHOTO';
    if (isPhotoOnly && !file.type.startsWith('image/')) {
      setFeedback({ ok: false, msg: `${KYC_DOC_LABELS[docType]} accepts JPG/PNG/WebP images only.` });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFeedback({ ok: false, msg: 'File size must be 5 MB or less.' });
      return;
    }
    setUploadingDocType(docType);
    setFeedback(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read selected file.'));
        reader.readAsDataURL(file);
      });
      const res = await erpApiFetch<{ success?: boolean; error?: string }>(
        `/api/retailers/${encodeURIComponent(selectedRetailer.id)}/kyc-documents`,
        {
          method: 'POST',
          body: JSON.stringify({
            docType,
            dataUrl,
            originalName: file.name,
          }),
        }
      );
      if (!res?.success) {
        setFeedback({ ok: false, msg: res?.error || 'Failed to upload KYC document.' });
        return;
      }
      setFeedback({
        ok: true,
        msg: `${KYC_DOC_LABELS[docType]} (${file.name}) uploaded & AES-256 encrypted successfully.`,
      });
      await refreshBootstrap();
      await loadFullDetails(selectedRetailer.id);
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : 'KYC upload failed.' });
    } finally {
      setUploadingDocType(null);
    }
  };

  const handleReviewSingleDoc = async (
    docId: string,
    decision: 'VERIFIED' | 'REJECTED' | 'RESUBMIT_REQUIRED',
    remarks?: string
  ) => {
    if (!selectedRetailer) return false;
    setReviewingDocId(docId);
    setFeedback(null);
    try {
      const res = await erpApiFetch<{ success?: boolean; error?: string }>(
        `/api/kyc/documents/${encodeURIComponent(docId)}/review`,
        {
          method: 'POST',
          body: JSON.stringify({ decision, remarks: remarks || undefined }),
        }
      );
      if (!res?.success) {
        setFeedback({ ok: false, msg: res?.error || 'Document review action failed.' });
        return false;
      }
      setFeedback({
        ok: true,
        msg: `Document marked ${decision.replace(/_/g, ' ')} successfully.`,
      });
      await refreshBootstrap();
      await loadFullDetails(selectedRetailer.id);
      return true;
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : 'Document review failed.' });
      return false;
    } finally {
      setReviewingDocId(null);
    }
  };

  const submitAdminAction = async (
    action:
      | 'APPROVE'
      | 'REJECT'
      | 'REQUEST_CORRECTION'
      | 'REQUEST_REKYC'
      | 'HOLD_FOR_VERIFICATION'
      | 'ADD_INTERNAL_REMARK',
    extraPayload?: Record<string, unknown>
  ) => {
    if (!selectedRetailer) return false;
    setActionBusy(true);
    setFeedback(null);
    try {
      const res = await erpApiFetch<{
        success?: boolean;
        error?: string;
        loginId?: string;
        kycVerificationStatus?: string;
        welcomeEmailLog?: { status: string; toEmail: string };
      }>(`/api/admin/shop-approvals/${encodeURIComponent(selectedRetailer.id)}/action`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          remarks: remarksInput.trim() || undefined,
          villageId: villageIdInput || undefined,
          approvedCreditLimit: isAdmin ? Number(creditLimitInput || 50000) : undefined,
          loginId: loginIdInput.trim() || undefined,
          ...extraPayload,
        }),
      });
      if (!res?.success) {
        setFeedback({ ok: false, msg: res?.error || 'Shop approval action failed.' });
        return false;
      }
      const emailMsg =
        action === 'APPROVE' && res.welcomeEmailLog
          ? ` · Welcome Email: ${res.welcomeEmailLog.status} (${res.welcomeEmailLog.toEmail})`
          : '';
      const userMsg = action === 'APPROVE' && res.loginId ? ` · Username: ${res.loginId}` : '';
      setFeedback({
        ok: true,
        msg: `${action.replace(/_/g, ' ')} saved successfully${userMsg}${emailMsg}`,
      });
      await refreshBootstrap();
      await loadFullDetails(selectedRetailer.id);
      return true;
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : 'Action failed.' });
      return false;
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmApprove = async () => {
    if (!villageIdInput && !fullData?.basicDetails.village) {
      setFeedback({ ok: false, msg: 'Registered Village is mandatory before approving this shop.' });
      return;
    }
    const ok = await submitAdminAction('APPROVE', {
      overrideMissingRequired: isAdmin ? overrideMissingRequired : false,
    });
    if (ok) {
      setShowApproveConfirm(false);
      setOverrideMissingRequired(false);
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

  const uploadedDocsCount = useMemo(
    () => fullData?.documentSummary?.uploadedCount ?? (fullData?.documentChecklist || []).filter((d) => d.present).length,
    [fullData]
  );
  const missingRequiredCount = useMemo(
    () =>
      fullData?.documentSummary?.requiredMissingCount ??
      (fullData?.documentChecklist || []).filter((d) => d.required && !d.present).length,
    [fullData]
  );
  const optionalMissingCount = useMemo(
    () =>
      fullData?.documentSummary?.optionalMissingCount ??
      (fullData?.documentChecklist || []).filter((d) => !d.required && !d.present).length,
    [fullData]
  );
  const pendingVerificationCount = useMemo(
    () =>
      fullData?.documentSummary?.pendingVerificationCount ??
      (fullData?.documentChecklist || []).filter(
        (d) => d.present && (!d.encryptedDoc || d.encryptedDoc.status === 'UPLOADED')
      ).length,
    [fullData]
  );
  const approvedDocsCount = useMemo(
    () =>
      fullData?.documentSummary?.approvedCount ??
      (fullData?.documentChecklist || []).filter((d) => d.encryptedDoc?.status === 'VERIFIED').length,
    [fullData]
  );
  const rejectedDocsCount = useMemo(
    () =>
      fullData?.documentSummary?.rejectedCount ??
      (fullData?.documentChecklist || []).filter(
        (d) => d.encryptedDoc?.status === 'REJECTED' || d.encryptedDoc?.status === 'RESUBMIT_REQUIRED'
      ).length,
    [fullData]
  );

  const selectedVillageRec = villages.find((v) => v.id === villageIdInput);
  const selectedVillageName = selectedVillageRec?.name || fullData?.basicDetails.village || 'Not Set';
  const canUploadDocs = fullData?.canUploadDocs ?? isAdmin;
  const canVerifyDocs = fullData?.canVerifyDocs ?? isAdmin;

  return (
    <div className="space-y-4 text-xs">
      {/* Top Mode Switcher */}
      <div className="mi-card p-2.5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setPanelMode('REGISTRATION_KYC')}
          className={`min-h-[40px] px-4 rounded-xl font-bold transition cursor-pointer ${
            panelMode === 'REGISTRATION_KYC'
              ? 'bg-[#3B241B] text-[#FFFFFF]'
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
              ? 'bg-[#5A3828] text-[#FFFFFF]'
              : 'bg-[var(--erp-surface-2)] text-[var(--erp-muted)] border border-[var(--erp-border)]'
          }`}
        >
          Salesman Field Queue (KYC · Issues · Expiry · Day Closing · Controls)
        </button>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setShowPolicyPanel((v) => !v)}
            className="ml-auto min-h-[40px] px-3.5 rounded-xl bg-[#F3EEE6] text-[#3B241B] border border-[#BFAE9B] hover:bg-[#E8D0A8]/50 font-bold cursor-pointer transition"
          >
            {showPolicyPanel ? 'Hide KYC Requirement Policy' : 'Configure Optional / Required KYC Docs'}
          </button>
        )}
      </div>

      {/* Admin KYC Document Requirement Policy Bar */}
      {isAdmin && showPolicyPanel && (
        <div className="mi-card p-4 space-y-3 border-l-4 border-l-[#C49A5A]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#3B241B]">
                KYC Document Requirement Policy (Controls Registration &amp; Approval Rules)
              </h3>
              <p className="text-[11px] text-[#66594F]">
                By default all documents are Optional so shops can register and be approved smoothly. Mark any document Required only when mandatory for onboarding.
              </p>
            </div>
            <button
              type="button"
              disabled={savingPolicy}
              onClick={() => void handleSaveKycPolicy()}
              className="px-4 py-2 rounded-lg bg-[#3B241B] hover:bg-[#291810] text-[#FFFFFF] font-bold cursor-pointer disabled:opacity-50"
            >
              {savingPolicy ? 'Saving...' : 'Save Policy'}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {ALL_DOC_TYPES.map((dt) => (
              <div
                key={dt}
                className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#F7F3ED] border border-[#D9CCBC]"
              >
                <span className="font-semibold text-[#29221E] truncate">{KYC_DOC_LABELS[dt]}</span>
                <select
                  value={kycPolicy[dt] || 'OPTIONAL_REGISTRATION'}
                  onChange={(e) =>
                    setKycPolicy((prev) => ({ ...prev, [dt]: e.target.value as KycDocRequirementMode }))
                  }
                  className="px-2 py-1 rounded border border-[#BFAE9B] bg-[#FFFFFF] text-[#29221E] text-[11px] font-semibold"
                >
                  <option value="OPTIONAL_REGISTRATION">Optional at Registration</option>
                  <option value="REQUIRED_REGISTRATION">Required at Registration</option>
                  <option value="REKYC_ONLY">Required only during Re-KYC</option>
                  <option value="DISABLED">Disabled (Hidden)</option>
                </select>
              </div>
            ))}
          </div>
        </div>
      )}

      {panelMode === 'SALESMAN_FIELD_QUEUE' ? (
        <AdminBillerFieldVerificationPanel initialKycShopId={preselectedKycShopId || undefined} />
      ) : (
        <>
          {/* Header & 7 Status Queue Tabs */}
          <div className="mi-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-black text-[var(--erp-text)] flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#8B643D]" />
                  <span>New Shop Approval — KYC Documents, Username &amp; Village Verification</span>
                </h2>
                <p className="text-[11px] text-[var(--erp-muted)] mt-0.5">
                  Upload, preview, verify or reject KYC documents directly. Registered Village is permanent; Account Approval Status and KYC Verification Status are tracked separately.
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
                  { id: 'INCOMPLETE_DOCUMENTS', label: 'Correction / Re-KYC' },
                  { id: 'APPROVED', label: 'Approved' },
                  { id: 'REJECTED', label: 'Rejected (Preserved)' },
                  { id: 'SUSPENDED', label: 'Suspended Accounts' },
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
                      ? 'bg-[#3B241B] text-[#FFFFFF]'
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

                  {/* SECTION B: KYC DOCUMENTS & SHOP PHOTOS (REAL UPLOAD, CAMERA, PREVIEW, VERIFY & REJECT) */}
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-bold text-xs uppercase text-[var(--erp-muted)] flex items-center gap-1.5">
                        <ImageIcon className="w-3.5 h-3.5 text-[#8B643D]" />
                        <span>B. KYC Documents &amp; Shop Photos</span>
                      </h4>
                      <span className="text-[10px] font-bold text-[#8B643D]">
                        AES-256 Encrypted Storage · {isAdmin ? 'Upload, Verify, Zoom & Download Enabled' : canUploadDocs ? 'Upload & View Enabled' : 'View-Only'}
                      </span>
                    </div>

                    {/* All 6 Accurate Document Count Indicators */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                      <div className="p-2 rounded-xl border border-[#D9CCBC] bg-[#F7F3ED] text-center">
                        <div className="text-sm font-black text-[#3B241B] font-mono">{uploadedDocsCount}</div>
                        <div className="text-[10px] font-bold text-[#66594F] uppercase">Uploaded</div>
                      </div>
                      <div
                        className={`p-2 rounded-xl border text-center ${
                          missingRequiredCount > 0
                            ? 'border-amber-400 bg-amber-50 text-amber-900'
                            : 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        }`}
                      >
                        <div className="text-sm font-black font-mono">{missingRequiredCount}</div>
                        <div className="text-[10px] font-bold uppercase">Required Missing</div>
                      </div>
                      <div className="p-2 rounded-xl border border-[#D9CCBC] bg-[#FFFFFF] text-center">
                        <div className="text-sm font-black text-[#5A3828] font-mono">{optionalMissingCount}</div>
                        <div className="text-[10px] font-bold text-[#66594F] uppercase">Optional Missing</div>
                      </div>
                      <div className="p-2 rounded-xl border border-sky-200 bg-sky-50 text-center">
                        <div className="text-sm font-black text-sky-900 font-mono">{pendingVerificationCount}</div>
                        <div className="text-[10px] font-bold text-sky-700 uppercase">Pending Verification</div>
                      </div>
                      <div className="p-2 rounded-xl border border-emerald-200 bg-emerald-50 text-center">
                        <div className="text-sm font-black text-emerald-900 font-mono">{approvedDocsCount}</div>
                        <div className="text-[10px] font-bold text-emerald-700 uppercase">Approved</div>
                      </div>
                      <div className="p-2 rounded-xl border border-rose-200 bg-rose-50 text-center">
                        <div className="text-sm font-black text-rose-900 font-mono">{rejectedDocsCount}</div>
                        <div className="text-[10px] font-bold text-rose-700 uppercase">Rejected</div>
                      </div>
                    </div>

                    {missingRequiredCount > 0 && (
                      <div className="p-3 rounded-xl border border-amber-400 bg-amber-50 text-amber-900 text-[11px] font-semibold flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>
                          {missingRequiredCount} required KYC document(s) configured by Admin are missing. Upload them directly below before approving this shop.
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {(fullData?.documentChecklist || []).map((slot) => {
                        const doc = slot.encryptedDoc;
                        const previewThumb = doc ? thumbUrls[doc.id] : slot.legacyUrl || undefined;
                        const isPdf = Boolean(
                          (doc && doc.mimeType?.includes('pdf')) ||
                            (slot.legacyUrl && slot.legacyUrl.toLowerCase().includes('.pdf'))
                        );
                        const isPhotoOnly =
                          slot.docType === 'SHOP_PHOTO' ||
                          slot.docType === 'SHOP_INTERIOR_PHOTO' ||
                          slot.docType === 'OWNER_PHOTO';
                        const acceptAttr = isPhotoOnly ? 'image/jpeg,image/png,image/webp' : 'image/jpeg,image/png,image/webp,application/pdf';
                        const cameraCapture = slot.docType === 'OWNER_PHOTO' ? 'user' : 'environment';
                        const slotMode = slot.mode || slot.requirementMode || (slot.required ? 'REQUIRED_REGISTRATION' : 'OPTIONAL_REGISTRATION');
                        const isUploadingThis = uploadingDocType === slot.docType;
                        const isReviewingThis = Boolean(doc && reviewingDocId === doc.id);

                        return (
                          <div
                            key={slot.docType}
                            className={`p-3 rounded-xl border flex flex-col justify-between gap-2.5 ${
                              slot.present
                                ? 'border-[var(--erp-border)] bg-[var(--erp-surface-2)]'
                                : slot.required
                                ? 'border-dashed border-amber-400 bg-amber-50/40 dark:bg-amber-950/15'
                                : 'border-dashed border-[var(--erp-border)] bg-[var(--erp-surface)]'
                            }`}
                          >
                            <div className="space-y-2">
                              <div className="flex items-start justify-between gap-1.5">
                                <div>
                                  <div className="font-bold text-[11px] text-[var(--erp-text)]">{slot.label}</div>
                                  <div className="text-[9px] uppercase text-[var(--erp-muted)]">
                                    {slotMode === 'REQUIRED_REGISTRATION'
                                      ? 'Required'
                                      : slotMode === 'REKYC_ONLY'
                                      ? 'Re-KYC Only'
                                      : 'Optional'}{' '}
                                    · {slot.category}
                                  </div>
                                </div>
                                {slot.present ? (
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                                      doc?.status === 'VERIFIED'
                                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                        : doc?.status === 'REJECTED' || doc?.status === 'RESUBMIT_REQUIRED'
                                        ? 'bg-rose-100 text-rose-800 border border-rose-300'
                                        : 'bg-sky-100 text-sky-800 border border-sky-300'
                                    }`}
                                  >
                                    {doc?.status === 'VERIFIED'
                                      ? 'APPROVED'
                                      : doc?.status === 'RESUBMIT_REQUIRED'
                                      ? 'CORRECTION'
                                      : doc?.status || 'UPLOADED'}
                                  </span>
                                ) : slot.required ? (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[9px] font-bold shrink-0">
                                    Required Missing
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded bg-[#F3EEE6] text-[#66594F] border border-[#D9CCBC] text-[9px] font-semibold shrink-0">
                                    Optional · Not Uploaded
                                  </span>
                                )}
                              </div>

                              {/* Real Preview Thumbnail OR Upload Empty State */}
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
                                      <FileText className="w-7 h-7 text-[#8B643D]" />
                                      <span className="text-[10px] font-bold">PDF Document — Click to Preview</span>
                                    </div>
                                  ) : (
                                    <div className="flex flex-col items-center gap-1 text-[var(--erp-muted)]">
                                      <Eye className="w-5 h-5 text-[#8B643D]" />
                                      <span className="text-[10px] font-bold">Click to Decrypt &amp; View</span>
                                    </div>
                                  )}
                                </button>
                              ) : (
                                <div className="w-full h-20 rounded-lg border border-dashed border-[var(--erp-border)] flex flex-col items-center justify-center text-[var(--erp-muted)] text-[10px] px-2 text-center">
                                  <span>{isUploadingThis ? 'Uploading & encrypting...' : 'Not uploaded yet'}</span>
                                  {slot.requestedForCorrection && (
                                    <span className="text-amber-700 font-bold mt-0.5">Correction / Re-KYC Requested</span>
                                  )}
                                </div>
                              )}

                              {/* Upload Metadata + Remarks */}
                              {doc && (
                                <div className="space-y-0.5 text-[10px] text-[var(--erp-muted)]">
                                  <div className="truncate font-semibold text-[var(--erp-text)]" title={doc.originalName}>
                                    {doc.originalName} ({Math.max(1, Math.round(doc.sizeBytes / 1024))} KB)
                                  </div>
                                  <div>
                                    Uploaded: {doc.uploadedAt ? new Date(doc.uploadedAt).toLocaleString('en-IN') : '—'}
                                    {doc.uploadedByName ? ` · By ${doc.uploadedByName}` : ''}
                                  </div>
                                  {doc.reviewedByName && (
                                    <div>
                                      Reviewed by {doc.reviewedByName}
                                      {doc.reviewedAt ? ` · ${new Date(doc.reviewedAt).toLocaleDateString('en-IN')}` : ''}
                                    </div>
                                  )}
                                  {doc.remarks && (
                                    <div className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">
                                      Remarks: {doc.remarks}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Real File Upload / Camera Capture / Replace + Per-Document Actions */}
                            <div className="space-y-1.5 pt-1 border-t border-[var(--erp-border)]">
                              {canUploadDocs && (
                                <div className="flex gap-1.5">
                                  <label className="flex-1 px-2 py-1.5 rounded-lg border border-[#BFAE9B] bg-[#FFFFFF] hover:bg-[#F3EEE6] text-[#3B241B] font-bold text-[10px] inline-flex items-center justify-center gap-1 cursor-pointer">
                                    <Upload className="w-3 h-3" />
                                    <span>{isUploadingThis ? 'Uploading...' : slot.present ? 'Replace File' : 'Upload File'}</span>
                                    <input
                                      type="file"
                                      accept={acceptAttr}
                                      disabled={isUploadingThis}
                                      className="sr-only"
                                      onChange={(e) => {
                                        const f = e.target.files?.[0] || null;
                                        e.target.value = '';
                                        void handleDirectDocUpload(slot.docType, f);
                                      }}
                                    />
                                  </label>
                                  <label
                                    className="px-2 py-1.5 rounded-lg border border-[#BFAE9B] bg-[#F7F3ED] hover:bg-[#E8D0A8]/60 text-[#3B241B] font-bold text-[10px] inline-flex items-center justify-center gap-1 cursor-pointer"
                                    title="Capture with Camera"
                                  >
                                    <Camera className="w-3 h-3" />
                                    <span>Camera</span>
                                    <input
                                      type="file"
                                      accept="image/*"
                                      capture={cameraCapture}
                                      disabled={isUploadingThis}
                                      className="sr-only"
                                      onChange={(e) => {
                                        const f = e.target.files?.[0] || null;
                                        e.target.value = '';
                                        void handleDirectDocUpload(slot.docType, f);
                                      }}
                                    />
                                  </label>
                                </div>
                              )}

                              {slot.present && (
                                <div className="space-y-1">
                                  <div className="flex gap-1">
                                    <button
                                      type="button"
                                      disabled={Boolean(doc && loadingPreviewId === doc.id)}
                                      onClick={() => void handleOpenPreview(slot.label, doc, slot.legacyUrl)}
                                      className="flex-1 px-2 py-1.5 rounded-lg bg-[#3B241B] hover:bg-[#291810] text-white font-bold text-[10px] inline-flex items-center justify-center gap-1 cursor-pointer"
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>{doc && loadingPreviewId === doc.id ? 'Loading...' : 'View / Zoom'}</span>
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

                                  {canVerifyDocs && doc && (
                                    <div className="grid grid-cols-2 gap-1">
                                      <button
                                        type="button"
                                        disabled={isReviewingThis || doc.status === 'VERIFIED'}
                                        onClick={() => void handleReviewSingleDoc(doc.id, 'VERIFIED', 'Document verified')}
                                        className="px-2 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[10px] cursor-pointer disabled:opacity-45"
                                      >
                                        {doc.status === 'VERIFIED' ? 'Verified ✓' : 'Verify'}
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isReviewingThis}
                                        onClick={() => {
                                          setDocDecisionReason('');
                                          setDocDecisionModal({
                                            docId: doc.id,
                                            docType: slot.docType,
                                            label: slot.label,
                                            decision: 'REJECTED',
                                          });
                                        }}
                                        className="px-2 py-1 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-bold text-[10px] cursor-pointer disabled:opacity-45"
                                      >
                                        Reject
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isReviewingThis}
                                        onClick={() => {
                                          setDocDecisionReason('');
                                          setDocDecisionModal({
                                            docId: doc.id,
                                            docType: slot.docType,
                                            label: slot.label,
                                            decision: 'RESUBMIT_REQUIRED',
                                          });
                                        }}
                                        className="px-2 py-1 rounded-lg border border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold text-[10px] cursor-pointer disabled:opacity-45"
                                      >
                                        Correction
                                      </button>
                                      <button
                                        type="button"
                                        disabled={actionBusy}
                                        onClick={() =>
                                          void submitAdminAction('REQUEST_REKYC', {
                                            missingDocs: [slot.docType],
                                            remarks: `Re-KYC requested for ${slot.label}`,
                                          })
                                        }
                                        className="px-2 py-1 rounded-lg border border-[#BFAE9B] bg-[#F7F3ED] hover:bg-[#E8D0A8]/50 text-[#3B241B] font-bold text-[10px] cursor-pointer disabled:opacity-45"
                                      >
                                        Re-KYC
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* SECTION C: USERNAME & ACCOUNT SETUP */}
                  <div className="p-4 rounded-xl border border-[#D9CCBC] bg-[#FFFFFF] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4DBD0] pb-2">
                      <h4 className="font-bold text-xs text-[#3B241B] flex items-center gap-1.5">
                        <UserCheck className="w-4 h-4 text-[#8B643D]" />
                        <span>C. Username &amp; Account Setup</span>
                      </h4>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2 py-0.5 rounded bg-[#F3EEE6] border border-[#D9CCBC] text-[10px] font-bold text-[#3B241B]">
                          Account: {fullData?.basicDetails.status || selectedRetailer.status}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#FEF3C7] border border-[#FCD34D] text-[10px] font-bold text-[#92400E]">
                          KYC Verification:{' '}
                          {(
                            fullData?.basicDetails.kycVerificationStatus ||
                            (uploadedDocsCount === 0 ? 'NOT_SUBMITTED' : 'PENDING_VERIFICATION')
                          ).replace(/_/g, ' ')}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div className="p-2.5 rounded-lg bg-[#F7F3ED] border border-[#E4DBD0]">
                        <div className="text-[10px] font-bold uppercase text-[#66594F]">Permanent Shop ID</div>
                        <div className="font-mono font-bold text-[#29221E] mt-0.5">
                          {fullData?.basicDetails.retailerCode || selectedRetailer.id}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[#F7F3ED] border border-[#E4DBD0]">
                        <div className="text-[10px] font-bold uppercase text-[#66594F]">Requested Username</div>
                        <div className="font-mono font-bold text-[#29221E] mt-0.5">
                          {fullData?.basicDetails.requestedUsername || 'Not specified'}
                        </div>
                      </div>
                      <div className="sm:col-span-2">
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[10px] font-bold uppercase text-[#66594F]">
                            Unique Login Username *
                          </label>
                          {fullData?.basicDetails.suggestedUsername && (
                            <button
                              type="button"
                              onClick={() => {
                                const sug = fullData.basicDetails.suggestedUsername || '';
                                setLoginIdInput(sug);
                                void handleCheckUsernameLive(sug);
                              }}
                              className="text-[10px] font-bold text-[#3B241B] bg-[#E8D0A8]/60 px-2 py-0.5 rounded cursor-pointer"
                            >
                              Use Suggested: {fullData.basicDetails.suggestedUsername}
                            </button>
                          )}
                        </div>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={loginIdInput}
                            disabled={fullData?.canEditUsername === false}
                            onChange={(e) => {
                              setLoginIdInput(e.target.value.replace(/[^A-Za-z0-9._-]/g, '').toLowerCase());
                              setUsernameCheck({ checking: false, available: null, message: '' });
                            }}
                            placeholder="e.g. shree_balaji_sojat"
                            className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#BFAE9B] bg-[#FFFFFF] text-[#29221E] font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => void handleCheckUsernameLive(loginIdInput)}
                            className="px-3 py-1.5 rounded-lg bg-[#3B241B] text-[#FFFFFF] font-bold cursor-pointer shrink-0"
                          >
                            {usernameCheck.checking ? '...' : 'Check'}
                          </button>
                        </div>
                        {usernameCheck.message && (
                          <p
                            className={`text-[10px] font-bold mt-1 ${
                              usernameCheck.available ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {usernameCheck.message}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* SECTION D: REGISTERED VILLAGE (PERMANENT LOCATION ONLY) */}
                  <div className="p-4 rounded-xl border border-[#D9CCBC] bg-[#F7F3ED] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-bold text-xs text-[#3B241B] flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 text-[#8B643D]" />
                        <span>D. Registered Village (Permanent)</span>
                      </h4>
                      <span className="text-[10px] font-semibold text-[#66594F]">
                        Mandatory permanent shop location (Salesman visits are logged dynamically on each visit)
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="text-[10px] font-bold uppercase text-[#66594F] block mb-1">
                          Registered Village *
                        </label>
                        <select
                          value={villageIdInput}
                          onChange={(e) => setVillageIdInput(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[#BFAE9B] bg-[#FFFFFF] text-[#29221E] font-semibold"
                        >
                          <option value="">-- Select Village (Mandatory) --</option>
                          {villages
                            .filter((v) => v.isActive !== false)
                            .map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.name} {v.pincode ? `(${v.pincode})` : ''}
                              </option>
                            ))}
                        </select>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[#FFFFFF] border border-[#E4DBD0]">
                        <div className="text-[10px] font-bold uppercase text-[#66594F]">PIN Code &amp; District</div>
                        <div className="font-semibold text-[#29221E] mt-0.5">
                          {selectedVillageRec?.pincode || fullData?.basicDetails.pincode || '—'} ·{' '}
                          {selectedVillageRec?.district || fullData?.basicDetails.district || '—'}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[#FFFFFF] border border-[#E4DBD0]">
                        <div className="text-[10px] font-bold uppercase text-[#66594F]">State</div>
                        <div className="font-semibold text-[#29221E] mt-0.5">
                          {fullData?.basicDetails.state || 'Rajasthan'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* SECTION E: APPROVAL DECISION & CREDIT LIMIT */}
                  <div className="p-4 rounded-xl border border-[#D9CCBC] bg-[#FFFFFF] space-y-3">
                    <h4 className="font-bold text-xs text-[#3B241B] flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[#8B643D]" />
                      <span>E. Approval Decision</span>
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {isAdmin && (
                        <div>
                          <label className="text-[10px] font-bold uppercase text-[#66594F] block mb-1">
                            Approved Credit Limit (₹)
                          </label>
                          <input
                            type="number"
                            value={creditLimitInput}
                            onChange={(e) => setCreditLimitInput(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#BFAE9B] bg-[#FFFFFF] text-[#29221E] font-mono"
                          />
                        </div>
                      )}
                      <div className={isAdmin ? 'sm:col-span-2' : 'sm:col-span-3'}>
                        <label className="text-[10px] font-bold uppercase text-[#66594F] block mb-1">
                          Approval / Verification Remarks
                        </label>
                        <input
                          type="text"
                          value={remarksInput}
                          onChange={(e) => setRemarksInput(e.target.value)}
                          placeholder="Add remarks for hold, Re-KYC, or final approval..."
                          className="w-full px-3 py-1.5 rounded-lg border border-[#BFAE9B] bg-[#FFFFFF] text-[#29221E]"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void submitAdminAction('HOLD_FOR_VERIFICATION')}
                        className="px-3 py-2 rounded-xl bg-[#5A3828] hover:bg-[#3B241B] text-[#FFFFFF] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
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
                        className="px-3 py-2 rounded-xl bg-[#C49A5A] hover:bg-[#b58947] text-[#291810] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Request Correction</span>
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() =>
                          void submitAdminAction('REQUEST_REKYC', {
                            remarks: remarksInput.trim() || 'Please upload / update KYC documents.',
                          })
                        }
                        className="px-3 py-2 rounded-xl bg-[#F3EEE6] hover:bg-[#E8D0A8]/60 text-[#3B241B] border border-[#BFAE9B] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Request Re-KYC</span>
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => {
                          setRejectReasonInput(remarksInput);
                          setShowRejectModal(true);
                        }}
                        className="px-3 py-2 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-[#FFFFFF] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject Shop</span>
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => setShowApproveConfirm(true)}
                        className="ml-auto px-4 py-2 rounded-xl bg-[#3B241B] hover:bg-[#291810] text-[#FFFFFF] font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4 text-[#E8D0A8]" />
                        <span>Review &amp; Approve Shop</span>
                      </button>
                    </div>
                  </div>

                  {/* SECTION F: INTERNAL REMARKS & APPROVAL HISTORY */}
                  {isAdmin && (
                    <div className="space-y-2">
                      <h4 className="font-bold text-xs uppercase text-[var(--erp-muted)] flex items-center gap-1.5">
                        <MessageSquarePlus className="w-3.5 h-3.5 text-[#8B643D]" />
                        <span>F1. Internal Admin Remarks ({(fullData?.internalRemarks || []).length})</span>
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
                          className="px-3.5 py-2 rounded-xl bg-[#3B241B] text-[#FFFFFF] font-bold cursor-pointer disabled:opacity-50"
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

                  {/* SECTION F2: COMPLETE SHOP APPROVAL HISTORY */}
                  <div className="space-y-2">
                    <h4 className="font-bold text-xs uppercase text-[var(--erp-muted)] flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-[#8B643D]" />
                      <span>F2. Complete Shop Approval History ({(fullData?.approvalHistory || []).length})</span>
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
                    <div className="text-[10px] text-[var(--erp-muted)] uppercase font-bold">Registered Village (Permanent)</div>
                    <div className="font-bold">{selectedVillageName}</div>
                    <div className="text-[var(--erp-muted)]">
                      {selectedVillageRec?.pincode || fullData?.basicDetails.pincode || '—'} ·{' '}
                      {selectedVillageRec?.district || fullData?.basicDetails.district || 'Rajasthan'}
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

                <div className="p-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[11px] space-y-1">
                  <div className="flex items-center justify-between">
                    <span>KYC Documents Summary:</span>
                    <strong className="font-mono">
                      {uploadedDocsCount} uploaded · {missingRequiredCount} required missing · {optionalMissingCount} optional missing
                    </strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Resulting Account / KYC Status:</span>
                    <strong className="font-mono">
                      Account: APPROVED · KYC: {uploadedDocsCount > 0 ? 'VERIFIED' : 'NOT SUBMITTED'}
                    </strong>
                  </div>
                </div>

                {missingRequiredCount > 0 && (
                  <div className="p-3 rounded-xl border border-amber-400 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 text-[11px] space-y-2">
                    <div className="font-bold">
                      Warning: {missingRequiredCount} mandatory KYC document(s) configured by Admin are missing.
                    </div>
                    {isAdmin ? (
                      <label className="flex items-center gap-2 cursor-pointer font-semibold">
                        <input
                          type="checkbox"
                          checked={overrideMissingRequired}
                          onChange={(e) => setOverrideMissingRequired(e.target.checked)}
                        />
                        <span>Admin Policy Override: Approve this shop despite missing mandatory document(s)</span>
                      </label>
                    ) : (
                      <div>Please upload all mandatory KYC document(s) before approving this shop.</div>
                    )}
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
                    disabled={
                      actionBusy ||
                      (!villageIdInput && !fullData?.basicDetails.village) ||
                      (missingRequiredCount > 0 && (!isAdmin || !overrideMissingRequired))
                    }
                    onClick={() => void handleConfirmApprove()}
                    className="px-4 py-2 rounded-xl bg-[#3B241B] hover:bg-[#291810] text-[#FFFFFF] font-black cursor-pointer disabled:opacity-50"
                  >
                    {actionBusy ? 'Approving...' : 'Confirm & Activate Shop Account'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* PER-DOCUMENT REJECT / CORRECTION REASON MODAL */}
          {docDecisionModal && (
            <div className="fixed inset-0 z-[98] flex items-center justify-center bg-black/70 p-4">
              <div className="w-full max-w-md rounded-2xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-5 space-y-3 shadow-2xl">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black text-[var(--erp-text)]">
                    {docDecisionModal.decision === 'REJECTED' ? 'Reject Document' : 'Request Document Correction'} —{' '}
                    {docDecisionModal.label}
                  </h3>
                  <button type="button" onClick={() => setDocDecisionModal(null)} className="cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={docDecisionReason}
                  onChange={(e) => setDocDecisionReason(e.target.value)}
                  placeholder="Enter mandatory reason / correction instructions..."
                  className="w-full px-3 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDocDecisionModal(null)}
                    className="px-3.5 py-2 rounded-xl border border-[var(--erp-border)] font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!docDecisionReason.trim() || Boolean(reviewingDocId)}
                    onClick={async () => {
                      const ok = await handleReviewSingleDoc(
                        docDecisionModal.docId,
                        docDecisionModal.decision,
                        docDecisionReason.trim()
                      );
                      if (ok) {
                        setDocDecisionModal(null);
                        setDocDecisionReason('');
                      }
                    }}
                    className={`px-4 py-2 rounded-xl text-white font-black cursor-pointer disabled:opacity-50 ${
                      docDecisionModal.decision === 'REJECTED' ? 'bg-rose-700 hover:bg-rose-800' : 'bg-amber-600 hover:bg-amber-700'
                    }`}
                  >
                    {reviewingDocId ? 'Saving...' : 'Save Decision'}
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

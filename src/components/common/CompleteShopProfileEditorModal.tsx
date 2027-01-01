import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Store,
  FileText,
  KeyRound,
  MapPin,
  Calendar,
  History,
  Save,
  Upload,
  Camera,
  Eye,
  Lock,
  Unlock,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  CustomerCategory,
  KycDocType,
  KycDocumentSummary,
  Retailer,
  ShopVisitEntry,
  isAdminRole,
} from '../../types';
import { useApp } from '../../context/AppContext';
import { erpApiFetch } from '../../utils/erpApi';

interface CompleteShopProfileEditorModalProps {
  retailer: Retailer | null;
  isOpen: boolean;
  onClose: () => void;
  onSaved?: (msg: string) => void;
  onNotify?: (msg: string, type?: 'ok' | 'err') => void;
}

interface FullProfilePayload {
  retailer: Retailer;
  account: {
    userId: string;
    username: string;
    status: string;
    isDisabled: boolean;
    mustChangePassword: boolean;
    failedLoginAttempts: number;
    accountLocked: boolean;
    lockedUntil: string | null;
    remainingLockSeconds: number;
    lastLoginAt: string | null;
    lastPasswordResetAt: string | null;
  } | null;
  kycVerificationStatus: string;
  kycDocuments: KycDocumentSummary[];
  visits: ShopVisitEntry[];
  profileAndKycHistory: Array<{
    id: string;
    action: string;
    fieldName?: string;
    oldValue?: string;
    newValue?: string;
    remarks?: string;
    actorName: string;
    actorRole: string;
    timestamp: string;
  }>;
  effectivePermissions: {
    editBasicShopDetails: boolean;
    editShopAddress: boolean;
    editShopGstDetails: boolean;
    editShopCreditLimit: boolean;
    uploadReplaceKycDocs: boolean;
    verifyKycDocs: boolean;
    changeUserIds: boolean;
    resetShopkeeperPasswords: boolean;
    unlockLockedAccounts: boolean;
    changeDefaultSalesman: boolean;
    changeDefaultBeat: boolean;
  };
}

const KYC_UPLOAD_SLOTS: Array<{ docType: KycDocType; label: string; isPhotoOnly?: boolean }> = [
  { docType: 'SHOP_PHOTO', label: 'Shop Front Photo', isPhotoOnly: true },
  { docType: 'SHOP_INTERIOR_PHOTO', label: 'Shop Interior Photo', isPhotoOnly: true },
  { docType: 'OWNER_PHOTO', label: 'Owner Photo', isPhotoOnly: true },
  { docType: 'GST_CERTIFICATE', label: 'GST Certificate' },
  { docType: 'SHOP_REGISTRATION_DOC', label: 'Shop Registration Document' },
  { docType: 'ADDRESS_PROOF', label: 'Address Proof' },
  { docType: 'AADHAAR_FRONT', label: 'Aadhaar Front' },
  { docType: 'AADHAAR_BACK', label: 'Aadhaar Back' },
  { docType: 'PAN_CARD', label: 'PAN Card' },
  { docType: 'IDENTITY_PROOF', label: 'Other Identity Proof' },
  { docType: 'ADDITIONAL_DOC', label: 'Additional Document' },
];

export const CompleteShopProfileEditorModal: React.FC<CompleteShopProfileEditorModalProps> = ({
  retailer,
  isOpen,
  onClose,
  onSaved,
  onNotify,
}) => {
  const {
    currentUser,
    users,
    beats,
    villages,
    fetchProtectedKycBlobUrl,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'BASIC' | 'KYC' | 'LOGIN' | 'ASSIGNMENT' | 'VISITS' | 'HISTORY'>('BASIC');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [payload, setPayload] = useState<FullProfilePayload | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Editable form fields
  const [form, setForm] = useState({
    shopName: '',
    ownerName: '',
    phone: '',
    alternatePhone: '',
    whatsappNumber: '',
    email: '',
    businessType: '',
    billingName: '',
    category: 'RETAILER' as CustomerCategory,
    remarks: '',
    address: '',
    billingAddress: '',
    deliveryAddress: '',
    landmark: '',
    villageId: '',
    village: '',
    tehsil: '',
    district: '',
    state: 'Rajasthan',
    pincode: '',
    gstNumber: '',
    gstRegistrationType: 'UNREGISTERED' as 'REGULAR' | 'COMPOSITION' | 'UNREGISTERED',
    panCard: '',
    aadharCard: '',
    fssaiNumber: '',
    upiId: '',
    creditLimit: 0,
    assignedSalesmanId: '',
    beatId: '',
    defaultRoute: '',
  });
  const [editReason, setEditReason] = useState('');

  // KYC upload / preview state
  const [uploadSlot, setUploadSlot] = useState<KycDocType>('AADHAAR_FRONT');
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{ label: string; url: string; isPdf: boolean } | null>(null);
  const [previewBusyId, setPreviewBusyId] = useState<string | null>(null);

  // Tab 3 Login / Username / Password / Unlock controls
  const [newUsername, setNewUsername] = useState('');
  const [usernameAvailability, setUsernameAvailability] = useState<{ checked: boolean; available: boolean; message: string } | null>(null);
  const [confirmActorPassword, setConfirmActorPassword] = useState('');
  const [usernameChangeReason, setUsernameChangeReason] = useState('');
  const [changingUsername, setChangingUsername] = useState(false);

  const [resetTempPass, setResetTempPass] = useState('');
  const [resetReason, setResetReason] = useState('');
  const [resetBusy, setResetBusy] = useState(false);

  const [unlockReason, setUnlockReason] = useState('');
  const [unlockBusy, setUnlockBusy] = useState(false);

  const salesmen = useMemo(() => users.filter((u) => u.role === 'SALESMAN' && u.status === 'ACTIVE'), [users]);
  const activeVillages = useMemo(() => villages.filter((v) => v.isActive !== false), [villages]);

  const emitMsg = (text: string, type: 'ok' | 'err' = 'ok') => {
    setBanner({ type, text });
    if (onNotify) onNotify(text, type);
    if (type === 'ok' && onSaved) onSaved(text);
  };

  const hydrateFromRetailer = (r: Retailer) => {
    setForm({
      shopName: r.shopName || '',
      ownerName: r.ownerName || '',
      phone: r.phone || '',
      alternatePhone: r.alternatePhone || '',
      whatsappNumber: r.whatsappNumber || '',
      email: r.email || '',
      businessType: r.businessType || 'Retail Kirana Store',
      billingName: r.billingName || r.shopName || '',
      category: (r.category || 'RETAILER') as CustomerCategory,
      remarks: r.remarks || '',
      address: r.address || '',
      billingAddress: r.billingAddress || r.address || '',
      deliveryAddress: r.deliveryAddress || r.address || '',
      landmark: r.landmark || '',
      villageId: r.villageId || '',
      village: r.village || '',
      tehsil: r.tehsil || '',
      district: r.district || '',
      state: r.state || 'Rajasthan',
      pincode: r.pincode || '',
      gstNumber: r.gstNumber || '',
      gstRegistrationType: (r.gstRegistrationType || (r.gstNumber ? 'REGULAR' : 'UNREGISTERED')) as 'REGULAR' | 'COMPOSITION' | 'UNREGISTERED',
      panCard: r.panCard || r.panNumber || '',
      aadharCard: r.aadharCard || r.aadharNumber || '',
      fssaiNumber: r.fssaiNumber || '',
      upiId: r.upiId || '',
      creditLimit: Number(r.creditLimit || 0),
      assignedSalesmanId: r.assignedSalesmanId || '',
      beatId: r.beatId || '',
      defaultRoute: r.defaultRoute || '',
    });
  };

  const loadFullProfile = async (retailerId: string) => {
    setLoading(true);
    setBanner(null);
    try {
      const data = await erpApiFetch<FullProfilePayload>(`/api/shops/${retailerId}/full-profile`);
      setPayload(data);
      hydrateFromRetailer(data.retailer);
      setNewUsername(data.account?.username || data.retailer.loginId || '');
    } catch (err) {
      setBanner({ type: 'err', text: (err as Error).message || 'Failed to load full shop profile.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && retailer) {
      setActiveTab('BASIC');
      setEditReason('');
      setUsernameAvailability(null);
      setConfirmActorPassword('');
      setUsernameChangeReason('');
      setResetTempPass('');
      setResetReason('');
      setUnlockReason('');
      hydrateFromRetailer(retailer);
      void loadFullProfile(retailer.id);
    }
  }, [isOpen, retailer?.id]);

  if (!isOpen || !retailer) return null;

  const isAdmin = isAdminRole(currentUser.role);
  const perms = payload?.effectivePermissions || {
    editBasicShopDetails: isAdmin || Boolean(currentUser.billerPermissions?.editBasicShopDetails),
    editShopAddress: isAdmin || Boolean(currentUser.billerPermissions?.editShopAddress),
    editShopGstDetails: isAdmin || Boolean(currentUser.billerPermissions?.editShopGstDetails),
    editShopCreditLimit: isAdmin || Boolean(currentUser.billerPermissions?.editShopCreditLimit),
    uploadReplaceKycDocs: isAdmin || Boolean(currentUser.billerPermissions?.uploadReplaceKycDocs),
    verifyKycDocs: isAdmin || Boolean(currentUser.billerPermissions?.verifyKycDocs),
    changeUserIds: isAdmin || Boolean(currentUser.billerPermissions?.changeUserIds),
    resetShopkeeperPasswords: isAdmin || Boolean(currentUser.billerPermissions?.resetShopkeeperPasswords),
    unlockLockedAccounts: isAdmin || Boolean(currentUser.billerPermissions?.unlockLockedAccounts),
    changeDefaultSalesman: isAdmin || Boolean(currentUser.billerPermissions?.changeDefaultSalesman),
    changeDefaultBeat: isAdmin || Boolean(currentUser.billerPermissions?.changeDefaultBeat),
  };

  const handleSaveProfileChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin && editReason.trim().length < 3) {
      setBanner({ type: 'err', text: 'Please enter a short audit reason (at least 3 characters) for this shop edit.' });
      return;
    }
    setSaving(true);
    setBanner(null);
    try {
      // Only transmit fields the user is permitted to modify so read-only fields never trigger accidental 403s
      const patch: Record<string, unknown> = {
        reason: editReason.trim() || `Updated by ${currentUser.name}`,
      };
      if (perms.editBasicShopDetails) {
        patch.shopName = form.shopName;
        patch.ownerName = form.ownerName;
        patch.phone = form.phone;
        patch.alternatePhone = form.alternatePhone;
        patch.whatsappNumber = form.whatsappNumber;
        patch.email = form.email;
        patch.businessType = form.businessType;
        patch.billingName = form.billingName;
        patch.category = form.category;
        patch.remarks = form.remarks;
      }
      if (perms.editShopAddress) {
        patch.address = form.address;
        patch.billingAddress = form.billingAddress;
        patch.deliveryAddress = form.deliveryAddress;
        patch.landmark = form.landmark;
        patch.villageId = form.villageId;
        patch.village = form.village;
        patch.tehsil = form.tehsil;
        patch.district = form.district;
        patch.state = form.state;
        patch.pincode = form.pincode;
      }
      if (perms.editShopGstDetails) {
        patch.gstNumber = form.gstNumber;
        patch.gstRegistrationType = form.gstRegistrationType;
        patch.panCard = form.panCard;
        patch.aadharCard = form.aadharCard;
        patch.fssaiNumber = form.fssaiNumber;
        patch.upiId = form.upiId;
      }
      if (perms.editShopCreditLimit) {
        patch.creditLimit = Number(form.creditLimit || 0);
      }
      if (perms.changeDefaultSalesman) {
        patch.assignedSalesmanId = form.assignedSalesmanId;
      }
      if (perms.changeDefaultBeat) {
        patch.beatId = form.beatId;
        patch.defaultRoute = form.defaultRoute;
      }

      const res = await erpApiFetch<{ success: boolean; updatedFields: Array<{ label: string }> }>(
        `/api/shops/${retailer.id}/full-profile`,
        {
          method: 'PUT',
          body: JSON.stringify(patch),
        }
      );
      setEditReason('');
      await loadFullProfile(retailer.id);
      const count = res.updatedFields?.length || 0;
      emitMsg(
        count > 0
          ? `Saved ${count} updated field(s) for ${form.shopName} with full audit trail.`
          : 'No field changes detected.',
        'ok'
      );
    } catch (err) {
      emitMsg((err as Error).message || 'Failed to save shop profile.', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadKycDocForSlot = (docType: KycDocType, file: File | null, resetTarget?: HTMLInputElement) => {
    if (!file || !perms.uploadReplaceKycDocs) return;
    setUploadSlot(docType);
    setUploadingDoc(true);
    setBanner(null);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        if (typeof reader.result === 'string') {
          await erpApiFetch<{ success: boolean }>(
            `/api/retailers/${retailer.id}/kyc-documents`,
            {
              method: 'POST',
              body: JSON.stringify({
                docType,
                dataUrl: reader.result,
                originalName: file.name,
              }),
            }
          );
          await loadFullProfile(retailer.id);
          emitMsg(`Uploaded & AES-256 encrypted ${docType.replace(/_/g, ' ')} (${file.name}).`, 'ok');
        }
      } catch (err) {
        emitMsg((err as Error).message || 'KYC upload failed.', 'err');
      } finally {
        setUploadingDoc(false);
        if (resetTarget) resetTarget.value = '';
      }
    };
    reader.readAsDataURL(file);
  };

  const handleReviewKycDoc = async (doc: KycDocumentSummary, decision: 'VERIFIED' | 'REJECTED') => {
    if (!perms.verifyKycDocs) return;
    const remarks =
      decision === 'REJECTED'
        ? 'Rejected during Shop Details KYC review — please upload a clear document.'
        : 'Verified from Shop Details KYC Documents';
    setUploadingDoc(true);
    setBanner(null);
    try {
      await erpApiFetch<{ success: boolean }>(`/api/kyc/documents/${encodeURIComponent(doc.id)}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, remarks }),
      });
      await loadFullProfile(retailer.id);
      emitMsg(`${doc.docType.replace(/_/g, ' ')} marked ${decision}.`, 'ok');
    } catch (err) {
      emitMsg((err as Error).message || 'Document review failed.', 'err');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handlePreviewKycDoc = async (doc: KycDocumentSummary) => {
    setPreviewBusyId(doc.id);
    try {
      const res = await fetchProtectedKycBlobUrl(doc.id, false);
      if (res && res.url) {
        setPreviewDoc({
          label: `${doc.docType.replace(/_/g, ' ')} — ${doc.originalName}`,
          url: res.url,
          isPdf: doc.mimeType === 'application/pdf',
        });
      } else {
        emitMsg('Could not preview document.', 'err');
      }
    } finally {
      setPreviewBusyId(null);
    }
  };

  const handleCheckUsername = async () => {
    const candidate = newUsername.trim();
    if (!candidate) return;
    try {
      const excludeParam = payload?.account?.userId ? `&excludeUserId=${encodeURIComponent(payload.account.userId)}` : '';
      const res = await erpApiFetch<{ available: boolean; normalized: string; message: string }>(
        `/api/user-ids/check?userId=${encodeURIComponent(candidate)}${excludeParam}`
      );
      setUsernameAvailability({ checked: true, available: res.available, message: res.message });
    } catch (err) {
      setUsernameAvailability({ checked: true, available: false, message: (err as Error).message });
    }
  };

  const handleChangeUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payload?.account?.userId) return;
    setChangingUsername(true);
    setBanner(null);
    try {
      const res = await erpApiFetch<{ success: boolean; message: string; newUserId: string }>(
        `/api/user-ids/${payload.account.userId}/change`,
        {
          method: 'POST',
          body: JSON.stringify({
            newUserId: newUsername.trim(),
            reason: usernameChangeReason.trim(),
            confirmPassword: confirmActorPassword,
          }),
        }
      );
      setConfirmActorPassword('');
      setUsernameChangeReason('');
      await loadFullProfile(retailer.id);
      emitMsg(res.message || `Username updated to ${res.newUserId}.`, 'ok');
    } catch (err) {
      emitMsg((err as Error).message || 'Username update failed.', 'err');
    } finally {
      setChangingUsername(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTempPass.trim()) return;
    setResetBusy(true);
    setBanner(null);
    try {
      await erpApiFetch(`/api/admin/shopkeepers/${retailer.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({
          mode: 'TEMP_PASSWORD',
          tempPassword: resetTempPass.trim(),
          reason: resetReason.trim() || `Password reset by ${currentUser.name}`,
        }),
      });
      setResetTempPass('');
      setResetReason('');
      await loadFullProfile(retailer.id);
      emitMsg('Temporary password set & existing sessions revoked.', 'ok');
    } catch (err) {
      emitMsg((err as Error).message || 'Password reset failed.', 'err');
    } finally {
      setResetBusy(false);
    }
  };

  const handleUnlockAccount = async () => {
    if (!payload?.account?.userId) return;
    setUnlockBusy(true);
    setBanner(null);
    try {
      await erpApiFetch(`/api/security/unlock-account`, {
        method: 'POST',
        body: JSON.stringify({
          userId: payload.account.userId,
          reason: unlockReason.trim() || `Unlocked by ${currentUser.name}`,
        }),
      });
      setUnlockReason('');
      await loadFullProfile(retailer.id);
      emitMsg('Shopkeeper account unlocked successfully.', 'ok');
    } catch (err) {
      emitMsg((err as Error).message || 'Account unlock failed.', 'err');
    } finally {
      setUnlockBusy(false);
    }
  };

  const kycDocs = payload?.kycDocuments || [];
  const visits = payload?.visits || [];
  const history = payload?.profileAndKycHistory || [];
  const acc = payload?.account;
  const kycVerStatus = payload?.kycVerificationStatus || retailer.kycVerificationStatus || 'NOT_SUBMITTED';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4 backdrop-blur-xs overflow-y-auto">
      <div className="w-full max-w-5xl bg-[#FFFFFF] rounded-2xl shadow-2xl border border-[#D9CCBC] overflow-hidden my-4 flex flex-col max-h-[92vh]">
        {/* Dark Chocolate Luxury Header */}
        <div className="bg-[#3B241B] px-5 py-4 text-[#FFFFFF] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#E8D0A8] font-mono">
              <span>{retailer.retailerCode || retailer.id}</span>
              <span>·</span>
              <span>Username: {acc?.username || retailer.loginId || 'Pending'}</span>
              <span>·</span>
              <span>Account: {retailer.status}</span>
              <span>·</span>
              <span>KYC: {kycVerStatus.replace(/_/g, ' ')}</span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-[#FFFFFF] truncate mt-0.5">
              Complete Shop Profile — {retailer.shopName}
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadFullProfile(retailer.id)}
              className="p-2 rounded-lg text-[#E8D0A8] hover:text-white hover:bg-white/10 cursor-pointer"
              title="Refresh Profile"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-[#E8D0A8] hover:text-white hover:bg-white/10 cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 6 Tabs */}
        <div className="px-4 pt-3 bg-[#F3EEE6] border-b border-[#D9CCBC] flex flex-wrap gap-1.5 text-xs font-bold shrink-0">
          {[
            { key: 'BASIC' as const, label: '1. Shop, Address & GST', icon: <Store className="w-3.5 h-3.5" /> },
            { key: 'KYC' as const, label: `2. KYC Documents (${kycDocs.length}/11)`, icon: <FileText className="w-3.5 h-3.5" /> },
            { key: 'LOGIN' as const, label: '3. Login, Username & Lock', icon: <KeyRound className="w-3.5 h-3.5" /> },
            { key: 'ASSIGNMENT' as const, label: '4. Optional Assignment Settings', icon: <MapPin className="w-3.5 h-3.5" /> },
            { key: 'VISITS' as const, label: `5. Visit History (${visits.length})`, icon: <Calendar className="w-3.5 h-3.5" /> },
            { key: 'HISTORY' as const, label: `6. Audit Trail (${history.length})`, icon: <History className="w-3.5 h-3.5" /> },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              className={`px-3.5 py-2 rounded-t-xl border-b-2 inline-flex items-center gap-1.5 transition cursor-pointer ${
                activeTab === t.key
                  ? 'bg-[#FFFFFF] text-[#3B241B] border-[#3B241B]'
                  : 'text-[#66594F] border-transparent hover:text-[#29221E]'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* Status Banner */}
        {banner && (
          <div
            className={`mx-5 mt-3 p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 shrink-0 ${
              banner.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            {banner.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
            <span>{banner.text}</span>
          </div>
        )}

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 bg-[#F7F3ED] text-xs space-y-4">
          {/* TAB 1: BASIC SHOP DETAILS + ADDRESS + GST & CREDIT */}
          {activeTab === 'BASIC' && (
            <form onSubmit={handleSaveProfileChanges} className="space-y-4">
              {/* Group A: Basic Details */}
              <div className="p-4 rounded-xl bg-[#FFFFFF] border border-[#D9CCBC] space-y-3">
                <div className="flex items-center justify-between border-b border-[#F3EEE6] pb-2">
                  <h3 className="font-bold text-sm text-[#29221E]">Basic Shop &amp; Contact Details</h3>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${perms.editBasicShopDetails ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-amber-50 text-amber-900 border border-amber-200'}`}>
                    {perms.editBasicShopDetails ? 'Editable' : 'Read-Only (Needs Admin Grant)'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-[#29221E] mb-1">Shop Name</label>
                    <input type="text" disabled={!perms.editBasicShopDetails} value={form.shopName} onChange={(e) => setForm({ ...form, shopName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] bg-white disabled:bg-[#F3EEE6]" />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#29221E] mb-1">Owner Name</label>
                    <input type="text" disabled={!perms.editBasicShopDetails} value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] bg-white disabled:bg-[#F3EEE6]" />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#29221E] mb-1">Mobile Number</label>
                    <input type="tel" disabled={!perms.editBasicShopDetails} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })} className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] font-mono bg-white disabled:bg-[#F3EEE6]" />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#29221E] mb-1">WhatsApp Number</label>
                    <input type="tel" disabled={!perms.editBasicShopDetails} value={form.whatsappNumber} onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value.replace(/\D/g, '').slice(0, 10) })} className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] font-mono bg-white disabled:bg-[#F3EEE6]" />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#29221E] mb-1">Alternate Mobile</label>
                    <input type="tel" disabled={!perms.editBasicShopDetails} value={form.alternatePhone} onChange={(e) => setForm({ ...form, alternatePhone: e.target.value.replace(/\D/g, '').slice(0, 10) })} className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] font-mono bg-white disabled:bg-[#F3EEE6]" />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#29221E] mb-1">Email</label>
                    <input type="email" disabled={!perms.editBasicShopDetails} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] bg-white disabled:bg-[#F3EEE6]" />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#29221E] mb-1">Business Type</label>
                    <input type="text" disabled={!perms.editBasicShopDetails} value={form.businessType} onChange={(e) => setForm({ ...form, businessType: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] bg-white disabled:bg-[#F3EEE6]" />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#29221E] mb-1">Billing Name</label>
                    <input type="text" disabled={!perms.editBasicShopDetails} value={form.billingName} onChange={(e) => setForm({ ...form, billingName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] bg-white disabled:bg-[#F3EEE6]" />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#29221E] mb-1">Category</label>
                    <select disabled={!perms.editBasicShopDetails} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as CustomerCategory })} className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] bg-white disabled:bg-[#F3EEE6]">
                      <option value="RETAILER">Retailer</option>
                      <option value="WHOLESALE">Wholesale</option>
                      <option value="WHOLESALER">Wholesaler</option>
                      <option value="SUPER_STOCKIST">Super Stockist</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Group B: Address & Permanent Village */}
              <div className="p-4 rounded-xl bg-[#FFFFFF] border border-[#D9CCBC] space-y-3">
                <div className="flex items-center justify-between border-b border-[#F3EEE6] pb-2">
                  <h3 className="font-bold text-sm text-[#29221E]">Shop Address &amp; Registered Village</h3>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${perms.editShopAddress ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-amber-50 text-amber-900 border border-amber-200'}`}>
                    {perms.editShopAddress ? 'Editable' : 'Read-Only (Needs Admin Grant)'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-[#29221E] mb-1">Complete Shop Address</label>
                    <input type="text" disabled={!perms.editShopAddress} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] bg-white disabled:bg-[#F3EEE6]" />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#29221E] mb-1">Registered Village (Permanent Location)</label>
                    <select
                      disabled={!perms.editShopAddress}
                      value={form.villageId}
                      onChange={(e) => {
                        const v = activeVillages.find((x) => x.id === e.target.value);
                        setForm({
                          ...form,
                          villageId: e.target.value,
                          village: v?.name || form.village,
                          district: v?.district || form.district,
                          pincode: v?.pincode || form.pincode,
                        });
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] bg-white disabled:bg-[#F3EEE6]"
                    >
                      <option value="">{form.village || 'Select Village'}</option>
                      {activeVillages.map((v) => (
                        <option key={v.id} value={v.id}>{v.name} {v.pincode ? `(${v.pincode})` : ''}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#29221E] mb-1">PIN Code</label>
                    <input type="text" maxLength={6} disabled={!perms.editShopAddress} value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) })} className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] font-mono bg-white disabled:bg-[#F3EEE6]" />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#29221E] mb-1">District</label>
                    <input type="text" disabled={!perms.editShopAddress} value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] bg-white disabled:bg-[#F3EEE6]" />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#29221E] mb-1">State</label>
                    <input type="text" disabled={!perms.editShopAddress} value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] bg-white disabled:bg-[#F3EEE6]" />
                  </div>
                </div>
              </div>

              {/* Group C: GST, Tax & Credit Limit */}
              <div className="p-4 rounded-xl bg-[#FFFFFF] border border-[#D9CCBC] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F3EEE6] pb-2">
                  <h3 className="font-bold text-sm text-[#29221E]">GST / Tax &amp; Credit Limit</h3>
                  <div className="flex gap-1.5">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${perms.editShopGstDetails ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-amber-50 text-amber-900 border border-amber-200'}`}>
                      GST: {perms.editShopGstDetails ? 'Editable' : 'Locked'}
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${perms.editShopCreditLimit ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-amber-50 text-amber-900 border border-amber-200'}`}>
                      Credit Limit: {perms.editShopCreditLimit ? 'Editable' : 'Locked'}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-[#29221E] mb-1">GST Number</label>
                    <input type="text" disabled={!perms.editShopGstDetails} value={form.gstNumber} onChange={(e) => setForm({ ...form, gstNumber: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] font-mono uppercase bg-white disabled:bg-[#F3EEE6]" />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#29221E] mb-1">PAN Card</label>
                    <input type="text" disabled={!perms.editShopGstDetails} value={form.panCard} onChange={(e) => setForm({ ...form, panCard: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] font-mono uppercase bg-white disabled:bg-[#F3EEE6]" />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#29221E] mb-1">Approved Credit Limit (₹)</label>
                    <input type="number" min={0} disabled={!perms.editShopCreditLimit} value={form.creditLimit} onChange={(e) => setForm({ ...form, creditLimit: Number(e.target.value || 0) })} className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] font-mono font-bold bg-white disabled:bg-[#F3EEE6]" />
                  </div>
                </div>
              </div>

              {/* Save Footer with Audit Reason */}
              <div className="p-4 rounded-xl bg-[#FFFFFF] border border-[#D9CCBC] flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="flex-1">
                  <label className="block font-bold text-[#29221E] mb-1">
                    Audit Reason for Change {!isAdmin && '*'}
                  </label>
                  <input
                    type="text"
                    required={!isAdmin}
                    value={editReason}
                    onChange={(e) => setEditReason(e.target.value)}
                    placeholder="e.g. Updated shopkeeper mobile number & market address"
                    className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] bg-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-[#3B241B] hover:bg-[#5A3828] disabled:opacity-50 text-white font-bold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Saving...' : 'Save Permitted Changes'}</span>
                </button>
              </div>
            </form>
          )}

          {/* TAB 2: ENCRYPTED KYC DOCUMENTS (ALL 11 DOCUMENT SLOTS WITH UPLOAD, CAMERA, PREVIEW, REPLACE, VERIFY) */}
          {activeTab === 'KYC' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#FFFFFF] border border-[#D9CCBC] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-bold text-sm text-[#29221E]">Shop Details → KYC Documents (All 11 Document Types)</h3>
                  <p className="text-[11px] text-[#66594F]">
                    Account Status: <strong>{retailer.status}</strong> · KYC Verification Status:{' '}
                    <strong className="text-[#3B241B]">{kycVerStatus.replace(/_/g, ' ')}</strong> · Uploaded:{' '}
                    <strong className="font-mono">{kycDocs.length} / {KYC_UPLOAD_SLOTS.length}</strong>
                  </p>
                </div>
                {!perms.uploadReplaceKycDocs && (
                  <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-bold">
                    Upload Locked (Requires uploadReplaceKycDocs permission)
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {KYC_UPLOAD_SLOTS.map((slot) => {
                  const doc = kycDocs.find((d) => d.docType === slot.docType);
                  const acceptAttr = slot.isPhotoOnly
                    ? 'image/jpeg,image/png,image/webp'
                    : 'image/jpeg,image/png,image/webp,application/pdf';
                  const isBusySlot = uploadingDoc && uploadSlot === slot.docType;

                  return (
                    <div
                      key={slot.docType}
                      className="p-3.5 rounded-xl bg-[#FFFFFF] border border-[#D9CCBC] flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-bold text-[#29221E] text-xs">{slot.label}</p>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                              doc?.status === 'VERIFIED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : doc?.status === 'REJECTED' || doc?.status === 'RESUBMIT_REQUIRED'
                                ? 'bg-rose-100 text-rose-800'
                                : doc
                                ? 'bg-sky-100 text-sky-800'
                                : 'bg-[#F3EEE6] text-[#66594F]'
                            }`}
                          >
                            {doc ? doc.status : 'NOT UPLOADED'}
                          </span>
                        </div>
                        {doc ? (
                          <div className="text-[10px] text-[#66594F] space-y-0.5">
                            <p className="truncate font-semibold text-[#29221E]">{doc.originalName}</p>
                            <p className="font-mono">
                              Uploaded: {new Date(doc.uploadedAt).toLocaleString('en-IN')}
                              {doc.uploadedByName ? ` · By ${doc.uploadedByName}` : ''}
                            </p>
                            {doc.remarks && (
                              <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">
                                {doc.remarks}
                              </p>
                            )}
                          </div>
                        ) : (
                          <p className="text-[10px] text-[#66594F]">No file uploaded yet.</p>
                        )}
                      </div>

                      <div className="space-y-1.5 pt-2 border-t border-[#F3EEE6]">
                        {perms.uploadReplaceKycDocs && (
                          <div className="flex gap-1.5">
                            <label className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#BFAE9B] bg-[#F7F3ED] hover:bg-[#E8D0A8]/40 text-[#3B241B] font-bold text-[10px] inline-flex items-center justify-center gap-1 cursor-pointer">
                              <Upload className="w-3 h-3" />
                              <span>{isBusySlot ? 'Uploading...' : doc ? 'Replace File' : 'Upload File'}</span>
                              <input
                                type="file"
                                accept={acceptAttr}
                                className="hidden"
                                disabled={uploadingDoc}
                                onChange={(e) => handleUploadKycDocForSlot(slot.docType, e.target.files?.[0] || null, e.target)}
                              />
                            </label>
                            <label className="px-2.5 py-1.5 rounded-lg border border-[#BFAE9B] bg-white hover:bg-[#F3EEE6] text-[#3B241B] font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer">
                              <Camera className="w-3 h-3" />
                              <span>Camera</span>
                              <input
                                type="file"
                                accept="image/*"
                                capture={slot.docType === 'OWNER_PHOTO' ? 'user' : 'environment'}
                                className="hidden"
                                disabled={uploadingDoc}
                                onChange={(e) => handleUploadKycDocForSlot(slot.docType, e.target.files?.[0] || null, e.target)}
                              />
                            </label>
                          </div>
                        )}
                        {doc && (
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              disabled={previewBusyId === doc.id}
                              onClick={() => void handlePreviewKycDoc(doc)}
                              className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#3B241B] hover:bg-[#5A3828] text-white font-semibold text-[10px] inline-flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              <span>{previewBusyId === doc.id ? '...' : 'Preview'}</span>
                            </button>
                            {perms.verifyKycDocs && (
                              <>
                                <button
                                  type="button"
                                  disabled={uploadingDoc || doc.status === 'VERIFIED'}
                                  onClick={() => void handleReviewKycDoc(doc, 'VERIFIED')}
                                  className="px-2 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[10px] cursor-pointer disabled:opacity-45"
                                >
                                  Verify
                                </button>
                                <button
                                  type="button"
                                  disabled={uploadingDoc}
                                  onClick={() => void handleReviewKycDoc(doc, 'REJECTED')}
                                  className="px-2 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-bold text-[10px] cursor-pointer disabled:opacity-45"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: LOGIN, UNIQUE USERNAME, PASSWORD & LOCK STATUS */}
          {activeTab === 'LOGIN' && (
            <div className="space-y-4">
              {/* Account Security Overview */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-[#FFFFFF] border border-[#D9CCBC]">
                  <span className="text-[10px] font-bold uppercase text-[#66594F] block">Account Status</span>
                  <span className="font-bold text-sm text-[#29221E]">{retailer.status}</span>
                </div>
                <div className="p-3.5 rounded-xl bg-[#FFFFFF] border border-[#D9CCBC]">
                  <span className="text-[10px] font-bold uppercase text-[#66594F] block">KYC Verification</span>
                  <span className="font-bold text-sm text-[#3B241B]">{kycVerStatus.replace(/_/g, ' ')}</span>
                </div>
                <div className="p-3.5 rounded-xl bg-[#FFFFFF] border border-[#D9CCBC]">
                  <span className="text-[10px] font-bold uppercase text-[#66594F] block">Failed Login Attempts</span>
                  <span className="font-mono font-bold text-sm text-[#29221E]">{acc?.failedLoginAttempts ?? 0}</span>
                </div>
                <div className="p-3.5 rounded-xl bg-[#FFFFFF] border border-[#D9CCBC]">
                  <span className="text-[10px] font-bold uppercase text-[#66594F] block">Account Lock Status</span>
                  <span className={`font-bold text-sm ${acc?.accountLocked ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {acc?.accountLocked ? 'LOCKED (24h)' : 'UNLOCKED'}
                  </span>
                </div>
              </div>

              {/* Change Unique Username */}
              <form onSubmit={handleChangeUsername} className="p-4 rounded-xl bg-[#FFFFFF] border border-[#D9CCBC] space-y-3">
                <div className="flex items-center justify-between border-b border-[#F3EEE6] pb-2">
                  <h3 className="font-bold text-sm text-[#29221E]">Change Unique Shopkeeper Username</h3>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${perms.changeUserIds ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-amber-50 text-amber-900 border border-amber-200'}`}>
                    {perms.changeUserIds ? 'Permitted' : 'Locked'}
                  </span>
                </div>
                <p className="text-[11px] text-[#66594F]">
                  Changing Username keeps Internal Shop ID (<span className="font-mono">{retailer.id}</span>) and all orders, ledger &amp; visit history intact while immediately deactivating the old username.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-[#29221E] mb-1">New Unique Username</label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        disabled={!perms.changeUserIds || !acc}
                        value={newUsername}
                        onChange={(e) => {
                          setNewUsername(e.target.value);
                          setUsernameAvailability(null);
                        }}
                        className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] font-mono bg-white disabled:bg-[#F3EEE6]"
                      />
                      <button
                        type="button"
                        disabled={!perms.changeUserIds}
                        onClick={() => void handleCheckUsername()}
                        className="px-3 py-2 rounded-lg bg-[#F3EEE6] border border-[#D9CCBC] font-bold text-[#3B241B] cursor-pointer shrink-0"
                      >
                        Check
                      </button>
                    </div>
                    {usernameAvailability && (
                      <p className={`text-[11px] mt-1 font-semibold ${usernameAvailability.available ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {usernameAvailability.message}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block font-semibold text-[#29221E] mb-1">Your Password (Re-Auth) *</label>
                    <input
                      type="password"
                      required
                      disabled={!perms.changeUserIds || !acc}
                      value={confirmActorPassword}
                      onChange={(e) => setConfirmActorPassword(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] bg-white disabled:bg-[#F3EEE6]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#29221E] mb-1">Reason *</label>
                    <input
                      type="text"
                      required
                      disabled={!perms.changeUserIds || !acc}
                      value={usernameChangeReason}
                      onChange={(e) => setUsernameChangeReason(e.target.value)}
                      placeholder="e.g. Shopkeeper requested simpler username"
                      className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] bg-white disabled:bg-[#F3EEE6]"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={!perms.changeUserIds || !acc || changingUsername}
                    className="px-4 py-2 rounded-xl bg-[#3B241B] hover:bg-[#5A3828] disabled:opacity-40 text-white font-bold cursor-pointer"
                  >
                    {changingUsername ? 'Updating Username...' : 'Update Unique Username'}
                  </button>
                </div>
              </form>

              {/* Reset Password + Unlock Locked Account */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <form onSubmit={handleResetPassword} className="p-4 rounded-xl bg-[#FFFFFF] border border-[#D9CCBC] space-y-3">
                  <h3 className="font-bold text-sm text-[#29221E]">Reset Shopkeeper Password</h3>
                  <input
                    type="text"
                    disabled={!perms.resetShopkeeperPasswords}
                    value={resetTempPass}
                    onChange={(e) => setResetTempPass(e.target.value)}
                    placeholder="New temporary password (min 8 chars)"
                    className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] font-mono bg-white disabled:bg-[#F3EEE6]"
                  />
                  <input
                    type="text"
                    disabled={!perms.resetShopkeeperPasswords}
                    value={resetReason}
                    onChange={(e) => setResetReason(e.target.value)}
                    placeholder="Reset reason"
                    className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] bg-white disabled:bg-[#F3EEE6]"
                  />
                  <button
                    type="submit"
                    disabled={!perms.resetShopkeeperPasswords || resetBusy || !resetTempPass.trim()}
                    className="px-4 py-2 rounded-xl bg-[#3B241B] hover:bg-[#5A3828] disabled:opacity-40 text-white font-bold cursor-pointer"
                  >
                    {resetBusy ? 'Resetting...' : 'Set Temporary Password'}
                  </button>
                </form>

                <div className="p-4 rounded-xl bg-[#FFFFFF] border border-[#D9CCBC] space-y-3">
                  <h3 className="font-bold text-sm text-[#29221E]">Unlock 24h Security Lock</h3>
                  <p className="text-[11px] text-[#66594F]">
                    {acc?.accountLocked
                      ? `Account is currently locked until ${acc.lockedUntil || '24h expiry'}.`
                      : 'Account is currently unlocked and able to sign in.'}
                  </p>
                  <input
                    type="text"
                    disabled={!perms.unlockLockedAccounts || !acc?.accountLocked}
                    value={unlockReason}
                    onChange={(e) => setUnlockReason(e.target.value)}
                    placeholder="Unlock reason for security log"
                    className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] bg-white disabled:bg-[#F3EEE6]"
                  />
                  <button
                    type="button"
                    disabled={!perms.unlockLockedAccounts || !acc?.accountLocked || unlockBusy}
                    onClick={() => void handleUnlockAccount()}
                    className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {acc?.accountLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                    <span>{unlockBusy ? 'Unlocking...' : 'Unlock Account'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: OPTIONAL SALESMAN & AREA (NEVER MANDATORY) */}
          {activeTab === 'ASSIGNMENT' && (
            <form onSubmit={handleSaveProfileChanges} className="space-y-4">
              <div className="p-4 rounded-xl bg-[#FFFFFF] border border-[#D9CCBC] space-y-3">
                <div className="p-3 rounded-xl bg-[#F3EEE6] border border-[#D9CCBC] text-[#3B241B]">
                  <p className="font-bold">Optional Default Salesman, Beat &amp; Route</p>
                  <p className="text-[11px] mt-0.5 text-[#66594F]">
                    These fields are completely optional and may remain blank. Any Salesman can dynamically visit this shop and changing defaults here will NEVER alter historical Salesman visit records.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-[#29221E] mb-1">
                      Optional Default Salesman {!perms.changeDefaultSalesman && '(Locked)'}
                    </label>
                    <select
                      disabled={!perms.changeDefaultSalesman}
                      value={form.assignedSalesmanId}
                      onChange={(e) => setForm({ ...form, assignedSalesmanId: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] bg-white disabled:bg-[#F3EEE6]"
                    >
                      <option value="">— None (Dynamic Visits Only)</option>
                      {salesmen.map((s) => (
                        <option key={s.id} value={s.id}>{s.name} ({s.employeeId || s.phone})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#29221E] mb-1">
                      Optional Default Beat {!perms.changeDefaultBeat && '(Locked)'}
                    </label>
                    <select
                      disabled={!perms.changeDefaultBeat}
                      value={form.beatId}
                      onChange={(e) => setForm({ ...form, beatId: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] bg-white disabled:bg-[#F3EEE6]"
                    >
                      <option value="">— None (Dynamic Beat)</option>
                      {beats.map((b) => (
                        <option key={b.id} value={b.id}>{b.name} ({b.dayOfWeek})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#29221E] mb-1">
                      Optional Default Route {!perms.changeDefaultBeat && '(Locked)'}
                    </label>
                    <input
                      type="text"
                      disabled={!perms.changeDefaultBeat}
                      value={form.defaultRoute}
                      onChange={(e) => setForm({ ...form, defaultRoute: e.target.value })}
                      placeholder="e.g. Sojat Highway Route"
                      className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] bg-white disabled:bg-[#F3EEE6]"
                    />
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-2 border-t border-[#F3EEE6]">
                  <div className="flex-1">
                    <label className="block font-semibold text-[#29221E] mb-1">Audit Reason {!isAdmin && '*'}</label>
                    <input
                      type="text"
                      required={!isAdmin}
                      value={editReason}
                      onChange={(e) => setEditReason(e.target.value)}
                      placeholder="Reason for updating optional default assignment"
                      className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] bg-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={saving || (!perms.changeDefaultSalesman && !perms.changeDefaultBeat)}
                    className="px-5 py-2.5 rounded-xl bg-[#3B241B] hover:bg-[#5A3828] disabled:opacity-40 text-white font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>{saving ? 'Saving...' : 'Save Optional Assignment'}</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* TAB 5: DYNAMIC SALESMAN VISIT HISTORY */}
          {activeTab === 'VISITS' && (
            <div className="p-4 rounded-xl bg-[#FFFFFF] border border-[#D9CCBC] space-y-3">
              <div className="flex items-center justify-between border-b border-[#F3EEE6] pb-2">
                <div>
                  <h3 className="font-bold text-sm text-[#29221E]">Dynamic Shop Visit History ({visits.length})</h3>
                  <p className="text-[11px] text-[#66594F]">
                    Preserves every actual visiting Salesman, Beat/Route, Purpose, Status, Order Ref, and Remarks independently of shop defaults.
                  </p>
                </div>
              </div>
              {visits.length === 0 ? (
                <p className="py-6 text-center text-[#66594F]">No visits recorded for this shop yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F3EEE6] text-[#66594F] border-b border-[#D9CCBC]">
                        <th className="py-2 px-3">Date</th>
                        <th className="py-2 px-3">Actual Visiting Salesman</th>
                        <th className="py-2 px-3">Actual Beat / Route</th>
                        <th className="py-2 px-3">Purpose</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-3">Order Ref</th>
                        <th className="py-2 px-3">Remarks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F3EEE6]">
                      {visits.map((v) => (
                        <tr key={v.id} className="hover:bg-[#F7F3ED]">
                          <td className="py-2.5 px-3 font-mono whitespace-nowrap">{v.visitDate}</td>
                          <td className="py-2.5 px-3 font-bold text-[#29221E]">
                            <span className="inline-flex items-center gap-1">
                              <UserCheck className="w-3.5 h-3.5 text-[#3B241B]" />
                              {v.salesmanName}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-[#29221E]">
                            {[v.actualBeatName, v.actualRouteName].filter(Boolean).join(' / ') || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-[#66594F]">{v.visitPurpose || 'Regular Visit'}</td>
                          <td className="py-2.5 px-3 font-semibold text-[#3B241B]">
                            {(v.result || v.visitStatus || 'COMPLETED').replace(/_/g, ' ')}
                          </td>
                          <td className="py-2.5 px-3 font-mono">{v.orderReference || '—'}</td>
                          <td className="py-2.5 px-3 text-[#66594F] max-w-[220px] truncate" title={v.remarks || v.notes || ''}>
                            {v.remarks || v.notes || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 6: COMPLETE AUDIT & CHANGE HISTORY */}
          {activeTab === 'HISTORY' && (
            <div className="p-4 rounded-xl bg-[#FFFFFF] border border-[#D9CCBC] space-y-3">
              <h3 className="font-bold text-sm text-[#29221E] flex items-center gap-2 border-b border-[#F3EEE6] pb-2">
                <ShieldCheck className="w-4 h-4 text-[#3B241B]" />
                <span>Shop Profile &amp; KYC Change History ({history.length})</span>
              </h3>
              {history.length === 0 ? (
                <p className="py-6 text-center text-[#66594F]">No change history logged yet.</p>
              ) : (
                <div className="divide-y divide-[#F3EEE6] max-h-[55vh] overflow-y-auto">
                  {history.map((h) => (
                    <div key={h.id} className="py-2.5 flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <p className="font-bold text-[#29221E]">
                          {h.fieldName ? `${h.fieldName}: "${h.oldValue || '—'}" → "${h.newValue || '—'}"` : h.action}
                        </p>
                        {h.remarks && <p className="text-[11px] text-[#66594F]">Reason / Note: {h.remarks}</p>}
                        <p className="text-[10px] text-[#66594F]">
                          By <strong>{h.actorName}</strong> ({h.actorRole})
                        </p>
                      </div>
                      <span className="font-mono text-[10px] text-[#66594F] shrink-0">
                        {h.timestamp ? new Date(h.timestamp).toLocaleString('en-IN') : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Authenticated KYC Preview Lightbox */}
      {previewDoc && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4" onClick={() => setPreviewDoc(null)}>
          <div className="w-full max-w-3xl bg-white rounded-2xl overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="px-4 py-3 bg-[#3B241B] text-white flex items-center justify-between text-xs font-bold">
              <span className="truncate">{previewDoc.label}</span>
              <button type="button" onClick={() => setPreviewDoc(null)} className="text-[#E8D0A8] hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[#F7F3ED] flex items-center justify-center max-h-[75vh] overflow-auto">
              {previewDoc.isPdf ? (
                <iframe src={previewDoc.url} title={previewDoc.label} className="w-full h-[65vh] rounded-lg border border-[#D9CCBC]" />
              ) : (
                <img src={previewDoc.url} alt={previewDoc.label} className="max-h-[68vh] w-auto rounded-lg object-contain" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

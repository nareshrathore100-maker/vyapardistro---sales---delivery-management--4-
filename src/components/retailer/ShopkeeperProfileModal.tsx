import React, { useEffect, useState } from 'react';
import {
  X,
  Store,
  ShieldCheck,
  CheckCircle2,
  FileText,
  Upload,
  Camera,
  MapPin,
  Eye,
  Clock,
  Calendar,
  UserCheck,
  RefreshCw,
} from 'lucide-react';
import { KycDocType, KycDocumentSummary, Retailer, ShopVisitEntry } from '../../types';
import { useApp } from '../../context/AppContext';
import { SafeImage } from '../common/SafeImage';
import { erpApiFetch } from '../../utils/erpApi';
import {
  NativePermissionStatus,
  captureForegroundLocation,
  getPermissionSnapshot,
  isNativeAndroidApp,
  pickDocumentsNative,
} from '../../services/androidPermissions';
import { PermissionRationaleModal } from '../common/PermissionRationaleModal';

interface ShopkeeperProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  retailer: Retailer;
}

interface MyProfileResponse {
  retailer: Retailer;
  account: {
    userId: string;
    username: string;
    accountStatus: string;
    kycVerificationStatus: string;
    defaultBeatName: string;
    defaultRoute: string;
    defaultSalesmanName: string;
  };
  kycDocuments: KycDocumentSummary[];
  visits: ShopVisitEntry[];
}

const SELF_UPLOAD_DOC_TYPES: Array<{ value: KycDocType; label: string; isPhotoOnly?: boolean }> = [
  { value: 'SHOP_PHOTO', label: 'Shop Front Photo', isPhotoOnly: true },
  { value: 'SHOP_INTERIOR_PHOTO', label: 'Shop Interior Photo', isPhotoOnly: true },
  { value: 'OWNER_PHOTO', label: 'Owner Photo', isPhotoOnly: true },
  { value: 'GST_CERTIFICATE', label: 'GST Certificate' },
  { value: 'SHOP_REGISTRATION_DOC', label: 'Shop Registration Document' },
  { value: 'ADDRESS_PROOF', label: 'Address Proof' },
  { value: 'AADHAAR_FRONT', label: 'Aadhaar Front' },
  { value: 'AADHAAR_BACK', label: 'Aadhaar Back' },
  { value: 'PAN_CARD', label: 'PAN Card' },
  { value: 'IDENTITY_PROOF', label: 'Other Identity Proof' },
  { value: 'ADDITIONAL_DOC', label: 'Additional Document' },
];

export const ShopkeeperProfileModal: React.FC<ShopkeeperProfileModalProps> = ({
  isOpen,
  onClose,
  retailer,
}) => {
  const {
    requestProfileEdit,
    shopkeeperRestrictions,
    publicVillages,
    villages,
    language,
    fetchProtectedKycBlobUrl,
  } = useApp();
  const isHindi = language === 'hi';
  const todayStr = new Date().toISOString().slice(0, 10);
  const profileRestriction = shopkeeperRestrictions.find(
    (r) =>
      r.retailerId === retailer.id &&
      r.isActive &&
      (!r.expiryDate || r.expiryDate >= todayStr) &&
      (r.rightKey === 'PROFILE_EDITING' || r.rightKey === 'ACCOUNT_RESTRICTED')
  );

  const masterVillages = villages.length > 0 ? villages.filter((v) => v.isActive !== false) : publicVillages;

  const [activeTab, setActiveTab] = useState<'OVERVIEW' | 'VISITS' | 'EDIT_REQUEST'>('OVERVIEW');
  const [profileData, setProfileData] = useState<MyProfileResponse | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);

  // KYC Upload & Preview
  const [uploadDocType, setUploadDocType] = useState<KycDocType>('AADHAAR_FRONT');
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{ label: string; url: string; isPdf: boolean } | null>(null);
  const [previewBusyId, setPreviewBusyId] = useState<string | null>(null);

  // Edit Request Form State
  const [shopName, setShopName] = useState(retailer.shopName || '');
  const [ownerName, setOwnerName] = useState(retailer.ownerName || '');
  const [phone, setPhone] = useState(retailer.phone || '');
  const [whatsappNumber, setWhatsappNumber] = useState(retailer.whatsappNumber || '');
  const [alternatePhone, setAlternatePhone] = useState(retailer.alternatePhone || '');
  const [email, setEmail] = useState(retailer.email || '');
  const [address, setAddress] = useState(retailer.address || '');
  const [villageId, setVillageId] = useState(retailer.villageId || '');
  const [village, setVillage] = useState(retailer.village || '');
  const [tehsil, setTehsil] = useState(retailer.tehsil || '');
  const [district, setDistrict] = useState(retailer.district || '');
  const [stateName, setStateName] = useState(retailer.state || 'Rajasthan');
  const [pincode, setPincode] = useState(retailer.pincode || '');
  const [gstNumber, setGstNumber] = useState(retailer.gstNumber || '');
  const [businessType, setBusinessType] = useState(retailer.businessType || 'Retail Kirana Store');
  const [billingName, setBillingName] = useState(retailer.billingName || retailer.shopName);
  const [billingAddress, setBillingAddress] = useState(retailer.billingAddress || retailer.address);
  const [deliveryAddress, setDeliveryAddress] = useState(retailer.deliveryAddress || retailer.address);
  const [upiId, setUpiId] = useState(retailer.upiId || '');
  const [fssaiNumber, setFssaiNumber] = useState(retailer.fssaiNumber || '');
  const [reason, setReason] = useState('');
  const [supportingDocUrl, setSupportingDocUrl] = useState<string | undefined>(undefined);
  const [supportingDocName, setSupportingDocName] = useState<string>('');
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [locRationaleOpen, setLocRationaleOpen] = useState(false);
  const [locPermStatus, setLocPermStatus] = useState<NativePermissionStatus>('prompt');

  const loadMyProfile = async () => {
    setLoadingProfile(true);
    try {
      const data = await erpApiFetch<MyProfileResponse>('/api/shopkeeper/my-profile');
      setProfileData(data);
    } catch {
      // fallback to props
    } finally {
      setLoadingProfile(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void loadMyProfile();
    }
  }, [isOpen, retailer.id]);

  if (!isOpen) return null;

  const liveRet = profileData?.retailer || retailer;
  const kycDocs = profileData?.kycDocuments || retailer.kycDocuments || [];
  const visits = profileData?.visits || [];
  const kycVerStatus =
    profileData?.account.kycVerificationStatus ||
    liveRet.kycVerificationStatus ||
    (kycDocs.length === 0 ? 'NOT_SUBMITTED' : 'PENDING_VERIFICATION');

  const handleOpenPreview = async (doc: KycDocumentSummary) => {
    setPreviewBusyId(doc.id);
    try {
      const res = await fetchProtectedKycBlobUrl(doc.id, false);
      if (res && res.url) {
        setPreviewDoc({
          label: `${doc.docType} — ${doc.originalName}`,
          url: res.url,
          isPdf: doc.mimeType === 'application/pdf',
        });
      }
    } finally {
      setPreviewBusyId(null);
    }
  };

  const handleSelfUploadKyc = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const handleUploadSlotFile = (docType: KycDocType, file: File | null, resetEl?: HTMLInputElement) => {
      if (!file) return;
      setUploadDocType(docType);
      setUploadingDoc(true);
      setUploadMsg(null);
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          if (typeof reader.result === 'string') {
            await erpApiFetch<{ success: boolean }>(
              `/api/retailers/${liveRet.id}/kyc-documents`,
              {
                method: 'POST',
                body: JSON.stringify({
                  docType,
                  dataUrl: reader.result,
                  originalName: file.name,
                }),
              }
            );
            setUploadMsg(
              isHindi
                ? `${docType.replace(/_/g, ' ')} सुरक्षित रूप से अपलोड हो गया।`
                : `${docType.replace(/_/g, ' ')} (${file.name}) uploaded & AES-256 encrypted securely.`
            );
            await loadMyProfile();
          }
        } catch (err) {
          setUploadMsg((err as Error).message || 'Upload failed.');
        } finally {
          setUploadingDoc(false);
          if (resetEl) resetEl.value = '';
        }
      };
      reader.readAsDataURL(file);
    };
    handleUploadSlotFile(uploadDocType, file, e.target);
  };

  const handleSelfUploadForSlot = (docType: KycDocType, file: File | null, resetEl?: HTMLInputElement) => {
    if (!file) return;
    setUploadDocType(docType);
    setUploadingDoc(true);
    setUploadMsg(null);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        if (typeof reader.result === 'string') {
          await erpApiFetch<{ success: boolean }>(
            `/api/retailers/${liveRet.id}/kyc-documents`,
            {
              method: 'POST',
              body: JSON.stringify({
                docType,
                dataUrl: reader.result,
                originalName: file.name,
              }),
            }
          );
          setUploadMsg(
            isHindi
              ? `${docType.replace(/_/g, ' ')} सुरक्षित रूप से अपलोड हो गया।`
              : `${docType.replace(/_/g, ' ')} (${file.name}) uploaded & AES-256 encrypted securely.`
          );
          await loadMyProfile();
        }
      } catch (err) {
        setUploadMsg((err as Error).message || 'Upload failed.');
      } finally {
        setUploadingDoc(false);
        if (resetEl) resetEl.value = '';
      }
    };
    reader.readAsDataURL(file);
  };

  const runCaptureShopGps = async () => {
    setGpsBusy(true);
    setGpsStatus(null);
    const res = await captureForegroundLocation({ timeoutMs: 10000, enableHighAccuracy: true });
    setGpsBusy(false);
    if (res.ok && res.position) {
      const coordTag = `[GPS: ${res.position.lat.toFixed(5)}, ${res.position.lng.toFixed(5)}]`;
      setDeliveryAddress((prev) =>
        prev.includes('[GPS:') ? prev.replace(/\[GPS:[^\]]+\]/, coordTag) : `${prev} ${coordTag}`.trim()
      );
      setGpsStatus(
        isHindi
          ? `दुकान GPS कैप्चर हो गया: ${res.position.lat.toFixed(5)}, ${res.position.lng.toFixed(5)}`
          : `Shop GPS captured: ${res.position.lat.toFixed(5)}, ${res.position.lng.toFixed(5)}`
      );
    } else {
      setGpsStatus(
        res.error ||
          (isHindi
            ? 'लोकेशन उपलब्ध नहीं हुई — आप पता मैन्युअल भर सकते हैं।'
            : 'Location unavailable — you can enter your address manually.')
      );
    }
  };

  const handleRequestShopGps = async () => {
    const snap = await getPermissionSnapshot();
    if (snap.location !== 'granted') {
      setLocPermStatus(snap.location);
      setLocRationaleOpen(true);
      return;
    }
    await runCaptureShopGps();
  };

  const handleAndroidSafDocPick = async () => {
    const picked = await pickDocumentsNative({
      mimeTypes: ['application/pdf', 'image/*'],
      allowMultiple: false,
      imagesOnly: false,
    });
    if (picked.supported && !picked.canceled && picked.files[0]) {
      setSupportingDocUrl(picked.files[0].dataUrl);
      setSupportingDocName(picked.files[0].name);
    }
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setSupportingDocUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (profileRestriction) return;
    await requestProfileEdit(retailer.id, {
      shopName,
      ownerName,
      phone,
      whatsappNumber,
      alternatePhone,
      email,
      address,
      village,
      tehsil,
      district,
      state: stateName,
      pincode,
      gstNumber,
      businessType,
      billingName,
      billingAddress,
      deliveryAddress,
      upiId,
      fssaiNumber,
      reason: reason || 'Shop profile correction',
      supportingDocUrl,
      requestedAt: new Date().toISOString(),
    });
    setSavedSuccess(true);
    setTimeout(() => {
      setSavedSuccess(false);
      setActiveTab('OVERVIEW');
    }, 1200);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs overflow-y-auto">
      <div className="w-full max-w-3xl bg-[#FFFFFF] rounded-2xl shadow-2xl border border-[#D9CCBC] overflow-hidden my-6">
        {/* Dark Chocolate Luxury Header */}
        <div className="bg-[#3B241B] p-5 text-[#FFFFFF] flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <SafeImage
              src={liveRet.photoUrl}
              alt={liveRet.shopName}
              company={liveRet.shopName}
              className="w-11 h-11 rounded-xl object-cover border border-[#C49A5A]/40 shrink-0"
            />
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#E8D0A8] block">
                {liveRet.retailerCode || liveRet.id} · Username: {profileData?.account.username || liveRet.loginId || '—'}
              </span>
              <h2 className="text-base font-bold text-[#FFFFFF] truncate">{liveRet.shopName}</h2>
              <p className="text-xs text-[#E8D0A8]/90">
                {isHindi ? 'दुकान विवरण, KYC दस्तावेज व विज़िट इतिहास' : 'Saved Shop Profile, KYC Documents & Visit History'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadMyProfile()}
              className="p-2 rounded-lg text-[#E8D0A8] hover:text-white hover:bg-white/10 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${loadingProfile ? 'animate-spin' : ''}`} />
            </button>
            <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-[#E8D0A8] hover:text-white cursor-pointer">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 3-Tab Switcher */}
        <div className="px-5 pt-3 bg-[#F3EEE6] border-b border-[#D9CCBC] flex flex-wrap gap-2 text-xs font-bold">
          {[
            { key: 'OVERVIEW' as const, label: isHindi ? 'मेरी दुकान व KYC' : 'My Shop Details & KYC' },
            { key: 'VISITS' as const, label: isHindi ? `विज़िट इतिहास (${visits.length})` : `Shop Visit History (${visits.length})` },
            { key: 'EDIT_REQUEST' as const, label: isHindi ? 'प्रोफाइल बदलाव अनुरोध' : 'Request Profile Edit' },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              className={`px-4 py-2 rounded-t-xl border-b-2 transition cursor-pointer ${
                activeTab === t.key
                  ? 'bg-[#FFFFFF] text-[#3B241B] border-[#3B241B]'
                  : 'text-[#66594F] border-transparent hover:text-[#29221E]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* TAB 1: SAVED SHOP PROFILE & REAL ENCRYPTED KYC DOCUMENTS */}
        {activeTab === 'OVERVIEW' && (
          <div className="p-5 sm:p-6 space-y-5 max-h-[75vh] overflow-y-auto text-xs bg-[#F7F3ED]">
            {/* Separate Account Approval Status vs KYC Verification Status */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl bg-[#FFFFFF] border border-[#D9CCBC]">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#66594F] block">
                  Account Approval Status
                </span>
                <span className="inline-flex items-center gap-1.5 mt-1 font-bold text-sm text-[#3B241B]">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  {liveRet.status}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-[#FFFFFF] border border-[#D9CCBC]">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#66594F] block">
                  KYC Verification Status (Independent)
                </span>
                <span className="inline-flex items-center gap-1.5 mt-1 font-bold text-sm text-[#3B241B]">
                  <ShieldCheck className="w-4 h-4 text-[#C49A5A]" />
                  {kycVerStatus.replace(/_/g, ' ')}
                </span>
              </div>
            </div>

            {/* Complete Saved Shop Information */}
            <div className="p-4 rounded-xl bg-[#FFFFFF] border border-[#D9CCBC] space-y-3">
              <h3 className="font-bold text-sm text-[#29221E] flex items-center gap-2 border-b border-[#F3EEE6] pb-2">
                <Store className="w-4 h-4 text-[#3B241B]" />
                <span>Saved Shop &amp; Business Details</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div><span className="text-[#66594F]">Shop Name: </span><strong className="text-[#29221E]">{liveRet.shopName}</strong></div>
                <div><span className="text-[#66594F]">Owner Name: </span><strong className="text-[#29221E]">{liveRet.ownerName}</strong></div>
                <div><span className="text-[#66594F]">Mobile: </span><strong className="font-mono text-[#29221E]">{liveRet.phone}</strong></div>
                <div><span className="text-[#66594F]">Email: </span><strong className="text-[#29221E]">{liveRet.email || '—'}</strong></div>
                <div><span className="text-[#66594F]">Village (Permanent): </span><strong className="text-[#29221E]">{liveRet.village} {liveRet.pincode ? `(${liveRet.pincode})` : ''}</strong></div>
                <div><span className="text-[#66594F]">District / State: </span><strong className="text-[#29221E]">{[liveRet.district, liveRet.state].filter(Boolean).join(', ') || '—'}</strong></div>
                <div className="sm:col-span-2"><span className="text-[#66594F]">Address: </span><strong className="text-[#29221E]">{liveRet.address}</strong></div>
                <div><span className="text-[#66594F]">GSTIN: </span><strong className="font-mono text-[#29221E]">{liveRet.gstNumber || 'UNREGISTERED'}</strong></div>
                <div><span className="text-[#66594F]">PAN / Aadhaar: </span><strong className="font-mono text-[#29221E]">{liveRet.panCard || '—'} / {liveRet.aadharCard || '—'}</strong></div>
                <div><span className="text-[#66594F]">Credit Limit: </span><strong className="font-mono text-[#29221E]">₹{(liveRet.creditLimit || 0).toLocaleString('en-IN')}</strong></div>
                <div><span className="text-[#66594F]">Current Outstanding: </span><strong className="font-mono text-[#29221E]">₹{(liveRet.currentDue || 0).toLocaleString('en-IN')}</strong></div>
              </div>
            </div>

            {/* Real Encrypted KYC Documents — ALL 11 Document Slots */}
            <div className="p-4 rounded-xl bg-[#FFFFFF] border border-[#D9CCBC] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F3EEE6] pb-2">
                <h3 className="font-bold text-sm text-[#29221E] flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#3B241B]" />
                  <span>My Profile → KYC &amp; Documents ({kycDocs.length} / {SELF_UPLOAD_DOC_TYPES.length} Uploaded)</span>
                </h3>
                <span className="text-[10px] font-semibold text-[#66594F]">
                  Upload File · Camera Capture · Preview · Replace (AES-256 Encrypted)
                </span>
              </div>
              {uploadMsg && (
                <div className="p-2.5 rounded-lg bg-[#F3EEE6] border border-[#C49A5A] text-[#3B241B] font-semibold">
                  {uploadMsg}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {SELF_UPLOAD_DOC_TYPES.map((slot) => {
                  const doc = kycDocs.find((d) => d.docType === slot.value);
                  const acceptAttr = slot.isPhotoOnly
                    ? 'image/jpeg,image/png,image/webp'
                    : 'image/jpeg,image/png,image/webp,application/pdf';
                  const isBusySlot = uploadingDoc && uploadDocType === slot.value;
                  return (
                    <div
                      key={slot.value}
                      className="p-3 rounded-xl border border-[#D9CCBC] bg-[#F7F3ED] flex flex-col justify-between gap-2"
                    >
                      <div className="space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-bold text-[#29221E]">{slot.label}</p>
                          <span
                            className={`px-2 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                              doc?.status === 'VERIFIED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : doc?.status === 'REJECTED' || doc?.status === 'RESUBMIT_REQUIRED'
                                ? 'bg-rose-100 text-rose-800'
                                : doc
                                ? 'bg-sky-100 text-sky-800'
                                : 'bg-white text-[#66594F] border border-[#D9CCBC]'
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
                            </p>
                            {doc.remarks && (
                              <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">
                                {doc.remarks}
                              </p>
                            )}
                          </div>
                        ) : (
                          <p className="text-[10px] text-[#66594F]">Optional — upload anytime for KYC / Re-KYC.</p>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[#E4DBD0]">
                        <label className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#BFAE9B] bg-white hover:bg-[#F3EEE6] text-[#3B241B] font-bold text-[10px] inline-flex items-center justify-center gap-1 cursor-pointer">
                          <Upload className="w-3 h-3" />
                          <span>{isBusySlot ? 'Uploading...' : doc ? 'Replace' : 'Upload File'}</span>
                          <input
                            type="file"
                            accept={acceptAttr}
                            className="hidden"
                            disabled={uploadingDoc}
                            onChange={(e) => handleSelfUploadForSlot(slot.value, e.target.files?.[0] || null, e.target)}
                          />
                        </label>
                        <label className="px-2.5 py-1.5 rounded-lg border border-[#BFAE9B] bg-white hover:bg-[#F3EEE6] text-[#3B241B] font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer">
                          <Camera className="w-3 h-3" />
                          <span>Camera</span>
                          <input
                            type="file"
                            accept="image/*"
                            capture={slot.value === 'OWNER_PHOTO' ? 'user' : 'environment'}
                            className="hidden"
                            disabled={uploadingDoc}
                            onChange={(e) => handleSelfUploadForSlot(slot.value, e.target.files?.[0] || null, e.target)}
                          />
                        </label>
                        {doc && (
                          <button
                            type="button"
                            disabled={previewBusyId === doc.id}
                            onClick={() => void handleOpenPreview(doc)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#3B241B] text-white font-semibold text-[10px] inline-flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <Eye className="w-3 h-3" />
                            <span>{previewBusyId === doc.id ? '...' : 'Preview'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: DYNAMIC SHOP VISIT HISTORY */}
        {activeTab === 'VISITS' && (
          <div className="p-5 sm:p-6 space-y-3 max-h-[75vh] overflow-y-auto text-xs bg-[#F7F3ED]">
            <p className="text-[#66594F]">
              Every field visit by any Monika Industries Salesman is recorded below with the actual visiting Salesman, Beat/Route, purpose, and remarks.
            </p>
            {visits.length === 0 ? (
              <div className="p-6 text-center rounded-xl bg-[#FFFFFF] border border-[#D9CCBC] text-[#66594F]">
                No Salesman visits recorded for your shop yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {visits.map((v) => (
                  <div key={v.id} className="p-3.5 rounded-xl bg-[#FFFFFF] border border-[#D9CCBC] space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#29221E] inline-flex items-center gap-1.5">
                        <UserCheck className="w-3.5 h-3.5 text-[#3B241B]" />
                        {v.salesmanName}
                      </span>
                      <span className="font-mono text-[11px] text-[#66594F] inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        {v.visitDate}
                        {v.durationMinutes ? ` · ${v.durationMinutes}m` : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2 text-[11px] text-[#66594F]">
                      {v.actualBeatName && <span>Beat: <strong className="text-[#29221E]">{v.actualBeatName}</strong></span>}
                      {v.actualRouteName && <span>Route: <strong className="text-[#29221E]">{v.actualRouteName}</strong></span>}
                      <span>Status: <strong className="text-[#3B241B]">{(v.result || v.visitStatus || 'COMPLETED').replace(/_/g, ' ')}</strong></span>
                      {v.orderReference && <span>Order: <strong className="font-mono text-[#29221E]">{v.orderReference}</strong></span>}
                    </div>
                    {(v.remarks || v.notes || v.reason) && (
                      <p className="text-[11px] text-[#29221E] bg-[#F3EEE6] px-2.5 py-1.5 rounded-lg">
                        {v.remarks || v.notes || v.reason}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: REQUEST PROFILE EDIT */}
        {activeTab === 'EDIT_REQUEST' && (
          <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 max-h-[75vh] overflow-y-auto text-xs bg-[#F7F3ED]">
            {profileRestriction && (
              <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl text-amber-950 space-y-1">
                <p className="font-bold">
                  {isHindi ? 'प्रोफाइल एडिट सुविधा अस्थायी रूप से बंद है' : 'Profile Editing Disabled'}
                </p>
                <p>{profileRestriction.reason}</p>
                {profileRestriction.expiryDate && (
                  <p className="text-[11px] font-mono">Valid till: {profileRestriction.expiryDate}</p>
                )}
              </div>
            )}

            {savedSuccess && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2 text-emerald-800 font-bold">
                <CheckCircle2 className="w-4 h-4" />
                <span>{isHindi ? 'बदलाव अनुरोध एडमिन/बिलर के पास भेज दिया गया!' : 'Edit request submitted for approval!'}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-[#29221E] mb-1">Shop Name</label>
                <input type="text" value={shopName} onChange={(e) => setShopName(e.target.value)} className="w-full px-3 py-2 border border-[#BFAE9B] rounded-lg bg-white" />
              </div>
              <div>
                <label className="block font-bold text-[#29221E] mb-1">Owner Name</label>
                <input type="text" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} className="w-full px-3 py-2 border border-[#BFAE9B] rounded-lg bg-white" />
              </div>
              <div>
                <label className="block font-bold text-[#29221E] mb-1">Mobile Number</label>
                <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 border border-[#BFAE9B] rounded-lg bg-white" />
              </div>
              <div>
                <label className="block font-bold text-[#29221E] mb-1">WhatsApp / Alternate</label>
                <div className="grid grid-cols-2 gap-2">
                  <input type="tel" value={whatsappNumber} onChange={(e) => setWhatsappNumber(e.target.value)} placeholder="WhatsApp" className="w-full px-2.5 py-2 border border-[#BFAE9B] rounded-lg bg-white" />
                  <input type="tel" value={alternatePhone} onChange={(e) => setAlternatePhone(e.target.value)} placeholder="Alternate" className="w-full px-2.5 py-2 border border-[#BFAE9B] rounded-lg bg-white" />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-bold text-[#29221E] mb-1">Email</label>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 border border-[#BFAE9B] rounded-lg bg-white" />
              </div>
              <div>
                <label className="block font-bold text-[#29221E] mb-1">GST Number</label>
                <input type="text" value={gstNumber} onChange={(e) => setGstNumber(e.target.value.toUpperCase())} className="w-full px-3 py-2 border border-[#BFAE9B] rounded-lg uppercase bg-white" />
              </div>
              <div>
                <label className="block font-bold text-[#29221E] mb-1">Business Type</label>
                <input type="text" value={businessType} onChange={(e) => setBusinessType(e.target.value)} className="w-full px-3 py-2 border border-[#BFAE9B] rounded-lg bg-white" />
              </div>
            </div>

            <div>
              <label className="block font-bold text-[#29221E] mb-1">Complete Address &amp; Billing Address</label>
              <input type="text" value={address} onChange={(e) => setAddress(e.target.value)} className="w-full px-3 py-2 border border-[#BFAE9B] rounded-lg mb-2 bg-white" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input type="text" value={billingName} onChange={(e) => setBillingName(e.target.value)} placeholder="Billing Name" className="w-full px-3 py-2 border border-[#BFAE9B] rounded-lg bg-white" />
                <input type="text" value={billingAddress} onChange={(e) => setBillingAddress(e.target.value)} placeholder="Billing Address" className="w-full px-3 py-2 border border-[#BFAE9B] rounded-lg bg-white" />
              </div>
              <input type="text" value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} placeholder="Delivery Address" className="w-full px-3 py-2 border border-[#BFAE9B] rounded-lg mt-2 bg-white" />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <select
                value={villageId || ''}
                onChange={(e) => {
                  const chosen = masterVillages.find((mv) => mv.id === e.target.value);
                  if (chosen) {
                    setVillageId(chosen.id);
                    setVillage(chosen.name);
                    if (chosen.tehsil) setTehsil(chosen.tehsil);
                    if (chosen.district) setDistrict(chosen.district);
                    if (chosen.pincode) setPincode(chosen.pincode);
                  }
                }}
                className="px-2.5 py-2 border border-[#BFAE9B] rounded-lg bg-white"
              >
                <option value="">{village || 'Select Village *'}</option>
                {masterVillages.map((mv) => (
                  <option key={mv.id} value={mv.id}>{mv.name}</option>
                ))}
              </select>
              <input type="text" value={tehsil} onChange={(e) => setTehsil(e.target.value)} placeholder="Tehsil" className="px-2.5 py-2 border border-[#BFAE9B] rounded-lg bg-white" />
              <input type="text" value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="District" className="px-2.5 py-2 border border-[#BFAE9B] rounded-lg bg-white" />
              <input type="text" value={stateName} onChange={(e) => setStateName(e.target.value)} placeholder="State" className="px-2.5 py-2 border border-[#BFAE9B] rounded-lg bg-white" />
              <input type="text" maxLength={6} value={pincode} onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))} placeholder="PIN" className="px-2.5 py-2 border border-[#BFAE9B] rounded-lg bg-white" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input type="text" value={fssaiNumber} onChange={(e) => setFssaiNumber(e.target.value)} placeholder="FSSAI License" className="w-full px-3 py-2 border border-[#BFAE9B] rounded-lg bg-white" />
              <input type="text" value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="UPI ID" className="w-full px-3 py-2 border border-[#BFAE9B] rounded-lg bg-white" />
            </div>

            <div className="p-3 rounded-xl bg-[#FFFFFF] border border-[#D9CCBC] space-y-2">
              <label className="block font-bold text-[#29221E]">
                {isHindi ? 'बदलाव का कारण (Reason for Change) *' : 'Reason for Change *'}
              </label>
              <input
                type="text"
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Shop shifted to new address / Updated GST"
                className="w-full px-3 py-2 rounded-lg border border-[#BFAE9B] bg-white"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  disabled={gpsBusy}
                  onClick={() => void handleRequestShopGps()}
                  className="px-3 py-1.5 rounded-lg bg-[#F3EEE6] border border-[#D9CCBC] text-[#3B241B] font-bold text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{gpsBusy ? 'Capturing GPS...' : 'Capture Shop GPS Pin (Optional)'}</span>
                </button>
                {gpsStatus && <span className="text-[11px] font-semibold text-[#3B241B]">{gpsStatus}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Upload className="w-3.5 h-3.5 text-[#3B241B]" />
                <span className="text-[11px] font-semibold text-[#29221E]">Supporting Document (Optional):</span>
                {isNativeAndroidApp() ? (
                  <button
                    type="button"
                    onClick={() => void handleAndroidSafDocPick()}
                    className="px-2.5 py-1 rounded-lg bg-[#F3EEE6] border border-[#D9CCBC] text-[#3B241B] font-semibold text-[11px] cursor-pointer"
                  >
                    {supportingDocName || 'Pick PDF / Image'}
                  </button>
                ) : (
                  <input type="file" accept="image/*,.pdf" onChange={handleFile} className="text-[11px]" />
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#D9CCBC]">
              <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-[#BFAE9B] bg-white font-semibold text-[#29221E] cursor-pointer">
                Cancel
              </button>
              <button
                type="submit"
                disabled={Boolean(profileRestriction)}
                className="px-5 py-2 rounded-lg bg-[#3B241B] hover:bg-[#5A3828] disabled:opacity-40 text-white font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{isHindi ? 'एडमिन स्वीकृति हेतु भेजें' : 'Submit Edit Request'}</span>
              </button>
            </div>
          </form>
        )}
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

      <PermissionRationaleModal
        isOpen={locRationaleOpen}
        permission="location"
        status={locPermStatus}
        featureTitleEn="Capture Shop GPS Location"
        featureTitleHi="दुकान की GPS लोकेशन जोड़ें"
        reasonEn="We use your one-time foreground GPS only to attach your shop's delivery coordinates to this profile update request."
        reasonHi="हम केवल एक बार आपकी दुकान के डिलीवरी GPS को इस प्रोफ़ाइल अनुरोध में जोड़ने के लिए लोकेशन का उपयोग करते हैं।"
        onGranted={() => {
          setLocRationaleOpen(false);
          void runCaptureShopGps();
        }}
        onDismiss={() => setLocRationaleOpen(false)}
      />
    </div>
  );
};

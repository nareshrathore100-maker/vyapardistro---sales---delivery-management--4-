import React, { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  History,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
  X,
  AlertTriangle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { KycDocType, Retailer, ShopKycRequest, ShopPhotoCategory } from '../../types';
import { captureForegroundLocation, openSafeMapsNavigation } from '../../services/androidPermissions';
import { enqueueSalesmanOfflineRecord } from '../../utils/salesmanOfflineQueue';
import {
  formatDateShort,
  getFieldKycStatusMeta,
  getKycRequestStatusMeta,
  resolveFieldKycStatus,
} from './salesmanNavTypes';

const PHOTO_CATEGORIES: Array<{
  category: ShopPhotoCategory;
  labelEn: string;
  labelHi: string;
  required?: boolean;
}> = [
  { category: 'FRONT_SHOP', labelEn: 'Front Shop Photo', labelHi: 'दुकान के सामने की फोटो', required: true },
  { category: 'NAME_BOARD', labelEn: 'Shop Name Board', labelHi: 'दुकान नाम बोर्ड फोटो' },
  { category: 'INTERIOR', labelEn: 'Interior / Shelf Photo', labelHi: 'अंदरूनी / रैक फोटो' },
  { category: 'ADDITIONAL', labelEn: 'Additional Photo', labelHi: 'अतिरिक्त फोटो' },
];

const KYC_DOC_META: Record<KycDocType, { en: string; hi: string }> = {
  SHOP_PHOTO: { en: 'Shop Photo', hi: 'दुकान फोटो' },
  SHOP_INTERIOR_PHOTO: { en: 'Shop Interior Photo', hi: 'दुकान अंदरूनी फोटो' },
  OWNER_PHOTO: { en: 'Shopkeeper Photo', hi: 'मालिक की फोटो' },
  AADHAAR_FRONT: { en: 'Aadhaar Front', hi: 'आधार फ्रंट' },
  AADHAAR_BACK: { en: 'Aadhaar Back', hi: 'आधार बैक' },
  PAN_CARD: { en: 'PAN Card', hi: 'पैन कार्ड' },
  GST_CERTIFICATE: { en: 'GST Certificate (Optional)', hi: 'GST प्रमाणपत्र (वैकल्पिक)' },
  SHOP_REGISTRATION_DOC: { en: 'Shop Registration Document', hi: 'दुकान पंजीकरण दस्तावेज़' },
  ADDRESS_PROOF: { en: 'Address Proof', hi: 'पता प्रमाण' },
  IDENTITY_PROOF: { en: 'Identity Proof', hi: 'पहचान प्रमाण' },
  ADDITIONAL_DOC: { en: 'Additional Document', hi: 'अतिरिक्त दस्तावेज़' },
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

interface SalesmanShopKycModalProps {
  shop: Retailer;
  kycRequest?: ShopKycRequest | null;
  onClose: () => void;
  onSubmitted?: (message: string) => void;
}

export const SalesmanShopKycModal: React.FC<SalesmanShopKycModalProps> = ({
  shop,
  kycRequest,
  onClose,
  onSubmitted,
}) => {
  const {
    currentUser,
    villages,
    companySettings,
    shopKycUpdateRequests,
    submitShopKycUpdate,
    submitAssignedKycRequest,
    language,
  } = useApp();

  const isHi = language === 'hi';
  const activeVillages = useMemo(
    () => villages.filter((v) => v.isActive !== false),
    [villages]
  );

  const requiredDocs: KycDocType[] = useMemo(() => {
    if (kycRequest?.requiredDocs && kycRequest.requiredDocs.length > 0) {
      return kycRequest.requiredDocs;
    }
    const configured = companySettings.requiredShopKycDocs;
    if (configured && configured.length > 0) return configured;
    return ['SHOP_PHOTO', 'OWNER_PHOTO', 'AADHAAR_FRONT', 'AADHAAR_BACK', 'PAN_CARD', 'GST_CERTIFICATE'];
  }, [kycRequest?.requiredDocs, companySettings.requiredShopKycDocs]);

  // Form states initialized from current official shop record
  const [shopName, setShopName] = useState(shop.shopName || '');
  const [ownerName, setOwnerName] = useState(shop.ownerName || '');
  const [phone, setPhone] = useState(shop.phone || '');
  const [alternatePhone, setAlternatePhone] = useState(shop.alternatePhone || '');
  const [address, setAddress] = useState(shop.address || '');
  const [villageId, setVillageId] = useState(shop.villageId || '');
  const [pincode, setPincode] = useState(shop.pincode || '');
  const [landmark, setLandmark] = useState(shop.landmark || '');
  const [businessType, setBusinessType] = useState(shop.businessType || 'Retail Kirana');
  const [gstNumber, setGstNumber] = useState(shop.gstNumber || '');
  const [openingTime, setOpeningTime] = useState(shop.openingTime || '09:00');
  const [closingTime, setClosingTime] = useState(shop.closingTime || '21:00');
  const [remarks, setRemarks] = useState('');

  // GPS states
  const [lat, setLat] = useState<string>(shop.lat ? String(shop.lat) : '');
  const [lng, setLng] = useState<string>(shop.lng ? String(shop.lng) : '');
  const [gpsAccuracy, setGpsAccuracy] = useState<number | undefined>(shop.gpsAccuracy);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsStatusMsg, setGpsStatusMsg] = useState<string | null>(null);
  const [isManualGpsCorrection, setIsManualGpsCorrection] = useState(false);
  const [gpsCorrectionReason, setGpsCorrectionReason] = useState('');

  // Staged photos & encrypted KYC docs
  const [stagedPhotos, setStagedPhotos] = useState<
    Array<{
      category: ShopPhotoCategory;
      dataUrl: string;
      capturedAt: string;
      gpsLat?: number;
      gpsLng?: number;
      gpsAccuracy?: number;
    }>
  >([]);
  const [stagedDocs, setStagedDocs] = useState<
    Array<{ docType: KycDocType; dataUrl: string; originalName: string }>
  >([]);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const existingPhotoHistory = shop.shopPhotoHistory || [];
  const existingGpsHistory = shop.gpsAuditHistory || [];
  const existingDocs = shop.kycDocuments || [];
  const pastRequests = useMemo(
    () =>
      shopKycUpdateRequests
        .filter((r) => r.retailerId === shop.id)
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
    [shopKycUpdateRequests, shop.id]
  );

  // Live 8-Item KYC Completion Checklist
  const checklist = useMemo(() => {
    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    const hasShopDetails = Boolean(shopName.trim() && address.trim() && (villageId || shop.village));
    const hasOwnerContact = Boolean(ownerName.trim() && phone.trim().length >= 10);
    const hasFrontPhoto = Boolean(
      stagedPhotos.some((p) => p.category === 'FRONT_SHOP') ||
        shop.photoUrl ||
        existingPhotoHistory.some((p) => p.category === 'FRONT_SHOP')
    );
    const hasNameBoardOrInterior = Boolean(
      stagedPhotos.some((p) => p.category === 'NAME_BOARD' || p.category === 'INTERIOR') ||
        existingPhotoHistory.some((p) => p.category === 'NAME_BOARD' || p.category === 'INTERIOR')
    );
    const hasGps = Boolean(
      Number.isFinite(parsedLat) && Number.isFinite(parsedLng) && (parsedLat !== 0 || parsedLng !== 0)
    );
    const hasIdDocs = Boolean(
      stagedDocs.some((d) => ['AADHAAR_FRONT', 'AADHAAR_BACK', 'PAN_CARD'].includes(d.docType)) ||
        existingDocs.some((d) => ['AADHAAR_FRONT', 'AADHAAR_BACK', 'PAN_CARD'].includes(d.docType))
    );
    const hasBusinessInfo = Boolean(businessType.trim() && (landmark.trim() || pincode.trim()));
    const hasTimings = Boolean(openingTime && closingTime);

    const items = [
      { key: 'shopDetails', done: hasShopDetails, en: 'Shop Name, Address & Village', hi: 'दुकान नाम, पता व गांव' },
      { key: 'ownerContact', done: hasOwnerContact, en: 'Owner Name & Mobile Number', hi: 'मालिक नाम व मोबाइल' },
      { key: 'frontPhoto', done: hasFrontPhoto, en: 'Front Shop Photograph', hi: 'दुकान के सामने की फोटो' },
      { key: 'boardPhoto', done: hasNameBoardOrInterior, en: 'Name Board / Interior Photo', hi: 'नाम बोर्ड / अंदरूनी फोटो' },
      { key: 'gps', done: hasGps, en: 'Verified Shop GPS Coordinates', hi: 'दुकान GPS लोकेशन' },
      { key: 'kycDocs', done: hasIdDocs, en: 'KYC Identity Document (Encrypted)', hi: 'KYC पहचान दस्तावेज़ (एन्क्रिप्टेड)' },
      { key: 'businessInfo', done: hasBusinessInfo, en: 'Business Type & Landmark/PIN', hi: 'व्यवसाय प्रकार व लैंडमार्क/पिन' },
      { key: 'timings', done: hasTimings, en: 'Shop Opening & Closing Time', hi: 'दुकान खुलने व बंद होने का समय' },
    ];
    const completed = items.filter((i) => i.done).length;
    return { items, completed, total: items.length, pct: Math.round((completed / items.length) * 100) };
  }, [
    shopName,
    address,
    villageId,
    shop.village,
    shop.photoUrl,
    ownerName,
    phone,
    stagedPhotos,
    existingPhotoHistory,
    lat,
    lng,
    stagedDocs,
    existingDocs,
    businessType,
    landmark,
    pincode,
    openingTime,
    closingTime,
  ]);

  const handleCaptureGps = async () => {
    setGpsLoading(true);
    setGpsStatusMsg(null);
    const res = await captureForegroundLocation({ enableHighAccuracy: true, timeoutMs: 12000 });
    setGpsLoading(false);
    if (res.ok && res.position) {
      setLat(res.position.lat.toFixed(6));
      setLng(res.position.lng.toFixed(6));
      setGpsAccuracy(res.position.accuracy);
      setIsManualGpsCorrection(false);
      setGpsStatusMsg(
        isHi
          ? `GPS प्राप्त हुआ (±${res.position.accuracy}m)`
          : `GPS captured (±${res.position.accuracy}m accuracy)`
      );
    } else {
      setGpsStatusMsg(res.error || (isHi ? 'GPS प्राप्त नहीं हो सका' : 'Unable to capture GPS location'));
    }
  };

  const handlePhotoPicked = async (category: ShopPhotoCategory, file?: File | null) => {
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      setErrorMsg(isHi ? 'फोटो का आकार 6MB से कम होना चाहिए।' : 'Photo file size must be under 6MB.');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const parsedLat = Number(lat);
      const parsedLng = Number(lng);
      setStagedPhotos((prev) => [
        ...prev.filter((p) => p.category !== category),
        {
          category,
          dataUrl,
          capturedAt: new Date().toISOString(),
          gpsLat: Number.isFinite(parsedLat) && parsedLat !== 0 ? parsedLat : undefined,
          gpsLng: Number.isFinite(parsedLng) && parsedLng !== 0 ? parsedLng : undefined,
          gpsAccuracy,
        },
      ]);
      setErrorMsg(null);
    } catch {
      setErrorMsg(isHi ? 'फोटो पढ़ने में त्रुटि हुई।' : 'Could not read image file.');
    }
  };

  const handleDocPicked = async (docType: KycDocType, file?: File | null) => {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setErrorMsg(isHi ? 'दस्तावेज़ 8MB से कम होना चाहिए।' : 'Document file must be under 8MB.');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setStagedDocs((prev) => [
        ...prev.filter((d) => d.docType !== docType),
        { docType, dataUrl, originalName: file.name },
      ]);
      setErrorMsg(null);
    } catch {
      setErrorMsg(isHi ? 'दस्तावेज़ पढ़ने में त्रुटि हुई।' : 'Could not read document file.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!shopName.trim() || !ownerName.trim()) {
      setErrorMsg(isHi ? 'दुकान नाम और मालिक का नाम आवश्यक है।' : 'Shop Name and Owner Name are required.');
      return;
    }
    if (isManualGpsCorrection && !gpsCorrectionReason.trim()) {
      setErrorMsg(
        isHi
          ? 'मैनुअल GPS सुधार के लिए कारण लिखना अनिवार्य है।'
          : 'Please enter a reason for manual GPS coordinate correction.'
      );
      return;
    }

    const parsedLat = lat.trim() ? Number(lat) : undefined;
    const parsedLng = lng.trim() ? Number(lng) : undefined;

    const payload = {
      shopName: shopName.trim(),
      ownerName: ownerName.trim(),
      phone: phone.trim(),
      alternatePhone: alternatePhone.trim() || undefined,
      address: address.trim(),
      villageId: villageId || undefined,
      pincode: pincode.trim() || undefined,
      landmark: landmark.trim() || undefined,
      businessType: businessType.trim() || undefined,
      gstNumber: gstNumber.trim() || undefined,
      openingTime: openingTime || undefined,
      closingTime: closingTime || undefined,
      lat: Number.isFinite(parsedLat) ? parsedLat : undefined,
      lng: Number.isFinite(parsedLng) ? parsedLng : undefined,
      gpsAccuracy,
      isManualGpsCorrection,
      gpsCorrectionReason: isManualGpsCorrection ? gpsCorrectionReason.trim() : undefined,
      photos: stagedPhotos,
      kycDocuments: stagedDocs,
      remarks: remarks.trim() || undefined,
      isReverification: resolveFieldKycStatus(shop) === 'REVERIFICATION_REQUIRED',
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      enqueueSalesmanOfflineRecord({
        salesmanId: currentUser.id,
        type: 'KYC_UPDATE',
        retailerId: shop.id,
        shopName: shop.shopName,
        payload,
      });
      onSubmitted?.(
        isHi
          ? 'ऑफ़लाइन होने के कारण KYC अपडेट सुरक्षित कतार में सहेजा गया। नेटवर्क आने पर सिंक होगा।'
          : 'Offline: Shop KYC update saved locally and queued for automatic sync.'
      );
      onClose();
      return;
    }

    setSubmitting(true);
    const res = kycRequest
      ? await submitAssignedKycRequest(kycRequest.id, payload)
      : await submitShopKycUpdate(shop.id, payload);
    setSubmitting(false);

    if (!res.success) {
      setErrorMsg(res.error || (isHi ? 'KYC सबमिट करने में त्रुटि हुई।' : 'Failed to submit KYC update.'));
      return;
    }

    onSubmitted?.(
      isHi
        ? 'दुकान KYC अपडेट एडमिन/बिलर सत्यापन कतार में सफलतापूर्वक भेजा गया। स्वीकृति तक आधिकारिक रिकॉर्ड सुरक्षित रहेगा।'
        : 'Shop KYC update submitted to Admin/Biller verification queue. Official approved record remains unchanged until approved.'
    );
    onClose();
  };

  const kycStatus = resolveFieldKycStatus(shop);
  const statusMeta = kycRequest
    ? getKycRequestStatusMeta(kycRequest.status)
    : getFieldKycStatusMeta(kycStatus);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 sm:rounded-2xl rounded-t-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-[#0B1F3A] text-white px-4 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-teal-400 shrink-0" />
              <h2 className="text-sm font-bold truncate">
                {isHi ? 'दुकान KYC एवं प्रोफ़ाइल अपडेट' : 'Shop KYC & Profile Update'}
              </h2>
            </div>
            <p className="text-xs text-slate-300 truncate mt-0.5">
              {shop.shopName} · {shop.village || shop.address}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 min-h-[36px]"
            >
              <History className="w-3.5 h-3.5" />
              <span>{isHi ? 'इतिहास' : 'History'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center"
              aria-label="Close KYC modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto flex-1 p-4 space-y-4">
          {/* Status & Non-Overwrite Policy Banner */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
                {isHi ? 'वर्तमान KYC स्थिति' : 'Current KYC Status'}
              </div>
              <div className={`text-sm font-bold ${statusMeta.tone}`}>
                {isHi ? statusMeta.labelHi : statusMeta.labelEn}
              </div>
              {kycRequest && (
                <div className="mt-1 space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                  <div>
                    <span className="font-mono font-bold text-[#1D4ED8] dark:text-blue-400">
                      {kycRequest.requestNumber}
                    </span>
                    {' · '}
                    <span>{kycRequest.requestType.replace(/_/g, ' ')}</span>
                    {' · '}
                    <span>
                      {isHi ? 'अनुरोधकर्ता: ' : 'Requested by: '}
                      {kycRequest.requestedByName} ({kycRequest.requestedByRole})
                    </span>
                    {kycRequest.dueDate ? ` · Due: ${kycRequest.dueDate}` : ''}
                  </div>
                  <div className="font-medium text-slate-800 dark:text-slate-100">
                    {isHi ? 'कारण: ' : 'Reason: '}
                    {kycRequest.reason}
                  </div>
                  {kycRequest.requiredFields && kycRequest.requiredFields.length > 0 && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isHi ? 'आवश्यक फ़ील्ड: ' : 'Required info: '}
                      {kycRequest.requiredFields.join(', ')}
                    </div>
                  )}
                </div>
              )}
              {(kycRequest?.reviewRemarks || shop.reverificationReason) && (
                <div className="mt-1.5 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-1 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {isHi ? 'सुधार / अस्वीकृति कारण: ' : 'Correction / Rejection reason: '}
                    {kycRequest?.reviewRemarks || shop.reverificationReason}
                  </span>
                </div>
              )}
            </div>
            <div className="text-right">
              <div className="text-xs font-bold text-[#1D4ED8] dark:text-blue-400 tabular-nums">
                {checklist.completed}/{checklist.total} ({checklist.pct}%)
              </div>
              <div className="w-32 h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden mt-1 ml-auto">
                <div
                  className="h-full bg-[#0D9488] transition-all"
                  style={{ width: `${checklist.pct}%` }}
                />
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 px-3 py-2.5 text-xs font-medium">
              {errorMsg}
            </div>
          )}

          {/* Optional History Drawer */}
          {showHistory && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3 space-y-3">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                {isHi ? 'पिछली KYC और GPS ऑडिट प्रविष्टियाँ' : 'Past KYC Submissions, Photo & GPS Audit History'}
              </div>
              {pastRequests.length === 0 && existingGpsHistory.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {isHi ? 'अभी तक कोई KYC अपडेट इतिहास नहीं है।' : 'No prior KYC update requests recorded yet.'}
                </p>
              ) : (
                <div className="space-y-2 max-h-44 overflow-y-auto">
                  {pastRequests.map((req) => (
                    <div
                      key={req.id}
                      className="text-xs bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-800 dark:text-slate-100">
                          {req.status.replace(/_/g, ' ')}
                        </span>
                        <span className="text-slate-500 tabular-nums">{formatDateShort(req.submittedAt)}</span>
                      </div>
                      <div className="text-slate-600 dark:text-slate-300 mt-0.5">
                        {isHi ? 'भेजने वाले: ' : 'By: '}
                        {req.salesmanName}
                        {req.reviewRemarks ? ` · ${req.reviewRemarks}` : ''}
                      </div>
                    </div>
                  ))}
                  {existingGpsHistory.map((g) => (
                    <div
                      key={g.id}
                      className="text-xs bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 p-2"
                    >
                      <span className="font-semibold text-teal-700 dark:text-teal-300">GPS</span>:{' '}
                      <span className="tabular-nums">
                        {g.newLat.toFixed(5)}, {g.newLng.toFixed(5)}
                      </span>{' '}
                      ({g.isManualCorrection ? 'Manual Correction' : 'Live GPS'}) · {formatDateShort(g.capturedAt)}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 8-Item Live Checklist */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100 mb-2">
              <ClipboardCheck className="w-4 h-4 text-[#0D9488]" />
              <span>{isHi ? '8-बिंदु KYC पूर्णता चेकलिस्ट' : '8-Item KYC Completion Checklist'}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {checklist.items.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200"
                >
                  <CheckCircle2
                    className={`w-3.5 h-3.5 shrink-0 ${
                      item.done ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-300 dark:text-slate-600'
                    }`}
                  />
                  <span className={item.done ? 'font-medium' : 'text-slate-500 dark:text-slate-400'}>
                    {isHi ? item.hi : item.en}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Section 1: Shop Photos */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              1. {isHi ? 'दुकान की तस्वीरें (इतिहास सुरक्षित रहेगा)' : 'Shop Photographs (Old Photos Preserved in History)'}
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              {PHOTO_CATEGORIES.map((slot) => {
                const staged = stagedPhotos.find((p) => p.category === slot.category);
                const existing = existingPhotoHistory.find((p) => p.category === slot.category);
                const previewSrc =
                  staged?.dataUrl ||
                  existing?.dataUrl ||
                  (slot.category === 'FRONT_SHOP' ? shop.photoUrl : undefined);
                return (
                  <div
                    key={slot.category}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 p-2.5 bg-slate-50/70 dark:bg-slate-800/40 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-tight">
                        {isHi ? slot.labelHi : slot.labelEn}
                      </span>
                      {staged && (
                        <span className="text-[10px] font-bold text-teal-700 dark:text-teal-300">NEW</span>
                      )}
                    </div>
                    {previewSrc ? (
                      <img
                        src={previewSrc}
                        alt={slot.labelEn}
                        className="w-full h-24 object-cover rounded-lg border border-slate-200 dark:border-slate-700"
                      />
                    ) : (
                      <div className="w-full h-24 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 flex items-center justify-center text-slate-400 text-[11px]">
                        {isHi ? 'फोटो नहीं' : 'No Photo'}
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="cursor-pointer min-h-[36px] rounded-lg bg-[#1D4ED8] hover:bg-blue-800 text-white text-[11px] font-semibold flex items-center justify-center gap-1 px-2">
                        <Camera className="w-3.5 h-3.5" />
                        <span>{isHi ? 'कैमरा' : 'Camera'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="hidden"
                          onChange={(e) => handlePhotoPicked(slot.category, e.target.files?.[0])}
                        />
                      </label>
                      <label className="cursor-pointer min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-[11px] font-semibold flex items-center justify-center gap-1 px-2">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{isHi ? 'गैलरी' : 'Pick'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handlePhotoPicked(slot.category, e.target.files?.[0])}
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section 2: GPS Coordinates */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                2. {isHi ? 'दुकान GPS लोकेशन' : 'Shop GPS Coordinates & Verification'}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCaptureGps}
                  disabled={gpsLoading}
                  className="min-h-[38px] px-3 rounded-lg bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>
                    {gpsLoading
                      ? isHi
                        ? 'GPS ले रहे हैं...'
                        : 'Capturing...'
                      : isHi
                      ? 'लाइव GPS लें'
                      : 'Capture Live GPS'}
                  </span>
                </button>
                {Number(lat) !== 0 && Number(lng) !== 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      openSafeMapsNavigation({
                        lat: Number(lat),
                        lng: Number(lng),
                        label: shopName,
                      })
                    }
                    className="min-h-[38px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>{isHi ? 'मैप देखें' : 'Map'}</span>
                  </button>
                )}
              </div>
            </div>

            {gpsStatusMsg && (
              <div className="text-xs text-teal-700 dark:text-teal-300 font-medium">{gpsStatusMsg}</div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Latitude
                </label>
                <input
                  type="text"
                  value={lat}
                  readOnly={!isManualGpsCorrection}
                  onChange={(e) => setLat(e.target.value)}
                  placeholder="26.846700"
                  className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums read-only:bg-slate-100 dark:read-only:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Longitude
                </label>
                <input
                  type="text"
                  value={lng}
                  readOnly={!isManualGpsCorrection}
                  onChange={(e) => setLng(e.target.value)}
                  placeholder="80.946200"
                  className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums read-only:bg-slate-100 dark:read-only:bg-slate-800"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={isManualGpsCorrection}
                onChange={(e) => setIsManualGpsCorrection(e.target.checked)}
                className="w-4 h-4 rounded accent-[#1D4ED8]"
              />
              <span>
                {isHi
                  ? 'मैनुअल GPS सुधार चिह्नित करें (एडमिन ऑडिट में दिखेगा)'
                  : 'Flag Manual GPS Correction (recorded clearly for Admin review)'}
              </span>
            </label>

            {isManualGpsCorrection && (
              <input
                type="text"
                value={gpsCorrectionReason}
                onChange={(e) => setGpsCorrectionReason(e.target.value)}
                placeholder={
                  isHi ? 'मैनुअल GPS सुधार का कारण लिखें...' : 'Reason for manual GPS correction...'
                }
                className="w-full min-h-[40px] px-3 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-950/20 text-xs"
              />
            )}
          </div>

          {/* Section 3: Shop Profile Details (Strictly Village Master) */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              3. {isHi ? 'दुकान विवरण (प्रस्तावित अपडेट)' : 'Shop Profile Details (Proposed Update)'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isHi ? 'दुकान का नाम *' : 'Shop Name *'}
                </label>
                <input
                  type="text"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isHi ? 'मालिक का नाम *' : 'Owner Name *'}
                </label>
                <input
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isHi ? 'मोबाइल नंबर *' : 'Mobile Number *'}
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isHi ? 'वैकल्पिक मोबाइल' : 'Alternate Mobile'}
                </label>
                <input
                  type="tel"
                  value={alternatePhone}
                  onChange={(e) => setAlternatePhone(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isHi ? 'पूरा पता' : 'Full Shop Address'}
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isHi ? 'गांव / कस्बा (एडमिन मास्टर सूची)' : 'Village (Admin Master Only)'}
                </label>
                <select
                  value={villageId}
                  onChange={(e) => setVillageId(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="">{isHi ? '-- गांव चुनें --' : '-- Select Village --'}</option>
                  {activeVillages.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} {v.pincode ? `(${v.pincode})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isHi ? 'पिन कोड' : 'PIN Code'}
                </label>
                <input
                  type="text"
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isHi ? 'लैंडमार्क' : 'Landmark'}
                </label>
                <input
                  type="text"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  placeholder={isHi ? 'पास का मुख्य स्थान' : 'Near Bus Stand / Main Chowk'}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isHi ? 'व्यवसाय प्रकार' : 'Business Type'}
                </label>
                <select
                  value={businessType}
                  onChange={(e) => setBusinessType(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="Retail Kirana">Retail Kirana</option>
                  <option value="General Store">General Store</option>
                  <option value="Supermarket / Mini Mart">Supermarket / Mini Mart</option>
                  <option value="Wholesale Counter">Wholesale Counter</option>
                  <option value="Bakery & Confectionery">Bakery & Confectionery</option>
                  <option value="Medical & FMCG">Medical & FMCG</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isHi ? 'GST नंबर (वैकल्पिक)' : 'GST Number (Optional)'}
                </label>
                <input
                  type="text"
                  value={gstNumber}
                  onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                  placeholder="09AAAAA0000A1Z5"
                  className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm uppercase tabular-nums"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {isHi ? 'खुलने का समय' : 'Opens'}
                  </label>
                  <input
                    type="time"
                    value={openingTime}
                    onChange={(e) => setOpeningTime(e.target.value)}
                    className="w-full min-h-[42px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {isHi ? 'बंद होने का समय' : 'Closes'}
                  </label>
                  <input
                    type="time"
                    value={closingTime}
                    onChange={(e) => setClosingTime(e.target.value)}
                    className="w-full min-h-[42px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Section 4: Encrypted KYC Documents */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              4. {isHi ? 'एन्क्रिप्टेड KYC दस्तावेज़ अपलोड' : 'Encrypted KYC Documents (AES-256-GCM Protected)'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {requiredDocs.map((docType) => {
                const staged = stagedDocs.find((d) => d.docType === docType);
                const existing = existingDocs.find((d) => d.docType === docType);
                const label = KYC_DOC_META[docType] || { en: docType, hi: docType };
                return (
                  <div
                    key={docType}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 p-2.5 flex items-center justify-between gap-2 bg-white dark:bg-slate-950"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {isHi ? label.hi : label.en}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {staged
                          ? `${isHi ? 'तैयार: ' : 'Ready: '}${staged.originalName}`
                          : existing
                          ? `${isHi ? 'पहले से अपलोड' : 'On file'} (${existing.status})`
                          : isHi
                          ? 'अपलोड नहीं'
                          : 'Not uploaded'}
                      </div>
                    </div>
                    <label className="shrink-0 cursor-pointer min-h-[38px] px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-[#1D4ED8]" />
                      <span>{staged ? (isHi ? 'बदलें' : 'Change') : isHi ? 'चुनें' : 'Upload'}</span>
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        className="hidden"
                        onChange={(e) => handleDocPicked(docType, e.target.files?.[0])}
                      />
                    </label>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Remarks */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {isHi ? 'सेल्समैन टिप्पणी (एडमिन/बिलर के लिए)' : 'Salesman Field Remarks (for Admin/Biller review)'}
            </label>
            <textarea
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder={
                isHi
                  ? 'दुकान सत्यापन या बदलाव से जुड़ी जानकारी लिखें...'
                  : 'Note any shop changes, board update, or verification notes...'
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div className="text-[11px] text-slate-500 dark:text-slate-400 bg-blue-50/70 dark:bg-blue-950/25 border border-blue-200/70 dark:border-blue-900 rounded-lg p-2.5">
            {isHi
              ? 'सुरक्षा नीति: आपका अपडेट एडमिन/बिलर सत्यापन कतार में जाएगा। अनुमोदन से पहले दुकान का आधिकारिक स्वीकृत रिकॉर्ड नहीं बदला जाएगा।'
              : 'Governance Rule: Your submission enters the Admin/Biller Verification Queue. Official approved shop records remain protected until approved.'}
          </div>
        </form>

        {/* Footer Actions */}
        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200"
          >
            {isHi ? 'रद्द करें' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="min-h-[44px] px-5 rounded-xl bg-[#1D4ED8] hover:bg-blue-800 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-60"
          >
            {submitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
            <span>{isHi ? 'KYC सत्यापन हेतु भेजें' : 'Submit for Verification'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// INLINE ASSIGNED SHOP KYC REQUESTS QUEUE (ONLY ADMIN/BILLER ASSIGNED REQUESTS)
// ============================================================================
interface SalesmanShopKycQueueViewProps {
  assignedShops: Retailer[];
  onOpenKycModal: (shop: Retailer, kycRequest?: ShopKycRequest) => void;
  onOpenShop?: (shop: Retailer, initialTab?: 'OVERVIEW' | 'KYC_DOCS' | 'PROFILE_UPDATE') => void;
}

export const SalesmanShopKycQueueView: React.FC<SalesmanShopKycQueueViewProps> = ({
  assignedShops,
  onOpenKycModal,
  onOpenShop,
}) => {
  const { currentUser, retailers, shopKycRequests, markKycRequestInProgress, language } = useApp();
  const isHi = language === 'hi';
  const [filter, setFilter] = useState<'ALL' | 'ACTION_NEEDED' | 'SUBMITTED' | 'APPROVED'>('ALL');
  const [search, setSearch] = useState('');
  const [busyReqId, setBusyReqId] = useState<string | null>(null);

  const myAssignedKycRequests = useMemo(
    () =>
      shopKycRequests
        .filter((r) => r.assignedSalesmanId === currentUser.id)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [shopKycRequests, currentUser.id]
  );

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return myAssignedKycRequests.filter((req) => {
      if (
        filter === 'ACTION_NEEDED' &&
        !['KYC_REQUESTED', 'IN_PROGRESS', 'REJECTED_CORRECTION_REQUIRED'].includes(req.status)
      ) {
        return false;
      }
      if (
        filter === 'SUBMITTED' &&
        !['SUBMITTED_BY_SALESMAN', 'UNDER_BILLER_VERIFICATION', 'UNDER_ADMIN_VERIFICATION'].includes(
          req.status
        )
      ) {
        return false;
      }
      if (filter === 'APPROVED' && req.status !== 'APPROVED') return false;
      if (!q) return true;
      return (
        req.shopName.toLowerCase().includes(q) ||
        req.requestNumber.toLowerCase().includes(q) ||
        (req.village || '').toLowerCase().includes(q) ||
        req.reason.toLowerCase().includes(q)
      );
    });
  }, [myAssignedKycRequests, filter, search]);

  const findShop = (retailerId: string): Retailer | undefined =>
    retailers.find((r) => r.id === retailerId) || assignedShops.find((r) => r.id === retailerId);

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {isHi ? 'सौंपे गए दुकान KYC अनुरोध' : 'Assigned Shop KYC Requests'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isHi
                ? 'यहाँ केवल वे दुकानें दिखती हैं जिनके लिए एडमिन या बिलर ने आपको KYC / Re-KYC अनुरोध भेजा है।'
                : 'Only shops with an active KYC / Re-KYC / Document Update request assigned to you by Admin or Biller appear here.'}
            </p>
          </div>
          <div className="text-xs font-semibold text-[#1D4ED8] dark:text-blue-400 tabular-nums">
            {myAssignedKycRequests.length} {isHi ? 'कुल KYC अनुरोध' : 'Assigned Requests'}
          </div>
        </div>

        {/* Search & Filter Row */}
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isHi ? 'दुकान, गांव, कारण या अनुरोध # खोजें...' : 'Search shop, village, reason or request #...'}
              className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                ['ALL', 'All', 'सभी'],
                ['ACTION_NEEDED', 'Action Required', 'कार्य लंबित'],
                ['SUBMITTED', 'Submitted / Verifying', 'सत्यापन में'],
                ['APPROVED', 'Approved', 'स्वीकृत'],
              ] as const
            ).map(([key, en, hi]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap border transition-colors cursor-pointer ${
                  filter === key
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                }`}
              >
                {isHi ? hi : en}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Assigned KYC Request Cards */}
      {filteredRequests.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
          <ShieldCheck className="w-8 h-8 text-[#0D9488] mx-auto opacity-75" />
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
            {myAssignedKycRequests.length === 0
              ? isHi
                ? 'एडमिन या बिलर द्वारा अभी कोई KYC अनुरोध नहीं भेजा गया है'
                : 'No KYC Requests Assigned Yet'
              : isHi
              ? 'इस फ़िल्टर में कोई KYC अनुरोध नहीं मिला'
              : 'No KYC requests match this filter'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {isHi
              ? 'सामान्य दुकान जानकारी, फोटो या GPS अपडेट करने के लिए किसी भी दुकान के Shop Details में "Profile Update" टैब का उपयोग करें।'
              : 'To update general shop info, photo, or GPS anytime, open any shop and use the "Profile Update" tab.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredRequests.map((req) => {
            const meta = getKycRequestStatusMeta(req.status);
            const shop = findShop(req.retailerId);
            const canSubmit = ['KYC_REQUESTED', 'IN_PROGRESS', 'REJECTED_CORRECTION_REQUIRED'].includes(
              req.status
            );
            return (
              <div
                key={req.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-[#1D4ED8] dark:text-blue-400">
                          {req.requestNumber}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          · {req.requestType.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white truncate mt-0.5">
                        {req.shopName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {req.village || shop?.village || '—'} ·{' '}
                        {isHi ? 'अनुरोधकर्ता: ' : 'By: '}
                        {req.requestedByName} ({req.requestedByRole})
                        {req.dueDate ? ` · Due ${req.dueDate}` : ''}
                      </div>
                    </div>
                    <span className={`text-[11px] font-bold shrink-0 ${meta.tone}`}>
                      {isHi ? meta.labelHi : meta.labelEn}
                    </span>
                  </div>

                  <p className="text-xs text-slate-700 dark:text-slate-200">
                    <strong>{isHi ? 'कारण: ' : 'Reason: '}</strong>
                    {req.reason}
                  </p>

                  {req.requiredDocs.length > 0 && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      <strong>{isHi ? 'आवश्यक दस्तावेज़: ' : 'Required Docs: '}</strong>
                      {req.requiredDocs.map((d) => d.replace(/_/g, ' ')).join(', ')}
                    </p>
                  )}

                  {req.status === 'REJECTED_CORRECTION_REQUIRED' && req.reviewRemarks && (
                    <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-lg px-2.5 py-2 font-semibold">
                      {isHi ? 'सुधार कारण: ' : 'Correction Required: '}
                      {req.reviewRemarks}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {req.status === 'KYC_REQUESTED' && (
                    <button
                      type="button"
                      disabled={busyReqId === req.id}
                      onClick={async () => {
                        setBusyReqId(req.id);
                        await markKycRequestInProgress(req.id);
                        setBusyReqId(null);
                      }}
                      className="min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      {isHi ? 'कार्य प्रारंभ (In Progress)' : 'Start KYC'}
                    </button>
                  )}
                  {shop && canSubmit && (
                    <button
                      type="button"
                      onClick={() => onOpenKycModal(shop, req)}
                      className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#1D4ED8] hover:bg-blue-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>
                        {req.status === 'REJECTED_CORRECTION_REQUIRED'
                          ? isHi
                            ? 'सुधार कर पुनः सबमिट करें'
                            : 'Correct & Resubmit KYC'
                          : isHi
                          ? 'KYC भरें व सबमिट करें'
                          : 'Fill & Submit KYC'}
                      </span>
                    </button>
                  )}
                  {shop && onOpenShop && (
                    <button
                      type="button"
                      onClick={() => onOpenShop(shop, 'KYC_DOCS')}
                      className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold cursor-pointer"
                    >
                      {isHi ? 'दुकान खोलें' : 'Open Shop'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  MapPin,
  Navigation,
  RefreshCw,
  Send,
  Upload,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Retailer, ShopProfileUpdateRequest } from '../../types';
import { captureForegroundLocation, openSafeMapsNavigation } from '../../services/androidPermissions';
import { SafeImage } from '../common/SafeImage';
import { formatDateShort, getProfileUpdateStatusMeta } from './salesmanNavTypes';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

interface ShopProfileUpdateTabProps {
  shop: Retailer;
  requests: ShopProfileUpdateRequest[];
  onSubmitted: (message: string) => void;
}

export const ShopProfileUpdateTab: React.FC<ShopProfileUpdateTabProps> = ({
  shop,
  requests,
  onSubmitted,
}) => {
  const { villages, submitShopProfileUpdate, language } = useApp();
  const isHi = language === 'hi';

  const activeVillages = useMemo(
    () => villages.filter((v) => v.isActive !== false),
    [villages]
  );

  // Editable form state initialized from official approved shop record
  const [shopName, setShopName] = useState(shop.shopName || '');
  const [ownerName, setOwnerName] = useState(shop.ownerName || '');
  const [phone, setPhone] = useState(shop.phone || '');
  const [alternatePhone, setAlternatePhone] = useState(shop.alternatePhone || '');
  const [address, setAddress] = useState(shop.address || '');
  const [villageId, setVillageId] = useState(shop.villageId || '');
  const [pincode, setPincode] = useState(shop.pincode || '');
  const [landmark, setLandmark] = useState(shop.landmark || '');
  const [gstStatus, setGstStatus] = useState<'REGISTERED' | 'UNREGISTERED' | 'COMPOSITION'>(
    shop.gstNumber ? 'REGISTERED' : 'UNREGISTERED'
  );
  const [gstNumber, setGstNumber] = useState(shop.gstNumber || '');
  const [category, setCategory] = useState<string>(shop.category || 'RETAILER');
  const [businessType, setBusinessType] = useState(shop.businessType || 'Retail Kirana');
  const [openingTime, setOpeningTime] = useState(shop.openingTime || '09:00');
  const [closingTime, setClosingTime] = useState(shop.closingTime || '21:00');
  const [shopPhotoDataUrl, setShopPhotoDataUrl] = useState<string>('');
  const [lat, setLat] = useState<string>(shop.lat ? String(shop.lat) : '');
  const [lng, setLng] = useState<string>(shop.lng ? String(shop.lng) : '');
  const [gpsAccuracy, setGpsAccuracy] = useState<number | undefined>(shop.gpsAccuracy);
  const [isManualGpsCorrection, setIsManualGpsCorrection] = useState(false);
  const [gpsCorrectionReason, setGpsCorrectionReason] = useState('');
  const [remarks, setRemarks] = useState('');

  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsMsg, setGpsMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sortedRequests = useMemo(
    () => [...requests].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
    [requests]
  );

  const handleCaptureGps = async () => {
    setGpsLoading(true);
    setGpsMsg(null);
    const res = await captureForegroundLocation({ enableHighAccuracy: true, timeoutMs: 12000 });
    setGpsLoading(false);
    if (res.ok && res.position) {
      setLat(res.position.lat.toFixed(6));
      setLng(res.position.lng.toFixed(6));
      setGpsAccuracy(res.position.accuracy);
      setIsManualGpsCorrection(false);
      setGpsMsg(
        isHi
          ? `लाइव GPS कैप्चर हो गया (±${Math.round(res.position.accuracy)}m)`
          : `Live GPS captured (±${Math.round(res.position.accuracy)}m accuracy)`
      );
    } else {
      setGpsMsg(res.error || (isHi ? 'GPS प्राप्त नहीं हो सका।' : 'Unable to capture live GPS location.'));
    }
  };

  const handlePhotoSelect = async (file?: File | null) => {
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      setErrorMsg(isHi ? 'फोटो का आकार 6MB से कम होना चाहिए।' : 'Photo file size must be under 6MB.');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setShopPhotoDataUrl(dataUrl);
      setErrorMsg(null);
    } catch {
      setErrorMsg(isHi ? 'फोटो लोड करने में त्रुटि हुई।' : 'Could not read image file.');
    }
  };

  const handleLoadFromRequest = (req: ShopProfileUpdateRequest) => {
    const p = req.proposedValues;
    if (p.shopName !== undefined) setShopName(p.shopName);
    if (p.ownerName !== undefined) setOwnerName(p.ownerName);
    if (p.phone !== undefined) setPhone(p.phone);
    if (p.alternatePhone !== undefined) setAlternatePhone(p.alternatePhone);
    if (p.address !== undefined) setAddress(p.address);
    if (p.villageId !== undefined) setVillageId(p.villageId);
    if (p.pincode !== undefined) setPincode(p.pincode);
    if (p.landmark !== undefined) setLandmark(p.landmark);
    if (p.gstStatus) setGstStatus(p.gstStatus);
    if (p.gstNumber !== undefined) setGstNumber(p.gstNumber);
    if (p.category) setCategory(p.category);
    if (p.businessType !== undefined) setBusinessType(p.businessType);
    if (p.openingTime !== undefined) setOpeningTime(p.openingTime);
    if (p.closingTime !== undefined) setClosingTime(p.closingTime);
    if (p.lat !== undefined) setLat(String(p.lat));
    if (p.lng !== undefined) setLng(String(p.lng));
    if (p.shopPhotoDataUrl) setShopPhotoDataUrl(p.shopPhotoDataUrl);
    setRemarks(req.remarks || '');
    setErrorMsg(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!shopName.trim() || !ownerName.trim()) {
      setErrorMsg(isHi ? 'दुकान का नाम और मालिक का नाम अनिवार्य है।' : 'Shop Name and Owner Name are required.');
      return;
    }
    if (phone.trim().length < 10) {
      setErrorMsg(isHi ? 'कृपया मान्य 10 अंकों का मोबाइल नंबर दर्ज करें।' : 'Please enter a valid 10-digit mobile number.');
      return;
    }
    if (isManualGpsCorrection && !gpsCorrectionReason.trim()) {
      setErrorMsg(
        isHi
          ? 'मैनुअल GPS सुधार के लिए कारण लिखना अनिवार्य है।'
          : 'Reason is mandatory when flagging a manual GPS correction.'
      );
      return;
    }

    const parsedLat = lat.trim() ? Number(lat) : undefined;
    const parsedLng = lng.trim() ? Number(lng) : undefined;

    setSubmitting(true);
    const res = await submitShopProfileUpdate(shop.id, {
      shopName: shopName.trim(),
      ownerName: ownerName.trim(),
      phone: phone.trim(),
      alternatePhone: alternatePhone.trim() || undefined,
      address: address.trim(),
      villageId: villageId || undefined,
      pincode: pincode.trim() || undefined,
      landmark: landmark.trim() || undefined,
      gstStatus,
      gstNumber: gstStatus === 'UNREGISTERED' ? '' : gstNumber.trim().toUpperCase(),
      category,
      businessType: businessType.trim() || undefined,
      openingTime: openingTime || undefined,
      closingTime: closingTime || undefined,
      shopPhotoDataUrl: shopPhotoDataUrl || undefined,
      lat: Number.isFinite(parsedLat) ? parsedLat : undefined,
      lng: Number.isFinite(parsedLng) ? parsedLng : undefined,
      gpsAccuracy,
      isManualGpsCorrection,
      gpsCorrectionReason: isManualGpsCorrection ? gpsCorrectionReason.trim() : undefined,
      remarks: remarks.trim() || undefined,
    });
    setSubmitting(false);

    if (!res.success) {
      setErrorMsg(res.error || (isHi ? 'प्रोफ़ाइल अपडेट सबमिट नहीं हो सका।' : 'Failed to submit profile update.'));
      return;
    }

    setShopPhotoDataUrl('');
    setRemarks('');
    setIsManualGpsCorrection(false);
    setGpsCorrectionReason('');
    onSubmitted(
      isHi
        ? 'प्रोफ़ाइल अपडेट अनुरोध एडमिन/बिलर अनुमोदन कतार में सफलतापूर्वक भेजा गया। स्वीकृति से पहले आधिकारिक रिकॉर्ड नहीं बदलेगा।'
        : 'Profile update request submitted for Admin/Biller approval. Official shop record remains unchanged until approved.'
    );
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Governance Notice */}
      <div className="rounded-xl bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 px-4 py-3 text-blue-900 dark:text-blue-200 flex items-start gap-2.5">
        <UserCheck className="w-4 h-4 text-[#1D4ED8] dark:text-blue-400 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <p className="font-bold text-xs">
            {isHi
              ? 'दुकान प्रोफ़ाइल अपडेट (एडमिन / बिलर अनुमोदन के अधीन)'
              : 'Shop Profile Update (Subject to Admin / Biller Approval)'}
          </p>
          <p className="text-[11px] opacity-90">
            {isHi
              ? 'यहाँ आप दुकान की जानकारी, फोटो और GPS अपडेट का अनुरोध भेज सकते हैं (चाहे KYC अनुरोध हो या न हो)। जब तक एडमिन या बिलर इसे स्वीकृत नहीं करते, दुकान का आधिकारिक रिकॉर्ड नहीं बदलेगा।'
              : 'Submit updates to shop details, photo, or GPS location anytime (with or without a KYC request). The official approved shop record is never overwritten until Admin or Biller approves your request.'}
          </p>
        </div>
      </div>

      {/* Main Profile Update Form */}
      <form onSubmit={handleSubmit} className="mi-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--erp-border)]">
          <div>
            <h3 className="text-sm font-bold text-[var(--erp-text)]">
              {isHi ? 'दुकान प्रोफ़ाइल विवरण अपडेट करें' : 'Update Shop Profile Details'}
            </h3>
            <p className="text-[11px] text-[var(--erp-muted)]">
              {shop.shopName} ({shop.retailerCode || shop.id})
            </p>
          </div>
          <span className="text-[11px] font-semibold text-[#0D9488]">
            {isHi ? 'प्रस्तावित बदलाव → Pending Approval' : 'Saves as Pending Approval Request'}
          </span>
        </div>

        {errorMsg && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-rose-800 dark:text-rose-200 font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Section A: Basic Shop & Owner Info */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-[var(--erp-muted)] mb-1">
              {isHi ? 'दुकान का नाम *' : 'Shop Name *'}
            </label>
            <input
              type="text"
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              className="mi-input w-full min-h-[42px]"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[var(--erp-muted)] mb-1">
              {isHi ? 'मालिक का नाम *' : 'Owner Name *'}
            </label>
            <input
              type="text"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className="mi-input w-full min-h-[42px]"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[var(--erp-muted)] mb-1">
              {isHi ? 'मोबाइल नंबर *' : 'Mobile Number *'}
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="mi-input w-full min-h-[42px] font-mono tabular-nums"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[var(--erp-muted)] mb-1">
              {isHi ? 'वैकल्पिक मोबाइल नंबर' : 'Alternate Mobile Number'}
            </label>
            <input
              type="tel"
              value={alternatePhone}
              onChange={(e) => setAlternatePhone(e.target.value)}
              placeholder={isHi ? 'वैकल्पिक नंबर' : 'Optional alternate phone'}
              className="mi-input w-full min-h-[42px] font-mono tabular-nums"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-[var(--erp-muted)] mb-1">
              {isHi ? 'दुकान का पूरा पता' : 'Shop Address'}
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="mi-input w-full min-h-[42px]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[var(--erp-muted)] mb-1">
              {isHi ? 'गांव / कस्बा (एडमिन मास्टर सूची)' : 'Village (Admin Master List)'}
            </label>
            <select
              value={villageId}
              onChange={(e) => setVillageId(e.target.value)}
              className="mi-input w-full min-h-[42px]"
            >
              <option value="">{isHi ? '-- गांव चुनें --' : '-- Select Village --'}</option>
              {activeVillages.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} {v.pincode ? `(${v.pincode})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-[var(--erp-muted)] mb-1">
                {isHi ? 'पिन कोड' : 'PIN Code'}
              </label>
              <input
                type="text"
                value={pincode}
                onChange={(e) => setPincode(e.target.value)}
                className="mi-input w-full min-h-[42px] font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--erp-muted)] mb-1">
                {isHi ? 'लैंडमार्क' : 'Landmark'}
              </label>
              <input
                type="text"
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                placeholder={isHi ? 'मुख्य स्थान' : 'Near Chowk'}
                className="mi-input w-full min-h-[42px]"
              />
            </div>
          </div>

          {/* GST, Category, Business Type & Timing */}
          <div>
            <label className="block text-[11px] font-semibold text-[var(--erp-muted)] mb-1">
              {isHi ? 'GST स्थिति' : 'GST Status'}
            </label>
            <select
              value={gstStatus}
              onChange={(e) => setGstStatus(e.target.value as 'REGISTERED' | 'UNREGISTERED' | 'COMPOSITION')}
              className="mi-input w-full min-h-[42px]"
            >
              <option value="UNREGISTERED">Unregistered</option>
              <option value="REGISTERED">Registered (Regular GST)</option>
              <option value="COMPOSITION">Composition Scheme</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[var(--erp-muted)] mb-1">
              {isHi ? 'GST नंबर' : 'GST Number'}
            </label>
            <input
              type="text"
              value={gstNumber}
              disabled={gstStatus === 'UNREGISTERED'}
              onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
              placeholder={gstStatus === 'UNREGISTERED' ? 'N/A (Unregistered)' : '09AAAAA0000A1Z5'}
              className="mi-input w-full min-h-[42px] font-mono uppercase disabled:opacity-50"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[var(--erp-muted)] mb-1">
              {isHi ? 'दुकान श्रेणी (Shop Category)' : 'Shop Category'}
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mi-input w-full min-h-[42px]"
            >
              <option value="RETAILER">Retailer</option>
              <option value="SEMI_WHOLESALER">Semi-Wholesaler</option>
              <option value="WHOLESALER">Wholesaler</option>
              <option value="SUPER_STOCKIST">Super Stockist</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[var(--erp-muted)] mb-1">
              {isHi ? 'व्यवसाय प्रकार (Business Type)' : 'Business Type'}
            </label>
            <select
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value)}
              className="mi-input w-full min-h-[42px]"
            >
              <option value="Retail Kirana">Retail Kirana</option>
              <option value="General Store">General Store</option>
              <option value="Supermarket / Mini Mart">Supermarket / Mini Mart</option>
              <option value="Wholesale Counter">Wholesale Counter</option>
              <option value="Bakery & Confectionery">Bakery & Confectionery</option>
              <option value="Medical & FMCG">Medical & FMCG</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-[var(--erp-muted)] mb-1">
                {isHi ? 'खुलने का समय' : 'Opening Time'}
              </label>
              <input
                type="time"
                value={openingTime}
                onChange={(e) => setOpeningTime(e.target.value)}
                className="mi-input w-full min-h-[42px]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--erp-muted)] mb-1">
                {isHi ? 'बंद होने का समय' : 'Closing Time'}
              </label>
              <input
                type="time"
                value={closingTime}
                onChange={(e) => setClosingTime(e.target.value)}
                className="mi-input w-full min-h-[42px]"
              />
            </div>
          </div>
        </div>

        {/* Section B: Shop Photo & Live GPS */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[var(--erp-border)]">
          {/* Shop Photo */}
          <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[var(--erp-text)]">
                {isHi ? 'दुकान की फोटो (Shop Photo)' : 'Shop Photo'}
              </span>
              {shopPhotoDataUrl && (
                <span className="text-[10px] font-bold text-[#0D9488]">
                  {isHi ? 'नई फोटो चयनित' : 'New Photo Staged'}
                </span>
              )}
            </div>
            <div className="flex items-center gap-3">
              <SafeImage
                src={shopPhotoDataUrl || shop.photoUrl}
                alt={shop.shopName}
                fallbackText={shop.shopName}
                className="w-20 h-20 rounded-xl object-cover border border-[var(--erp-border)] shrink-0"
              />
              <div className="flex flex-col gap-2 flex-1">
                <label className="cursor-pointer min-h-[40px] px-3 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white font-semibold flex items-center justify-center gap-1.5">
                  <Camera className="w-3.5 h-3.5" />
                  <span>{isHi ? 'कैमरे से फोटो लें' : 'Take Shop Photo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => handlePhotoSelect(e.target.files?.[0])}
                  />
                </label>
                <label className="cursor-pointer min-h-[40px] px-3 rounded-xl border border-[var(--erp-border)] bg-white dark:bg-slate-900 text-[var(--erp-text)] font-semibold flex items-center justify-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isHi ? 'गैलरी से चुनें' : 'Upload from Gallery'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handlePhotoSelect(e.target.files?.[0])}
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Shop GPS Location */}
          <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[var(--erp-text)]">
                {isHi ? 'दुकान GPS लोकेशन' : 'Shop GPS Location'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCaptureGps}
                  disabled={gpsLoading}
                  className="min-h-[38px] px-3 rounded-xl bg-[#0D9488] hover:bg-teal-700 text-white font-semibold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>
                    {gpsLoading
                      ? isHi
                        ? 'GPS ले रहे हैं...'
                        : 'Capturing...'
                      : isHi
                      ? 'लाइव GPS लें'
                      : 'Capture GPS'}
                  </span>
                </button>
                {Number(lat) !== 0 && Number(lng) !== 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      openSafeMapsNavigation({ lat: Number(lat), lng: Number(lng), label: shopName })
                    }
                    className="min-h-[38px] px-2.5 rounded-xl border border-[var(--erp-border)] bg-white dark:bg-slate-900 font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>Map</span>
                  </button>
                )}
              </div>
            </div>

            {gpsMsg && <p className="text-[11px] font-semibold text-[#0D9488]">{gpsMsg}</p>}

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={lat}
                readOnly={!isManualGpsCorrection}
                onChange={(e) => setLat(e.target.value)}
                placeholder="Latitude"
                className="mi-input min-h-[38px] font-mono tabular-nums read-only:opacity-75"
              />
              <input
                type="text"
                value={lng}
                readOnly={!isManualGpsCorrection}
                onChange={(e) => setLng(e.target.value)}
                placeholder="Longitude"
                className="mi-input min-h-[38px] font-mono tabular-nums read-only:opacity-75"
              />
            </div>

            <label className="flex items-center gap-2 text-[11px] text-[var(--erp-muted)] cursor-pointer">
              <input
                type="checkbox"
                checked={isManualGpsCorrection}
                onChange={(e) => setIsManualGpsCorrection(e.target.checked)}
                className="w-4 h-4 accent-[#1D4ED8]"
              />
              <span>
                {isHi ? 'मैनुअल GPS सुधार चिह्नित करें (कारण अनिवार्य)' : 'Manual GPS Correction (reason required)'}
              </span>
            </label>
            {isManualGpsCorrection && (
              <input
                type="text"
                value={gpsCorrectionReason}
                onChange={(e) => setGpsCorrectionReason(e.target.value)}
                placeholder={isHi ? 'मैनुअल GPS सुधार का कारण...' : 'Reason for manual GPS edit...'}
                className="mi-input w-full min-h-[38px]"
              />
            )}
          </div>
        </div>

        {/* Remarks */}
        <div>
          <label className="block text-[11px] font-semibold text-[var(--erp-muted)] mb-1">
            {isHi ? 'अपडेट टिप्पणी (Remarks for Admin / Biller)' : 'Update Remarks (for Admin / Biller Review)'}
          </label>
          <textarea
            rows={2}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder={
              isHi
                ? 'उदा. दुकान का नया मोबाइल नंबर या पता बदला है...'
                : 'Explain what changed on the shop visit (e.g. new board, updated phone, shifted shop)...'
            }
            className="mi-input w-full"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[44px] px-6 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            {submitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>
              {submitting
                ? isHi
                  ? 'भेजा जा रहा है...'
                  : 'Submitting...'
                : isHi
                ? 'Save & Submit (अनुमोदन हेतु भेजें)'
                : 'Save & Submit for Approval'}
            </span>
          </button>
        </div>
      </form>

      {/* Profile Update Request History */}
      <div className="mi-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-[var(--erp-text)] flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-[#0D9488]" />
            <span>
              {isHi
                ? `प्रोफ़ाइल अपडेट अनुरोध इतिहास (${sortedRequests.length})`
                : `Profile Update Request History (${sortedRequests.length})`}
            </span>
          </h4>
        </div>

        {sortedRequests.length === 0 ? (
          <p className="text-[var(--erp-muted)] py-3">
            {isHi
              ? 'इस दुकान के लिए अभी तक कोई प्रोफ़ाइल अपडेट अनुरोध सबमिट नहीं किया गया है।'
              : 'No profile update requests submitted for this shop yet.'}
          </p>
        ) : (
          <div className="space-y-2.5">
            {sortedRequests.map((req) => {
              const meta = getProfileUpdateStatusMeta(req.status);
              const needsResubmit = req.status === 'REJECTED' || req.status === 'CORRECTION_REQUIRED';
              return (
                <div
                  key={req.id}
                  className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] p-3.5 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-[var(--erp-text)]">
                        {req.requestNumber}
                      </span>
                      <span className="text-[var(--erp-muted)]">
                        {' · '}
                        {formatDateShort(req.submittedAt)}
                        {' · '}
                        {req.salesmanName}
                      </span>
                    </div>
                    <span className={`font-bold text-xs ${meta.tone}`}>
                      {isHi ? meta.labelHi : meta.labelEn}
                    </span>
                  </div>

                  {req.changedFields.length > 0 && (
                    <p className="text-[11px] text-[var(--erp-muted)]">
                      {isHi ? 'बदले गए फ़ील्ड: ' : 'Changed fields: '}
                      <strong className="text-[var(--erp-text)]">
                        {req.changedFields.join(', ')}
                      </strong>
                    </p>
                  )}

                  {req.remarks && (
                    <p className="text-[11px] text-[var(--erp-muted)]">
                      {isHi ? 'टिप्पणी: ' : 'Salesman note: '}
                      {req.remarks}
                    </p>
                  )}

                  {req.reviewRemarks && (
                    <div
                      className={`rounded-lg px-3 py-2 text-[11px] font-semibold flex items-start gap-2 ${
                        needsResubmit
                          ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-800'
                          : 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800'
                      }`}
                    >
                      {needsResubmit ? (
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      )}
                      <span>
                        {req.reviewedByName ? `${req.reviewedByName} (${req.reviewedByRole || 'Reviewer'}): ` : ''}
                        {req.reviewRemarks}
                      </span>
                    </div>
                  )}

                  {needsResubmit && (
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() => handleLoadFromRequest(req)}
                        className="min-h-[36px] px-3 rounded-lg bg-[#1D4ED8] hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer"
                      >
                        {isHi ? 'सुधार कर पुनः भेजें' : 'Load into Form & Resubmit'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

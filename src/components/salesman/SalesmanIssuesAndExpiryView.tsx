import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  CalendarClock,
  Camera,
  CheckCircle2,
  PackageX,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Retailer, ShopProductIssueType } from '../../types';
import { enqueueSalesmanOfflineRecord } from '../../utils/salesmanOfflineQueue';
import { formatDateShort } from './salesmanNavTypes';

const ISSUE_TYPE_OPTIONS: Array<{ value: ShopProductIssueType; en: string; hi: string }> = [
  { value: 'DAMAGED_ITEM', en: 'Old / Damaged Stock', hi: 'पुराना / क्षतिग्रस्त माल' },
  { value: 'PACKAGING_PROBLEM', en: 'Packaging / Seal Problem', hi: 'पैकेजिंग / सील समस्या' },
  { value: 'QUALITY_PROBLEM', en: 'Product Quality Problem', hi: 'गुणवत्ता समस्या' },
  { value: 'WRONG_PRODUCT', en: 'Wrong Product Delivered', hi: 'गलत उत्पाद डिलीवर हुआ' },
  { value: 'SHORT_QUANTITY', en: 'Short Quantity in Pack / Box', hi: 'पैकेट / कार्टन में कम मात्रा' },
  { value: 'EXPIRED_ITEM', en: 'Expired Item Found', hi: 'एक्सपायर्ड आइटम मिला' },
  { value: 'NEAR_EXPIRY', en: 'Near Expiry Item Found', hi: 'निकट एक्सपायरी आइटम मिला' },
  { value: 'OTHER', en: 'Other Product Issue', hi: 'अन्य उत्पाद समस्या' },
];

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Unable to read image'));
    reader.readAsDataURL(file);
  });
}

function calcExpiryPreview(expiryDate: string, thresholdDays: number): {
  remainingDays: number | null;
  status: 'EXPIRED' | 'EXPIRING_SOON' | 'SAFE' | null;
} {
  if (!expiryDate) return { remainingDays: null, status: null };
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const exp = new Date(expiryDate);
  if (Number.isNaN(exp.getTime())) return { remainingDays: null, status: null };
  exp.setHours(0, 0, 0, 0);
  const diff = Math.round((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (diff < 0) return { remainingDays: diff, status: 'EXPIRED' };
  if (diff <= thresholdDays) return { remainingDays: diff, status: 'EXPIRING_SOON' };
  return { remainingDays: diff, status: 'SAFE' };
}

interface SalesmanIssuesAndExpiryViewProps {
  mode: 'PRODUCT_ISSUES' | 'EXPIRY_REPORTS';
  shops: Retailer[];
  preselectedShopId?: string;
}

interface ExpiryDraftRow {
  rowId: string;
  productId: string;
  productName: string;
  company: string;
  batchNumber: string;
  mfgDate: string;
  expiryDate: string;
  quantity: string;
  packSize: string;
  photoUrl?: string;
  remarks: string;
}

const createEmptyExpiryRow = (): ExpiryDraftRow => ({
  rowId: `exp-row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  productId: '',
  productName: '',
  company: '',
  batchNumber: '',
  mfgDate: '',
  expiryDate: '',
  quantity: '1',
  packSize: '',
  remarks: '',
});

export const SalesmanIssuesAndExpiryView: React.FC<SalesmanIssuesAndExpiryViewProps> = ({
  mode,
  shops,
  preselectedShopId,
}) => {
  const {
    currentUser,
    products,
    orders,
    companySettings,
    shopProductIssues,
    shopExpiryReports,
    submitShopProductIssue,
    submitShopExpiryReport,
    language,
  } = useApp();

  const isHi = language === 'hi';
  const thresholdDays = companySettings.expirySoonThresholdDays || 30;

  // Shared shop selector
  const [selectedShopId, setSelectedShopId] = useState(preselectedShopId || shops[0]?.id || '');
  const [bannerMsg, setBannerMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Product Issue form state
  const [issueProductId, setIssueProductId] = useState('');
  const [issueProductName, setIssueProductName] = useState('');
  const [issueBrand, setIssueBrand] = useState('');
  const [issueType, setIssueType] = useState<ShopProductIssueType>('DAMAGED_ITEM');
  const [relatedOrderId, setRelatedOrderId] = useState('');
  const [relatedInvoiceNo, setRelatedInvoiceNo] = useState('');
  const [qtyAffected, setQtyAffected] = useState('1');
  const [unit, setUnit] = useState('Pcs');
  const [description, setDescription] = useState('');
  const [issuePhotoUrl, setIssuePhotoUrl] = useState<string | undefined>(undefined);
  const [issueRemarks, setIssueRemarks] = useState('');

  // Expiry Report form state (multi-product)
  const [expiryRows, setExpiryRows] = useState<ExpiryDraftRow[]>([createEmptyExpiryRow()]);
  const [expiryReportRemarks, setExpiryReportRemarks] = useState('');

  const selectedShop = useMemo(
    () => shops.find((s) => s.id === selectedShopId),
    [shops, selectedShopId]
  );

  const shopOrders = useMemo(
    () =>
      orders
        .filter((o) => o.retailerId === selectedShopId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 20),
    [orders, selectedShopId]
  );

  const myProductIssues = useMemo(
    () =>
      shopProductIssues
        .filter((r) => r.salesmanId === currentUser.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [shopProductIssues, currentUser.id]
  );

  const myExpiryReports = useMemo(
    () =>
      shopExpiryReports
        .filter((r) => r.salesmanId === currentUser.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [shopExpiryReports, currentUser.id]
  );

  const handleSelectIssueProduct = (pid: string) => {
    setIssueProductId(pid);
    const p = products.find((item) => item.id === pid);
    if (p) {
      setIssueProductName(p.name);
      setIssueBrand(p.company || p.brand || '');
    }
  };

  const handleSubmitProductIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    setBannerMsg(null);
    if (!selectedShopId) {
      setBannerMsg({ ok: false, text: isHi ? 'कृपया दुकान चुनें।' : 'Please select a shop.' });
      return;
    }
    if (!issueProductName.trim() || !description.trim()) {
      setBannerMsg({
        ok: false,
        text: isHi ? 'उत्पाद का नाम और समस्या विवरण आवश्यक है।' : 'Product name and issue description are required.',
      });
      return;
    }

    const payload = {
      retailerId: selectedShopId,
      productId: issueProductId || undefined,
      productName: issueProductName.trim(),
      companyBrand: issueBrand.trim() || undefined,
      issueType,
      relatedOrderId: relatedOrderId || undefined,
      relatedInvoiceNo: relatedInvoiceNo.trim() || undefined,
      quantityAffected: Math.max(1, Number(qtyAffected) || 1),
      unit,
      description: description.trim(),
      photoUrl: issuePhotoUrl,
      remarks: issueRemarks.trim() || undefined,
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      enqueueSalesmanOfflineRecord({
        salesmanId: currentUser.id,
        type: 'PRODUCT_ISSUE',
        retailerId: selectedShopId,
        shopName: selectedShop?.shopName || 'Shop',
        payload,
      });
      setBannerMsg({
        ok: true,
        text: isHi
          ? 'ऑफ़लाइन: उत्पाद समस्या रिपोर्ट सहेजी गई, नेटवर्क आते ही सिंक होगी।'
          : 'Offline: Product issue saved locally and queued for automatic sync.',
      });
      setIssueProductId('');
      setIssueProductName('');
      setDescription('');
      setIssuePhotoUrl(undefined);
      setIssueRemarks('');
      return;
    }

    setSubmitting(true);
    const res = await submitShopProductIssue(payload);
    setSubmitting(false);

    if (!res.success) {
      setBannerMsg({ ok: false, text: res.error || 'Failed to submit product issue report.' });
      return;
    }

    setBannerMsg({
      ok: true,
      text: isHi
        ? 'उत्पाद समस्या रिपोर्ट एडमिन/बिलर को भेजी गई। स्टॉक, बिल या बकाया में कोई स्वचालित बदलाव नहीं किया गया।'
        : 'Product issue reported to Admin/Biller. No stock, invoice, or shopkeeper balance was auto-modified.',
    });
    setIssueProductId('');
    setIssueProductName('');
    setIssueBrand('');
    setRelatedOrderId('');
    setRelatedInvoiceNo('');
    setQtyAffected('1');
    setDescription('');
    setIssuePhotoUrl(undefined);
    setIssueRemarks('');
  };

  const updateExpiryRow = (rowId: string, patch: Partial<ExpiryDraftRow>) => {
    setExpiryRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
  };

  const handleSelectExpiryProduct = (rowId: string, pid: string) => {
    const p = products.find((item) => item.id === pid);
    updateExpiryRow(rowId, {
      productId: pid,
      productName: p ? p.name : '',
      company: p ? p.company || p.brand || '' : '',
      packSize: p?.packingSize || p?.packingDetails || '',
    });
  };

  const handleSubmitExpiryReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setBannerMsg(null);
    if (!selectedShopId) {
      setBannerMsg({ ok: false, text: isHi ? 'कृपया दुकान चुनें।' : 'Please select a shop.' });
      return;
    }
    const validRows = expiryRows.filter((r) => r.productName.trim() && r.expiryDate);
    if (validRows.length === 0) {
      setBannerMsg({
        ok: false,
        text: isHi
          ? 'कम से कम एक उत्पाद का नाम और एक्सपायरी तिथि दर्ज करें।'
          : 'Enter at least one product name and expiry date.',
      });
      return;
    }

    const payload = {
      retailerId: selectedShopId,
      items: validRows.map((r) => ({
        productId: r.productId || undefined,
        productName: r.productName.trim(),
        company: r.company.trim() || undefined,
        batchNumber: r.batchNumber.trim() || undefined,
        mfgDate: r.mfgDate || undefined,
        expiryDate: r.expiryDate,
        quantity: Math.max(1, Number(r.quantity) || 1),
        packSize: r.packSize.trim() || undefined,
        photoUrl: r.photoUrl,
        remarks: r.remarks.trim() || undefined,
      })),
      remarks: expiryReportRemarks.trim() || undefined,
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      enqueueSalesmanOfflineRecord({
        salesmanId: currentUser.id,
        type: 'EXPIRY_REPORT',
        retailerId: selectedShopId,
        shopName: selectedShop?.shopName || 'Shop',
        payload,
      });
      setBannerMsg({
        ok: true,
        text: isHi
          ? 'ऑफ़लाइन: एक्सपायरी रिपोर्ट सुरक्षित कतार में सहेजी गई।'
          : 'Offline: Expiry report queued locally and will auto-sync when online.',
      });
      setExpiryRows([createEmptyExpiryRow()]);
      setExpiryReportRemarks('');
      return;
    }

    setSubmitting(true);
    const res = await submitShopExpiryReport(payload);
    setSubmitting(false);

    if (!res.success) {
      setBannerMsg({ ok: false, text: res.error || 'Failed to submit expiry report.' });
      return;
    }

    setBannerMsg({
      ok: true,
      text: isHi
        ? 'एक्सपायरी / निकट एक्सपायरी रिपोर्ट एडमिन/बिलर को सफलतापूर्वक भेजी गई। कोई स्वचालित वापसी या स्टॉक बदलाव नहीं हुआ।'
        : 'Expiry / Near Expiry report submitted to Admin/Biller. No automatic return, stock, or account mutation occurred.',
    });
    setExpiryRows([createEmptyExpiryRow()]);
    setExpiryReportRemarks('');
  };

  if (mode === 'PRODUCT_ISSUES') {
    return (
      <div className="space-y-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <PackageX className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {isHi ? 'पुराना माल / उत्पाद समस्या रिपोर्ट' : 'Old Item / Product Problem Reporting'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isHi
                  ? 'केवल रिपोर्टिंग — एडमिन/बिलर की जांच के बिना स्टॉक, बिल या बकाया नहीं बदलेगा।'
                  : 'Reporting only — zero automatic stock, bill, or shopkeeper outstanding change.'}
              </p>
            </div>
          </div>

          {bannerMsg && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs font-medium border ${
                bannerMsg.ok
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                  : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              }`}
            >
              {bannerMsg.text}
            </div>
          )}

          <form onSubmit={handleSubmitProductIssue} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isHi ? 'दुकान चुनें *' : 'Select Shop *'}
                </label>
                <select
                  value={selectedShopId}
                  onChange={(e) => setSelectedShopId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  required
                >
                  <option value="">{isHi ? '-- दुकान चुनें --' : '-- Choose Shop --'}</option>
                  {shops.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.shopName} ({s.village || s.ownerName})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isHi ? 'समस्या का प्रकार *' : 'Issue Category *'}
                </label>
                <select
                  value={issueType}
                  onChange={(e) => setIssueType(e.target.value as ShopProductIssueType)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  {ISSUE_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {isHi ? opt.hi : opt.en}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isHi ? 'उत्पाद सूची से चुनें (वैकल्पिक)' : 'Pick Product from Catalogue'}
                </label>
                <select
                  value={issueProductId}
                  onChange={(e) => handleSelectIssueProduct(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="">{isHi ? '-- या नीचे नाम लिखें --' : '-- Or type product name below --'}</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.company || p.brand || p.category})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isHi ? 'उत्पाद का नाम *' : 'Product Name *'}
                </label>
                <input
                  type="text"
                  value={issueProductName}
                  onChange={(e) => setIssueProductName(e.target.value)}
                  placeholder={isHi ? 'उत्पाद का नाम लिखें' : 'Enter product name'}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isHi ? 'कंपनी / ब्रांड' : 'Company / Brand'}
                </label>
                <input
                  type="text"
                  value={issueBrand}
                  onChange={(e) => setIssueBrand(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {isHi ? 'प्रभावित मात्रा *' : 'Qty Affected *'}
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={qtyAffected}
                    onChange={(e) => setQtyAffected(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {isHi ? 'इकाई' : 'Unit'}
                  </label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    <option value="Pcs">Pieces</option>
                    <option value="Cartons">Cartons / Boxes</option>
                    <option value="Packs">Packs</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isHi ? 'संबंधित ऑर्डर (वैकल्पिक)' : 'Related Order (Optional)'}
                </label>
                <select
                  value={relatedOrderId}
                  onChange={(e) => {
                    setRelatedOrderId(e.target.value);
                    const ord = shopOrders.find((o) => o.id === e.target.value);
                    if (ord?.busyInvoiceNumber) setRelatedInvoiceNo(ord.busyInvoiceNumber);
                  }}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="">{isHi ? '-- कोई नहीं --' : '-- None --'}</option>
                  {shopOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.orderNumber} ({formatDateShort(o.createdAt)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isHi ? 'बिल / इनवॉइस नंबर (वैकल्पिक)' : 'Related Invoice No. (Optional)'}
                </label>
                <input
                  type="text"
                  value={relatedInvoiceNo}
                  onChange={(e) => setRelatedInvoiceNo(e.target.value)}
                  placeholder="INV-..."
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {isHi ? 'समस्या का पूरा विवरण *' : 'Issue Description *'}
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  isHi
                    ? 'माल की स्थिति, बैच या नुकसान का विवरण लिखें...'
                    : 'Describe damaged packaging, leakage, old stock condition, etc...'
                }
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                required
              />
            </div>

            {/* Photo Evidence */}
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="cursor-pointer min-h-[42px] px-3.5 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold flex items-center gap-1.5">
                <Camera className="w-4 h-4" />
                <span>{isHi ? 'कैमरा से फोटो लें' : 'Capture Issue Photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setIssuePhotoUrl(await readFileAsDataUrl(f));
                  }}
                />
              </label>
              <label className="cursor-pointer min-h-[42px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Upload className="w-4 h-4" />
                <span>{isHi ? 'गैलरी से चुनें' : 'Upload Photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setIssuePhotoUrl(await readFileAsDataUrl(f));
                  }}
                />
              </label>
              {issuePhotoUrl && (
                <div className="flex items-center gap-2">
                  <img
                    src={issuePhotoUrl}
                    alt="Issue proof"
                    className="w-11 h-11 rounded-lg object-cover border border-slate-300"
                  />
                  <button
                    type="button"
                    onClick={() => setIssuePhotoUrl(undefined)}
                    className="text-xs text-rose-600 font-semibold"
                  >
                    {isHi ? 'हटाएं' : 'Remove'}
                  </button>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto min-h-[46px] px-6 rounded-xl bg-[#1D4ED8] hover:bg-blue-800 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {submitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <AlertOctagon className="w-4 h-4" />}
              <span>{isHi ? 'उत्पाद समस्या रिपोर्ट भेजें' : 'Submit Product Issue Report'}</span>
            </button>
          </form>
        </div>

        {/* Submitted Issues History */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {isHi ? 'मेरी भेजी गई उत्पाद समस्या रिपोर्ट्स' : 'My Submitted Product Issue Reports'} ({myProductIssues.length})
          </h3>
          {myProductIssues.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              {isHi ? 'अभी तक कोई उत्पाद समस्या रिपोर्ट नहीं भेजी गई।' : 'No product issues reported yet.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {myProductIssues.map((item) => (
                <div key={item.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {item.retailerName} · {item.productName}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      {item.issueType.replace(/_/g, ' ')} · Qty: <span className="tabular-nums font-semibold">{item.quantityAffected}</span> {item.unit || 'Pcs'}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">{item.description}</div>
                    {item.reviewNote && (
                      <div className="text-xs text-teal-700 dark:text-teal-300">
                        {isHi ? 'एडमिन/बिलर टिप्पणी: ' : 'Office review: '}
                        {item.reviewNote}
                      </div>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[11px] font-bold text-[#1D4ED8] dark:text-blue-400">
                      {item.status.replace(/_/g, ' ')}
                    </div>
                    <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                      {formatDateShort(item.createdAt)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ============================================================================
  // MODE: EXPIRY / NEAR EXPIRY REPORTING (Multi-Product per Shop)
  // ============================================================================
  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
              <CalendarClock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {isHi ? 'एक्सपायरी / निकट एक्सपायरी स्टॉक रिपोर्ट' : 'Expiry & Near-Expiry Stock Reporting'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isHi
                  ? `एडमिन सीमा: ${thresholdDays} दिन के भीतर "Expiring Soon"। कोई स्वचालित वापसी या स्टॉक बदलाव नहीं।`
                  : `Admin Alert Threshold: <= ${thresholdDays} days flagged "Expiring Soon". Reporting only — no auto return or stock edit.`}
              </p>
            </div>
          </div>
        </div>

        {bannerMsg && (
          <div
            className={`rounded-xl px-3.5 py-2.5 text-xs font-medium border ${
              bannerMsg.ok
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
            }`}
          >
            {bannerMsg.text}
          </div>
        )}

        <form onSubmit={handleSubmitExpiryReport} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {isHi ? 'दुकान चुनें *' : 'Select Shop *'}
            </label>
            <select
              value={selectedShopId}
              onChange={(e) => setSelectedShopId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              required
            >
              <option value="">{isHi ? '-- दुकान चुनें --' : '-- Choose Shop --'}</option>
              {shops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.shopName} ({s.village || s.ownerName})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-3">
            {expiryRows.map((row, idx) => {
              const preview = calcExpiryPreview(row.expiryDate, thresholdDays);
              return (
                <div
                  key={row.rowId}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      {isHi ? `उत्पाद #${idx + 1}` : `Product Row #${idx + 1}`}
                    </div>
                    <div className="flex items-center gap-2">
                      {preview.status && (
                        <span
                          className={`text-[11px] font-bold tabular-nums ${
                            preview.status === 'EXPIRED'
                              ? 'text-rose-700 dark:text-rose-300'
                              : preview.status === 'EXPIRING_SOON'
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {preview.status === 'EXPIRED'
                            ? `EXPIRED (${Math.abs(preview.remainingDays || 0)}d ago)`
                            : preview.status === 'EXPIRING_SOON'
                            ? `EXPIRING SOON (${preview.remainingDays}d left)`
                            : `SAFE (${preview.remainingDays}d left)`}
                        </span>
                      )}
                      {expiryRows.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpiryRows((prev) => prev.filter((r) => r.rowId !== row.rowId))
                          }
                          className="p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg"
                          aria-label="Remove product row"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      value={row.productId}
                      onChange={(e) => handleSelectExpiryProduct(row.rowId, e.target.value)}
                      className="min-h-[40px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    >
                      <option value="">{isHi ? '-- कैटलॉग उत्पाद चुनें --' : '-- Pick Product --'}</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={row.productName}
                      onChange={(e) => updateExpiryRow(row.rowId, { productName: e.target.value })}
                      placeholder={isHi ? 'उत्पाद का नाम *' : 'Product Name *'}
                      className="min-h-[40px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      required
                    />
                    <input
                      type="text"
                      value={row.company}
                      onChange={(e) => updateExpiryRow(row.rowId, { company: e.target.value })}
                      placeholder={isHi ? 'कंपनी / ब्रांड' : 'Company / Brand'}
                      className="min-h-[40px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    />
                    <input
                      type="text"
                      value={row.batchNumber}
                      onChange={(e) => updateExpiryRow(row.rowId, { batchNumber: e.target.value })}
                      placeholder={isHi ? 'बैच नंबर' : 'Batch No.'}
                      className="min-h-[40px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    />
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">
                        {isHi ? 'निर्माण तिथि (Mfg)' : 'Mfg Date'}
                      </label>
                      <input
                        type="date"
                        value={row.mfgDate}
                        onChange={(e) => updateExpiryRow(row.rowId, { mfgDate: e.target.value })}
                        className="w-full min-h-[38px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-rose-600 dark:text-rose-400 mb-0.5">
                        {isHi ? 'एक्सपायरी तिथि *' : 'Expiry Date *'}
                      </label>
                      <input
                        type="date"
                        value={row.expiryDate}
                        onChange={(e) => updateExpiryRow(row.rowId, { expiryDate: e.target.value })}
                        className="w-full min-h-[38px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                        required
                      />
                    </div>
                    <input
                      type="number"
                      min="1"
                      value={row.quantity}
                      onChange={(e) => updateExpiryRow(row.rowId, { quantity: e.target.value })}
                      placeholder={isHi ? 'मात्रा *' : 'Qty *'}
                      className="min-h-[40px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
                      required
                    />
                    <input
                      type="text"
                      value={row.packSize}
                      onChange={(e) => updateExpiryRow(row.rowId, { packSize: e.target.value })}
                      placeholder={isHi ? 'पैक साइज (जैसे 500g)' : 'Pack Size (e.g. 500g)'}
                      className="min-h-[40px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    />
                    <label className="cursor-pointer min-h-[40px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold flex items-center justify-center gap-1.5 text-slate-700 dark:text-slate-200">
                      <Camera className="w-3.5 h-3.5 text-[#1D4ED8]" />
                      <span>{row.photoUrl ? (isHi ? 'फोटो संलग्न ✓' : 'Photo Added ✓') : isHi ? 'बैच फोटो' : 'Batch Photo'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (f) updateExpiryRow(row.rowId, { photoUrl: await readFileAsDataUrl(f) });
                        }}
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setExpiryRows((prev) => [...prev, createEmptyExpiryRow()])}
              className="min-h-[42px] px-3.5 rounded-xl border border-dashed border-[#1D4ED8] text-[#1D4ED8] dark:text-blue-400 text-xs font-bold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>{isHi ? 'एक और उत्पाद जोड़ें' : 'Add Another Product'}</span>
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {isHi ? 'सामान्य टिप्पणी' : 'Report Remarks'}
            </label>
            <input
              type="text"
              value={expiryReportRemarks}
              onChange={(e) => setExpiryReportRemarks(e.target.value)}
              placeholder={isHi ? 'दुकान के स्टॉक के बारे में नोट लिखें...' : 'Optional summary note for Admin/Biller...'}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto min-h-[46px] px-6 rounded-xl bg-[#0D9488] hover:bg-teal-700 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {submitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            <span>{isHi ? 'एक्सपायरी रिपोर्ट भेजें' : 'Submit Expiry Report'}</span>
          </button>
        </form>
      </div>

      {/* Submitted Expiry Reports History */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          {isHi ? 'मेरी भेजी गई एक्सपायरी रिपोर्ट्स' : 'My Submitted Expiry Reports'} ({myExpiryReports.length})
        </h3>
        {myExpiryReports.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            {isHi ? 'अभी तक कोई एक्सपायरी रिपोर्ट नहीं भेजी गई।' : 'No expiry reports submitted yet.'}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {myExpiryReports.map((rep) => (
              <div key={rep.id} className="py-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    {rep.retailerName} · {rep.items.length} {isHi ? 'उत्पाद' : 'item(s)'}
                  </div>
                  <div className="text-[11px] font-bold text-[#1D4ED8] dark:text-blue-400">
                    {rep.status.replace(/_/g, ' ')} · {formatDateShort(rep.createdAt)}
                  </div>
                </div>
                <div className="space-y-1">
                  {rep.items.map((it) => (
                    <div
                      key={it.id}
                      className="text-xs flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/60 rounded-lg px-2.5 py-1.5"
                    >
                      <span className="font-medium text-slate-800 dark:text-slate-100">
                        {it.productName} {it.batchNumber ? `· Batch ${it.batchNumber}` : ''} · Qty {it.quantity}
                      </span>
                      <span
                        className={`font-bold tabular-nums ${
                          it.expiryStatus === 'EXPIRED'
                            ? 'text-rose-700 dark:text-rose-300'
                            : it.expiryStatus === 'EXPIRING_SOON'
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        Exp: {it.expiryDate} ({it.expiryStatus.replace(/_/g, ' ')})
                      </span>
                    </div>
                  ))}
                </div>
                {rep.reviewNote && (
                  <div className="text-xs text-teal-700 dark:text-teal-300">
                    {isHi ? 'कार्यालय टिप्पणी: ' : 'Office review: '}
                    {rep.reviewNote}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

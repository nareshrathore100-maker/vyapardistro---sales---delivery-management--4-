import React, { useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertOctagon,
  Bell,
  BookOpen,
  CalendarClock,
  Camera,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  CloudOff,
  CreditCard,
  FileSpreadsheet,
  History,
  IndianRupee,
  MessageSquare,
  PhoneCall,
  QrCode,
  Receipt,
  RefreshCw,
  Shield,
  ShieldCheck,
  User as UserIcon,
  Wallet,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { PaymentCollection, PaymentMode, Retailer } from '../../types';
import { PaymentReceiptModal } from '../common/PaymentReceiptModal';
import { OfflineOrdersWorkspace } from '../common/OfflineOrdersWorkspace';
import { ExpenseWorkspace } from '../common/ExpenseWorkspace';
import { AccountCenterPanel } from '../common/AccountCenterPanel';
import { TeamChatModule } from '../chat/TeamChatModule';
import { AppPermissionsPrivacyPanel } from '../common/AppPermissionsPrivacyPanel';
import { DutyGpsTrackerCard } from '../common/DutyGpsTrackerCard';
import {
  loadSalesmanOfflineQueue,
  removeSalesmanOfflineItem,
  type OfflineFieldQueueItem,
} from '../../utils/salesmanOfflineQueue';
import { formatDateShort, formatInr, type SalesmanSubSection } from './salesmanNavTypes';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

// ============================================================================
// 1. SIMPLIFIED MOBILE-FIRST PAYMENT COLLECTION VIEW (Cash / Online QR / Cheque)
// ============================================================================
interface SalesmanPaymentsViewProps {
  shops: Retailer[];
  preselectedShopId?: string;
}

export const SalesmanPaymentsView: React.FC<SalesmanPaymentsViewProps> = ({
  shops,
  preselectedShopId,
}) => {
  const {
    currentUser,
    retailers,
    salesmanCollectionEntries,
    payments,
    cashHandoverRecords,
    companySettings,
    submitSalesmanCollection,
    createDynamicQrIntent,
    invalidateDynamicQr,
    language,
  } = useApp();

  const isHi = language === 'hi';
  const canViewFinancials = companySettings.rolePermissions?.salesmanCanViewFinancialDetails ?? true;

  const [selectedShopId, setSelectedShopId] = useState(preselectedShopId || shops[0]?.id || '');
  const [mode, setMode] = useState<'CASH' | 'UPI' | 'CHEQUE'>('CASH');
  const [amount, setAmount] = useState('');
  const [hardReceiptNumber, setHardReceiptNumber] = useState('');
  const [hardReceiptPhotoUrl, setHardReceiptPhotoUrl] = useState<string | undefined>(undefined);
  const [utrRef, setUtrRef] = useState('');
  const [chequeNumber, setChequeNumber] = useState('');
  const [chequeBank, setChequeBank] = useState('');
  const [chequeDate, setChequeDate] = useState('');
  const [remarks, setRemarks] = useState('');

  // Dynamic PhonePe QR state
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [activeQrIntentId, setActiveQrIntentId] = useState<string | null>(null);
  const [qrMessage, setQrMessage] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [receiptPayment, setReceiptPayment] = useState<PaymentCollection | null>(null);

  const selectedShop = useMemo(
    () => shops.find((s) => s.id === selectedShopId) || retailers.find((r) => r.id === selectedShopId),
    [shops, retailers, selectedShopId]
  );

  const myCollections = useMemo(
    () =>
      salesmanCollectionEntries
        .filter((c) => c.salesmanId === currentUser.id)
        .sort((a, b) => b.collectedAt.localeCompare(a.collectedAt)),
    [salesmanCollectionEntries, currentUser.id]
  );

  const myHandovers = useMemo(
    () =>
      cashHandoverRecords
        .filter((h) => h.employeeId === currentUser.id)
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
    [cashHandoverRecords, currentUser.id]
  );

  const handleGenerateDynamicQr = async () => {
    setQrMessage(null);
    const num = Number(amount);
    if (!selectedShopId || !Number.isFinite(num) || num <= 0) {
      setQrMessage(isHi ? 'QR बनाने के लिए दुकान व सही राशि डालें।' : 'Select shop and valid amount first.');
      return;
    }
    setBusy(true);
    const res = await createDynamicQrIntent({ retailerId: selectedShopId, amount: num });
    setBusy(false);
    if (!res.success || !res.intent) {
      setQrMessage(
        res.error ||
          (isHi
            ? 'ऑनलाइन QR गेटवे उपलब्ध नहीं है। आप नीचे UTR नंबर से भुगतान दर्ज कर सकते हैं।'
            : 'Gateway QR unavailable. You can still record an Online/UPI payment with UTR below.')
      );
      return;
    }
    setActiveQrIntentId(res.intent.id);
    if (res.intent.qrPayload) {
      try {
        const img = await QRCode.toDataURL(res.intent.qrPayload, { width: 240, margin: 1 });
        setQrDataUrl(img);
      } catch {
        setQrDataUrl(null);
      }
    }
    setQrMessage(
      isHi
        ? `डायनामिक QR तैयार है (${formatInr(num)}) — ग्राहक को स्कैन कराएं।`
        : `Dynamic QR ready for ${formatInr(num)} — scan to pay.`
    );
  };

  const handleCancelQr = async () => {
    if (!activeQrIntentId) return;
    await invalidateDynamicQr(activeQrIntentId, 'Cancelled by Salesman');
    setActiveQrIntentId(null);
    setQrDataUrl(null);
    setQrMessage(isHi ? 'QR रद्द किया गया।' : 'Dynamic QR cancelled.');
  };

  const handleRecordCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const num = Number(amount);
    if (!selectedShopId || !Number.isFinite(num) || num <= 0) {
      setFeedback({ ok: false, text: isHi ? 'सही दुकान और राशि दर्ज करें।' : 'Enter a valid shop and amount.' });
      return;
    }
    if (mode === 'CHEQUE' && !chequeNumber.trim()) {
      setFeedback({ ok: false, text: isHi ? 'चेक नंबर दर्ज करें।' : 'Cheque number is required.' });
      return;
    }

    setBusy(true);
    const res = await submitSalesmanCollection({
      retailerId: selectedShopId,
      amount: num,
      mode: mode as PaymentMode,
      hardReceiptNumber: hardReceiptNumber.trim() || undefined,
      hardReceiptPhotoUrl,
      receiptSourceType: hardReceiptNumber.trim() ? 'HARD_COPY' : 'SYSTEM',
      utrRef: mode === 'UPI' ? utrRef.trim() || undefined : undefined,
      chequeNumber: mode === 'CHEQUE' ? chequeNumber.trim() : undefined,
      chequeBank: mode === 'CHEQUE' ? chequeBank.trim() || undefined : undefined,
      chequeDate: mode === 'CHEQUE' ? chequeDate || undefined : undefined,
      remarks: remarks.trim() || undefined,
    });
    setBusy(false);

    if (!res.success) {
      setFeedback({ ok: false, text: res.error || 'Unable to record collection.' });
      return;
    }

    setAmount('');
    setHardReceiptNumber('');
    setHardReceiptPhotoUrl(undefined);
    setUtrRef('');
    setChequeNumber('');
    setChequeBank('');
    setChequeDate('');
    setRemarks('');
    setFeedback({
      ok: true,
      text:
        mode === 'CASH'
          ? isHi
            ? `कैश वसूली ${formatInr(num)} दर्ज हुई (बिलर हैंडओवर सत्यापन लंबित — बकाया अभी स्वतः नहीं घटा)।`
            : `Cash collection ${formatInr(num)} recorded (Pending Biller Handover Verification).`
          : mode === 'CHEQUE'
          ? isHi
            ? `चेक वसूली ${formatInr(num)} दर्ज हुई (क्लियरेंस लंबित)।`
            : `Cheque collection ${formatInr(num)} recorded (Pending Clearance).`
          : isHi
          ? `ऑनलाइन वसूली ${formatInr(num)} सत्यापन हेतु दर्ज हुई।`
          : `Online payment ${formatInr(num)} submitted for verification.`,
    });
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3.5">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <IndianRupee className="w-5 h-5 text-[#0D9488]" />
            <span>{isHi ? 'भुगतान वसूली (Cash / Online QR / Cheque)' : 'Payment Collection'}</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isHi
              ? 'सेल्समैन स्वयं भुगतान स्वीकृत नहीं कर सकते। कैश हैंडओवर और चेक क्लियरेंस के बाद ही बकाया अपडेट होगा।'
              : 'Salesman cannot self-approve payments. Cash stays pending handover; Cheque stays pending clearance.'}
          </p>
        </div>

        {feedback && (
          <div
            className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold border ${
              feedback.ok
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Shop Picker + Authorized Outstanding */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {isHi ? 'दुकान चुनें *' : 'Select Shop *'}
            </label>
            <select
              value={selectedShopId}
              onChange={(e) => setSelectedShopId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            >
              <option value="">{isHi ? '-- दुकान चुनें --' : '-- Choose Shop --'}</option>
              {shops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.shopName} · {s.village || s.ownerName}
                </option>
              ))}
            </select>
          </div>
          {selectedShop && canViewFinancials && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 flex items-center justify-between">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {isHi ? 'वर्तमान बकाया' : 'Authorized Outstanding'}
              </span>
              <span className="text-base font-bold text-[#0B1F3A] dark:text-white tabular-nums">
                {formatInr(selectedShop.currentDue)}
              </span>
            </div>
          )}
        </div>

        {/* 3 Clean Payment Mode Tabs */}
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: 'CASH', en: 'Cash', hi: 'कैश', icon: Wallet },
              { id: 'UPI', en: 'Online / QR', hi: 'ऑनलाइन / QR', icon: QrCode },
              { id: 'CHEQUE', en: 'Cheque', hi: 'चेक', icon: CreditCard },
            ] as const
          ).map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-colors ${
                  active
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                    : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{isHi ? m.hi : m.en}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleRecordCollection} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {isHi ? 'वसूली राशि (₹) *' : 'Collection Amount (₹) *'}
              </label>
              <input
                type="number"
                min="1"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[46px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-base font-bold tabular-nums"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {isHi ? 'हार्ड रसीद नंबर (वैकल्पिक)' : 'Hard Receipt No. (Optional)'}
              </label>
              <input
                type="text"
                value={hardReceiptNumber}
                onChange={(e) => setHardReceiptNumber(e.target.value)}
                placeholder="RCP-..."
                className="w-full min-h-[46px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          </div>

          {mode === 'UPI' && (
            <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/25 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-blue-900 dark:text-blue-200">
                  {isHi ? 'फोनपे / डायनामिक QR भुगतान' : 'Dynamic QR Payment'}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleGenerateDynamicQr}
                    className="min-h-[38px] px-3 rounded-lg bg-[#1D4ED8] text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>{isHi ? 'QR बनाएं' : 'Generate Dynamic QR'}</span>
                  </button>
                  {activeQrIntentId && (
                    <button
                      type="button"
                      onClick={handleCancelQr}
                      className="min-h-[38px] px-3 rounded-lg border border-rose-400 text-rose-600 text-xs font-bold"
                    >
                      {isHi ? 'रद्द करें' : 'Invalidate QR'}
                    </button>
                  )}
                </div>
              </div>
              {qrMessage && <div className="text-xs text-slate-700 dark:text-slate-200">{qrMessage}</div>}
              {qrDataUrl && (
                <div className="flex justify-center py-2">
                  <img
                    src={qrDataUrl}
                    alt="Dynamic Payment QR"
                    className="w-48 h-48 rounded-xl border border-slate-200 bg-white p-2"
                  />
                </div>
              )}
              <input
                type="text"
                value={utrRef}
                onChange={(e) => setUtrRef(e.target.value)}
                placeholder={isHi ? 'UTR / UPI संदर्भ संख्या' : 'UTR / UPI Reference Number'}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          )}

          {mode === 'CHEQUE' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={chequeNumber}
                onChange={(e) => setChequeNumber(e.target.value)}
                placeholder={isHi ? 'चेक नंबर *' : 'Cheque Number *'}
                className="min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                required
              />
              <input
                type="text"
                value={chequeBank}
                onChange={(e) => setChequeBank(e.target.value)}
                placeholder={isHi ? 'बैंक का नाम' : 'Bank Name'}
                className="min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <input
                type="date"
                value={chequeDate}
                onChange={(e) => setChequeDate(e.target.value)}
                className="min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder={isHi ? 'टिप्पणी (वैकल्पिक)' : 'Payment remark (optional)'}
              className="flex-1 min-w-[200px] min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <label className="cursor-pointer min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <Camera className="w-4 h-4 text-[#1D4ED8]" />
              <span>{hardReceiptPhotoUrl ? (isHi ? 'फोटो संलग्न ✓' : 'Proof Added ✓') : isHi ? 'रसीद/चेक फोटो' : 'Receipt Photo'}</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setHardReceiptPhotoUrl(await readFileAsDataUrl(f));
                }}
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full sm:w-auto min-h-[46px] px-6 rounded-xl bg-[#0D9488] hover:bg-teal-700 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            <span>{isHi ? 'भुगतान वसूली दर्ज करें' : 'Record Payment Collection'}</span>
          </button>
        </form>
      </div>

      {/* Collection History & Handover Summary */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          {isHi ? 'हाल की भुगतान वसूली' : 'Recent Collection History'} ({myCollections.length})
        </h3>
        {myCollections.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            {isHi ? 'अभी तक कोई भुगतान वसूली दर्ज नहीं है।' : 'No payment collections recorded yet.'}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {myCollections.slice(0, 20).map((col) => {
              const linkedPayment = payments.find(
                (p) =>
                  p.retailerId === col.retailerId &&
                  Math.abs(p.amount - col.amount) < 0.01 &&
                  (p.paymentDate || p.timestamp || '').slice(0, 10) === (col.collectionDate || col.collectedAt.slice(0, 10))
              );
              return (
                <div key={col.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 dark:text-white truncate">
                      {col.retailerName} · <span className="tabular-nums">{formatInr(col.amount)}</span>
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {col.mode} · {formatDateShort(col.collectionDate || col.collectedAt)} ·{' '}
                      <span className="font-semibold text-amber-700 dark:text-amber-300">
                        {col.verificationStatus.replace(/_/g, ' ')}
                      </span>
                    </div>
                  </div>
                  {linkedPayment && (
                    <button
                      type="button"
                      onClick={() => setReceiptPayment(linkedPayment)}
                      className="min-h-[36px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold flex items-center gap-1 shrink-0"
                    >
                      <Receipt className="w-3.5 h-3.5 text-[#1D4ED8]" />
                      <span>{isHi ? 'रसीद' : 'Receipt'}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {myHandovers.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {isHi ? 'कैश हैंडओवर इतिहास' : 'Cash Handover History'}
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {myHandovers.slice(0, 10).map((h) => (
              <div key={h.id} className="py-2 flex items-center justify-between gap-2">
                <div>
                  <span className="font-bold tabular-nums">{formatInr(h.submittedCashAmount)}</span> ·{' '}
                  {formatDateShort(h.handoverDate)}
                </div>
                <span className="font-semibold text-[#1D4ED8] dark:text-blue-400">
                  {h.status.replace(/_/g, ' ')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {receiptPayment && (
        <PaymentReceiptModal
          payment={receiptPayment}
          retailer={retailers.find((r) => r.id === receiptPayment.retailerId)}
          onClose={() => setReceiptPayment(null)}
        />
      )}
    </div>
  );
};

// ============================================================================
// 2. CLEANLY GROUPED MORE HUB & SUB-SECTIONS (Field Work, Work, Comm, Account)
// ============================================================================
interface SalesmanMoreHubViewProps {
  activeSubSection: SalesmanSubSection;
  onSelectSubSection: (sub: SalesmanSubSection) => void;
  onOpenCatalogues: () => void;
  assignedShops: Retailer[];
  offlineQueue: OfflineFieldQueueItem[];
  onSyncOfflineFieldQueue: () => Promise<void>;
  syncingOffline: boolean;
}

export const SalesmanMoreHubView: React.FC<SalesmanMoreHubViewProps> = ({
  activeSubSection,
  onSelectSubSection,
  onOpenCatalogues,
  assignedShops,
  offlineQueue,
  onSyncOfflineFieldQueue,
  syncingOffline,
}) => {
  const { currentUser, followUpTasks, targetedAnnouncements, offlineSync, language } = useApp();
  const isHi = language === 'hi';

  const pendingFieldOffline = offlineQueue.filter((q) => q.status === 'PENDING_SYNC');
  const myTasks = useMemo(
    () => followUpTasks.filter((t) => t.assignedSalesmanId === currentUser.id),
    [followUpTasks, currentUser.id]
  );

  // Render dedicated sub-views when selected from More Hub
  if (activeSubSection === 'OFFLINE_SYNC') {
    return (
      <div className="space-y-4">
        {/* Local Field Offline Queue (Visits, Follow-ups, KYC, Issues, Expiry) */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <CloudOff className="w-4 h-4 text-[#1D4ED8]" />
                <span>
                  {isHi ? 'ऑफ़लाइन फ़ील्ड रिकॉर्ड कतार' : 'Offline Field Records Queue'} ({pendingFieldOffline.length})
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isHi
                  ? 'ऑफ़लाइन सहेजी गई विज़िट, फॉलो-अप, KYC, उत्पाद समस्या व एक्सपायरी रिपोर्ट्स।'
                  : 'Offline Visits, Callbacks, Shop KYC drafts, Product Issues & Expiry Reports queued for safe sync.'}
              </p>
            </div>
            <button
              type="button"
              disabled={syncingOffline || pendingFieldOffline.length === 0 || !offlineSync.isOnline}
              onClick={onSyncOfflineFieldQueue}
              className="min-h-[40px] px-4 rounded-xl bg-[#1D4ED8] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingOffline ? 'animate-spin' : ''}`} />
              <span>{isHi ? 'अभी सिंक करें' : 'Sync Field Queue'}</span>
            </button>
          </div>

          {offlineQueue.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-3">
              {isHi ? 'कोई ऑफ़लाइन फ़ील्ड रिकॉर्ड लंबित नहीं है।' : 'All field records are synced.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {offlineQueue.map((item) => (
                <div key={item.localId} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-800 dark:text-slate-100">
                      {item.type.replace(/_/g, ' ')} · {item.shopName}
                    </div>
                    <div className="text-slate-500">
                      {item.status} {item.errorMessage ? `· ${item.errorMessage}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeSalesmanOfflineItem(item.localId)}
                    className="text-rose-600 font-semibold"
                  >
                    {isHi ? 'हटाएं' : 'Remove'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Existing IndexedDB Offline Orders Workspace */}
        <OfflineOrdersWorkspace role="SALESMAN" assignedRetailers={assignedShops} />
      </div>
    );
  }

  if (activeSubSection === 'EXPENSES') {
    return <ExpenseWorkspace />;
  }

  if (activeSubSection === 'TEAM_CHAT') {
    return <TeamChatModule />;
  }

  if (activeSubSection === 'HR_ACCOUNT') {
    return (
      <div className="space-y-4">
        <DutyGpsTrackerCard />
        <AccountCenterPanel />
      </div>
    );
  }

  if (activeSubSection === 'PERMISSIONS') {
    return <AppPermissionsPrivacyPanel />;
  }

  if (activeSubSection === 'ASSIGNED_TASKS') {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          {isHi ? 'एडमिन द्वारा सौंपे गए कार्य' : 'Assigned Field Tasks'} ({myTasks.length})
        </h2>
        {myTasks.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            {isHi ? 'कोई कार्य लंबित नहीं है।' : 'No assigned tasks right now.'}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {myTasks.map((t) => (
              <div key={t.id} className="py-3 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 dark:text-white">{t.retailerName}</span>
                  <span className="font-semibold text-[#1D4ED8]">{t.status}</span>
                </div>
                <div className="text-slate-600 dark:text-slate-300">
                  {t.outcome} · {t.village} ({t.inactiveDays}d inactive)
                </div>
                {t.notes && <div className="text-slate-500">{t.notes}</div>}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (activeSubSection === 'ANNOUNCEMENTS') {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          {isHi ? 'एडमिन सूचनाएं एवं संदेश' : 'Admin Announcements'}
        </h2>
        {targetedAnnouncements.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            {isHi ? 'कोई घोषणा नहीं है।' : 'No announcements posted.'}
          </p>
        ) : (
          <div className="space-y-2.5">
            {targetedAnnouncements.slice(0, 15).map((a) => (
              <div
                key={a.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">{a.title}</div>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {formatDateShort(a.createdAt)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{a.message}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Default: Grouped More Menu Cards
  const groups: Array<{
    titleEn: string;
    titleHi: string;
    items: Array<{
      labelEn: string;
      labelHi: string;
      descEn: string;
      descHi: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: number;
      onClick: () => void;
    }>;
  }> = [
    {
      titleEn: 'Field Work',
      titleHi: 'फ़ील्ड कार्य',
      items: [
        {
          labelEn: 'Payments & Collection',
          labelHi: 'भुगतान वसूली',
          descEn: 'Cash, Dynamic QR, Cheque & Handover',
          descHi: 'कैश, ऑनलाइन QR, चेक व हैंडओवर',
          icon: IndianRupee,
          onClick: () => onSelectSubSection('PAYMENTS'),
        },
        {
          labelEn: 'Evening Callbacks & Follow-ups',
          labelHi: 'शाम के कॉलबैक व फॉलो-अप',
          descEn: 'Due today, Overdue, Phone Order',
          descHi: 'आज के कॉलबैक, ओवरड्यू व फ़ोन ऑर्डर',
          icon: PhoneCall,
          onClick: () => onSelectSubSection('FOLLOW_UPS'),
        },
        {
          labelEn: 'Permanent Visit History',
          labelHi: 'स्थायी विज़िट इतिहास',
          descEn: 'All past beat & outside-beat visits',
          descHi: 'सभी पुरानी विज़िट का रिकॉर्ड',
          icon: History,
          onClick: () => onSelectSubSection('VISIT_HISTORY'),
        },
        {
          labelEn: 'Shop KYC & Re-verification',
          labelHi: 'दुकान KYC व पुनः सत्यापन',
          descEn: 'Photos, GPS, Profile & Encrypted Docs',
          descHi: 'फोटो, GPS, प्रोफ़ाइल व KYC दस्तावेज़',
          icon: ShieldCheck,
          onClick: () => onSelectSubSection('SHOP_KYC_LIST'),
        },
        {
          labelEn: 'Old Item / Product Issues',
          labelHi: 'पुराना माल / उत्पाद समस्या',
          descEn: 'Report damaged or quality issues to office',
          descHi: 'क्षतिग्रस्त या गुणवत्ता समस्या रिपोर्ट करें',
          icon: AlertOctagon,
          onClick: () => onSelectSubSection('PRODUCT_ISSUES'),
        },
        {
          labelEn: 'Expiry / Near Expiry Reports',
          labelHi: 'एक्सपायरी / निकट एक्सपायरी रिपोर्ट',
          descEn: 'Multi-product shelf expiry tracking',
          descHi: 'दुकान के माल की एक्सपायरी रिपोर्ट',
          icon: CalendarClock,
          onClick: () => onSelectSubSection('EXPIRY_REPORTS'),
        },
        {
          labelEn: 'Day Closing & Cash Handover',
          labelHi: 'डे क्लोज़िंग व कैश हैंडओवर',
          descEn: 'Lock daily closing & submit to Biller',
          descHi: 'दैनिक क्लोज़िंग लॉक कर बिलर को भेजें',
          icon: ClipboardCheck,
          onClick: () => onSelectSubSection('DAY_CLOSING'),
        },
        {
          labelEn: 'Daily PDF & 13-Sheet Excel',
          labelHi: 'PDF और 13-शीट Excel रिपोर्ट',
          descEn: 'Download branded reports by date',
          descHi: 'तारीख अनुसार ब्रांडेड रिपोर्ट डाउनलोड',
          icon: FileSpreadsheet,
          onClick: () => onSelectSubSection('REPORTS'),
        },
        {
          labelEn: 'Offline Sync Hub',
          labelHi: 'ऑफ़लाइन सिंक हब',
          descEn: 'Sync offline orders, visits & KYC drafts',
          descHi: 'ऑफ़लाइन ऑर्डर, विज़िट व KYC सिंक करें',
          icon: CloudOff,
          badge: pendingFieldOffline.length + (offlineSync.pendingCount || 0),
          onClick: () => onSelectSubSection('OFFLINE_SYNC'),
        },
      ],
    },
    {
      titleEn: 'Work & Resources',
      titleHi: 'कार्य व संसाधन',
      items: [
        {
          labelEn: 'Assigned Tasks',
          labelHi: 'सौंपे गए कार्य',
          descEn: 'Office follow-up tasks',
          descHi: 'ऑफिस द्वारा सौंपे गए कार्य',
          icon: ClipboardList,
          badge: myTasks.filter((t) => t.status === 'OPEN').length,
          onClick: () => onSelectSubSection('ASSIGNED_TASKS'),
        },
        {
          labelEn: 'Expenses',
          labelHi: 'दैनिक खर्च (Expenses)',
          descEn: 'Fuel, travel & field expense claims',
          descHi: 'पेट्रोल, यात्रा व फ़ील्ड खर्च',
          icon: Wallet,
          onClick: () => onSelectSubSection('EXPENSES'),
        },
        {
          labelEn: 'Product Catalogues (PDF)',
          labelHi: 'उत्पाद कैटलॉग (PDF)',
          descEn: 'Offline-cached brand price lists',
          descHi: 'ऑफ़लाइन उपलब्ध कंपनी कैटलॉग',
          icon: BookOpen,
          onClick: onOpenCatalogues,
        },
      ],
    },
    {
      titleEn: 'Communication',
      titleHi: 'संवाद',
      items: [
        {
          labelEn: 'Team Chat & Order Discussions',
          labelHi: 'टीम चैट व ऑर्डर चर्चा',
          descEn: 'Message Admin, Biller, Packer & Delivery',
          descHi: 'एडमिन, बिलर, पैकर व डिलीवरी से बात करें',
          icon: MessageSquare,
          onClick: () => onSelectSubSection('TEAM_CHAT'),
        },
        {
          labelEn: 'Admin Announcements',
          labelHi: 'एडमिन सूचनाएं',
          descEn: 'Schemes, circulars & company updates',
          descHi: 'स्कीम, नोटिस व कंपनी अपडेट',
          icon: Bell,
          onClick: () => onSelectSubSection('ANNOUNCEMENTS'),
        },
      ],
    },
    {
      titleEn: 'My Account, HR & Permissions',
      titleHi: 'मेरा खाता, HR व अनुमतियाँ',
      items: [
        {
          labelEn: 'Attendance, Leave, Salary & Profile',
          labelHi: 'उपस्थिति, छुट्टी, वेतन व प्रोफ़ाइल',
          descEn: 'On-Duty GPS, salary slips, advances & KYC',
          descHi: 'ऑन-ड्यूटी GPS, सैलरी स्लिप, एडवांस व प्रोफ़ाइल',
          icon: UserIcon,
          onClick: () => onSelectSubSection('HR_ACCOUNT'),
        },
        {
          labelEn: 'Android Permissions & Privacy',
          labelHi: 'ऐप अनुमतियाँ एवं गोपनीयता',
          descEn: 'Camera, Location, Photo Picker & Alerts',
          descHi: 'कैमरा, लोकेशन, फोटो व नोटिफिकेशन नियंत्रण',
          icon: Shield,
          onClick: () => onSelectSubSection('PERMISSIONS'),
        },
      ],
    },
  ];

  return (
    <div className="space-y-5">
      {groups.map((grp) => (
        <div key={grp.titleEn} className="space-y-2">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
            {isHi ? grp.titleHi : grp.titleEn}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {grp.items.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.labelEn}
                  type="button"
                  onClick={item.onClick}
                  className="text-left bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 flex items-center justify-between gap-3 transition-colors min-h-[68px]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-[#0B1F3A] dark:text-blue-300 flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {isHi ? item.labelHi : item.labelEn}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {isHi ? item.descHi : item.descEn}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.badge && item.badge > 0 ? (
                      <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#1D4ED8] text-white text-[11px] font-bold flex items-center justify-center tabular-nums">
                        {item.badge}
                      </span>
                    ) : null}
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
};

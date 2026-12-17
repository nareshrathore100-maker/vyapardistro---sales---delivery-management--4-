import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Retailer } from '../../types';
import {
  exportSalesmanDailyReportExcel,
  exportSalesmanDailyReportPdf,
  type SalesmanDailyReportDataset,
} from '../../utils/salesmanReportExporter';
import { loadSalesmanOfflineQueue } from '../../utils/salesmanOfflineQueue';
import { formatDateShort, formatInr, formatTimeShort } from './salesmanNavTypes';

interface SalesmanDayClosingAndReportsViewProps {
  mode: 'DAY_CLOSING' | 'REPORTS';
  assignedShops: Retailer[];
  beatNames: string[];
  villageNames: string[];
}

export const SalesmanDayClosingAndReportsView: React.FC<SalesmanDayClosingAndReportsViewProps> = ({
  mode,
  assignedShops,
  beatNames,
  villageNames,
}) => {
  const {
    currentUser,
    shopVisits,
    orders,
    salesmanCollectionEntries,
    cashHandoverRecords,
    followUps,
    salesmanDaySessions,
    shopKycUpdateRequests,
    shopProductIssues,
    shopExpiryReports,
    salesmanFieldDayClosings,
    fetchSalesmanFieldDayClosingPreview,
    submitSalesmanFieldDayClosing,
    offlineSync,
    language,
  } = useApp();

  const isHi = language === 'hi';
  const todayStr = new Date().toISOString().slice(0, 10);
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [preview, setPreview] = useState<Record<string, any> | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  // Handover & Closing form fields
  const [cashPhysicallyAvailable, setCashPhysicallyAvailable] = useState('');
  const [cashSubmittedToBiller, setCashSubmittedToBiller] = useState('');
  const [handoverRemarks, setHandoverRemarks] = useState('');
  const [carryForwardReason, setCarryForwardReason] = useState('');
  const [closingRemarks, setClosingRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const loadPreview = async (dateStr: string) => {
    setLoadingPreview(true);
    const data = await fetchSalesmanFieldDayClosingPreview(dateStr);
    setLoadingPreview(false);
    setPreview(data);
    if (data) {
      const cashTotal = Number(data.cashCollected || 0);
      setCashPhysicallyAvailable(String(cashTotal));
      setCashSubmittedToBiller(String(cashTotal));
    }
  };

  useEffect(() => {
    void loadPreview(selectedDate);
  }, [selectedDate]);

  const existingClosingForDate = useMemo(
    () =>
      salesmanFieldDayClosings.find(
        (c) => c.salesmanId === currentUser.id && c.date === selectedDate
      ) || null,
    [salesmanFieldDayClosings, currentUser.id, selectedDate]
  );

  const myHistoricalClosings = useMemo(
    () =>
      salesmanFieldDayClosings
        .filter((c) => c.salesmanId === currentUser.id)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [salesmanFieldDayClosings, currentUser.id]
  );

  const unsubmittedOfflineCount = useMemo(() => {
    const fieldPending = loadSalesmanOfflineQueue(currentUser.id).filter(
      (q) => q.status === 'PENDING_SYNC'
    ).length;
    return (offlineSync.pendingCount || 0) + fieldPending;
  }, [currentUser.id, offlineSync.pendingCount]);

  // Assemble exact dataset for Branded A4 PDF + 13-Sheet Excel
  const buildReportDataset = (targetDate: string): SalesmanDailyReportDataset => {
    const session = salesmanDaySessions.find(
      (s) => s.salesmanId === currentUser.id && s.date === targetDate
    );
    const closing =
      salesmanFieldDayClosings.find(
        (c) => c.salesmanId === currentUser.id && c.date === targetDate
      ) || null;

    return {
      date: targetDate,
      salesmanName: currentUser.name,
      employeeId: currentUser.employeeId || currentUser.id,
      beatNames,
      villageNames,
      dayStartTime: session?.startedAt,
      dayEndTime: closing?.submittedAt,
      assignedShops,
      visits: shopVisits.filter(
        (v) => v.salesmanId === currentUser.id && v.visitDate === targetDate
      ),
      orders: orders.filter(
        (o) => o.salesmanId === currentUser.id && o.createdAt.slice(0, 10) === targetDate
      ),
      collections: salesmanCollectionEntries.filter(
        (c) => c.salesmanId === currentUser.id && (c.collectionDate || c.collectedAt.slice(0, 10)) === targetDate
      ),
      handovers: cashHandoverRecords.filter(
        (h) => h.employeeId === currentUser.id && (h.handoverDate || h.date) === targetDate
      ),
      followUps: followUps.filter(
        (f) =>
          f.salesmanId === currentUser.id &&
          (f.followUpDate === targetDate || f.status === 'PENDING')
      ),
      kycRequests: shopKycUpdateRequests.filter(
        (k) => k.salesmanId === currentUser.id && k.submittedAt.slice(0, 10) === targetDate
      ),
      productIssues: shopProductIssues.filter(
        (i) => i.salesmanId === currentUser.id && i.createdAt.slice(0, 10) === targetDate
      ),
      expiryReports: shopExpiryReports.filter(
        (e) => e.salesmanId === currentUser.id && e.createdAt.slice(0, 10) === targetDate
      ),
      closing,
    };
  };

  const handleDownloadPdf = (targetDate = selectedDate) => {
    exportSalesmanDailyReportPdf(buildReportDataset(targetDate));
  };

  const handleDownloadExcel = (targetDate = selectedDate) => {
    exportSalesmanDailyReportExcel(buildReportDataset(targetDate));
  };

  const handleSubmitDayClosing = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const pendingTotal =
      Number(preview?.pendingCallbacksCount || 0) +
      Number(preview?.overdueFollowUpsCount || 0) +
      Number(preview?.unvisitedShopsCount || 0) +
      unsubmittedOfflineCount;

    if (pendingTotal > 0 && !carryForwardReason.trim()) {
      setFeedback({
        ok: false,
        text: isHi
          ? 'लंबित कॉलबैक / अनविज़िटेड दुकानों के लिए कैरी-फ़ॉरवर्ड कारण लिखना अनिवार्य है।'
          : 'Please provide a carry-forward reason for remaining callbacks, unvisited shops, or pending tasks.',
      });
      return;
    }

    setSubmitting(true);
    const res = await submitSalesmanFieldDayClosing({
      date: selectedDate,
      cashPhysicallyAvailable: Math.max(0, Number(cashPhysicallyAvailable) || 0),
      cashSubmittedToBiller: Math.max(0, Number(cashSubmittedToBiller) || 0),
      handoverRemarks: handoverRemarks.trim() || undefined,
      carryForwardReason: carryForwardReason.trim() || undefined,
      unsubmittedDraftsCount: unsubmittedOfflineCount,
      remarks: closingRemarks.trim() || undefined,
    });
    setSubmitting(false);

    if (!res.success) {
      setFeedback({ ok: false, text: res.error || 'Failed to submit day closing.' });
      return;
    }

    setFeedback({
      ok: true,
      text: isHi
        ? `डे क्लोज़िंग ${res.closing?.closingNumber} सफलतापूर्वक लॉक और बिलर सत्यापन हेतु भेजी गई।`
        : `Day Closing ${res.closing?.closingNumber} locked and submitted to Biller for verification.`,
    });
    await loadPreview(selectedDate);
  };

  const cashDiff =
    (Number(cashPhysicallyAvailable) || 0) - (Number(cashSubmittedToBiller) || 0);

  return (
    <div className="space-y-4">
      {/* Top Bar: Date Picker + PDF/Excel Downloads */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ClipboardCheck className="w-5 h-5 text-[#1D4ED8]" />
            <span>
              {mode === 'DAY_CLOSING'
                ? isHi
                  ? 'डे क्लोज़िंग एवं कैश हैंडओवर (A–F)'
                  : 'Salesman Field Day Closing & Cash Handover'
                : isHi
                ? 'दैनिक रिपोर्ट्स (ब्रांडेड PDF व 13-शीट Excel)'
                : 'Daily Reports — Branded A4 PDF & 13-Sheet Excel'}
            </span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isHi
              ? 'सत्यापित और लंबित भुगतान अलग-अलग दिखते हैं; कैश हैंडओवर दो बार नहीं गिना जाता।'
              : 'Verified vs Pending payments stay strictly separated; Cash Handover is never double-counted.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 min-h-[42px] bg-slate-50 dark:bg-slate-950">
            <Calendar className="w-4 h-4 text-slate-400" />
            <input
              type="date"
              value={selectedDate}
              max={todayStr}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="bg-transparent text-xs font-bold tabular-nums focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => handleDownloadPdf(selectedDate)}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#0B1F3A] hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <FileText className="w-4 h-4 text-teal-400" />
            <span>A4 PDF</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownloadExcel(selectedDate)}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>13-Sheet Excel</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-semibold border ${
            feedback.ok
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {loadingPreview && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin" />
          <span>{isHi ? 'दैनिक सारांश लोड हो रहा है...' : 'Loading live daily closing summary...'}</span>
        </div>
      )}

      {preview && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Section A: Shop Visit Summary */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Section A · {isHi ? 'दुकान विज़िट सारांश' : 'Shop Visit Summary'}
            </h3>
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: isHi ? 'बीट दुकानें' : 'Assigned', val: preview.assignedShopsCount ?? 0 },
                { label: isHi ? 'विज़िट हुईं' : 'Visited', val: preview.visitedShopsCount ?? 0 },
                { label: isHi ? 'शेष' : 'Unvisited', val: preview.notVisitedCount ?? 0 },
                { label: isHi ? 'बीट से बाहर' : 'Outside Beat', val: preview.outsideBeatVisitsCount ?? 0 },
                { label: isHi ? 'दुकान बंद' : 'Shop Closed', val: preview.shopClosedCount ?? 0 },
                { label: isHi ? 'नो-ऑर्डर' : 'No Order', val: preview.noOrderVisitsCount ?? 0 },
              ].map((k) => (
                <div
                  key={k.label}
                  className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5 text-center"
                >
                  <div className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">{k.val}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{k.label}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Section B: Order Summary */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Section B · {isHi ? 'ऑर्डर सारांश' : 'Order Summary'}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {[
                { label: isHi ? 'कुल ऑर्डर' : 'Total Orders', val: preview.totalOrdersCount ?? 0 },
                { label: isHi ? 'डिजिटल ऑर्डर' : 'Digital Orders', val: preview.digitalOrdersCount ?? 0 },
                { label: isHi ? 'फोटो ऑर्डर' : 'Photo Orders', val: preview.hardBookPhotoOrdersCount ?? 0 },
                { label: isHi ? 'हार्ड बुक एंट्री' : 'Manual HB', val: preview.hardBookManualOrdersCount ?? 0 },
                { label: isHi ? 'KYC सबमिट' : 'KYC Submitted', val: preview.kycSubmittedCount ?? 0 },
                { label: isHi ? 'उत्पाद समस्या / एक्सपायरी' : 'Issues / Expiry', val: (preview.productIssuesCount ?? 0) + (preview.expiryReportsCount ?? 0) },
              ].map((k) => (
                <div
                  key={k.label}
                  className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5 text-center"
                >
                  <div className="text-base font-bold text-slate-900 dark:text-white tabular-nums">{k.val}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{k.label}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Section C: Payment Summary (Strictly Separating Verified vs Pending) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 lg:col-span-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Section C · {isHi ? 'भुगतान वसूली सारांश (सत्यापित बनाम लंबित अलग)' : 'Payment Collection Summary (Verified vs Pending Separated)'}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
                <div className="text-[11px] text-slate-500">{isHi ? 'कैश वसूली' : 'Cash Collected'}</div>
                <div className="text-base font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                  {formatInr(preview.cashCollected)}
                </div>
                <div className="text-[10px] text-amber-700 dark:text-amber-300 mt-0.5">
                  {isHi ? 'हैंडओवर सत्यापन शेष' : 'Pending handover verify'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
                <div className="text-[11px] text-slate-500">{isHi ? 'ऑनलाइन / QR' : 'Online / QR'}</div>
                <div className="text-base font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                  {formatInr(preview.onlineCollected)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
                <div className="text-[11px] text-slate-500">{isHi ? 'चेक वसूली' : 'Cheque Total'}</div>
                <div className="text-base font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                  {formatInr(preview.chequeCollected)}
                </div>
                <div className="text-[10px] text-amber-700 dark:text-amber-300 mt-0.5">
                  {isHi ? 'क्लियरेंस लंबित' : 'Pending clearance'}
                </div>
              </div>
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-3">
                <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                  {isHi ? 'सत्यापित कुल' : 'Verified Total'}
                </div>
                <div className="text-base font-bold text-emerald-800 dark:text-emerald-200 tabular-nums mt-0.5">
                  {formatInr(preview.verifiedCollected)}
                </div>
              </div>
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3">
                <div className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold">
                  {isHi ? 'लंबित सत्यापन' : 'Pending Verify'}
                </div>
                <div className="text-base font-bold text-amber-800 dark:text-amber-200 tabular-nums mt-0.5">
                  {formatInr(preview.pendingVerificationCollected)}
                </div>
              </div>
            </div>
          </div>

          {/* Section E: Pending Tasks Overview (Prominent before Closing!) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 lg:col-span-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              <span>Section E · {isHi ? 'क्लोज़िंग से पहले लंबित कार्य' : 'Pending Tasks & Callbacks Before Closing'}</span>
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
                <div className="text-slate-500">{isHi ? 'शाम के कॉलबैक' : 'Evening Callbacks'}</div>
                <div className="text-base font-bold tabular-nums text-amber-700 dark:text-amber-300">
                  {preview.pendingCallbacksCount ?? 0}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
                <div className="text-slate-500">{isHi ? 'ओवरड्यू फॉलो-अप' : 'Overdue Follow-ups'}</div>
                <div className="text-base font-bold tabular-nums text-rose-700 dark:text-rose-300">
                  {preview.overdueFollowUpsCount ?? 0}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
                <div className="text-slate-500">{isHi ? 'अनविज़िटेड दुकानें' : 'Unvisited Shops'}</div>
                <div className="text-base font-bold tabular-nums text-slate-900 dark:text-white">
                  {preview.unvisitedShopsCount ?? 0}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
                <div className="text-slate-500">{isHi ? 'ऑफ़लाइन ड्राफ्ट' : 'Offline Drafts'}</div>
                <div className="text-base font-bold tabular-nums text-slate-900 dark:text-white">
                  {unsubmittedOfflineCount}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sections D & F: Cash Handover + Final Locked Submission (Day Closing mode) */}
      {mode === 'DAY_CLOSING' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          {existingClosingForDate ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-bold text-sm">
                  <Lock className="w-4 h-4" />
                  <span>
                    {isHi ? 'डे क्लोज़िंग लॉक हो चुकी है: ' : 'Day Closing Locked: '}
                    {existingClosingForDate.closingNumber}
                  </span>
                </div>
                <span className="text-xs font-bold text-[#1D4ED8] dark:text-blue-400">
                  {existingClosingForDate.status.replace(/_/g, ' ')}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
                  <div className="text-slate-500">{isHi ? 'बिलर को सौंपा गया कैश' : 'Cash Submitted to Biller'}</div>
                  <div className="font-bold text-sm tabular-nums mt-0.5">
                    {formatInr(existingClosingForDate.cashSubmittedToBiller)}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
                  <div className="text-slate-500">{isHi ? 'सबमिट समय' : 'Submitted At'}</div>
                  <div className="font-bold text-sm tabular-nums mt-0.5">
                    {formatTimeShort(existingClosingForDate.submittedAt)}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
                  <div className="text-slate-500">{isHi ? 'बिलर सत्यापन टिप्पणी' : 'Biller Verification Note'}</div>
                  <div className="font-semibold text-xs mt-0.5">
                    {existingClosingForDate.verificationRemarks || (isHi ? 'सत्यापन की प्रतीक्षा में' : 'Awaiting Biller Verification')}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmitDayClosing} className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Sections D & F · {isHi ? 'कैश हैंडओवर और अंतिम क्लोज़िंग सबमिशन' : 'Cash Handover & Final Locked Submission'}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {isHi ? 'हाथ में उपलब्ध कैश (₹)' : 'Cash Physically Available (₹)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={cashPhysicallyAvailable}
                    onChange={(e) => setCashPhysicallyAvailable(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {isHi ? 'बिलर को सौंपा कैश (₹)' : 'Cash Submitted to Biller (₹)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={cashSubmittedToBiller}
                    onChange={(e) => setCashSubmittedToBiller(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-bold tabular-nums"
                  />
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 flex flex-col justify-center">
                  <div className="text-[11px] text-slate-500">{isHi ? 'ऑटो अंतर (Difference)' : 'Auto Difference'}</div>
                  <div
                    className={`text-base font-bold tabular-nums ${
                      Math.abs(cashDiff) > 0.01
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {formatInr(cashDiff)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {isHi ? 'कैश हैंडओवर टिप्पणी' : 'Cash Handover Remarks'}
                  </label>
                  <input
                    type="text"
                    value={handoverRemarks}
                    onChange={(e) => setHandoverRemarks(e.target.value)}
                    placeholder={isHi ? 'नोट्स / डिनॉमिनेशन विवरण...' : 'Cash count / handover notes...'}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {isHi
                      ? 'लंबित कार्य कैरी-फ़ॉरवर्ड कारण (यदि शेष हो)'
                      : 'Pending Task Carry-Forward Reason (mandatory if tasks pending)'}
                  </label>
                  <input
                    type="text"
                    value={carryForwardReason}
                    onChange={(e) => setCarryForwardReason(e.target.value)}
                    placeholder={isHi ? 'कल के लिए शेष कार्यों का कारण...' : 'Reason for remaining callbacks / unvisited shops...'}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
              </div>

              <input
                type="text"
                value={closingRemarks}
                onChange={(e) => setClosingRemarks(e.target.value)}
                placeholder={isHi ? 'अंतिम दैनिक क्लोज़िंग टिप्पणी (वैकल्पिक)' : 'Overall day closing summary remark (optional)'}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />

              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto min-h-[46px] px-6 rounded-xl bg-[#1D4ED8] hover:bg-blue-800 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {submitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>{isHi ? 'डे क्लोज़िंग लॉक व बिलर को सबमिट करें' : 'Lock & Submit Day Closing to Biller'}</span>
              </button>
            </form>
          )}
        </div>
      )}

      {/* Historical Date-Wise Closings & Downloads */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          {isHi ? 'पिछली डे क्लोज़िंग और ऐतिहासिक रिपोर्ट डाउनलोड' : 'Historical Day Closings & Report Archive'}
        </h3>
        {myHistoricalClosings.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            {isHi ? 'अभी तक कोई डे क्लोज़िंग रिकॉर्ड नहीं है।' : 'No submitted day closings yet.'}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {myHistoricalClosings.slice(0, 15).map((cl) => (
              <div key={cl.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">
                    {cl.closingNumber} · {formatDateShort(cl.date)}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    Orders: {cl.totalOrdersCount} · Collected: {formatInr(cl.totalCollected)} · Cash Handover:{' '}
                    {formatInr(cl.cashSubmittedToBiller)} ·{' '}
                    <span className="font-semibold text-[#1D4ED8] dark:text-blue-400">
                      {cl.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf(cl.date)}
                    className="min-h-[36px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadExcel(cl.date)}
                    className="min-h-[36px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold flex items-center gap-1"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-[#0D9488]" />
                    <span>Excel</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

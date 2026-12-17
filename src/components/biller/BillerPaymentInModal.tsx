import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import jsPDF from 'jspdf';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Download,
  IndianRupee,
  Printer,
  QrCode,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PaymentCollection, PaymentMode } from '../../types';
import { formatDateTime, formatInr } from '../../utils/erpApi';

interface BillerPaymentInModalProps {
  open: boolean;
  onClose: () => void;
  initialRetailerId?: string;
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
}

export const BillerPaymentInModal: React.FC<BillerPaymentInModalProps> = ({
  open,
  onClose,
  initialRetailerId,
  onNotify,
}) => {
  const {
    currentUser,
    retailers,
    orders,
    companySettings,
    upiAccounts,
    bankAccounts,
    recordPayment,
  } = useApp();

  const [shopSearch, setShopSearch] = useState('');
  const [retailerId, setRetailerId] = useState(initialRetailerId || '');
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<PaymentMode>('CASH');
  const [upiTxnId, setUpiTxnId] = useState('');
  const [chequeNumber, setChequeNumber] = useState('');
  const [chequeBank, setChequeBank] = useState('');
  const [chequeDate, setChequeDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [proofPreview, setProofPreview] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PaymentCollection | null>(null);

  useEffect(() => {
    if (open) {
      setError(null);
      setReceipt(null);
      if (initialRetailerId) setRetailerId(initialRetailerId);
    }
  }, [open, initialRetailerId]);

  const filteredRetailers = useMemo(() => {
    const q = shopSearch.trim().toLowerCase();
    return retailers
      .filter((r) => !q || r.shopName.toLowerCase().includes(q) || (r.village || '').toLowerCase().includes(q) || (r.phone || '').includes(q))
      .slice(0, 50);
  }, [retailers, shopSearch]);

  const selectedShop = useMemo(
    () => retailers.find((r) => r.id === retailerId) || null,
    [retailers, retailerId]
  );

  const shopPendingOrders = useMemo(() => {
    if (!retailerId) return [];
    return orders
      .filter(
        (o) =>
          o.retailerId === retailerId &&
          !o.isMergedChild &&
          o.status !== 'CANCELLED' &&
          Boolean(o.busyInvoiceNumber)
      )
      .slice(0, 20);
  }, [orders, retailerId]);

  const activeUpi = useMemo(
    () => upiAccounts.find((u) => u.isActive && u.isPrimary) || upiAccounts.find((u) => u.isActive) || null,
    [upiAccounts]
  );

  const activeBank = useMemo(
    () => bankAccounts.find((b) => b.isActive && b.isPrimary) || bankAccounts.find((b) => b.isActive) || null,
    [bankAccounts]
  );

  const companyUpiId = activeUpi?.upiId || companySettings.upiId || 'monikaindustries@upi';
  const companyPayeeName = activeUpi?.merchantName || companySettings.companyName || 'Monika Industries';

  // Generate real scannable UPI QR whenever UPI_QR mode + amount changes
  useEffect(() => {
    if (!open || (mode !== 'PHONEPE_QR' && mode !== 'UPI')) {
      setQrDataUrl('');
      return;
    }
    const amtNum = Number(amount || 0);
    const noteStr = selectedShop ? `Payment ${selectedShop.shopName}` : 'Monika Industries Payment';
    const upiUri = `upi://pay?pa=${encodeURIComponent(companyUpiId)}&pn=${encodeURIComponent(companyPayeeName)}${
      amtNum > 0 ? `&am=${amtNum.toFixed(2)}` : ''
    }&cu=INR&tn=${encodeURIComponent(noteStr)}`;

    QRCode.toDataURL(upiUri, { width: 180, margin: 1 })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [open, mode, amount, companyUpiId, companyPayeeName, selectedShop]);

  if (!open) return null;

  const isDigitalMode = mode === 'UPI' || mode === 'PHONEPE_QR' || mode === 'BANK_TRANSFER' || mode === 'GPAY' || mode === 'PAYTM';

  const handleProofFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('Proof image must be smaller than 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setProofPreview(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!selectedShop) {
      setError('Please select a Shopkeeper.');
      return;
    }
    const amtNum = Number(amount);
    if (!Number.isFinite(amtNum) || amtNum <= 0) {
      setError('Enter a valid payment amount greater than ₹0.');
      return;
    }
    if (isDigitalMode && upiTxnId.trim().length < 6) {
      setError('Valid UTR / Transaction Reference (min 6 characters) is mandatory for UPI / Online / Bank Transfer.');
      return;
    }
    if (mode === 'CHEQUE' && (!chequeNumber.trim() || !chequeBank.trim())) {
      setError('Cheque Number and Bank Name are required for Cheque payments.');
      return;
    }

    const linkedOrder = shopPendingOrders.find((o) => o.id === selectedOrderId);
    setSubmitting(true);
    try {
      const created = await recordPayment({
        retailerId: selectedShop.id,
        retailerName: selectedShop.shopName,
        village: selectedShop.village || '',
        orderId: linkedOrder?.id,
        invoiceNumber: linkedOrder?.busyInvoiceNumber,
        amount: amtNum,
        mode,
        collectedByRole: 'ADMIN',
        collectorId: currentUser.id,
        collectorName: `${currentUser.name} (Biller)`,
        upiTxnId: isDigitalMode ? upiTxnId.trim() : undefined,
        chequeNumber: mode === 'CHEQUE' ? chequeNumber.trim() : undefined,
        chequeBank: mode === 'CHEQUE' ? chequeBank.trim() : undefined,
        chequeDate: mode === 'CHEQUE' ? chequeDate : undefined,
        upiAccountId: (mode === 'UPI' || mode === 'PHONEPE_QR') ? activeUpi?.id : undefined,
        bankAccountId: mode === 'BANK_TRANSFER' ? activeBank?.id : undefined,
        paymentPurpose: linkedOrder ? 'INVOICE_WISE' : 'MANUAL_ON_ACCOUNT',
        notes: notes.trim() || undefined,
        proofImageUrl: proofPreview || undefined,
        isManualUtr: isDigitalMode,
      });

      if (!created) {
        setError('Payment could not be recorded. Please verify UTR is not duplicate and try again.');
        return;
      }
      setReceipt(created);
      onNotify(`Payment Receipt ${created.receiptNumber} recorded for ${selectedShop.shopName} (${formatInr(created.amount)}).`, 'ok');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment.');
    } finally {
      setSubmitting(false);
    }
  };

  const downloadReceiptPdf = (r: PaymentCollection) => {
    const doc = new jsPDF({ unit: 'pt', format: 'a5' });
    doc.setFontSize(15);
    doc.text(companySettings.companyName || 'Monika Industries', 36, 44);
    doc.setFontSize(10);
    doc.text('OFFICIAL PAYMENT RECEIPT', 36, 62);
    doc.line(36, 70, 384, 70);
    const lines = [
      `Receipt No: ${r.receiptNumber}`,
      `Date & Time: ${formatDateTime(r.timestamp)}`,
      `Shopkeeper: ${r.retailerName} (${r.village})`,
      `Amount Received: Rs. ${Number(r.amount || 0).toLocaleString('en-IN')}`,
      `Payment Mode: ${r.mode}`,
      r.upiTxnId ? `UTR / Txn Ref: ${r.upiTxnId}` : '',
      r.chequeNumber ? `Cheque: ${r.chequeNumber} (${r.chequeBank || '-'})` : '',
      r.invoiceNumber ? `Invoice Ref: ${r.invoiceNumber}` : 'Allocation: On Account',
      `Verification Status: ${r.verificationStatus || r.status}`,
      `Recorded By: ${r.collectorName}`,
      r.notes ? `Remarks: ${r.notes}` : '',
    ].filter(Boolean);
    let y = 96;
    lines.forEach((line) => {
      doc.text(line, 36, y);
      y += 20;
    });
    doc.save(`Receipt_${r.receiptNumber}.pdf`);
  };

  const resetForm = () => {
    setReceipt(null);
    setAmount('');
    setUpiTxnId('');
    setChequeNumber('');
    setChequeBank('');
    setNotes('');
    setProofPreview('');
    setSelectedOrderId('');
    setError(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111C35]/70 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl bg-white rounded-xl border border-[#E5EAF1] shadow-2xl overflow-hidden text-xs">
        <div className="px-5 py-3.5 bg-[#111C35] text-white flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold flex items-center gap-2">
              <IndianRupee className="w-4 h-4 text-[#0F9D91]" />
              <span>Payment In — Receive &amp; Record Shopkeeper Payment</span>
            </h2>
            <p className="text-[11px] text-slate-300">
              Cash, UPI QR, Online UTR, Bank Transfer &amp; Cheque with instant Receipt &amp; Verification Queue
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-300 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {receipt ? (
          <div className="p-6 space-y-4">
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-emerald-950 text-sm">
                  Payment Recorded — Receipt {receipt.receiptNumber}
                </div>
                <p className="text-[11px] text-emerald-800 mt-0.5">
                  Status: <strong>{receipt.verificationStatus || receipt.status}</strong>. Saved permanently in Payment Control Centre &amp; Day Book.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-[#E5EAF1] bg-[#F5F7FB] p-4 grid grid-cols-2 gap-3 tabular-nums">
              <div>
                <div className="text-[10px] text-[#718096] uppercase font-semibold">Shopkeeper</div>
                <div className="font-bold text-[#18243A]">{receipt.retailerName}</div>
                <div className="text-[11px] text-[#718096]">{receipt.village}</div>
              </div>
              <div className="text-right">
                <div className="text-[10px] text-[#718096] uppercase font-semibold">Amount</div>
                <div className="font-mono font-bold text-xl text-[#0F9D91]">{formatInr(receipt.amount)}</div>
              </div>
              <div>
                <div className="text-[10px] text-[#718096] uppercase font-semibold">Payment Mode</div>
                <div className="font-bold text-[#18243A]">{receipt.mode}</div>
              </div>
              <div>
                <div className="text-[10px] text-[#718096] uppercase font-semibold">UTR / Cheque / Ref</div>
                <div className="font-mono font-semibold text-[#18243A]">
                  {receipt.upiTxnId || receipt.chequeNumber || 'Cash Desk'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#718096] uppercase font-semibold">Recorded By</div>
                <div className="font-semibold text-[#18243A]">{receipt.collectorName}</div>
              </div>
              <div>
                <div className="text-[10px] text-[#718096] uppercase font-semibold">Timestamp</div>
                <div className="font-mono text-[#18243A]">{formatDateTime(receipt.timestamp)}</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5EAF1]">
              <button
                type="button"
                onClick={resetForm}
                className="px-3 py-2 rounded-lg border border-[#E5EAF1] bg-white hover:bg-[#F5F7FB] font-semibold cursor-pointer"
              >
                + Record Another Payment
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadReceiptPdf(receipt)}
                  className="px-3 py-2 rounded-lg bg-[#315FEA] hover:bg-[#244FD4] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Download Receipt PDF
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-2 rounded-lg border border-[#E5EAF1] bg-white hover:bg-[#F5F7FB] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg bg-[#111C35] text-white font-semibold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
            {error && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* SHOP SELECTOR */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-[#18243A] mb-1">Search Shopkeeper</label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#718096] absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    value={shopSearch}
                    onChange={(e) => setShopSearch(e.target.value)}
                    placeholder="Shop name, village or phone..."
                    className="w-full pl-8 pr-3 py-2 rounded-lg border border-[#E5EAF1] bg-[#F5F7FB] focus:bg-white focus:outline-none focus:border-[#315FEA]"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-[#18243A] mb-1">Select Shopkeeper *</label>
                <select
                  required
                  value={retailerId}
                  onChange={(e) => {
                    setRetailerId(e.target.value);
                    setSelectedOrderId('');
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5EAF1] bg-white font-semibold focus:outline-none focus:border-[#315FEA]"
                >
                  <option value="">-- Select Shopkeeper --</option>
                  {filteredRetailers.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.shopName} ({r.village}) — Due {formatInr(r.currentDue)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {selectedShop && (
              <div className="rounded-lg bg-[#F5F7FB] border border-[#E5EAF1] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                <div>
                  <span className="font-bold text-[#18243A]">{selectedShop.shopName}</span>
                  <span className="text-[#718096] ml-2">{selectedShop.village} · {selectedShop.phone}</span>
                </div>
                <div className="flex items-center gap-4">
                  <span>
                    Current Due: <strong className="font-mono text-rose-700">{formatInr(selectedShop.currentDue)}</strong>
                  </span>
                  <span>
                    Credit Limit: <strong className="font-mono text-[#18243A]">{formatInr(selectedShop.creditLimit || 0)}</strong>
                  </span>
                </div>
              </div>
            )}

            {/* PAYMENT MODE TABS */}
            <div>
              <label className="block font-semibold text-[#18243A] mb-1.5">Payment Mode *</label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {(
                  [
                    ['CASH', 'Cash'],
                    ['PHONEPE_QR', 'UPI QR'],
                    ['UPI', 'Online UTR'],
                    ['BANK_TRANSFER', 'Bank Transfer'],
                    ['CHEQUE', 'Cheque'],
                  ] as Array<[PaymentMode, string]>
                ).map(([mKey, mLabel]) => (
                  <button
                    key={mKey}
                    type="button"
                    onClick={() => setMode(mKey)}
                    className={`py-2 px-2.5 rounded-lg border font-semibold cursor-pointer transition-colors ${
                      mode === mKey
                        ? 'bg-[#315FEA] text-white border-[#315FEA]'
                        : 'bg-white border-[#E5EAF1] text-[#18243A] hover:bg-[#F5F7FB]'
                    }`}
                  >
                    {mLabel}
                  </button>
                ))}
              </div>
            </div>

            {/* AMOUNT + BILL ALLOCATION */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-[#18243A] mb-1">Amount Received (₹) *</label>
                <input
                  type="number"
                  required
                  min={1}
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Enter amount in ₹"
                  className="w-full px-3 py-2 rounded-lg border border-[#E5EAF1] font-mono text-sm font-bold focus:outline-none focus:border-[#315FEA]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#18243A] mb-1">Allocate Against Bill (Optional)</label>
                <select
                  value={selectedOrderId}
                  onChange={(e) => setSelectedOrderId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5EAF1] bg-white focus:outline-none focus:border-[#315FEA]"
                >
                  <option value="">On-Account (General Ledger)</option>
                  {shopPendingOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.busyInvoiceNumber} · {o.orderNumber} ({formatInr(o.busyInvoiceAmount ?? o.totalAmount)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* UPI QR DISPLAY + UTR INPUT */}
            {isDigitalMode && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 space-y-3">
                {(mode === 'PHONEPE_QR' || mode === 'UPI') && (
                  <div className="flex flex-wrap items-center gap-4">
                    {qrDataUrl && (
                      <div className="bg-white p-2 rounded-lg border border-[#E5EAF1]">
                        <img src={qrDataUrl} alt="Company UPI QR Code" className="w-28 h-28" />
                      </div>
                    )}
                    <div className="space-y-1 flex-1 min-w-[200px]">
                      <div className="font-bold text-[#18243A] flex items-center gap-1.5">
                        <QrCode className="w-4 h-4 text-[#315FEA]" />
                        <span>Official Company UPI QR</span>
                      </div>
                      <div className="font-mono text-xs text-[#315FEA] font-bold">{companyUpiId}</div>
                      <div className="text-[11px] text-[#718096]">Payee: {companyPayeeName}</div>
                    </div>
                  </div>
                )}

                {mode === 'BANK_TRANSFER' && activeBank && (
                  <div className="flex items-center gap-2 text-[11px] text-[#18243A] bg-white rounded-lg p-2.5 border border-[#E5EAF1]">
                    <Building2 className="w-4 h-4 text-[#315FEA] shrink-0" />
                    <span>
                      <strong>{activeBank.bankName}</strong> · A/C {activeBank.accountNumber} · IFSC {activeBank.ifscCode}
                    </span>
                  </div>
                )}

                <div>
                  <label className="block font-semibold text-[#18243A] mb-1">UTR / Bank Transaction Reference *</label>
                  <input
                    type="text"
                    required
                    value={upiTxnId}
                    onChange={(e) => setUpiTxnId(e.target.value)}
                    placeholder="Enter 12-digit UTR / IMPS / NEFT Ref No."
                    className="w-full px-3 py-2 rounded-lg border border-blue-300 bg-white font-mono font-semibold focus:outline-none focus:border-[#315FEA]"
                  />
                </div>

                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>Verification Rule:</strong> Online payments are NEVER auto-verified from screenshots alone. Manual UTR entries enter the Verification Queue until confirmed against bank statement / gateway settlement.
                  </span>
                </div>
              </div>
            )}

            {/* CHEQUE FIELDS */}
            {mode === 'CHEQUE' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-amber-200 bg-amber-50/40 p-3.5">
                <div>
                  <label className="block font-semibold text-[#18243A] mb-1">Cheque Number *</label>
                  <input
                    type="text"
                    required
                    value={chequeNumber}
                    onChange={(e) => setChequeNumber(e.target.value)}
                    placeholder="6-digit cheque no."
                    className="w-full px-3 py-2 rounded-lg border border-[#E5EAF1] bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#18243A] mb-1">Bank Name *</label>
                  <input
                    type="text"
                    required
                    value={chequeBank}
                    onChange={(e) => setChequeBank(e.target.value)}
                    placeholder="e.g. SBI, HDFC"
                    className="w-full px-3 py-2 rounded-lg border border-[#E5EAF1] bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#18243A] mb-1">Cheque Date *</label>
                  <input
                    type="date"
                    required
                    value={chequeDate}
                    onChange={(e) => setChequeDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E5EAF1] bg-white font-mono"
                  />
                </div>
              </div>
            )}

            {/* PROOF + REMARKS */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-[#18243A] mb-1">Payment Proof / Slip (Optional)</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleProofFile}
                  className="w-full text-[11px] file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#F5F7FB] file:text-[#18243A] file:font-semibold"
                />
                {proofPreview && (
                  <img src={proofPreview} alt="Payment proof" className="mt-2 h-16 rounded border border-[#E5EAF1] object-cover" />
                )}
              </div>
              <div>
                <label className="block font-semibold text-[#18243A] mb-1">Remarks / Counter Note</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional receipt remarks..."
                  className="w-full px-3 py-2 rounded-lg border border-[#E5EAF1] bg-white focus:outline-none focus:border-[#315FEA]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#E5EAF1]">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-[#E5EAF1] bg-white hover:bg-[#F5F7FB] font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 rounded-lg bg-[#0F9D91] hover:bg-[#0B8278] text-white font-bold cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                <IndianRupee className="w-3.5 h-3.5" />
                <span>{submitting ? 'Recording...' : 'Record Payment & Generate Receipt'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

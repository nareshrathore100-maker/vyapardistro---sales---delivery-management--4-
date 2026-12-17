import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Truck,
  Plus,
  CheckCircle2,
  Building2,
  FileSpreadsheet,
  X,
  Edit,
  Download,
  CreditCard,
  History,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { erpApiFetch } from '../../utils/erpApi';

interface PurchaseSuiteResponse {
  busyMode: string;
  suppliers: Array<{
    id: string;
    name: string;
    companyName: string;
    phone: string;
    gstNumber?: string;
    address: string;
    outstandingPayable: number;
    purchaseCount: number;
    returnCount: number;
    totalPurchased: number;
    totalReturned: number;
    totalPaid: number;
  }>;
  purchaseOrders: Array<{
    id: string;
    po_number: string;
    supplier_id: string;
    supplier_name: string;
    order_date: string;
    expected_date: string;
    total_amount: number;
    status: string;
    notes: string;
    items: Array<{ productId: string; productName: string; cases: number; ratePerCase: number }>;
  }>;
  purchases: Array<{
    id: string;
    purchaseNumber: string;
    supplierId: string;
    supplierName: string;
    invoiceNumber: string;
    invoiceDate: string;
    totalAmount: number;
    paidAmount: number;
    type: 'PURCHASE' | 'PURCHASE_RETURN';
    items: Array<{ productId: string; productName: string; cases: number; ratePerCase: number; total: number }>;
  }>;
  supplierPayments: Array<{
    id: string;
    voucher_number: string;
    supplier_id: string;
    supplier_name: string;
    amount: number;
    payment_date: string;
    payment_mode: string;
    reference_number: string;
    remarks: string;
    created_by_name: string;
  }>;
  rateHistory: Array<{
    date: string;
    purchaseNumber: string;
    supplierId: string;
    supplierName: string;
    productId: string;
    productName: string;
    cases: number;
    ratePerCase: number;
    type: string;
  }>;
}

function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const AdminPurchaseTab: React.FC = () => {
  const { products, addSupplier, createPurchase, refreshBootstrap } = useApp();

  const [subTab, setSubTab] = useState<'SUPPLIERS' | 'PURCHASE_ORDERS' | 'ENTRY_RETURN' | 'PAYMENTS_LEDGER' | 'HISTORY_RATES'>('ENTRY_RETURN');
  const [suite, setSuite] = useState<PurchaseSuiteResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Supplier Add / Edit modal
  const [showSupplierModal, setShowSupplierModal] = useState(false);
  const [editSupplierId, setEditSupplierId] = useState<string | null>(null);
  const [supForm, setSupForm] = useState({
    name: '',
    companyName: '',
    phone: '',
    gstNumber: '',
    address: '',
    outstandingPayable: 0,
  });

  // Purchase Entry / Return form
  const [purType, setPurType] = useState<'PURCHASE' | 'PURCHASE_RETURN'>('PURCHASE');
  const [supplierId, setSupplierId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [productId, setProductId] = useState(products[0]?.id || '');
  const [cases, setCases] = useState(25);
  const [ratePerCase, setRatePerCase] = useState(1450);
  const [paidAmount, setPaidAmount] = useState(0);

  // PO Form
  const [poForm, setPoForm] = useState({
    supplierId: '',
    productId: products[0]?.id || '',
    cases: 50,
    ratePerCase: 1450,
    orderDate: new Date().toISOString().slice(0, 10),
    expectedDate: '',
    notes: '',
  });

  // Supplier Payment Form & Ledger filter
  const [payForm, setPayForm] = useState({
    supplierId: '',
    amount: 0,
    paymentDate: new Date().toISOString().slice(0, 10),
    paymentMode: 'BANK_TRANSFER',
    referenceNumber: '',
    remarks: '',
  });
  const [ledgerSupplierId, setLedgerSupplierId] = useState('');
  const [rateSearch, setRateSearch] = useState('');

  const notify = (msg: string) => {
    setErrorMsg(null);
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const loadSuite = useCallback(async () => {
    setLoading(true);
    try {
      const res = await erpApiFetch<PurchaseSuiteResponse>('/api/purchases-suite/overview');
      setSuite(res);
      if (res.suppliers.length > 0) {
        const firstId = res.suppliers[0].id;
        setSupplierId((p) => p || firstId);
        setPoForm((p) => (p.supplierId ? p : { ...p, supplierId: firstId }));
        setPayForm((p) => (p.supplierId ? p : { ...p, supplierId: firstId }));
        setLedgerSupplierId((p) => p || firstId);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load purchase suite.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSuite();
  }, [loadSuite]);

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (editSupplierId) {
        await erpApiFetch(`/api/purchases-suite/suppliers/${encodeURIComponent(editSupplierId)}`, {
          method: 'PUT',
          body: JSON.stringify(supForm),
        });
        notify('Supplier master updated.');
      } else {
        await addSupplier({
          name: supForm.name.trim(),
          companyName: supForm.companyName.trim(),
          phone: supForm.phone.trim(),
          gstNumber: supForm.gstNumber.trim() || undefined,
          address: supForm.address.trim(),
          outstandingPayable: Number(supForm.outstandingPayable) || 0,
        });
        notify('New supplier added to Supplier Master.');
      }
      setShowSupplierModal(false);
      setEditSupplierId(null);
      setSupForm({ name: '', companyName: '', phone: '', gstNumber: '', address: '', outstandingPayable: 0 });
      await loadSuite();
      void refreshBootstrap();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Supplier save failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    const sup = suite?.suppliers.find((s) => s.id === supplierId);
    const prod = products.find((p) => p.id === productId);
    if (!sup || !prod) return;
    setBusy(true);
    try {
      const total = cases * ratePerCase;
      await createPurchase({
        supplierId: sup.id,
        supplierName: sup.name,
        invoiceNumber: invoiceNumber.trim() || `SUP-INV-${Date.now().toString().slice(-4)}`,
        invoiceDate,
        items: [{ productId: prod.id, productName: prod.name, cases, ratePerCase, total }],
        totalAmount: total,
        paidAmount,
        type: purType,
      });
      setInvoiceNumber('');
      setPaidAmount(0);
      notify(`${purType === 'PURCHASE' ? 'Purchase Entry' : 'Purchase Return'} saved and stock updated.`);
      await loadSuite();
      void refreshBootstrap();
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = products.find((p) => p.id === poForm.productId);
    if (!prod || !poForm.supplierId) return;
    setBusy(true);
    try {
      const res = await erpApiFetch<{ poNumber: string }>('/api/purchases-suite/po', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: poForm.supplierId,
          orderDate: poForm.orderDate,
          expectedDate: poForm.expectedDate,
          notes: poForm.notes,
          items: [{ productId: prod.id, productName: prod.name, cases: poForm.cases, ratePerCase: poForm.ratePerCase }],
        }),
      });
      notify(`Purchase Order ${res.poNumber} issued.`);
      setPoForm((p) => ({ ...p, notes: '' }));
      await loadSuite();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'PO creation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePoStatus = async (id: string, status: string) => {
    setBusy(true);
    try {
      await erpApiFetch(`/api/purchases-suite/po/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      notify(`Purchase Order marked ${status}.`);
      await loadSuite();
    } finally {
      setBusy(false);
    }
  };

  const handleSupplierPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await erpApiFetch<{ voucherNumber: string }>('/api/purchases-suite/payments', {
        method: 'POST',
        body: JSON.stringify(payForm),
      });
      notify(`Supplier payment voucher ${res.voucherNumber} recorded and operational payable updated.`);
      setPayForm((p) => ({ ...p, amount: 0, referenceNumber: '', remarks: '' }));
      await loadSuite();
      void refreshBootstrap();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Supplier payment failed.');
    } finally {
      setBusy(false);
    }
  };

  // Build operational supplier ledger entries for selected supplier
  const supplierLedger = useMemo(() => {
    if (!suite || !ledgerSupplierId) return [];
    const entries: Array<{ date: string; ref: string; type: string; debit: number; credit: number; note: string }> = [];
    for (const p of suite.purchases.filter((x) => x.supplierId === ledgerSupplierId)) {
      if (p.type === 'PURCHASE') {
        entries.push({ date: p.invoiceDate, ref: p.purchaseNumber, type: 'PURCHASE', debit: 0, credit: p.totalAmount, note: `Inv ${p.invoiceNumber}` });
        if (p.paidAmount > 0) {
          entries.push({ date: p.invoiceDate, ref: `${p.purchaseNumber}-PAY`, type: 'INVOICE_PAYMENT', debit: p.paidAmount, credit: 0, note: 'Paid at invoice' });
        }
      } else {
        entries.push({ date: p.invoiceDate, ref: p.purchaseNumber, type: 'PURCHASE_RETURN', debit: p.totalAmount, credit: 0, note: `Return ${p.invoiceNumber}` });
      }
    }
    for (const sp of suite.supplierPayments.filter((x) => x.supplier_id === ledgerSupplierId)) {
      entries.push({
        date: sp.payment_date,
        ref: sp.voucher_number,
        type: 'PAYMENT_VOUCHER',
        debit: Number(sp.amount),
        credit: 0,
        note: `${sp.payment_mode} ${sp.reference_number || ''} ${sp.remarks || ''}`.trim(),
      });
    }
    return entries.sort((a, b) => a.date.localeCompare(b.date));
  }, [suite, ledgerSupplierId]);

  const totalPayables = (suite?.suppliers || []).reduce((s, sup) => s + Number(sup.outstandingPayable || 0), 0);
  const totalPurchasesVal = (suite?.purchases || []).filter((p) => p.type === 'PURCHASE').reduce((s, p) => s + Number(p.totalAmount || 0), 0);
  const totalReturnsVal = (suite?.purchases || []).filter((p) => p.type === 'PURCHASE_RETURN').reduce((s, p) => s + Number(p.totalAmount || 0), 0);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
            <Truck className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <span>Purchase &amp; Supplier Management</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Supplier Master · Purchase Orders · Purchase &amp; Return Entry · Supplier Payments · Operational Ledger · Rate History
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => void loadSuite()}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setEditSupplierId(null);
              setSupForm({ name: '', companyName: '', phone: '', gstNumber: '', address: '', outstandingPayable: 0 });
              setShowSupplierModal(true);
            }}
            className="px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add Supplier
          </button>
        </div>
      </div>

      {/* Truthful BUSY Enterprises 21 Source-of-Truth Notice */}
      <div className="bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            <strong>Operational Purchase Records Only:</strong> BUSY Enterprises 21 remains the official GST &amp; accounting source of truth ({suite?.busyMode || 'MANUAL_CSV_AND_PDF'}). These operational ledgers do not claim automatic BUSY accounting sync.
          </span>
        </span>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs tabular-nums">
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-slate-500">Registered Suppliers</div>
          <div className="text-xl font-bold font-mono mt-0.5">{suite?.suppliers.length ?? 0}</div>
        </div>
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-slate-500">Operational Purchases</div>
          <div className="text-xl font-bold font-mono mt-0.5">₹{totalPurchasesVal.toLocaleString('en-IN')}</div>
        </div>
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-slate-500">Purchase Returns</div>
          <div className="text-xl font-bold font-mono text-amber-700 dark:text-amber-400 mt-0.5">₹{totalReturnsVal.toLocaleString('en-IN')}</div>
        </div>
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-slate-500">Supplier Payable (Operational)</div>
          <div className="text-xl font-bold font-mono text-rose-600 dark:text-rose-400 mt-0.5">₹{totalPayables.toLocaleString('en-IN')}</div>
        </div>
      </div>

      {/* Sub Tabs */}
      <div className="flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
        {[
          { id: 'SUPPLIERS', label: `Supplier Master (${suite?.suppliers.length ?? 0})` },
          { id: 'PURCHASE_ORDERS', label: `Purchase Orders (${suite?.purchaseOrders.length ?? 0})` },
          { id: 'ENTRY_RETURN', label: 'Purchase Entry & Return' },
          { id: 'PAYMENTS_LEDGER', label: 'Supplier Payments & Ledger' },
          { id: 'HISTORY_RATES', label: 'History, Reports & Rate History' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as typeof subTab)}
            className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
              subTab === t.id
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {toast && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{toast}</span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-semibold">
          {errorMsg}
        </div>
      )}

      {/* TAB 1: SUPPLIER MASTER */}
      {subTab === 'SUPPLIERS' && suite && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                  <th className="p-3">Supplier &amp; Company</th>
                  <th className="p-3">Contact &amp; Address</th>
                  <th className="p-3">GSTIN</th>
                  <th className="p-3 text-right">Purchases</th>
                  <th className="p-3 text-right">Paid</th>
                  <th className="p-3 text-right">Outstanding Payable</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {suite.suppliers.map((s) => (
                  <tr key={s.id}>
                    <td className="p-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{s.name}</div>
                      <div className="text-[11px] text-slate-500">{s.companyName}</div>
                    </td>
                    <td className="p-3">
                      <div className="font-mono">{s.phone}</div>
                      <div className="text-[11px] text-slate-500">{s.address}</div>
                    </td>
                    <td className="p-3 font-mono text-[11px]">{s.gstNumber || 'Not Recorded'}</td>
                    <td className="p-3 text-right font-mono">₹{s.totalPurchased.toLocaleString('en-IN')} ({s.purchaseCount})</td>
                    <td className="p-3 text-right font-mono text-emerald-700 dark:text-emerald-400">₹{s.totalPaid.toLocaleString('en-IN')}</td>
                    <td className="p-3 text-right font-mono font-bold text-rose-600">₹{s.outstandingPayable.toLocaleString('en-IN')}</td>
                    <td className="p-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setEditSupplierId(s.id);
                          setSupForm({
                            name: s.name,
                            companyName: s.companyName,
                            phone: s.phone,
                            gstNumber: s.gstNumber || '',
                            address: s.address,
                            outstandingPayable: s.outstandingPayable,
                          });
                          setShowSupplierModal(true);
                        }}
                        className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit className="w-3 h-3" /> Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: PURCHASE ORDERS */}
      {subTab === 'PURCHASE_ORDERS' && suite && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form onSubmit={handleCreatePo} className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs">
            <h4 className="font-bold text-sm">Create Purchase Order (PO)</h4>
            <div>
              <label className="block font-semibold mb-1">Supplier *</label>
              <select value={poForm.supplierId} onChange={(e) => setPoForm((p) => ({ ...p, supplierId: e.target.value }))} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                {suite.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.companyName})</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Product *</label>
              <select value={poForm.productId} onChange={(e) => setPoForm((p) => ({ ...p, productId: e.target.value }))} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                {products.map((p) => <option key={p.id} value={p.id}>{p.name} (Stock: {p.stockCases ?? 0})</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold mb-1">Cases *</label>
                <input type="number" min={1} required value={poForm.cases} onChange={(e) => setPoForm((p) => ({ ...p, cases: Number(e.target.value) }))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Est. Rate/Case (₹) *</label>
                <input type="number" min={1} required value={poForm.ratePerCase} onChange={(e) => setPoForm((p) => ({ ...p, ratePerCase: Number(e.target.value) }))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold mb-1">Order Date</label>
                <input type="date" value={poForm.orderDate} onChange={(e) => setPoForm((p) => ({ ...p, orderDate: e.target.value }))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Expected Delivery</label>
                <input type="date" value={poForm.expectedDate} onChange={(e) => setPoForm((p) => ({ ...p, expectedDate: e.target.value }))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
              </div>
            </div>
            <input type="text" value={poForm.notes} onChange={(e) => setPoForm((p) => ({ ...p, notes: e.target.value }))} placeholder="PO remarks" className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
            <button type="submit" disabled={busy} className="w-full py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-semibold cursor-pointer">
              Issue Purchase Order
            </button>
          </form>

          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                  <th className="p-3">PO # / Date</th>
                  <th className="p-3">Supplier</th>
                  <th className="p-3 text-right">Amount</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {suite.purchaseOrders.length === 0 ? (
                  <tr><td colSpan={5} className="p-6 text-center text-slate-400">No purchase orders created yet.</td></tr>
                ) : (
                  suite.purchaseOrders.map((po) => (
                    <tr key={po.id}>
                      <td className="p-3 font-mono">
                        <div className="font-bold">{po.po_number}</div>
                        <div className="text-[10px] text-slate-400">{po.order_date}</div>
                      </td>
                      <td className="p-3">
                        <div className="font-semibold">{po.supplier_name}</div>
                        <div className="text-[11px] text-slate-500">{po.items.map((i) => `${i.productName} (${i.cases} cs)`).join(', ')}</div>
                      </td>
                      <td className="p-3 text-right font-mono font-bold">₹{Number(po.total_amount).toLocaleString('en-IN')}</td>
                      <td className="p-3 font-bold">{po.status}</td>
                      <td className="p-3 text-right">
                        {po.status === 'ISSUED' && (
                          <div className="inline-flex gap-1.5">
                            <button type="button" onClick={() => void handlePoStatus(po.id, 'RECEIVED')} className="px-2 py-1 rounded bg-emerald-600 text-white font-semibold cursor-pointer">Mark Received</button>
                            <button type="button" onClick={() => void handlePoStatus(po.id, 'CANCELLED')} className="px-2 py-1 rounded border border-rose-300 text-rose-600 font-semibold cursor-pointer">Cancel</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: PURCHASE ENTRY & RETURN */}
      {subTab === 'ENTRY_RETURN' && suite && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form onSubmit={handleCreatePurchase} className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
            <h4 className="font-bold text-sm border-b border-slate-200 dark:border-slate-800 pb-2">
              Record Purchase Entry or Purchase Return
            </h4>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setPurType('PURCHASE')} className={`py-2 rounded-lg font-semibold border cursor-pointer ${purType === 'PURCHASE' ? 'bg-slate-900 dark:bg-blue-600 text-white border-transparent' : 'border-slate-300 dark:border-slate-700'}`}>
                Purchase Entry
              </button>
              <button type="button" onClick={() => setPurType('PURCHASE_RETURN')} className={`py-2 rounded-lg font-semibold border cursor-pointer ${purType === 'PURCHASE_RETURN' ? 'bg-rose-600 text-white border-transparent' : 'border-slate-300 dark:border-slate-700'}`}>
                Purchase Return
              </button>
            </div>
            <div>
              <label className="block font-semibold mb-1">Supplier *</label>
              <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                {suite.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.companyName})</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold mb-1">Supplier Bill #</label>
                <input type="text" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} placeholder="e.g. AWL-9942" className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Invoice Date</label>
                <input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">Product *</label>
              <select value={productId} onChange={(e) => setProductId(e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                {products.map((p) => <option key={p.id} value={p.id}>{p.name} (Stock: {p.stockCases ?? 0} cs)</option>)}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block font-semibold mb-1">Cases *</label>
                <input type="number" min={1} required value={cases} onChange={(e) => setCases(Number(e.target.value))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Rate/Case *</label>
                <input type="number" min={1} required value={ratePerCase} onChange={(e) => setRatePerCase(Number(e.target.value))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Paid Now (₹)</label>
                <input type="number" min={0} value={paidAmount} onChange={(e) => setPaidAmount(Number(e.target.value))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono" />
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800 flex justify-between font-bold tabular-nums">
              <span>Bill Total:</span>
              <span className="font-mono">₹{(cases * ratePerCase).toLocaleString('en-IN')}</span>
            </div>
            <button type="submit" disabled={busy} className="w-full py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-semibold cursor-pointer">
              Save {purType === 'PURCHASE' ? 'Purchase Entry' : 'Purchase Return'}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 text-xs font-bold flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-slate-500" /> Recent Purchase Register ({suite.purchases.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                    <th className="p-2.5">PUR # / Date</th>
                    <th className="p-2.5">Supplier &amp; Bill</th>
                    <th className="p-2.5">Type</th>
                    <th className="p-2.5 text-right">Amount</th>
                    <th className="p-2.5 text-right">Paid</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {suite.purchases.map((p) => (
                    <tr key={p.id}>
                      <td className="p-2.5 font-mono">
                        <div className="font-bold">{p.purchaseNumber}</div>
                        <div className="text-[10px] text-slate-400">{p.invoiceDate}</div>
                      </td>
                      <td className="p-2.5">
                        <div className="font-semibold">{p.supplierName}</div>
                        <div className="text-[11px] font-mono text-slate-500">{p.invoiceNumber}</div>
                      </td>
                      <td className="p-2.5 font-bold text-[11px]">
                        <span className={p.type === 'PURCHASE' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600'}>{p.type}</span>
                      </td>
                      <td className="p-2.5 text-right font-mono font-bold">₹{p.totalAmount.toLocaleString('en-IN')}</td>
                      <td className="p-2.5 text-right font-mono text-emerald-700 dark:text-emerald-400">₹{p.paidAmount.toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: SUPPLIER PAYMENT ENTRY & OPERATIONAL LEDGER VIEW */}
      {subTab === 'PAYMENTS_LEDGER' && suite && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form onSubmit={handleSupplierPayment} className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs">
            <h4 className="font-bold text-sm flex items-center gap-1.5">
              <CreditCard className="w-4 h-4 text-emerald-600" /> Record Supplier Payment
            </h4>
            <div>
              <label className="block font-semibold mb-1">Supplier *</label>
              <select value={payForm.supplierId} onChange={(e) => setPayForm((p) => ({ ...p, supplierId: e.target.value }))} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                {suite.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} — Due ₹{s.outstandingPayable.toLocaleString('en-IN')}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold mb-1">Amount (₹) *</label>
                <input type="number" min={1} required value={payForm.amount || ''} onChange={(e) => setPayForm((p) => ({ ...p, amount: Number(e.target.value) }))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Mode</label>
                <select value={payForm.paymentMode} onChange={(e) => setPayForm((p) => ({ ...p, paymentMode: e.target.value }))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                  <option value="BANK_TRANSFER">NEFT / RTGS / IMPS</option>
                  <option value="UPI">UPI</option>
                  <option value="CHEQUE">Cheque</option>
                  <option value="CASH">Cash</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold mb-1">Payment Date</label>
                <input type="date" value={payForm.paymentDate} onChange={(e) => setPayForm((p) => ({ ...p, paymentDate: e.target.value }))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
              </div>
              <div>
                <label className="block font-semibold mb-1">UTR / Cheque #</label>
                <input type="text" value={payForm.referenceNumber} onChange={(e) => setPayForm((p) => ({ ...p, referenceNumber: e.target.value }))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono" />
              </div>
            </div>
            <input type="text" value={payForm.remarks} onChange={(e) => setPayForm((p) => ({ ...p, remarks: e.target.value }))} placeholder="Remarks" className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
            <button type="submit" disabled={busy} className="w-full py-2 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer">
              Save Supplier Payment
            </button>
          </form>

          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold">Operational Supplier Ledger View</span>
              <select value={ledgerSupplierId} onChange={(e) => setLedgerSupplierId(e.target.value)} className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                {suite.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name} (Bal ₹{s.outstandingPayable.toLocaleString('en-IN')})</option>)}
              </select>
            </div>
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                  <th className="p-2.5">Date / Ref</th>
                  <th className="p-2.5">Type &amp; Details</th>
                  <th className="p-2.5 text-right">Debit (Paid/Ret)</th>
                  <th className="p-2.5 text-right">Credit (Purchase)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {supplierLedger.length === 0 ? (
                  <tr><td colSpan={4} className="p-6 text-center text-slate-400">No ledger movements recorded for this supplier.</td></tr>
                ) : (
                  supplierLedger.map((e, i) => (
                    <tr key={`${e.ref}-${i}`}>
                      <td className="p-2.5 font-mono text-[11px]">{e.date} · {e.ref}</td>
                      <td className="p-2.5">
                        <span className="font-semibold">{e.type}</span> · <span className="text-slate-500">{e.note}</span>
                      </td>
                      <td className="p-2.5 text-right font-mono text-emerald-700 dark:text-emerald-400">
                        {e.debit > 0 ? `₹${e.debit.toLocaleString('en-IN')}` : '-'}
                      </td>
                      <td className="p-2.5 text-right font-mono font-bold">
                        {e.credit > 0 ? `₹${e.credit.toLocaleString('en-IN')}` : '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: SUPPLIER REPORTS & PURCHASE RATE HISTORY */}
      {subTab === 'HISTORY_RATES' && suite && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-bold text-sm flex items-center gap-1.5">
                <History className="w-4 h-4 text-blue-600" /> Product-wise Purchase Rate History ({suite.rateHistory.length})
              </h4>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={rateSearch}
                  onChange={(e) => setRateSearch(e.target.value)}
                  placeholder="Filter by product or supplier..."
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      'Purchase_Rate_History.csv',
                      ['Date', 'Purchase #', 'Supplier', 'Product', 'Cases', 'Rate/Case', 'Type'],
                      suite.rateHistory.map((r) => [r.date, r.purchaseNumber, r.supplierName, r.productName, r.cases, r.ratePerCase, r.type])
                    )
                  }
                  className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </button>
              </div>
            </div>
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-left tabular-nums">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                    <th className="p-2.5">Date / Ref</th>
                    <th className="p-2.5">Product</th>
                    <th className="p-2.5">Supplier</th>
                    <th className="p-2.5 text-right">Cases</th>
                    <th className="p-2.5 text-right">Rate / Case</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {suite.rateHistory
                    .filter((r) => {
                      const q = rateSearch.trim().toLowerCase();
                      if (!q) return true;
                      return r.productName.toLowerCase().includes(q) || r.supplierName.toLowerCase().includes(q);
                    })
                    .map((r, i) => (
                      <tr key={`${r.purchaseNumber}-${i}`}>
                        <td className="p-2.5 font-mono text-[11px]">{r.date} · {r.purchaseNumber}</td>
                        <td className="p-2.5 font-semibold">{r.productName}</td>
                        <td className="p-2.5 text-slate-500">{r.supplierName}</td>
                        <td className="p-2.5 text-right font-mono">{r.cases}</td>
                        <td className="p-2.5 text-right font-mono font-bold">₹{r.ratePerCase.toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Supplier Modal */}
      {showSupplierModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
            <div className="p-4 bg-slate-900 text-white font-bold text-sm flex justify-between items-center">
              <span>{editSupplierId ? 'Edit Supplier Details' : 'Add New Supplier'}</span>
              <button type="button" onClick={() => setShowSupplierModal(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSaveSupplier} className="p-5 space-y-3 text-xs">
              <input type="text" required placeholder="Supplier / Firm Name *" value={supForm.name} onChange={(e) => setSupForm((p) => ({ ...p, name: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
              <input type="text" required placeholder="Brand / Company *" value={supForm.companyName} onChange={(e) => setSupForm((p) => ({ ...p, companyName: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
              <div className="grid grid-cols-2 gap-2">
                <input type="tel" required placeholder="Phone *" value={supForm.phone} onChange={(e) => setSupForm((p) => ({ ...p, phone: e.target.value }))} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono" />
                <input type="text" placeholder="GSTIN" value={supForm.gstNumber} onChange={(e) => setSupForm((p) => ({ ...p, gstNumber: e.target.value }))} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono uppercase" />
              </div>
              <input type="text" required placeholder="Address *" value={supForm.address} onChange={(e) => setSupForm((p) => ({ ...p, address: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowSupplierModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer">Cancel</button>
                <button type="submit" disabled={busy} className="px-5 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-semibold cursor-pointer">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

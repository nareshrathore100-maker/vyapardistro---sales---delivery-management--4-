import React, { useCallback, useEffect, useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import * as XLSX from 'xlsx';
import {
  IndianRupee,
  Bell,
  ShieldCheck,
  ClipboardCheck,
  TrendingUp,
  Truck,
  RotateCcw,
  MessageSquareWarning,
  Users,
  FileWarning,
  Database,
  RefreshCw,
  Plus,
  CheckCircle2,
  XCircle,
  Download,
  Printer,
  Search,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { erpApiFetch, formatDateTime, formatInr, getTodayIstIsoDate } from '../../utils/erpApi';
import type {
  RecoveryFollowUpRecord,
  StockAuditRecord,
  DeliveryRoutePlanRecord,
  RateChangeAuditRecord,
  CreditLimitActionRequest,
  DocumentExpiryRecord,
  BackupScheduleSettings,
  ReturnIssueType,
  ComplaintStatus,
} from '../../types';

// ============================================================================
// 1. OUTSTANDING RECOVERY AGEING, PAYMENT REMINDERS & CREDIT LIMIT CONTROL
// ============================================================================
export const BillerRecoveryAndCreditPanel: React.FC<{ onNotify?: (m: string, t?: 'ok' | 'err') => void }> = ({
  onNotify,
}) => {
  const { currentUser, refreshBootstrap } = useApp();
  const isAdmin = currentUser.role === 'ADMIN';

  const [subTab, setSubTab] = useState<'AGEING' | 'FOLLOWUPS' | 'CREDIT'>('AGEING');
  const [shops, setShops] = useState<Array<Record<string, unknown>>>([]);
  const [buckets, setBuckets] = useState<Record<string, number>>({});
  const [followups, setFollowups] = useState<RecoveryFollowUpRecord[]>([]);
  const [creditShops, setCreditShops] = useState<Array<Record<string, unknown>>>([]);
  const [creditRequests, setCreditRequests] = useState<CreditLimitActionRequest[]>([]);
  const [loading, setLoading] = useState(false);

  // Outstanding Filters
  const [searchQ, setSearchQ] = useState('');
  const [villageFilter, setVillageFilter] = useState('ALL');
  const [salesmanFilter, setSalesmanFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [minDue, setMinDue] = useState('');

  // Follow-up form
  const [fuRetailerId, setFuRetailerId] = useState('');
  const [fuSpoke, setFuSpoke] = useState(true);
  const [fuPromiseDate, setFuPromiseDate] = useState('');
  const [fuPromiseAmt, setFuPromiseAmt] = useState('');
  const [fuRemarks, setFuRemarks] = useState('');

  // Credit request form
  const [crRetailerId, setCrRetailerId] = useState('');
  const [crType, setCrType] = useState<'CHANGE_CREDIT_LIMIT' | 'CHANGE_CREDIT_DAYS' | 'TEMP_CREDIT_OVERRIDE'>('CHANGE_CREDIT_LIMIT');
  const [crValue, setCrValue] = useState('');
  const [crReason, setCrReason] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [rec, cred] = await Promise.all([
        erpApiFetch<{
          shops: Array<Record<string, unknown>>;
          totals?: Record<string, number>;
          bucketTotals?: Record<string, number>;
          followUps: RecoveryFollowUpRecord[];
        }>('/api/biller/outstanding-recovery'),
        erpApiFetch<{ shops: Array<Record<string, unknown>>; requests: CreditLimitActionRequest[] }>('/api/biller/credit-control'),
      ]);
      setShops(rec.shops || []);
      setBuckets(rec.totals || rec.bucketTotals || {});
      setFollowups(rec.followUps || []);
      setCreditShops(cred.shops || []);
      setCreditRequests(cred.requests || []);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Unable to load recovery & credit data', 'err');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const villages = useMemo(
    () => Array.from(new Set(shops.map((s) => String(s.village || 'Unassigned')))).sort(),
    [shops]
  );

  const salesmen = useMemo(
    () => Array.from(new Set(shops.map((s) => String(s.assignedSalesmanName || s.salesmanName || 'Unassigned')))).sort(),
    [shops]
  );

  const getPrimaryAgeingBucket = (s: Record<string, unknown>): string => {
    const b = (s.buckets || {}) as Record<string, number>;
    if (Number(b.d60Plus || 0) > 0) return '60+ Days';
    if (Number(b.d31_60 || 0) > 0) return '31–60 Days';
    if (Number(b.d16_30 || 0) > 0) return '16–30 Days';
    if (Number(b.d8_15 || 0) > 0) return '8–15 Days';
    if (Number(b.d0_7 || 0) > 0) return '0–7 Days';
    return String(s.ageingBucket || 'NOT_DUE');
  };

  const filteredShops = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    const minVal = Number(minDue || 0);
    return shops.filter((s) => {
      const due = Number(s.totalOutstanding ?? s.currentDue ?? 0);
      if (minVal > 0 && due < minVal) return false;
      if (villageFilter !== 'ALL' && String(s.village || 'Unassigned') !== villageFilter) return false;
      if (salesmanFilter !== 'ALL' && String(s.assignedSalesmanName || s.salesmanName || 'Unassigned') !== salesmanFilter) return false;
      if (statusFilter !== 'ALL' && String(s.creditStatus || 'HEALTHY') !== statusFilter) return false;
      if (q) {
        const hit =
          String(s.shopName || '').toLowerCase().includes(q) ||
          String(s.village || '').toLowerCase().includes(q) ||
          String(s.phone || '').toLowerCase().includes(q) ||
          String(s.assignedSalesmanName || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [shops, searchQ, villageFilter, salesmanFilter, statusFilter, minDue]);

  const exportOutstandingExcel = () => {
    const rows = filteredShops.map((s) => ({
      Shop: String(s.shopName || ''),
      Village: String(s.village || ''),
      Salesman: String(s.assignedSalesmanName || s.salesmanName || '-'),
      TotalOutstanding: Number(s.totalOutstanding ?? s.currentDue ?? 0),
      OverdueAmount: Number(s.overdueAmount || 0),
      CreditLimit: Number(s.creditLimit || 0),
      OldestBillDate: String(s.oldestPendingBillDate || '-'),
      AgeingBucket: getPrimaryAgeingBucket(s),
      Status: String(s.creditStatus || 'HEALTHY'),
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Outstanding');
    XLSX.writeFile(wb, `Monika_Outstanding_${getTodayIstIsoDate()}.xlsx`);
    onNotify?.(`Exported ${rows.length} outstanding shop records to Excel.`, 'ok');
  };

  const exportOutstandingPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    doc.setFontSize(14);
    doc.text('Monika Industries — Shopkeeper Outstanding & Ageing Report', 36, 40);
    doc.setFontSize(9);
    doc.text(`Generated: ${new Date().toLocaleString('en-IN')} | Records: ${filteredShops.length}`, 36, 56);
    let y = 78;
    doc.setFontSize(8.5);
    doc.text('Shop', 36, y);
    doc.text('Village', 210, y);
    doc.text('Salesman', 320, y);
    doc.text('Total Due', 435, y);
    doc.text('Overdue', 520, y);
    doc.text('Bucket', 605, y);
    doc.text('Status', 690, y);
    doc.line(36, y + 4, 800, y + 4);
    y += 18;
    filteredShops.slice(0, 35).forEach((s) => {
      if (y > 550) {
        doc.addPage();
        y = 48;
      }
      doc.text(String(s.shopName || '').slice(0, 30), 36, y);
      doc.text(String(s.village || '-').slice(0, 18), 210, y);
      doc.text(String(s.assignedSalesmanName || '-').slice(0, 18), 320, y);
      doc.text(`Rs.${Number(s.totalOutstanding ?? s.currentDue ?? 0).toLocaleString('en-IN')}`, 435, y);
      doc.text(`Rs.${Number(s.overdueAmount || 0).toLocaleString('en-IN')}`, 520, y);
      doc.text(getPrimaryAgeingBucket(s), 605, y);
      doc.text(String(s.creditStatus || 'HEALTHY'), 690, y);
      y += 15;
    });
    doc.save(`Monika_Outstanding_${getTodayIstIsoDate()}.pdf`);
    onNotify?.('Outstanding PDF downloaded.', 'ok');
  };

  const sendReminder = async (retailerId: string, shopName: string) => {
    try {
      await erpApiFetch('/api/biller/payment-reminders/send', {
        method: 'POST',
        body: JSON.stringify({ retailerId, channel: 'WRITTEN_NOTICE' }),
      });
      onNotify?.(`Payment reminder sent to ${shopName}.`, 'ok');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Failed to send reminder', 'err');
    }
  };

  const handleSaveFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fuRetailerId || !fuRemarks.trim()) return;
    try {
      await erpApiFetch('/api/biller/recovery-followups', {
        method: 'POST',
        body: JSON.stringify({
          retailerId: fuRetailerId,
          spokeWithShopkeeper: fuSpoke,
          promiseDate: fuPromiseDate || undefined,
          promiseAmount: Number(fuPromiseAmt || 0),
          remarks: fuRemarks.trim(),
        }),
      });
      onNotify?.('Recovery follow-up saved.', 'ok');
      setFuRemarks('');
      setFuPromiseAmt('');
      void loadAll();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Failed to save follow-up', 'err');
    }
  };

  const handleCreditRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!crRetailerId || !crValue || !crReason.trim()) return;
    try {
      await erpApiFetch('/api/biller/credit-control/request', {
        method: 'POST',
        body: JSON.stringify({
          retailerId: crRetailerId,
          actionType: crType,
          requestedValue: Number(crValue),
          reason: crReason.trim(),
        }),
      });
      onNotify?.('Credit limit action submitted.', 'ok');
      setCrValue('');
      setCrReason('');
      await loadAll();
      await refreshBootstrap();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Credit action failed', 'err');
    }
  };

  const resolveCreditReq = async (id: string, decision: 'APPROVE' | 'REJECT') => {
    try {
      await erpApiFetch(`/api/biller/credit-control/${encodeURIComponent(id)}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ decision, remarks: `${decision}D by ${currentUser.name}` }),
      });
      onNotify?.(`Credit request ${decision.toLowerCase()}d.`, 'ok');
      await loadAll();
      await refreshBootstrap();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Unable to resolve credit request', 'err');
    }
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-3 rounded-xl border border-[#E5EAF1]">
        <div className="flex items-center gap-1.5">
          {(['AGEING', 'FOLLOWUPS', 'CREDIT'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setSubTab(t)}
              className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                subTab === t ? 'bg-[#315FEA] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {t === 'AGEING' ? '6-Bucket Ageing & Outstanding' : t === 'FOLLOWUPS' ? 'Recovery Follow-Ups' : 'Credit Limit Control'}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {subTab === 'AGEING' && (
            <>
              <button
                type="button"
                onClick={exportOutstandingExcel}
                className="px-2.5 py-1.5 rounded-lg bg-[#0F9D91] text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Excel
              </button>
              <button
                type="button"
                onClick={exportOutstandingPdf}
                className="px-2.5 py-1.5 rounded-lg bg-[#111C35] text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> PDF
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print
              </button>
            </>
          )}
          <button
            type="button"
            onClick={loadAll}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {subTab === 'AGEING' && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 tabular-nums">
            {[
              { k: 'notDue', label: 'Not Due' },
              { k: 'd0_7', label: '0–7 Days' },
              { k: 'd8_15', label: '8–15 Days' },
              { k: 'd16_30', label: '16–30 Days' },
              { k: 'd31_60', label: '31–60 Days' },
              { k: 'd60Plus', label: '60+ Days' },
            ].map((b) => (
              <div key={b.k} className="bg-white rounded-lg border border-[#E5EAF1] p-2.5">
                <div className="text-[10px] text-[#718096] font-semibold">{b.label}</div>
                <div className="font-mono font-bold text-sm text-[#18243A] mt-0.5">
                  {formatInr(Number(buckets[b.k] || 0))}
                </div>
              </div>
            ))}
          </div>

          {/* Filters Bar */}
          <div className="bg-white rounded-xl border border-[#E5EAF1] p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search shop, phone, village..."
                className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-[#E5EAF1] bg-[#F5F7FB] focus:bg-white"
              />
            </div>
            <select
              value={villageFilter}
              onChange={(e) => setVillageFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-[#E5EAF1] bg-white font-semibold"
            >
              <option value="ALL">All Villages ({villages.length})</option>
              {villages.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
            <select
              value={salesmanFilter}
              onChange={(e) => setSalesmanFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-[#E5EAF1] bg-white font-semibold"
            >
              <option value="ALL">All Salesmen</option>
              {salesmen.map((sm) => <option key={sm} value={sm}>{sm}</option>)}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-[#E5EAF1] bg-white font-semibold"
            >
              <option value="ALL">All Credit Statuses</option>
              <option value="OVERDUE">Overdue</option>
              <option value="OVER_LIMIT">Over Credit Limit</option>
              <option value="ON_HOLD">On Hold / Locked</option>
              <option value="HEALTHY">Healthy</option>
            </select>
            <input
              type="number"
              min={0}
              value={minDue}
              onChange={(e) => setMinDue(e.target.value)}
              placeholder="Min Outstanding ₹"
              className="px-2.5 py-1.5 rounded-lg border border-[#E5EAF1] font-mono"
            />
          </div>

          <div className="bg-white rounded-xl border border-[#E5EAF1] overflow-x-auto">
            <table className="w-full text-left border-collapse tabular-nums">
              <thead className="bg-[#F5F7FB] border-b border-[#E5EAF1] text-[11px] text-[#718096] uppercase">
                <tr>
                  <th className="px-3 py-2">Shop / Village</th>
                  <th className="px-3 py-2 text-right">Total Due</th>
                  <th className="px-3 py-2 text-right">Overdue Amt</th>
                  <th className="px-3 py-2">Oldest Bill / Bucket</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Salesman</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredShops.map((s) => {
                  const totalDue = Number(s.totalOutstanding ?? s.currentDue ?? 0);
                  const overdueAmt = Number(s.overdueAmount || 0);
                  const creditStatus = String(s.creditStatus || 'HEALTHY');
                  return (
                    <tr key={String(s.retailerId)} className="hover:bg-[#F5F7FB]">
                      <td className="px-3 py-2">
                        <div className="font-bold text-[#18243A]">{String(s.shopName)}</div>
                        <div className="text-[11px] text-[#718096]">{String(s.village || '-')} · {String(s.phone || '')}</div>
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-[#18243A]">
                        {formatInr(totalDue)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-rose-700">
                        {formatInr(overdueAmt)}
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-semibold text-[#18243A]">{getPrimaryAgeingBucket(s)}</div>
                        {Boolean(s.oldestPendingBillDate) && (
                          <div className="text-[10px] font-mono text-[#718096]">Since {String(s.oldestPendingBillDate)}</div>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                            creditStatus === 'OVER_LIMIT' || creditStatus === 'ON_HOLD'
                              ? 'bg-rose-100 text-rose-800'
                              : creditStatus === 'OVERDUE'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {creditStatus}
                        </span>
                      </td>
                      <td className="px-3 py-2">{String(s.assignedSalesmanName || s.salesmanName || '-')}</td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => sendReminder(String(s.retailerId), String(s.shopName))}
                          className="px-2.5 py-1 rounded bg-[#0F9D91] text-white font-semibold hover:bg-teal-700 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Bell className="w-3 h-3" /> Send Reminder
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {subTab === 'FOLLOWUPS' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <form onSubmit={handleSaveFollowUp} className="bg-white rounded-xl border border-[#E5EAF1] p-3.5 space-y-2.5">
            <h4 className="font-bold text-[#18243A] flex items-center gap-1.5">
              <IndianRupee className="w-4 h-4 text-[#315FEA]" /> Log Recovery Follow-Up
            </h4>
            <select
              required
              value={fuRetailerId}
              onChange={(e) => setFuRetailerId(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
            >
              <option value="">-- Select Shopkeeper --</option>
              {shops.map((s) => (
                <option key={String(s.retailerId)} value={String(s.retailerId)}>
                  {String(s.shopName)} ({formatInr(Number(s.totalOutstanding ?? s.currentDue ?? 0))})
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 cursor-pointer font-semibold">
              <input type="checkbox" checked={fuSpoke} onChange={(e) => setFuSpoke(e.target.checked)} />
              Spoke with Shopkeeper
            </label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={fuPromiseDate}
                onChange={(e) => setFuPromiseDate(e.target.value)}
                className="px-2 py-1.5 rounded-lg border border-slate-300"
                title="Promise Date"
              />
              <input
                type="number"
                min={0}
                value={fuPromiseAmt}
                onChange={(e) => setFuPromiseAmt(e.target.value)}
                placeholder="Promise ₹"
                className="px-2 py-1.5 rounded-lg border border-slate-300 font-mono"
              />
            </div>
            <textarea
              required
              rows={2}
              value={fuRemarks}
              onChange={(e) => setFuRemarks(e.target.value)}
              placeholder="Call summary / next follow-up plan..."
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
            />
            <button type="submit" className="w-full py-2 rounded-lg bg-[#315FEA] text-white font-bold cursor-pointer">
              Save Follow-Up
            </button>
          </form>

          <div className="lg:col-span-2 bg-white rounded-xl border border-[#E5EAF1] overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 uppercase">
                <tr>
                  <th className="px-3 py-2">Shop</th>
                  <th className="px-3 py-2">Promise</th>
                  <th className="px-3 py-2">Remarks</th>
                  <th className="px-3 py-2">Logged By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {followups.map((f) => (
                  <tr key={f.id}>
                    <td className="px-3 py-2">
                      <div className="font-bold text-[#18243A]">{f.shopName}</div>
                      <div className="text-[10px] text-slate-500">{f.village}</div>
                    </td>
                    <td className="px-3 py-2 font-mono">
                      {f.promiseAmount ? formatInr(f.promiseAmount) : '-'}
                      {f.promiseDate && <div className="text-[10px] text-slate-500">{f.promiseDate}</div>}
                    </td>
                    <td className="px-3 py-2 text-slate-700">{f.remarks}</td>
                    <td className="px-3 py-2 text-[11px]">
                      <div>{f.createdByName}</div>
                      <div className="text-slate-400">{formatDateTime(f.createdAt)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'CREDIT' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <form onSubmit={handleCreditRequest} className="bg-white rounded-xl border border-[#E5EAF1] p-3.5 space-y-2.5">
            <h4 className="font-bold text-[#18243A] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#315FEA]" /> Credit Limit / Days Action
            </h4>
            <select
              required
              value={crRetailerId}
              onChange={(e) => setCrRetailerId(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
            >
              <option value="">-- Select Shopkeeper --</option>
              {creditShops.map((s) => (
                <option key={String(s.retailerId)} value={String(s.retailerId)}>
                  {String(s.shopName)} (Limit {formatInr(Number(s.creditLimit || 0))} · Due {formatInr(Number(s.currentDue || 0))})
                </option>
              ))}
            </select>
            <select
              value={crType}
              onChange={(e) => setCrType(e.target.value as typeof crType)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
            >
              <option value="CHANGE_CREDIT_LIMIT">Change Credit Limit (₹)</option>
              <option value="CHANGE_CREDIT_DAYS">Change Credit Days</option>
              <option value="TEMP_CREDIT_OVERRIDE">Temporary Credit Override (₹)</option>
            </select>
            <input
              type="number"
              required
              min={0}
              value={crValue}
              onChange={(e) => setCrValue(e.target.value)}
              placeholder="New Value"
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono"
            />
            <textarea
              required
              rows={2}
              value={crReason}
              onChange={(e) => setCrReason(e.target.value)}
              placeholder="Business justification..."
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
            />
            <button type="submit" className="w-full py-2 rounded-lg bg-[#315FEA] text-white font-bold cursor-pointer">
              {isAdmin ? 'Apply Immediately (Admin)' : 'Submit for Admin Approval'}
            </button>
          </form>

          <div className="lg:col-span-2 bg-white rounded-xl border border-[#E5EAF1] overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 uppercase">
                <tr>
                  <th className="px-3 py-2">Req # / Shop</th>
                  <th className="px-3 py-2">Change</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {creditRequests.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2">
                      <div className="font-mono text-[10px] text-slate-500">{r.requestNumber}</div>
                      <div className="font-bold text-[#18243A]">{r.shopName}</div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-semibold">{r.actionType.replace(/_/g, ' ')}</div>
                      <div className="font-mono text-[11px] text-slate-600">
                        {r.currentLimit} → <strong>{r.requestedLimit ?? r.extensionAmount ?? r.currentLimit}</strong> · {r.reason}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <span className="px-2 py-0.5 rounded bg-slate-100 font-bold text-[10px]">{r.status}</span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      {isAdmin && r.status === 'PENDING_ADMIN' && (
                        <div className="inline-flex gap-1">
                          <button
                            type="button"
                            onClick={() => resolveCreditReq(r.id, 'APPROVE')}
                            className="px-2 py-1 rounded bg-emerald-600 text-white font-bold cursor-pointer"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => resolveCreditReq(r.id, 'REJECT')}
                            className="px-2 py-1 rounded bg-rose-600 text-white font-bold cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 2. STOCK AUDIT, STOCK ALERTS & RATE CHANGE HISTORY
// ============================================================================
export const BillerStockAuditAndRateHistoryPanel: React.FC<{ onNotify?: (m: string, t?: 'ok' | 'err') => void }> = ({
  onNotify,
}) => {
  const { products, currentUser, refreshBootstrap } = useApp();
  const isAdmin = currentUser.role === 'ADMIN';

  const [subTab, setSubTab] = useState<'AUDIT' | 'RATES'>('AUDIT');
  const [audits, setAudits] = useState<StockAuditRecord[]>([]);
  const [stockAlerts, setStockAlerts] = useState<
    Array<{ id: string; alertType: string; severity: string; productName: string; company: string; currentUnits: number; message: string }>
  >([]);
  const [rateHistory, setRateHistory] = useState<RateChangeAuditRecord[]>([]);

  const [productId, setProductId] = useState('');
  const [physicalStock, setPhysicalStock] = useState('');
  const [category, setCategory] = useState<StockAuditRecord['category']>('SHORT');
  const [reason, setReason] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [au, rh] = await Promise.all([
        erpApiFetch<{
          audits: StockAuditRecord[];
          alerts: Array<{ id: string; alertType: string; severity: string; productName: string; company: string; currentUnits: number; message: string }>;
        }>('/api/biller/stock-audits'),
        erpApiFetch<{ history: RateChangeAuditRecord[] }>('/api/biller/rate-change-history'),
      ]);
      setAudits(au.audits || []);
      setStockAlerts(Array.isArray(au.alerts) ? au.alerts : []);
      setRateHistory(rh.history || []);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Unable to load stock audit / rate history', 'err');
    }
  }, [onNotify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSubmitAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productId || physicalStock === '' || !reason.trim()) return;
    try {
      await erpApiFetch('/api/biller/stock-audits', {
        method: 'POST',
        body: JSON.stringify({ productId, physicalStock: Number(physicalStock), category, reason: reason.trim() }),
      });
      onNotify?.('Physical stock audit logged.', 'ok');
      setPhysicalStock('');
      setReason('');
      await loadAll();
      await refreshBootstrap();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Stock audit failed', 'err');
    }
  };

  const reviewAudit = async (id: string, decision: 'APPROVE' | 'REJECT') => {
    try {
      await erpApiFetch(`/api/biller/stock-audits/${encodeURIComponent(id)}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, remarks: `${decision}D by ${currentUser.name}` }),
      });
      onNotify?.(`Stock audit ${decision.toLowerCase()}d.`, 'ok');
      await loadAll();
      await refreshBootstrap();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Failed to review audit', 'err');
    }
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="flex items-center justify-between bg-white p-3 rounded-xl border border-[#E5EAF1]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('AUDIT')}
            className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
              subTab === 'AUDIT' ? 'bg-[#315FEA] text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            Physical Stock Audit & Alerts
          </button>
          <button
            type="button"
            onClick={() => setSubTab('RATES')}
            className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
              subTab === 'RATES' ? 'bg-[#315FEA] text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            Rate Change History ({rateHistory.length})
          </button>
        </div>
        <button type="button" onClick={loadAll} className="px-2.5 py-1.5 rounded-lg border border-slate-200 font-semibold cursor-pointer">
          <RefreshCw className="w-3.5 h-3.5 inline mr-1" /> Refresh
        </button>
      </div>

      {subTab === 'AUDIT' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5">
              <div className="text-[10px] font-semibold text-amber-800">Low Stock Items</div>
              <div className="font-mono font-bold text-base text-amber-950">
                {stockAlerts.filter((a) => a.alertType === 'LOW_STOCK').length}
              </div>
            </div>
            <div className="bg-rose-50 border border-rose-200 rounded-lg p-2.5">
              <div className="text-[10px] font-semibold text-rose-800">Out of Stock</div>
              <div className="font-mono font-bold text-base text-rose-950">
                {stockAlerts.filter((a) => a.alertType === 'OUT_OF_STOCK').length}
              </div>
            </div>
            <div className="bg-orange-50 border border-orange-200 rounded-lg p-2.5">
              <div className="text-[10px] font-semibold text-orange-800">Near Expiry</div>
              <div className="font-mono font-bold text-base text-orange-950">
                {stockAlerts.filter((a) => a.alertType === 'NEAR_EXPIRY').length}
              </div>
            </div>
            <div className="bg-red-50 border border-red-200 rounded-lg p-2.5">
              <div className="text-[10px] font-semibold text-red-800">Expired Stock</div>
              <div className="font-mono font-bold text-base text-red-950">
                {stockAlerts.filter((a) => a.alertType === 'EXPIRED').length}
              </div>
            </div>
          </div>
          {stockAlerts.length > 0 && (
            <div className="bg-white rounded-xl border border-[#E5EAF1] p-3 space-y-1.5 max-h-44 overflow-y-auto">
              <div className="text-[10px] font-bold uppercase text-[#718096]">Active Stock Alerts ({stockAlerts.length})</div>
              {stockAlerts.slice(0, 12).map((a) => (
                <div key={a.id} className="flex items-center justify-between gap-2 text-[11px] py-1 border-b border-slate-100 last:border-0">
                  <span className="font-semibold text-[#18243A]">{a.productName} <span className="text-[#718096]">({a.company})</span></span>
                  <span className="text-rose-700 font-medium">{a.message}</span>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <form onSubmit={handleSubmitAudit} className="bg-white rounded-xl border border-[#E5EAF1] p-3.5 space-y-2.5">
              <h4 className="font-bold text-[#18243A] flex items-center gap-1.5">
                <ClipboardCheck className="w-4 h-4 text-[#315FEA]" /> Record Physical Stock Audit
              </h4>
              <select
                required
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
              >
                <option value="">-- Select Product --</option>
                {products.filter((p) => !p.isArchived).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (System: {p.currentAvailableUnits ?? p.stockCases ?? 0})
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  required
                  min={0}
                  value={physicalStock}
                  onChange={(e) => setPhysicalStock(e.target.value)}
                  placeholder="Physical Qty"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono"
                />
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as StockAuditRecord['category'])}
                  className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white"
                >
                  <option value="SHORT">Short</option>
                  <option value="EXCESS">Excess</option>
                  <option value="DAMAGED">Damaged</option>
                  <option value="EXPIRED">Expired</option>
                  <option value="NEAR_EXPIRY">Near Expiry</option>
                  <option value="MATCHED">Matched</option>
                </select>
              </div>
              <textarea
                required
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Audit observation / reason..."
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
              />
              <button type="submit" className="w-full py-2 rounded-lg bg-[#315FEA] text-white font-bold cursor-pointer">
                Submit Stock Audit
              </button>
            </form>

            <div className="lg:col-span-2 bg-white rounded-xl border border-[#E5EAF1] overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 uppercase">
                  <tr>
                    <th className="px-3 py-2">Audit # / Product</th>
                    <th className="px-3 py-2 text-right">System</th>
                    <th className="px-3 py-2 text-right">Physical</th>
                    <th className="px-3 py-2 text-right">Diff</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2 text-right">Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {audits.map((a) => (
                    <tr key={a.id}>
                      <td className="px-3 py-2">
                        <div className="font-mono text-[10px] text-slate-500">{a.auditNumber}</div>
                        <div className="font-bold text-[#18243A]">{a.productName}</div>
                        <div className="text-[11px] text-slate-500">{a.category} · {a.reason}</div>
                      </td>
                      <td className="px-3 py-2 text-right font-mono">{a.systemStock}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold">{a.physicalStock}</td>
                      <td className={`px-3 py-2 text-right font-mono font-bold ${a.difference < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                        {a.difference > 0 ? `+${a.difference}` : a.difference}
                      </td>
                      <td className="px-3 py-2">
                        <span className="px-2 py-0.5 rounded bg-slate-100 font-bold text-[10px]">{a.status}</span>
                      </td>
                      <td className="px-3 py-2 text-right">
                        {isAdmin && a.status === 'PENDING_APPROVAL' && (
                          <div className="inline-flex gap-1">
                            <button
                              type="button"
                              onClick={() => reviewAudit(a.id, 'APPROVE')}
                              className="px-2 py-1 rounded bg-emerald-600 text-white font-bold cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => reviewAudit(a.id, 'REJECT')}
                              className="px-2 py-1 rounded bg-rose-600 text-white font-bold cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'RATES' && (
        <div className="bg-white rounded-xl border border-[#E5EAF1] overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 uppercase">
              <tr>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Product</th>
                <th className="px-3 py-2">Field</th>
                <th className="px-3 py-2 text-right">Old Rate</th>
                <th className="px-3 py-2 text-right">New Rate</th>
                <th className="px-3 py-2">Changed By</th>
                <th className="px-3 py-2">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rateHistory.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    No rate change audit entries recorded yet. Past orders and bills remain untouched on rate updates.
                  </td>
                </tr>
              )}
              {rateHistory.map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-2 font-mono text-[11px]">{formatDateTime(r.createdAt)}</td>
                  <td className="px-3 py-2 font-bold text-[#18243A]">{r.productName}</td>
                  <td className="px-3 py-2">{r.fieldChanged}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatInr(r.previousValue)}</td>
                  <td className="px-3 py-2 text-right font-mono font-bold text-[#315FEA]">{formatInr(r.newValue)}</td>
                  <td className="px-3 py-2">{r.changedByName} ({r.changedByRole})</td>
                  <td className="px-3 py-2 text-slate-600">{r.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 3. DELIVERY ROUTE PLANNER
// ============================================================================
export const BillerDeliveryRoutePlannerPanel: React.FC<{ onNotify?: (m: string, t?: 'ok' | 'err') => void }> = ({
  onNotify,
}) => {
  const { users, orders, refreshBootstrap } = useApp();
  const [routes, setRoutes] = useState<DeliveryRoutePlanRecord[]>([]);
  const [deliveryDate, setDeliveryDate] = useState(getTodayIstIsoDate());
  const [village, setVillage] = useState('');
  const [deliveryBoyId, setDeliveryBoyId] = useState('');
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [priority, setPriority] = useState<'NORMAL' | 'URGENT' | 'SCHEDULED'>('NORMAL');

  const deliveryBoys = users.filter((u) => u.role === 'DELIVERY_BOY');
  const dispatchable = orders.filter(
    (o) =>
      ['PACKED', 'PENDING_BILLING', 'BILLED_DISPATCHED', 'DELIVERY_SCHEDULED'].includes(o.status) &&
      (!village || o.village === village)
  );
  const villages = Array.from(new Set(orders.map((o) => o.village))).filter(Boolean).sort();

  const loadRoutes = useCallback(async () => {
    try {
      const res = await erpApiFetch<{ routes: DeliveryRoutePlanRecord[] }>('/api/biller/delivery-routes');
      setRoutes(res.routes || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadRoutes();
  }, [loadRoutes]);

  const handleCreateRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deliveryBoyId || selectedOrderIds.length === 0) return;
    try {
      await erpApiFetch('/api/biller/delivery-routes', {
        method: 'POST',
        body: JSON.stringify({
          deliveryDate,
          village: village || 'Multi-Village',
          deliveryBoyId,
          orderIds: selectedOrderIds,
          priority,
        }),
      });
      onNotify?.(`Delivery route plan created for ${selectedOrderIds.length} orders.`, 'ok');
      setSelectedOrderIds([]);
      await loadRoutes();
      await refreshBootstrap();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Unable to create route plan', 'err');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-xs">
      <form onSubmit={handleCreateRoute} className="bg-white rounded-xl border border-[#E5EAF1] p-3.5 space-y-2.5">
        <h4 className="font-bold text-[#18243A] flex items-center gap-1.5">
          <Truck className="w-4 h-4 text-[#315FEA]" /> Plan Village Delivery Route
        </h4>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="date"
            value={deliveryDate}
            onChange={(e) => setDeliveryDate(e.target.value)}
            className="px-2 py-1.5 rounded-lg border border-slate-300"
          />
          <select
            value={village}
            onChange={(e) => setVillage(e.target.value)}
            className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white"
          >
            <option value="">All Villages</option>
            {villages.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select
            required
            value={deliveryBoyId}
            onChange={(e) => setDeliveryBoyId(e.target.value)}
            className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white"
          >
            <option value="">-- Delivery Boy --</option>
            {deliveryBoys.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as typeof priority)}
            className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white"
          >
            <option value="NORMAL">Normal Priority</option>
            <option value="URGENT">Urgent Priority</option>
            <option value="SCHEDULED">Scheduled</option>
          </select>
        </div>
        <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
          {dispatchable.length === 0 && (
            <div className="p-3 text-slate-500 text-center">No packed/dispatchable orders for this village.</div>
          )}
          {dispatchable.map((o) => (
            <label key={o.id} className="p-2 flex items-center justify-between gap-2 cursor-pointer hover:bg-slate-50">
              <div className="flex items-center gap-2 min-w-0">
                <input
                  type="checkbox"
                  checked={selectedOrderIds.includes(o.id)}
                  onChange={(e) =>
                    setSelectedOrderIds((prev) =>
                      e.target.checked ? [...prev, o.id] : prev.filter((id) => id !== o.id)
                    )
                  }
                />
                <div className="truncate">
                  <div className="font-bold text-slate-900 truncate">{o.orderNumber} · {o.retailerName}</div>
                  <div className="text-[10px] text-slate-500">{o.village} · {formatInr(o.totalAmount)}</div>
                </div>
              </div>
            </label>
          ))}
        </div>
        <button
          type="submit"
          disabled={!deliveryBoyId || selectedOrderIds.length === 0}
          className="w-full py-2 rounded-lg bg-[#315FEA] text-white font-bold disabled:opacity-50 cursor-pointer"
        >
          Create Route Plan ({selectedOrderIds.length} Stops)
        </button>
      </form>

      <div className="lg:col-span-2 bg-white rounded-xl border border-[#E5EAF1] overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 uppercase">
            <tr>
              <th className="px-3 py-2">Route # / Date</th>
              <th className="px-3 py-2">Delivery Boy & Village</th>
              <th className="px-3 py-2 text-right">Stops / Pkgs</th>
              <th className="px-3 py-2 text-right">Total Value</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {routes.map((rt) => (
              <tr key={rt.id}>
                <td className="px-3 py-2">
                  <div className="font-mono font-bold text-[#315FEA]">{rt.routeCode}</div>
                  <div className="text-[11px] text-slate-500">{rt.deliveryDate}</div>
                </td>
                <td className="px-3 py-2">
                  <div className="font-bold text-[#18243A]">{rt.deliveryBoyName}</div>
                  <div className="text-[11px] text-slate-500">{rt.village} · {rt.priority}</div>
                </td>
                <td className="px-3 py-2 text-right font-mono">{rt.totalOrders} / {rt.totalPackages}</td>
                <td className="px-3 py-2 text-right font-mono font-bold">{formatInr(rt.totalInvoiceAmount)}</td>
                <td className="px-3 py-2">
                  <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-bold text-[10px]">{rt.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ============================================================================
// 4. RETURN / DAMAGE REVIEW & 8-STATUS COMPLAINT WORKFLOW
// ============================================================================
export const BillerReturnsAndComplaintsPanel: React.FC<{ onNotify?: (m: string, t?: 'ok' | 'err') => void }> = ({
  onNotify,
}) => {
  const { returns, complaints, retailers, products, refreshBootstrap } = useApp();
  const [retailerId, setRetailerId] = useState('');
  const [productId, setProductId] = useState('');
  const [qty, setQty] = useState('1');
  const [issueType, setIssueType] = useState<ReturnIssueType>('DAMAGED_PRODUCT');
  const [reason, setReason] = useState('');

  const handleCreateReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!retailerId || !productId || !reason.trim()) return;
    try {
      await erpApiFetch('/api/biller/returns/create', {
        method: 'POST',
        body: JSON.stringify({ retailerId, productId, quantity: Number(qty || 1), issueType, reason: reason.trim() }),
      });
      onNotify?.('Return/Damage record created.', 'ok');
      setReason('');
      await refreshBootstrap();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Unable to create return entry', 'err');
    }
  };

  const reviewReturn = async (id: string, action: string) => {
    try {
      await erpApiFetch(`/api/biller/returns/${encodeURIComponent(id)}/review`, {
        method: 'POST',
        body: JSON.stringify({ action, remarks: `Processed via Biller Return Desk (${action})`, adjustStock: action === 'APPROVE_FULL' }),
      });
      onNotify?.(`Return updated: ${action}`, 'ok');
      await refreshBootstrap();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Return action failed', 'err');
    }
  };

  const updateComplaint = async (id: string, status: ComplaintStatus) => {
    try {
      await erpApiFetch(`/api/biller/complaints/${encodeURIComponent(id)}/workflow`, {
        method: 'POST',
        body: JSON.stringify({ status, remarks: `Updated status to ${status}` }),
      });
      onNotify?.(`Complaint moved to ${status}.`, 'ok');
      await refreshBootstrap();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Complaint update failed', 'err');
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <form onSubmit={handleCreateReturn} className="bg-white rounded-xl border border-[#E5EAF1] p-3.5 space-y-2.5">
          <h4 className="font-bold text-[#18243A] flex items-center gap-1.5">
            <RotateCcw className="w-4 h-4 text-rose-600" /> Log Return / Damage / Shortage
          </h4>
          <select
            required
            value={retailerId}
            onChange={(e) => setRetailerId(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
          >
            <option value="">-- Select Shopkeeper --</option>
            {retailers.map((r) => (
              <option key={r.id} value={r.id}>
                {r.shopName} ({r.village})
              </option>
            ))}
          </select>
          <select
            required
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
          >
            <option value="">-- Select Product --</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              min={1}
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono"
            />
            <select
              value={issueType}
              onChange={(e) => setIssueType(e.target.value as ReturnIssueType)}
              className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white"
            >
              <option value="DAMAGED_PRODUCT">Damaged Product</option>
              <option value="EXPIRED_PRODUCT">Expired Product</option>
              <option value="NEAR_EXPIRY">Near Expiry</option>
              <option value="SHORT_QUANTITY">Short Quantity</option>
              <option value="WRONG_ITEM">Wrong Item</option>
              <option value="MISSING_ITEM">Missing Item</option>
              <option value="PACKAGING_DAMAGE">Packaging Damage</option>
              <option value="QUALITY_ISSUE">Quality Issue</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
          <textarea
            required
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Describe damage/shortage details..."
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
          />
          <button type="submit" className="w-full py-2 rounded-lg bg-[#315FEA] text-white font-bold cursor-pointer">
            <Plus className="w-3.5 h-3.5 inline mr-1" /> Create Return Entry
          </button>
        </form>

        <div className="lg:col-span-2 bg-white rounded-xl border border-[#E5EAF1] overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 uppercase">
              <tr>
                <th className="px-3 py-2">Shop & Item</th>
                <th className="px-3 py-2">Issue</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Biller Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {returns.slice(0, 15).map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-2">
                    <div className="font-bold text-[#18243A]">{r.retailerName}</div>
                    <div className="text-[11px] text-slate-600">{r.productName} × {r.quantity}</div>
                  </td>
                  <td className="px-3 py-2">{r.issueType || r.reason}</td>
                  <td className="px-3 py-2">
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">{r.status}</span>
                  </td>
                  <td className="px-3 py-2 text-right">
                    {!['REJECTED', 'CREDIT_NOTE_COMPLETED', 'REPLACEMENT_ISSUED'].includes(r.status) && (
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() => reviewReturn(r.id, 'APPROVE_FULL')}
                          className="px-2 py-1 rounded bg-emerald-600 text-white font-bold cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => reviewReturn(r.id, 'REPLACEMENT')}
                          className="px-2 py-1 rounded bg-blue-600 text-white font-bold cursor-pointer"
                        >
                          Replace
                        </button>
                        <button
                          type="button"
                          onClick={() => reviewReturn(r.id, 'REJECT')}
                          className="px-2 py-1 rounded bg-rose-600 text-white font-bold cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 8-Status Complaint Workflow Quick Table */}
      <div className="bg-white rounded-xl border border-[#E5EAF1] overflow-x-auto">
        <div className="px-3.5 py-2.5 border-b border-slate-200 font-bold text-[#18243A] flex items-center gap-1.5">
          <MessageSquareWarning className="w-4 h-4 text-amber-600" /> 8-Status Complaint & Escalation Desk ({complaints.length})
        </div>
        <table className="w-full text-left border-collapse">
          <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 uppercase">
            <tr>
              <th className="px-3 py-2">Ticket # / Shop</th>
              <th className="px-3 py-2">Subject</th>
              <th className="px-3 py-2">Current Status</th>
              <th className="px-3 py-2 text-right">Move Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {complaints.slice(0, 12).map((c) => (
              <tr key={c.id}>
                <td className="px-3 py-2">
                  <div className="font-mono text-[10px] text-slate-500">{c.complaintNumber}</div>
                  <div className="font-bold text-[#18243A]">{c.retailerName}</div>
                </td>
                <td className="px-3 py-2">{c.category} — {c.description}</td>
                <td className="px-3 py-2">
                  <span className="px-2 py-0.5 rounded bg-slate-100 font-bold text-[10px]">{c.status}</span>
                </td>
                <td className="px-3 py-2 text-right">
                  <select
                    value={c.status}
                    onChange={(e) => updateComplaint(c.id, e.target.value as ComplaintStatus)}
                    className="px-2 py-1 rounded border border-slate-300 bg-white text-[11px]"
                  >
                    <option value="OPEN">OPEN</option>
                    <option value="UNDER_REVIEW">UNDER REVIEW</option>
                    <option value="IN_PROGRESS">IN PROGRESS</option>
                    <option value="WAITING_FOR_INFO">WAITING FOR INFO</option>
                    <option value="ESCALATED">ESCALATED</option>
                    <option value="RESOLVED">RESOLVED</option>
                    <option value="CLOSED">CLOSED</option>
                    <option value="REJECTED">REJECTED</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ============================================================================
// 5. EMPLOYEE PERFORMANCE, DOCUMENT EXPIRY & BACKUP RECOVERY MONITOR
// ============================================================================
export const BillerPerformanceDocExpiryBackupPanel: React.FC<{ onNotify?: (m: string, t?: 'ok' | 'err') => void }> = ({
  onNotify,
}) => {
  const { currentUser, retailers, users } = useApp();
  const isAdmin = currentUser.role === 'ADMIN';

  const [tab, setTab] = useState<'PERF' | 'DOCS' | 'BACKUP'>('PERF');
  const [perf, setPerf] = useState<{
    salesmanPerf: Array<Record<string, unknown>>;
    packerPerf: Array<Record<string, unknown>>;
    deliveryPerf: Array<Record<string, unknown>>;
  } | null>(null);
  const [docs, setDocs] = useState<DocumentExpiryRecord[]>([]);
  const [backupData, setBackupData] = useState<{
    schedule: BackupScheduleSettings;
    mediaBackupStrategy: Record<string, unknown>;
    backups: Array<{ id: string; filename: string; createdAt: string; sizeBytes?: number }>;
  } | null>(null);
  const [testingBackup, setTestingBackup] = useState(false);

  // Add Document Expiry Form
  const [docEntityType, setDocEntityType] = useState<'SHOPKEEPER' | 'EMPLOYEE'>('SHOPKEEPER');
  const [docEntityId, setDocEntityId] = useState('');
  const [docType, setDocType] = useState('GST_CERTIFICATE');
  const [docNumber, setDocNumber] = useState('');
  const [docExpiryDate, setDocExpiryDate] = useState('');
  const [savingDoc, setSavingDoc] = useState(false);

  const loadAll = useCallback(async () => {
    const [pRes, dRes, bRes] = await Promise.allSettled([
      erpApiFetch<{
        salesmanPerf?: Array<Record<string, unknown>>;
        packerPerf?: Array<Record<string, unknown>>;
        deliveryPerf?: Array<Record<string, unknown>>;
        salesmen?: Array<Record<string, unknown>>;
        packers?: Array<Record<string, unknown>>;
        deliveryBoys?: Array<Record<string, unknown>>;
      }>('/api/biller/employee-performance'),
      erpApiFetch<{ records: DocumentExpiryRecord[] }>('/api/biller/document-expiry-alerts'),
      erpApiFetch<typeof backupData>('/api/backups/status'),
    ]);
    if (pRes.status === 'fulfilled') {
      setPerf({
        salesmanPerf: pRes.value.salesmanPerf || pRes.value.salesmen || [],
        packerPerf: pRes.value.packerPerf || pRes.value.packers || [],
        deliveryPerf: pRes.value.deliveryPerf || pRes.value.deliveryBoys || [],
      });
    }
    if (dRes.status === 'fulfilled') {
      setDocs(dRes.value.records || []);
    }
    if (bRes.status === 'fulfilled') {
      setBackupData(bRes.value);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleAddDocExpiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docEntityId || !docExpiryDate) return;
    setSavingDoc(true);
    try {
      await erpApiFetch('/api/biller/document-expiry', {
        method: 'POST',
        body: JSON.stringify({
          entityType: docEntityType,
          entityId: docEntityId,
          documentType: docType,
          documentNumber: docNumber.trim() || undefined,
          expiryDate: docExpiryDate,
        }),
      });
      onNotify?.('Document expiry record tracked.', 'ok');
      setDocNumber('');
      setDocExpiryDate('');
      void loadAll();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Failed to save document expiry', 'err');
    } finally {
      setSavingDoc(false);
    }
  };

  const handleRequestReKyc = async (id: string, name: string) => {
    try {
      await erpApiFetch(`/api/biller/document-expiry/${encodeURIComponent(id)}/request-rekyc`, {
        method: 'POST',
        body: JSON.stringify({ note: 'Renewed KYC document requested by Biller desk.' }),
      });
      onNotify?.(`Re-KYC requested for ${name}.`, 'ok');
      void loadAll();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Failed to request Re-KYC', 'err');
    }
  };

  const runRecoveryTest = async () => {
    setTestingBackup(true);
    try {
      const res = await erpApiFetch<{ ok: boolean; testedBackup: string; tableCount: number }>('/api/backups/test-recovery', {
        method: 'POST',
      });
      onNotify?.(`Backup integrity check ${res.ok ? 'PASSED' : 'FAILED'}: ${res.testedBackup} (${res.tableCount} tables).`, res.ok ? 'ok' : 'err');
      void loadAll();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Recovery test failed', 'err');
    } finally {
      setTestingBackup(false);
    }
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-2.5 rounded-xl border border-[#E5EAF1]">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab('PERF')}
            className={`px-3 py-1.5 rounded-lg font-bold inline-flex items-center gap-1 cursor-pointer ${
              tab === 'PERF' ? 'bg-[#315FEA] text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" /> Employee Performance
          </button>
          <button
            type="button"
            onClick={() => setTab('DOCS')}
            className={`px-3 py-1.5 rounded-lg font-bold inline-flex items-center gap-1 cursor-pointer ${
              tab === 'DOCS' ? 'bg-[#315FEA] text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            <FileWarning className="w-3.5 h-3.5" /> Document Expiry &amp; Re-KYC ({docs.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('BACKUP')}
            className={`px-3 py-1.5 rounded-lg font-bold inline-flex items-center gap-1 cursor-pointer ${
              tab === 'BACKUP' ? 'bg-[#315FEA] text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            <Database className="w-3.5 h-3.5" /> Backup &amp; Recovery Health
          </button>
        </div>
        <button type="button" onClick={loadAll} className="px-2.5 py-1.5 rounded-lg border border-slate-200 font-semibold cursor-pointer">
          <RefreshCw className="w-3.5 h-3.5 inline mr-1" /> Refresh
        </button>
      </div>

      {tab === 'PERF' && perf && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 tabular-nums">
          <div className="bg-white rounded-xl border border-[#E5EAF1] p-3">
            <h5 className="font-bold text-[#18243A] mb-2 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#315FEA]" /> Salesmen ({perf.salesmanPerf.length})
            </h5>
            <div className="space-y-2">
              {perf.salesmanPerf.map((s) => (
                <div key={String(s.employeeId)} className="p-2.5 rounded-lg bg-[#F5F7FB] border border-[#E5EAF1]">
                  <div className="font-bold text-[#18243A]">{String(s.name)}</div>
                  <div className="text-[11px] text-[#718096] mt-0.5">
                    Orders: <strong className="text-[#18243A]">{Number(s.totalOrders ?? s.ordersCreated ?? 0)}</strong> · Sales:{' '}
                    <strong className="text-[#18243A]">{formatInr(Number(s.totalOrderValue ?? s.orderValue ?? 0))}</strong> · Coll:{' '}
                    <strong className="text-[#0F9D91]">{formatInr(Number(s.totalCollection ?? s.collectionAmount ?? 0))}</strong>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-[#E5EAF1] p-3">
            <h5 className="font-bold text-[#18243A] mb-2">Packers ({perf.packerPerf.length})</h5>
            <div className="space-y-2">
              {perf.packerPerf.map((p) => (
                <div key={String(p.employeeId)} className="p-2.5 rounded-lg bg-[#F5F7FB] border border-[#E5EAF1]">
                  <div className="font-bold text-[#18243A]">{String(p.name)}</div>
                  <div className="text-[11px] text-[#718096] mt-0.5">
                    Packed: <strong className="text-[#18243A]">{Number(p.packedOrders ?? p.ordersPacked ?? 0)}</strong> · Avg:{' '}
                    <strong className="text-[#18243A]">{Number(p.avgPackingMinutes || 0)}m</strong> · Accuracy:{' '}
                    <strong className="text-[#0F9D91]">{Number(p.accuracyRate ?? p.accuracyPercent ?? 100)}%</strong>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-[#E5EAF1] p-3">
            <h5 className="font-bold text-[#18243A] mb-2">Delivery Boys ({perf.deliveryPerf.length})</h5>
            <div className="space-y-2">
              {perf.deliveryPerf.map((d) => (
                <div key={String(d.employeeId)} className="p-2.5 rounded-lg bg-[#F5F7FB] border border-[#E5EAF1]">
                  <div className="font-bold text-[#18243A]">{String(d.name)}</div>
                  <div className="text-[11px] text-[#718096] mt-0.5">
                    Delivered: <strong className="text-[#0F9D91]">{Number(d.deliveredOrders ?? d.delivered ?? 0)}</strong> /{' '}
                    {Number(d.assignedOrders ?? d.assigned ?? 0)} · Failed: <strong className="text-rose-700">{Number(d.failedOrders ?? d.failed ?? 0)}</strong> · Rate:{' '}
                    <strong className="text-[#18243A]">{Number(d.successRate ?? d.successRatePercent ?? 0)}%</strong>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'DOCS' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <form onSubmit={handleAddDocExpiry} className="bg-white rounded-xl border border-[#E5EAF1] p-3.5 space-y-2.5">
            <h5 className="font-bold text-[#18243A] flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-[#315FEA]" /> Track KYC / License Expiry
            </h5>
            <select
              value={docEntityType}
              onChange={(e) => {
                setDocEntityType(e.target.value as 'SHOPKEEPER' | 'EMPLOYEE');
                setDocEntityId('');
              }}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
            >
              <option value="SHOPKEEPER">Shopkeeper Document</option>
              <option value="EMPLOYEE">Employee Document</option>
            </select>
            <select
              required
              value={docEntityId}
              onChange={(e) => setDocEntityId(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
            >
              <option value="">-- Select {docEntityType === 'SHOPKEEPER' ? 'Shopkeeper' : 'Employee'} --</option>
              {docEntityType === 'SHOPKEEPER'
                ? retailers.map((r) => <option key={r.id} value={r.id}>{r.shopName} ({r.village})</option>)
                : users.filter((u) => u.role !== 'RETAILER').map((u) => <option key={u.id} value={u.id}>{u.name} ({u.role})</option>)}
            </select>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
            >
              <option value="GST_CERTIFICATE">GST Certificate</option>
              <option value="FSSAI_LICENSE">FSSAI Food License</option>
              <option value="SHOP_ACT_LICENSE">Shop Act / Trade License</option>
              <option value="AADHAAR_PAN_KYC">Aadhaar / PAN KYC</option>
              <option value="DRIVING_LICENSE">Driving License (Staff)</option>
            </select>
            <input
              type="text"
              value={docNumber}
              onChange={(e) => setDocNumber(e.target.value)}
              placeholder="Document / License Number"
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono"
            />
            <input
              type="date"
              required
              value={docExpiryDate}
              onChange={(e) => setDocExpiryDate(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono"
            />
            <button
              type="submit"
              disabled={savingDoc}
              className="w-full py-2 rounded-lg bg-[#315FEA] text-white font-bold cursor-pointer disabled:opacity-50"
            >
              {savingDoc ? 'Saving...' : 'Save Expiry Tracker'}
            </button>
          </form>

          <div className="lg:col-span-2 bg-white rounded-xl border border-[#E5EAF1] overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#F5F7FB] border-b border-[#E5EAF1] text-[11px] text-[#718096] uppercase">
                <tr>
                  <th className="px-3 py-2">Owner</th>
                  <th className="px-3 py-2">Document</th>
                  <th className="px-3 py-2">Expiry Date</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {docs.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-[#718096]">
                      No expiring KYC/License documents tracked yet. Add one on the left.
                    </td>
                  </tr>
                )}
                {docs.map((d) => (
                  <tr key={d.id}>
                    <td className="px-3 py-2 font-bold text-[#18243A]">{d.entityName} ({d.entityType})</td>
                    <td className="px-3 py-2">{d.documentType} · {d.documentNumber || '-'}</td>
                    <td className="px-3 py-2 font-mono">{d.expiryDate}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                          d.status === 'EXPIRED'
                            ? 'bg-rose-100 text-rose-800'
                            : d.status === 'REKYC_REQUESTED'
                            ? 'bg-purple-100 text-purple-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {d.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => handleRequestReKyc(d.id, d.entityName)}
                        className="px-2.5 py-1 rounded bg-[#0F9D91] text-white font-semibold hover:bg-teal-700 cursor-pointer"
                      >
                        Request Re-KYC
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'BACKUP' && backupData && (
        <div className="bg-white rounded-xl border border-[#E5EAF1] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-bold text-[#18243A]">SQLite Backup &amp; Recovery Readiness</h4>
              <p className="text-[11px] text-[#718096]">
                Schedule: <strong>{backupData.schedule.frequency}</strong> @ {backupData.schedule.scheduledTime} · Retention: {backupData.schedule.retentionCount} copies · Last Recovery Test:{' '}
                <strong>{backupData.schedule.lastRecoveryTestStatus || 'NOT_TESTED'}</strong>
              </p>
            </div>
            {isAdmin && (
              <button
                type="button"
                disabled={testingBackup}
                onClick={runRecoveryTest}
                className="px-3 py-1.5 rounded-lg bg-[#0F9D91] text-white font-bold hover:bg-teal-700 disabled:opacity-50 cursor-pointer"
              >
                {testingBackup ? 'Verifying...' : 'Run Integrity Recovery Test'}
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2 text-[11px]">
            <span className="px-2.5 py-1 rounded bg-[#F5F7FB] border border-[#E5EAF1] font-semibold">
              Snapshots: <strong>{backupData.backups.length}</strong>
            </span>
            <span className="px-2.5 py-1 rounded bg-[#F5F7FB] border border-[#E5EAF1] font-semibold">
              Media Files Indexed: <strong>{Number(backupData.mediaBackupStrategy?.mediaFileCount || 0)}</strong>
            </span>
            <span className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-800 font-semibold inline-flex items-center gap-1">
              {backupData.schedule.lastRecoveryTestStatus === 'PASSED' ? (
                <><CheckCircle2 className="w-3.5 h-3.5" /> Last Integrity Test Passed</>
              ) : (
                <><XCircle className="w-3.5 h-3.5 text-amber-600" /> Recovery Test Pending</>
              )}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

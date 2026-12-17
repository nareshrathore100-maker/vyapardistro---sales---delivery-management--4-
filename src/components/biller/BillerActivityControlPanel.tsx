import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Search,
  RefreshCw,
  Download,
  FileSpreadsheet,
  Printer,
  Filter,
  X,
  Eye,
  Clock,
  ShieldCheck,
  User,
  Store,
  Package,
  IndianRupee,
} from 'lucide-react';
import jsPDF from 'jspdf';
import * as XLSX from 'xlsx';
import { useApp } from '../../context/AppContext';
import { erpApiFetch, formatDateTime, formatInr } from '../../utils/erpApi';

interface ActivityEventRow {
  id: string;
  timestamp: string;
  actorId?: string;
  actorName: string;
  actorRole: string;
  activityType: string;
  category: string;
  actionPerformed: string;
  previousStatus?: string;
  newStatus?: string;
  outcome: 'COMPLETED' | 'PENDING' | 'FAILED';
  orderId?: string;
  orderNumber?: string;
  billNumber?: string;
  receiptNumber?: string;
  retailerId?: string;
  shopName?: string;
  village?: string;
  reasonOrRemarks?: string;
  responsibleEmployee?: string;
  proofUrl?: string;
  deviceInfo?: string;
  amount?: number;
}

interface ActivityResponse {
  immutable?: boolean;
  totalCount: number;
  summary: {
    completed: number;
    pending: number;
    failed: number;
  };
  activities: ActivityEventRow[];
  activityTypes?: string[];
}

interface Props {
  onOpenOrderTimeline?: (orderId: string) => void;
}

const VIEW_TABS: Array<{ id: 'ALL' | 'EMPLOYEE' | 'SHOPKEEPER' | 'ORDER' | 'PAYMENT'; label: string }> = [
  { id: 'ALL', label: 'All Activities' },
  { id: 'EMPLOYEE', label: 'Employee-wise' },
  { id: 'SHOPKEEPER', label: 'Shopkeeper-wise' },
  { id: 'ORDER', label: 'Order-wise' },
  { id: 'PAYMENT', label: 'Payment-wise' },
];

export const BillerActivityControlPanel: React.FC<Props> = ({ onOpenOrderTimeline }) => {
  const { users, retailers, companySettings } = useApp();

  const [view, setView] = useState<'ALL' | 'EMPLOYEE' | 'SHOPKEEPER' | 'ORDER' | 'PAYMENT'>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [role, setRole] = useState('ALL');
  const [employeeId, setEmployeeId] = useState('');
  const [retailerId, setRetailerId] = useState('');
  const [village, setVillage] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [billNumber, setBillNumber] = useState('');
  const [receiptNumber, setReceiptNumber] = useState('');
  const [activityType, setActivityType] = useState('');
  const [outcome, setOutcome] = useState('ALL');
  const [q, setQ] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState<ActivityResponse | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<ActivityEventRow | null>(null);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  const employees = users.filter((u) => u.role !== 'RETAILER');
  const villages = Array.from(new Set(retailers.map((r) => r.village))).filter(Boolean).sort();

  const fetchActivities = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      qs.set('view', view);
      if (dateFrom) qs.set('dateFrom', dateFrom);
      if (dateTo) qs.set('dateTo', dateTo);
      if (role && role !== 'ALL') qs.set('role', role);
      if (employeeId) qs.set('employeeId', employeeId);
      if (retailerId) qs.set('retailerId', retailerId);
      if (village) qs.set('village', village);
      if (orderNumber.trim()) qs.set('orderNumber', orderNumber.trim());
      if (billNumber.trim()) qs.set('billNumber', billNumber.trim());
      if (receiptNumber.trim()) qs.set('receiptNumber', receiptNumber.trim());
      if (activityType.trim()) qs.set('activityType', activityType.trim());
      if (outcome && outcome !== 'ALL') qs.set('outcome', outcome);
      if (q.trim()) qs.set('q', q.trim());
      qs.set('limit', '300');

      const res = await erpApiFetch<ActivityResponse>(`/api/biller/activity-centre?${qs.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Activity Control Centre.');
    } finally {
      setLoading(false);
    }
  }, [view, dateFrom, dateTo, role, employeeId, retailerId, village, orderNumber, billNumber, receiptNumber, activityType, outcome, q]);

  useEffect(() => {
    void fetchActivities();
  }, [fetchActivities]);

  const clearFilters = () => {
    setDateFrom('');
    setDateTo('');
    setRole('ALL');
    setEmployeeId('');
    setRetailerId('');
    setVillage('');
    setOrderNumber('');
    setBillNumber('');
    setReceiptNumber('');
    setActivityType('');
    setOutcome('ALL');
    setQ('');
  };

  const activities = Array.isArray(data?.activities) ? data.activities : [];

  const handleExportPdf = () => {
    if (!data) return;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    doc.setFontSize(13);
    doc.text(`${companySettings.companyName || 'Monika Industries'} — Activity Control Report (${view})`, 12, 13);
    doc.setFontSize(8.5);
    doc.text(
      `Generated: ${new Date().toLocaleString('en-IN')} | Events: ${activities.length} | Completed: ${data.summary?.completed ?? 0} | Pending: ${data.summary?.pending ?? 0} | Failed: ${data.summary?.failed ?? 0}`,
      12,
      19
    );
    let y = 26;
    doc.setFont('helvetica', 'bold');
    doc.text('Time', 12, y);
    doc.text('Actor (Role)', 46, y);
    doc.text('Type', 92, y);
    doc.text('Action & Remarks', 126, y);
    doc.text('Shop / Ref', 216, y);
    doc.text('Outcome', 262, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    activities.slice(0, 120).forEach((ev) => {
      if (y > 195) {
        doc.addPage();
        y = 16;
      }
      doc.text(formatDateTime(ev.timestamp).slice(0, 18), 12, y);
      doc.text(`${ev.actorName} (${ev.actorRole})`.slice(0, 24), 46, y);
      doc.text(ev.activityType.slice(0, 18), 92, y);
      doc.text(`${ev.actionPerformed} — ${ev.reasonOrRemarks || ''}`.slice(0, 48), 126, y);
      doc.text((ev.shopName || ev.orderNumber || ev.receiptNumber || '-').slice(0, 22), 216, y);
      doc.text(ev.outcome, 262, y);
      y += 5;
    });
    doc.save(`Monika_Activity_Control_${view}_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const handleExportExcel = () => {
    if (!data) return;
    const rows = activities.map((ev) => ({
      Timestamp: formatDateTime(ev.timestamp),
      Actor: ev.actorName,
      Role: ev.actorRole,
      Category: ev.category,
      ActivityType: ev.activityType,
      Action: ev.actionPerformed,
      Remarks: ev.reasonOrRemarks || '',
      ShopName: ev.shopName || '',
      Village: ev.village || '',
      OrderNumber: ev.orderNumber || '',
      BillNumber: ev.billNumber || '',
      ReceiptNumber: ev.receiptNumber || '',
      Amount: ev.amount ?? '',
      Status: ev.newStatus || '',
      Outcome: ev.outcome,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'ActivityControl');
    XLSX.writeFile(wb, `Monika_Activity_Control_${view}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleExportCsv = () => {
    if (!data) return;
    const header = ['Timestamp', 'Actor', 'Role', 'ActivityType', 'Action', 'Remarks', 'Shop', 'Order', 'Receipt', 'Outcome'];
    const csvRows = [
      header.join(','),
      ...activities.map((ev) =>
        [
          formatDateTime(ev.timestamp),
          ev.actorName,
          ev.actorRole,
          ev.activityType,
          ev.actionPerformed,
          ev.reasonOrRemarks || '',
          ev.shopName || '',
          ev.orderNumber || '',
          ev.receiptNumber || '',
          ev.outcome,
        ]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(',')
      ),
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Monika_Activity_${view}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Header & Exports */}
      <div className="bg-white rounded-xl border border-[#E5EAF1] p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#18243A] flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#315FEA]" />
            <span>Biller Command Centre — Complete Activity Control</span>
          </h3>
          <p className="text-[11px] text-[#718096] mt-0.5">
            Real-time chronological audit trail across Salesmen, Packers, Delivery Boys, Shopkeepers & Billing Desk. Sensitive credentials & OTP values are never logged.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={fetchActivities}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="px-2.5 py-1.5 rounded-lg bg-[#111C35] text-white hover:bg-slate-800 font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
          >
            CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
        </div>
      </div>

      {/* View Switcher + Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 bg-white p-1 rounded-lg border border-[#E5EAF1]">
          {VIEW_TABS.map((tb) => (
            <button
              key={tb.id}
              type="button"
              onClick={() => setView(tb.id)}
              className={`px-3 py-1.5 rounded-md font-semibold transition-colors cursor-pointer ${
                view === tb.id ? 'bg-[#315FEA] text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tb.label}
            </button>
          ))}
        </div>
        {data && (
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="px-2.5 py-1 rounded-md bg-white border border-slate-200 font-semibold text-slate-700">
              Total: <strong>{data.totalCount ?? activities.length}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 font-semibold text-emerald-700">
              Completed: <strong>{data.summary?.completed ?? 0}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 font-semibold text-amber-700">
              Pending: <strong>{data.summary?.pending ?? 0}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-md bg-rose-50 border border-rose-200 font-semibold text-rose-700">
              Failed/Alert: <strong>{data.summary?.failed ?? 0}</strong>
            </span>
          </div>
        )}
      </div>

      {/* Primary + Advanced Filter Bar */}
      <div className="bg-white rounded-xl border border-[#E5EAF1] p-3 space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
          <div className="relative lg:col-span-2">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search actor, shop, order #, receipt #, remark..."
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-200 focus:outline-none focus:border-[#315FEA]"
            />
          </div>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
          >
            <option value="ALL">All Roles</option>
            <option value="SALESMAN">Salesman</option>
            <option value="PACKER">Packer</option>
            <option value="DELIVERY_BOY">Delivery Boy</option>
            <option value="BILLER">Biller</option>
            <option value="RETAILER">Shopkeeper</option>
            <option value="ADMIN">Admin</option>
          </select>
          <select
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
          >
            <option value="ALL">All Outcomes</option>
            <option value="COMPLETED">Completed</option>
            <option value="PENDING">Pending</option>
            <option value="FAILED">Failed / Rejected</option>
          </select>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200"
            title="From Date"
          />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowAdvancedFilters((v) => !v)}
              className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 font-semibold text-slate-700 inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Filter className="w-3.5 h-3.5" /> {showAdvancedFilters ? 'Hide' : 'More'}
            </button>
            <button
              type="button"
              onClick={clearFilters}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-800 cursor-pointer"
              title="Reset Filters"
            >
              Reset
            </button>
          </div>
        </div>

        {showAdvancedFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 pt-2 border-t border-slate-100">
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200"
              title="To Date"
            />
            <select
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
            >
              <option value="">All Employees</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({e.role})
                </option>
              ))}
            </select>
            <select
              value={retailerId}
              onChange={(e) => setRetailerId(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
            >
              <option value="">All Shopkeepers</option>
              {retailers.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.shopName} ({r.village})
                </option>
              ))}
            </select>
            <select
              value={village}
              onChange={(e) => setVillage(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
            >
              <option value="">All Villages</option>
              {villages.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={orderNumber}
              onChange={(e) => setOrderNumber(e.target.value)}
              placeholder="Order # / Bill #"
              className="px-2.5 py-1.5 rounded-lg border border-slate-200"
            />
            <input
              type="text"
              value={receiptNumber}
              onChange={(e) => setReceiptNumber(e.target.value)}
              placeholder="Receipt # / Activity Type"
              className="px-2.5 py-1.5 rounded-lg border border-slate-200"
            />
          </div>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-medium">{error}</div>
      )}

      {/* Chronological Activity Table */}
      <div className="bg-white rounded-xl border border-[#E5EAF1] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 uppercase">
              <tr>
                <th className="px-3 py-2.5">Date & Time</th>
                <th className="px-3 py-2.5">Actor / Role</th>
                <th className="px-3 py-2.5">Activity & Summary</th>
                <th className="px-3 py-2.5">Shop / Reference</th>
                <th className="px-3 py-2.5 text-right">Amount</th>
                <th className="px-3 py-2.5">Outcome</th>
                <th className="px-3 py-2.5 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    Loading chronological activity timeline...
                  </td>
                </tr>
              )}
              {!loading && activities.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    No activity records match the selected filters.
                  </td>
                </tr>
              )}
              {!loading &&
                activities.map((ev) => (
                  <tr
                    key={ev.id}
                    onClick={() => setSelectedEvent(ev)}
                    className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                  >
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {formatDateTime(ev.timestamp)}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <div className="font-semibold text-[#18243A]">{ev.actorName}</div>
                      <div className="text-[10px] text-slate-500">{ev.actorRole}</div>
                    </td>
                    <td className="px-3 py-2 max-w-md">
                      <div className="font-semibold text-[#18243A] truncate">{ev.actionPerformed}</div>
                      <div className="text-[11px] text-slate-600 truncate">{ev.reasonOrRemarks || '-'}</div>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {ev.shopName && (
                        <div className="font-medium text-slate-800">{ev.shopName}</div>
                      )}
                      <div className="text-[10px] font-mono text-slate-500">
                        {[ev.orderNumber, ev.billNumber, ev.receiptNumber, ev.village].filter(Boolean).join(' · ') || '-'}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-slate-800 whitespace-nowrap">
                      {typeof ev.amount === 'number' && ev.amount > 0 ? formatInr(ev.amount) : '-'}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          ev.outcome === 'COMPLETED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : ev.outcome === 'FAILED'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {ev.outcome}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedEvent(ev);
                        }}
                        className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[#315FEA] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3 h-3" /> Detail
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Activity Detail Drawer Modal */}
      {selectedEvent && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50">
          <div className="w-full max-w-md bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col">
            <div className="px-4 py-3 bg-[#111C35] text-white flex items-center justify-between">
              <div className="font-bold text-sm flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0F9D91]" />
                <span>Activity Record Details</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="p-1 rounded hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-3 flex-1">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  {selectedEvent.category} · {selectedEvent.activityType}
                </span>
                <h4 className="text-sm font-bold text-[#18243A] mt-0.5">{selectedEvent.actionPerformed}</h4>
                <p className="text-slate-600 mt-1 leading-relaxed">{selectedEvent.reasonOrRemarks || 'No additional remarks.'}</p>
              </div>
              <div className="grid grid-cols-2 gap-2.5 bg-slate-50 p-3 rounded-lg border border-slate-200">
                <div>
                  <span className="text-[10px] text-slate-500 flex items-center gap-1">
                    <User className="w-3 h-3" /> Actor
                  </span>
                  <div className="font-bold text-slate-900">{selectedEvent.actorName}</div>
                  <div className="text-[11px] text-slate-500">{selectedEvent.actorRole}</div>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Timestamp
                  </span>
                  <div className="font-mono font-semibold text-slate-900">
                    {formatDateTime(selectedEvent.timestamp)}
                  </div>
                </div>
                {selectedEvent.shopName && (
                  <div>
                    <span className="text-[10px] text-slate-500 flex items-center gap-1">
                      <Store className="w-3 h-3" /> Shopkeeper
                    </span>
                    <div className="font-semibold text-slate-900">{selectedEvent.shopName}</div>
                    {selectedEvent.village && <div className="text-[11px] text-slate-500">{selectedEvent.village}</div>}
                  </div>
                )}
                {typeof selectedEvent.amount === 'number' && selectedEvent.amount > 0 && (
                  <div>
                    <span className="text-[10px] text-slate-500 flex items-center gap-1">
                      <IndianRupee className="w-3 h-3" /> Amount
                    </span>
                    <div className="font-mono font-bold text-emerald-700">{formatInr(selectedEvent.amount)}</div>
                  </div>
                )}
              </div>

              {(selectedEvent.previousStatus || selectedEvent.newStatus) && (
                <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200 space-y-1">
                  <div className="font-bold text-amber-900">Status / Value Audit</div>
                  <div className="text-slate-700">
                    Previous: <span className="font-mono">{selectedEvent.previousStatus || '-'}</span>
                  </div>
                  <div className="text-slate-900 font-semibold">
                    Updated: <span className="font-mono">{selectedEvent.newStatus || '-'}</span>
                  </div>
                </div>
              )}

              {(selectedEvent.orderNumber || selectedEvent.billNumber || selectedEvent.receiptNumber) && (
                <div className="p-3 rounded-lg bg-white border border-slate-200 space-y-1">
                  <div className="font-bold text-slate-800 flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-[#315FEA]" /> Linked References
                  </div>
                  {selectedEvent.orderNumber && <div>Order #: <strong>{selectedEvent.orderNumber}</strong></div>}
                  {selectedEvent.billNumber && <div>Bill #: <strong>{selectedEvent.billNumber}</strong></div>}
                  {selectedEvent.receiptNumber && <div>Receipt #: <strong>{selectedEvent.receiptNumber}</strong></div>}
                </div>
              )}

              {selectedEvent.orderId && onOpenOrderTimeline && (
                <button
                  type="button"
                  onClick={() => {
                    const oid = selectedEvent.orderId!;
                    setSelectedEvent(null);
                    onOpenOrderTimeline(oid);
                  }}
                  className="w-full py-2 rounded-lg bg-[#315FEA] text-white font-bold hover:bg-blue-700 cursor-pointer"
                >
                  Open 17-Stage Order Lifecycle Timeline
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

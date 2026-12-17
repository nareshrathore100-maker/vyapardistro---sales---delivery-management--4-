import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Download,
  Eye,
  Package,
  Printer,
  RefreshCw,
  Search,
  Truck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import { useApp } from '../../context/AppContext';
import { erpApiFetch } from '../../utils/erpApi';
import { AdminOrderTimelineModal } from './AdminOrderTimelinePanel';

type RoleTab = 'SALESMAN' | 'DELIVERY_BOY' | 'PACKER';
type DatePreset = 'TODAY' | 'YESTERDAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'PREV_MONTH' | 'YEAR' | 'ALL' | 'CUSTOM';

interface EmployeeHistoryResponse {
  role: RoleTab;
  range: { preset: string; from: string; to: string };
  summary: Record<string, number>;
  employees: Array<Record<string, unknown>>;
  records: Array<Record<string, unknown>>;
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export const AdminEmployeeHistoryCentrePanel: React.FC = () => {
  const { users, villages, beats } = useApp();
  const [roleTab, setRoleTab] = useState<RoleTab>('SALESMAN');
  const [preset, setPreset] = useState<DatePreset>('ALL');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [employeeId, setEmployeeId] = useState('ALL');
  const [villageFilter, setVillageFilter] = useState('ALL');
  const [beatFilter, setBeatFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  const [data, setData] = useState<EmployeeHistoryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedProfile, setSelectedProfile] = useState<Record<string, unknown> | null>(null);
  const [timelineOrderId, setTimelineOrderId] = useState<string | null>(null);

  const roleUsers = users.filter((u) => u.role === roleTab);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        role: roleTab,
        preset,
        page: String(page),
        limit: '20',
      });
      if (preset === 'CUSTOM') {
        if (customFrom) qs.set('from', customFrom);
        if (customTo) qs.set('to', customTo);
      }
      if (employeeId !== 'ALL') qs.set('employeeId', employeeId);
      if (villageFilter !== 'ALL') qs.set('village', villageFilter);
      if (beatFilter !== 'ALL') qs.set('beat', beatFilter);
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      if (searchQuery.trim()) qs.set('q', searchQuery.trim());

      const res = await erpApiFetch<EmployeeHistoryResponse>(
        `/api/admin/employee-history/reports?${qs.toString()}`
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load employee reports.');
    } finally {
      setLoading(false);
    }
  }, [roleTab, preset, customFrom, customTo, employeeId, villageFilter, beatFilter, statusFilter, searchQuery, page]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const handleExportCsv = () => {
    if (!data || data.employees.length === 0) return;
    const keys = Object.keys(data.employees[0]).filter((k) => !Array.isArray(data.employees[0][k]));
    const rows = [
      keys.join(','),
      ...data.employees.map((emp) =>
        keys.map((k) => `"${String(emp[k] ?? '').replace(/"/g, '""')}"`).join(',')
      ),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Monika-${roleTab}-History-Report-${preset}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportPdf = () => {
    if (!data) return;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    let y = 40;
    doc.setFontSize(14);
    doc.text(`Monika Industries — ${roleTab.replace(/_/g, ' ')} Historical Performance Report`, 40, y);
    y += 18;
    doc.setFontSize(9);
    doc.text(`Date Range: ${data.range.preset} (${data.range.from || 'Beginning'} to ${data.range.to || 'Present'})`, 40, y);
    y += 20;

    data.employees.forEach((e) => {
      if (y > 760) {
        doc.addPage();
        y = 40;
      }
      doc.setFontSize(10);
      doc.text(`${String(e.name)} (${String(e.employeeId)}) — Status: ${String(e.status)}`, 40, y);
      y += 13;
      doc.setFontSize(8.5);
      if (roleTab === 'SALESMAN') {
        doc.text(
          `Sales: Rs.${Number(e.salesAmount || 0).toLocaleString('en-IN')} | Orders: ${e.ordersCreated} | Visits: ${e.shopVisitsCount} | New Shops: ${e.newShopsAdded} | Collection: Rs.${Number(e.collectionReceived || 0).toLocaleString('en-IN')} | Target: ${e.targetPct}%`,
          48,
          y
        );
      } else if (roleTab === 'DELIVERY_BOY') {
        doc.text(
          `Assigned: ${e.totalAssigned} | Completed: ${e.completedDeliveries} | Partial: ${e.partialDeliveries} | Failed: ${e.failedDeliveries} | Pending: ${e.pendingDeliveries} | Cash: Rs.${e.cashCollection} | Online: Rs.${e.onlineCollection}`,
          48,
          y
        );
      } else {
        doc.text(
          `Claimed: ${e.ordersClaimed} | Completed: ${e.packingCompleted} | Pending: ${e.pendingPacking} | Overdue: ${e.overduePacking} | Qty: ${e.totalQuantityPacked} | Cartons/Pkts/Pcs: ${e.totalCartons}/${e.totalPackets}/${e.totalPieces}`,
          48,
          y
        );
      }
      y += 18;
    });
    doc.save(`Monika-${roleTab}-Report.pdf`);
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Header + Role Switcher */}
      <div className="mi-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-[var(--erp-text)] flex items-center gap-2">
              <Users className="w-5 h-5 text-[#13A89E]" />
              <span>Employee Performance Reports &amp; Complete History Centre</span>
            </h2>
            <p className="text-[11px] text-[var(--erp-muted)] mt-0.5">
              Search full historical records across Salesman, Delivery Boy, and Packer teams. Click any employee for their complete profile or any order for its 12-Step Timeline.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#13A89E]" />
              <span>Export Excel (CSV)</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="px-3 py-2 rounded-xl bg-[#142B3B] hover:bg-[#13A89E] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export PDF</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
          </div>
        </div>

        {/* Role Tabs */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'SALESMAN', label: 'Salesman Reports & History', icon: UserCheck },
              { id: 'DELIVERY_BOY', label: 'Delivery Boy Reports & History', icon: Truck },
              { id: 'PACKER', label: 'Packer Reports & History', icon: Package },
            ] as Array<{ id: RoleTab; label: string; icon: React.ComponentType<{ className?: string }> }>
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setRoleTab(t.id);
                  setEmployeeId('ALL');
                  setPage(1);
                }}
                className={`px-4 py-2 rounded-xl font-bold inline-flex items-center gap-2 cursor-pointer transition ${
                  roleTab === t.id
                    ? 'bg-[#0B1F3A] text-white dark:bg-[#13A89E]'
                    : 'bg-[var(--erp-surface-2)] text-[var(--erp-muted)] border border-[var(--erp-border)]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Historical Search & Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
          <div className="lg:col-span-2 relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--erp-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Employee Name/ID/Mobile, Order #, Bill #, Shop..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
            />
          </div>

          <select
            value={preset}
            onChange={(e) => {
              setPreset(e.target.value as DatePreset);
              setPage(1);
            }}
            className="px-2.5 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] font-semibold"
          >
            <option value="ALL">All Historical Records</option>
            <option value="TODAY">Today</option>
            <option value="YESTERDAY">Yesterday</option>
            <option value="THIS_WEEK">This Week</option>
            <option value="THIS_MONTH">This Month</option>
            <option value="PREV_MONTH">Previous Month</option>
            <option value="YEAR">This Year</option>
            <option value="CUSTOM">Custom Date Range</option>
          </select>

          <select
            value={employeeId}
            onChange={(e) => {
              setEmployeeId(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
          >
            <option value="ALL">All {roleTab.replace(/_/g, ' ')}s</option>
            {roleUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.employeeId || u.id})
              </option>
            ))}
          </select>

          <select
            value={villageFilter}
            onChange={(e) => {
              setVillageFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
          >
            <option value="ALL">All Villages</option>
            {villages.map((v) => (
              <option key={v.id} value={v.name}>
                {v.name}
              </option>
            ))}
          </select>

          <select
            value={beatFilter}
            onChange={(e) => {
              setBeatFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
          >
            <option value="ALL">All Beats</option>
            {beats.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>

        {preset === 'CUSTOM' && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
            />
            <span className="text-[var(--erp-muted)] font-bold">to</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
            />
            <button
              type="button"
              onClick={() => void loadReports()}
              className="px-3 py-1.5 rounded-xl bg-[#13A89E] text-white font-bold cursor-pointer"
            >
              Apply Range
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-200 font-semibold">
          {error}
        </div>
      )}

      {/* Summary KPI Cards */}
      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {Object.entries(data.summary).map(([k, val]) => {
            const isMoney = /sales|collection/i.test(k);
            return (
              <div key={k} className="mi-card p-3">
                <div className="text-[10px] font-bold uppercase text-[var(--erp-muted)]">
                  {k.replace(/([A-Z])/g, ' $1').trim()}
                </div>
                <div className="text-base font-black font-mono text-[var(--erp-text)] mt-1">
                  {isMoney ? `₹${Number(val || 0).toLocaleString('en-IN')}` : Number(val || 0).toLocaleString('en-IN')}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Employee-wise Performance Table (Clickable Profile) */}
      <div className="mi-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-black text-xs uppercase text-[var(--erp-muted)]">
            {roleTab.replace(/_/g, ' ')} Performance Summary ({data?.employees.length || 0})
          </h3>
          <button
            type="button"
            onClick={() => void loadReports()}
            className="px-2.5 py-1 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          {roleTab === 'SALESMAN' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-[10px] uppercase text-[var(--erp-muted)] border-b border-[var(--erp-border)]">
                  <th className="py-2 pr-3">Salesman</th>
                  <th className="py-2 pr-3">Sales (₹)</th>
                  <th className="py-2 pr-3">Orders / Canc. / Pend.</th>
                  <th className="py-2 pr-3">Visits / New Shops</th>
                  <th className="py-2 pr-3">Collection / Due</th>
                  <th className="py-2 pr-3">Target %</th>
                  <th className="py-2 pr-3">Incentives</th>
                  <th className="py-2 pr-3">Att. / Hours</th>
                  <th className="py-2">Profile</th>
                </tr>
              </thead>
              <tbody>
                {(data?.employees || []).map((e) => (
                  <tr key={String(e.userId)} className="border-b border-[var(--erp-border)]/60 hover:bg-[var(--erp-surface-2)]/60">
                    <td className="py-2.5 pr-3">
                      <div className="font-bold text-[var(--erp-text)]">{String(e.name)}</div>
                      <div className="text-[10px] text-[var(--erp-muted)] font-mono">
                        {String(e.employeeId)} · {String(e.phone)}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono font-black text-emerald-700 dark:text-emerald-300">
                      ₹{Number(e.salesAmount || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      {Number(e.ordersCreated)} / {Number(e.ordersCancelled)} / {Number(e.pendingOrdersCount)}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      {Number(e.shopVisitsCount)} / {Number(e.newShopsAdded)}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      ₹{Number(e.collectionReceived || 0).toLocaleString('en-IN')}
                      <div className="text-[10px] text-amber-700 dark:text-amber-300">
                        Due: ₹{Number(e.outstandingAssigned || 0).toLocaleString('en-IN')}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono font-bold">{Number(e.targetPct || 0)}%</td>
                    <td className="py-2.5 pr-3 font-mono">₹{Number(e.incentivesApproved || 0).toLocaleString('en-IN')}</td>
                    <td className="py-2.5 pr-3 font-mono">
                      {Number(e.presentDays)}d / {Number(e.recordedDutyHours || 0)}h
                    </td>
                    <td className="py-2.5">
                      <button
                        type="button"
                        onClick={() => setSelectedProfile(e)}
                        className="px-2.5 py-1 rounded-lg bg-[#142B3B] hover:bg-[#13A89E] text-white font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Full Profile</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {roleTab === 'DELIVERY_BOY' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-[10px] uppercase text-[var(--erp-muted)] border-b border-[var(--erp-border)]">
                  <th className="py-2 pr-3">Delivery Boy</th>
                  <th className="py-2 pr-3">Assigned</th>
                  <th className="py-2 pr-3">Completed / Partial / Failed</th>
                  <th className="py-2 pr-3">Returned / Reassigned</th>
                  <th className="py-2 pr-3">Pending</th>
                  <th className="py-2 pr-3">Avg Time</th>
                  <th className="py-2 pr-3">Cash / Online (₹)</th>
                  <th className="py-2 pr-3">Closings / Att.</th>
                  <th className="py-2">Profile</th>
                </tr>
              </thead>
              <tbody>
                {(data?.employees || []).map((e) => (
                  <tr key={String(e.userId)} className="border-b border-[var(--erp-border)]/60 hover:bg-[var(--erp-surface-2)]/60">
                    <td className="py-2.5 pr-3">
                      <div className="font-bold text-[var(--erp-text)]">{String(e.name)}</div>
                      <div className="text-[10px] text-[var(--erp-muted)] font-mono">
                        {String(e.employeeId)} · {String(e.phone)}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono font-bold">{Number(e.totalAssigned)}</td>
                    <td className="py-2.5 pr-3 font-mono">
                      <span className="text-emerald-700 dark:text-emerald-300 font-bold">{Number(e.completedDeliveries)}</span> /{' '}
                      <span className="text-amber-700">{Number(e.partialDeliveries)}</span> /{' '}
                      <span className="text-rose-700 font-bold">{Number(e.failedDeliveries)}</span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      {Number(e.returnedOrders)} / {Number(e.reassignedOrders)}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">{Number(e.pendingDeliveries)}</td>
                    <td className="py-2.5 pr-3 font-mono">
                      {e.avgDeliveryMinutes !== null && e.avgDeliveryMinutes !== undefined ? `${e.avgDeliveryMinutes}m` : '—'}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      ₹{Number(e.cashCollection || 0).toLocaleString('en-IN')} / ₹{Number(e.onlineCollection || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      {Number(e.closingsCount)} / {Number(e.presentDays)}d
                    </td>
                    <td className="py-2.5">
                      <button
                        type="button"
                        onClick={() => setSelectedProfile(e)}
                        className="px-2.5 py-1 rounded-lg bg-[#142B3B] hover:bg-[#13A89E] text-white font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Profile</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {roleTab === 'PACKER' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-[10px] uppercase text-[var(--erp-muted)] border-b border-[var(--erp-border)]">
                  <th className="py-2 pr-3">Packer</th>
                  <th className="py-2 pr-3">Claimed / Started / Done</th>
                  <th className="py-2 pr-3">Hold / Pend. / Overdue</th>
                  <th className="py-2 pr-3">Avg Duration</th>
                  <th className="py-2 pr-3">Total Qty</th>
                  <th className="py-2 pr-3">Cartons / Pkts / Pcs</th>
                  <th className="py-2 pr-3">Corr. / Repack / Reassign</th>
                  <th className="py-2 pr-3">Att.</th>
                  <th className="py-2">Profile</th>
                </tr>
              </thead>
              <tbody>
                {(data?.employees || []).map((e) => (
                  <tr key={String(e.userId)} className="border-b border-[var(--erp-border)]/60 hover:bg-[var(--erp-surface-2)]/60">
                    <td className="py-2.5 pr-3">
                      <div className="font-bold text-[var(--erp-text)]">{String(e.name)}</div>
                      <div className="text-[10px] text-[var(--erp-muted)] font-mono">
                        {String(e.employeeId)} · {String(e.phone)}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      {Number(e.ordersClaimed)} / {Number(e.packingStarted)} /{' '}
                      <strong className="text-emerald-700 dark:text-emerald-300">{Number(e.packingCompleted)}</strong>
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      {Number(e.packingOnHold)} / {Number(e.pendingPacking)} /{' '}
                      <strong className={Number(e.overduePacking) > 0 ? 'text-rose-600' : ''}>
                        {Number(e.overduePacking)}
                      </strong>
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      {e.avgPackingMinutes !== null && e.avgPackingMinutes !== undefined ? `${e.avgPackingMinutes}m` : '—'}
                    </td>
                    <td className="py-2.5 pr-3 font-mono font-bold">{Number(e.totalQuantityPacked)}</td>
                    <td className="py-2.5 pr-3 font-mono">
                      {Number(e.totalCartons)} / {Number(e.totalPackets)} / {Number(e.totalPieces)}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      {Number(e.correctionRequests)} / {Number(e.repackingCount)} / {Number(e.reassignedOrders)}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">{Number(e.presentDays)}d</td>
                    <td className="py-2.5">
                      <button
                        type="button"
                        onClick={() => setSelectedProfile(e)}
                        className="px-2.5 py-1 rounded-lg bg-[#142B3B] hover:bg-[#13A89E] text-white font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Profile</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Historical Order / Work Log Table (Click any row -> 12-Step Timeline) */}
      <div className="mi-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-black text-xs uppercase text-[var(--erp-muted)]">
            Historical Activity Records ({data?.pagination.total || 0} total)
          </h3>
          {data && data.pagination.totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded-lg border border-[var(--erp-border)] disabled:opacity-40 cursor-pointer"
              >
                Prev
              </button>
              <span className="font-mono text-[11px]">
                Page {data.pagination.page} / {data.pagination.totalPages}
              </span>
              <button
                type="button"
                disabled={page >= data.pagination.totalPages}
                onClick={() => setPage((p) => Math.min(data.pagination.totalPages, p + 1))}
                className="px-2.5 py-1 rounded-lg border border-[var(--erp-border)] disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="text-[10px] uppercase text-[var(--erp-muted)] border-b border-[var(--erp-border)]">
                <th className="py-2 pr-3">Order #</th>
                <th className="py-2 pr-3">Shop &amp; Village</th>
                <th className="py-2 pr-3">Employee</th>
                <th className="py-2 pr-3">
                  {roleTab === 'SALESMAN'
                    ? 'Bill # / Amount'
                    : roleTab === 'DELIVERY_BOY'
                    ? 'Receiver / OTP / Proof'
                    : 'Claimed → Completed / Packages'}
                </th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">12-Step Audit</th>
              </tr>
            </thead>
            <tbody>
              {(data?.records || []).map((rec) => (
                <tr key={String(rec.id)} className="border-b border-[var(--erp-border)]/60 hover:bg-[var(--erp-surface-2)]/60">
                  <td className="py-2 pr-3 font-mono font-bold text-[var(--erp-text)]">
                    {String(rec.orderNumber)}
                    <div className="text-[10px] text-[var(--erp-muted)] font-normal">
                      {rec.date ? new Date(String(rec.date)).toLocaleDateString('en-IN') : '—'}
                    </div>
                  </td>
                  <td className="py-2 pr-3">
                    <div className="font-semibold text-[var(--erp-text)]">{String(rec.shopName)}</div>
                    <div className="text-[10px] text-[var(--erp-muted)]">{String(rec.village || '—')}</div>
                  </td>
                  <td className="py-2 pr-3">
                    <div className="font-semibold">
                      {String(rec.employeeName || rec.deliveryBoyName || rec.packerName || '—')}
                    </div>
                    <div className="text-[10px] font-mono text-[var(--erp-muted)]">
                      {String(rec.employeeId || rec.deliveryBoyEmployeeId || rec.packerEmployeeId || '')}
                    </div>
                  </td>
                  <td className="py-2 pr-3 font-mono text-[10px]">
                    {roleTab === 'SALESMAN' && (
                      <>
                        <div>Bill: {String(rec.billNumber || '—')}</div>
                        <div className="font-bold text-[var(--erp-text)]">
                          ₹{Number(rec.totalAmount || 0).toLocaleString('en-IN')}
                        </div>
                      </>
                    )}
                    {roleTab === 'DELIVERY_BOY' && (
                      <>
                        <div>Receiver: {String(rec.receiverName || '—')}</div>
                        <div>
                          OTP: <strong>{String(rec.otpStatus)}</strong> · Proof:{' '}
                          <strong>{rec.hasProofPhoto ? 'Yes' : 'No'}</strong>
                        </div>
                      </>
                    )}
                    {roleTab === 'PACKER' && (
                      <>
                        <div>
                          {rec.claimedAt ? new Date(String(rec.claimedAt)).toLocaleTimeString('en-IN') : 'Not recorded'} →{' '}
                          {rec.completedAt ? new Date(String(rec.completedAt)).toLocaleTimeString('en-IN') : 'Pending'}
                        </div>
                        <div>
                          Ctn:{Number(rec.cartons)} · Pkt:{Number(rec.packets)} · Pcs:{Number(rec.pieces)} (Qty:{Number(rec.totalQty)})
                        </div>
                      </>
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    <span className="px-2 py-0.5 rounded bg-[var(--erp-surface-2)] border border-[var(--erp-border)] font-bold text-[10px]">
                      {String(rec.status).replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="py-2">
                    <button
                      type="button"
                      onClick={() => setTimelineOrderId(String(rec.id))}
                      className="px-2.5 py-1 rounded-lg bg-[#13A89E]/15 hover:bg-[#13A89E] hover:text-white text-[#0F766E] dark:text-[#2DD4BF] font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer transition"
                    >
                      <Clock className="w-3 h-3" />
                      <span>12-Step Timeline</span>
                    </button>
                  </td>
                </tr>
              ))}
              {(data?.records || []).length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[var(--erp-muted)]">
                    No historical records matched the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Employee Complete Profile & Breakdown Modal */}
      {selectedProfile && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-4xl max-h-[90vh] rounded-2xl border border-[var(--erp-border)] bg-[var(--erp-surface)] flex flex-col overflow-hidden shadow-2xl">
            <div className="p-4 border-b border-[var(--erp-border)] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-[var(--erp-text)]">
                  {String(selectedProfile.name)} — Complete Performance &amp; History Profile
                </h3>
                <div className="text-[11px] text-[var(--erp-muted)] font-mono">
                  ID: {String(selectedProfile.employeeId)} · Mobile: {String(selectedProfile.phone)} · Role: {roleTab} · Status:{' '}
                  {String(selectedProfile.status)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProfile(null)}
                className="p-1.5 rounded-lg border border-[var(--erp-border)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4">
              {/* Scalar Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {Object.entries(selectedProfile)
                  .filter(
                    ([k, v]) =>
                      !Array.isArray(v) && !['userId', 'name', 'employeeId', 'phone', 'status'].includes(k)
                  )
                  .map(([k, v]) => (
                    <div key={k} className="p-2.5 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)]">
                      <div className="text-[9px] font-bold uppercase text-[var(--erp-muted)]">
                        {k.replace(/([A-Z])/g, ' $1').trim()}
                      </div>
                      <div className="font-mono font-black text-sm text-[var(--erp-text)] mt-0.5">
                        {v === null || v === undefined ? '—' : String(v)}
                      </div>
                    </div>
                  ))}
              </div>

              {/* Salesman Breakdowns: Company, Village, Beat, Top Products */}
              {roleTab === 'SALESMAN' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(['byCompany', 'byVillage', 'byBeat'] as const).map((field) => {
                    const list = (selectedProfile[field] as Array<{ name: string; sales: number }>) || [];
                    return (
                      <div key={field} className="p-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] space-y-1.5">
                        <div className="font-bold text-[10px] uppercase text-[var(--erp-muted)]">
                          Sales {field.replace('by', 'by ')}
                        </div>
                        {list.length === 0 ? (
                          <div className="text-[11px] text-[var(--erp-muted)]">No sales recorded in selected range.</div>
                        ) : (
                          list.map((it) => (
                            <div key={it.name} className="flex justify-between text-[11px]">
                              <span>{it.name}</span>
                              <span className="font-mono font-bold">₹{Number(it.sales).toLocaleString('en-IN')}</span>
                            </div>
                          ))
                        )}
                      </div>
                    );
                  })}
                  <div className="p-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] space-y-1.5">
                    <div className="font-bold text-[10px] uppercase text-[var(--erp-muted)]">Top Products Sold</div>
                    {((selectedProfile.byProduct as Array<{ name: string; sales: number; qty: number }>) || []).map((p) => (
                      <div key={p.name} className="flex justify-between text-[11px] gap-2">
                        <span className="truncate">{p.name}</span>
                        <span className="font-mono font-bold shrink-0">
                          {p.qty} qty · ₹{Number(p.sales).toLocaleString('en-IN')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Attendance & Duty History */}
              <div className="p-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] space-y-1.5">
                <div className="font-bold text-[10px] uppercase text-[var(--erp-muted)]">
                  Recent Attendance &amp; Duty History
                </div>
                {((selectedProfile.recentAttendance as Array<{ id: string; date: string; status: string; checkInTime?: string; checkOutTime?: string }>) || []).length === 0 ? (
                  <div className="text-[11px] text-[var(--erp-muted)]">No attendance logs in selected range.</div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                    {((selectedProfile.recentAttendance as Array<{ id: string; date: string; status: string; checkInTime?: string; checkOutTime?: string }>) || []).map((a) => (
                      <div key={a.id} className="p-2 rounded-lg bg-[var(--erp-surface)] border border-[var(--erp-border)] text-[10px] font-mono">
                        <strong>{a.date}</strong> · {a.status} ({a.checkInTime || '—'} - {a.checkOutTime || '—'})
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 12-Step Timeline Modal */}
      <AdminOrderTimelineModal orderId={timelineOrderId} onClose={() => setTimelineOrderId(null)} />
    </div>
  );
};

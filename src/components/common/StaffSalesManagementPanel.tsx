import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Download,
  RefreshCw,
  Search,
  Store,
  Target,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { erpApiFetch } from '../../utils/erpApi';

interface StaffRankingRow {
  userId: string;
  employeeId: string;
  name: string;
  phone: string;
  role: string;
  status: string;
  assignedBeats: string[];
  assignedVillages: string[];
  salesTarget: number;
  achievedSales: number;
  targetPct: number;
  ordersCount: number;
  totalCases: number;
  uniqueShopsOrdered: number;
  repeatOrdersCount: number;
  shopsVisited: number;
  newShopsAdded: number;
  collectionAchieved: number;
  assignedOutstanding: number;
  recoveryPct: number;
  incentivesEarned: number;
  incentivesPending: number;
  growthPct: number | null;
  closingStatus: string;
  lastClosingDate: string;
  pendingTasksCount: number;
  monthlyHistory: Array<{ month: string; sales: number; orders: number; collections: number }>;
  recentOrders: Array<{ id: string; retailerName: string; date: string; totalAmount: number; status: string }>;
}

interface StaffSalesResponse {
  summary: {
    totalSales: number;
    totalOrders: number;
    totalCollections: number;
    totalVisits: number;
    totalNewShops: number;
    totalRepeatOrders: number;
    totalTarget: number;
    overallTargetPct: number;
  };
  staffRanking: StaffRankingRow[];
  byCompany: Array<{ name: string; sales: number; orders: number; cases: number }>;
  byProduct: Array<{ id: string; name: string; company: string; sales: number; qty: number; cases: number }>;
  byVillage: Array<{ name: string; sales: number; orders: number; activeShops: number }>;
  byBeat: Array<{ id: string; name: string; sales: number; orders: number }>;
  byShop: Array<{ id: string; name: string; village: string; sales: number; orders: number; due: number }>;
  byDay: Array<{ date: string; sales: number; orders: number; collections: number }>;
  incentivePayouts: Array<{
    id: string;
    user_id: string;
    user_name: string;
    month: string;
    rule_name: string;
    basis_amount: number;
    calculated_amount: number;
    status: string;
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

interface Props {
  mode: 'ADMIN' | 'BILLER';
}

export const StaffSalesManagementPanel: React.FC<Props> = ({ mode }) => {
  const { users, products, beats, villages } = useApp();
  const isAdmin = mode === 'ADMIN';

  const [viewTab, setViewTab] = useState<
    'RANKING' | 'DAILY' | 'COMPANY' | 'PRODUCT' | 'VILLAGE_BEAT' | 'SHOPS' | 'INCENTIVES'
  >('RANKING');

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [employeeFilter, setEmployeeFilter] = useState('ALL');
  const [companyFilter, setCompanyFilter] = useState('ALL');
  const [villageFilter, setVillageFilter] = useState('ALL');
  const [beatFilter, setBeatFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQ, setSearchQ] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [data, setData] = useState<StaffSalesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [profileStaff, setProfileStaff] = useState<StaffRankingRow | null>(null);

  const salesStaffOptions = useMemo(
    () => users.filter((u) => u.role === 'SALESMAN' || u.role === 'BILLER' || u.role === 'ADMIN'),
    [users]
  );
  const companyOptions = useMemo(
    () => Array.from(new Set(products.map((p) => p.company || p.brand).filter(Boolean) as string[])).sort(),
    [products]
  );
  const villageOptions = useMemo(
    () => Array.from(new Set((villages || []).map((v) => v.name).filter(Boolean))).sort(),
    [villages]
  );

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams();
      if (fromDate) qs.set('from', fromDate);
      if (toDate) qs.set('to', toDate);
      if (employeeFilter !== 'ALL') qs.set('employeeId', employeeFilter);
      if (companyFilter !== 'ALL') qs.set('company', companyFilter);
      if (villageFilter !== 'ALL') qs.set('village', villageFilter);
      if (beatFilter !== 'ALL') qs.set('beat', beatFilter);
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      const res = await erpApiFetch<StaffSalesResponse>(`/api/staff-sales/analytics?${qs.toString()}`);
      setData(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load staff sales analytics.');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, employeeFilter, companyFilter, villageFilter, beatFilter, statusFilter]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const applyDatePreset = (preset: 'TODAY' | 'WEEK' | 'MONTH' | 'ALL') => {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    if (preset === 'ALL') {
      setFromDate('');
      setToDate('');
    } else if (preset === 'TODAY') {
      setFromDate(today);
      setToDate(today);
    } else if (preset === 'WEEK') {
      const w = new Date(now.getTime() - 6 * 86400000).toISOString().slice(0, 10);
      setFromDate(w);
      setToDate(today);
    } else {
      setFromDate(`${today.slice(0, 7)}-01`);
      setToDate(today);
    }
    setPage(1);
  };

  const filteredRanking = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return (data?.staffRanking || []).filter((r) => {
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.employeeId.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        r.assignedBeats.some((b) => b.toLowerCase().includes(q)) ||
        r.assignedVillages.some((v) => v.toLowerCase().includes(q))
      );
    });
  }, [data, searchQ]);

  const exportRankingCsv = () => {
    downloadCsv(
      `StaffSalesPerformance_${fromDate || 'ALL'}_${toDate || 'TODAY'}.csv`,
      [
        'Rank',
        'Employee ID',
        'Name',
        'Role',
        'Sales Target',
        'Achieved Sales',
        'Target %',
        'Orders',
        'Repeat Orders',
        'Visits',
        'New Shops',
        'Collections',
        'Recovery %',
        'Incentives Earned',
        'Closing Status',
        'Pending Tasks',
      ],
      filteredRanking.map((r, idx) => [
        idx + 1,
        r.employeeId,
        r.name,
        r.role,
        r.salesTarget,
        r.achievedSales,
        `${r.targetPct}%`,
        r.ordersCount,
        r.repeatOrdersCount,
        r.shopsVisited,
        r.newShopsAdded,
        r.collectionAchieved,
        `${r.recoveryPct}%`,
        r.incentivesEarned,
        r.closingStatus,
        r.pendingTasksCount,
      ])
    );
  };

  const pagedRanking = filteredRanking.slice((page - 1) * pageSize, page * pageSize);
  const totalPages = Math.max(1, Math.ceil(filteredRanking.length / pageSize));

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <span>{isAdmin ? 'Staff Sales Management & Performance Hub' : 'Staff Sales & Field Performance (Biller View)'}</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Shared real-time sales, targets, visits, collections, outstanding recovery, and rule-based incentives across Admin &amp; Biller.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(['TODAY', 'WEEK', 'MONTH', 'ALL'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => applyDatePreset(p)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold hover:border-blue-500 cursor-pointer"
            >
              {p === 'TODAY' ? 'Today' : p === 'WEEK' ? '7 Days' : p === 'MONTH' ? 'This Month' : 'All Time'}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            type="button"
            onClick={exportRankingCsv}
            className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
        </div>
      </div>

      {/* Filters Row */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
        <input
          type="date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          title="From Date"
        />
        <input
          type="date"
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          title="To Date"
        />
        <select
          value={employeeFilter}
          onChange={(e) => setEmployeeFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
        >
          <option value="ALL">All Employees</option>
          {salesStaffOptions.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} ({u.role})
            </option>
          ))}
        </select>
        <select
          value={companyFilter}
          onChange={(e) => setCompanyFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
        >
          <option value="ALL">All Companies</option>
          {companyOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={villageFilter}
          onChange={(e) => setVillageFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
        >
          <option value="ALL">All Villages</option>
          {villageOptions.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
        <select
          value={beatFilter}
          onChange={(e) => setBeatFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
        >
          <option value="ALL">All Beats</option>
          {beats.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
        >
          <option value="ALL">All Active Orders</option>
          <option value="DELIVERED">Delivered</option>
          <option value="BILLED_DISPATCHED">Billed / Dispatched</option>
          <option value="PENDING_PACKING">Pending Packing</option>
          <option value="PENDING_APPROVAL">Pending Approval</option>
        </select>
      </div>

      {errorMsg && (
        <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 rounded-lg p-3 text-xs font-semibold">
          {errorMsg}
        </div>
      )}

      {/* Summary KPIs */}
      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 tabular-nums">
          {[
            { label: 'Total Sales', value: `₹${data.summary.totalSales.toLocaleString('en-IN')}` },
            { label: 'Target', value: `₹${data.summary.totalTarget.toLocaleString('en-IN')}` },
            { label: 'Achievement', value: `${data.summary.overallTargetPct}%` },
            { label: 'Orders', value: String(data.summary.totalOrders) },
            { label: 'Repeat Orders', value: String(data.summary.totalRepeatOrders) },
            { label: 'Shop Visits', value: String(data.summary.totalVisits) },
            { label: 'New Shops', value: String(data.summary.totalNewShops) },
            { label: 'Collections', value: `₹${data.summary.totalCollections.toLocaleString('en-IN')}` },
          ].map((k) => (
            <div key={k.label} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              <div className="text-[11px] text-slate-500">{k.label}</div>
              <div className="text-sm font-bold font-mono text-slate-900 dark:text-white mt-0.5">{k.value}</div>
            </div>
          ))}
        </div>
      )}

      {/* Breakdown Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
        {[
          { id: 'RANKING', label: 'Employee Ranking & Profiles' },
          { id: 'DAILY', label: 'Daily / Trend Sales' },
          { id: 'COMPANY', label: 'Company-wise Sales' },
          { id: 'PRODUCT', label: 'Product-wise Sales' },
          { id: 'VILLAGE_BEAT', label: 'Village & Beat Sales' },
          { id: 'SHOPS', label: 'Shop-wise Sales' },
          { id: 'INCENTIVES', label: 'Incentive Records' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setViewTab(t.id as typeof viewTab)}
            className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap cursor-pointer ${
              viewTab === t.id
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* VIEW 1: EMPLOYEE RANKING */}
      {data && viewTab === 'RANKING' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => {
                  setSearchQ(e.target.value);
                  setPage(1);
                }}
                placeholder="Search staff, beat, or village..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>
            <span className="text-xs text-slate-500">Click any staff row to inspect complete profile &amp; order history</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                  <th className="p-3">#</th>
                  <th className="p-3">Employee &amp; Territory</th>
                  <th className="p-3 text-right">Target / Achieved</th>
                  <th className="p-3 text-right">Ach %</th>
                  <th className="p-3 text-right">Orders (Repeat)</th>
                  <th className="p-3 text-right">Visits / New Shops</th>
                  <th className="p-3 text-right">Collection / Rec %</th>
                  <th className="p-3 text-right">Incentives</th>
                  <th className="p-3">Closing / Tasks</th>
                  <th className="p-3 text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedRanking.map((r, idx) => (
                  <tr key={r.userId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="p-3 font-mono font-bold text-slate-400">#{(page - 1) * pageSize + idx + 1}</td>
                    <td className="p-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{r.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {r.employeeId} · {r.role} · {r.assignedBeats.length} beats · {r.assignedVillages.length} villages
                      </div>
                    </td>
                    <td className="p-3 text-right font-mono">
                      <div className="font-bold text-slate-900 dark:text-white">₹{r.achievedSales.toLocaleString('en-IN')}</div>
                      <div className="text-[11px] text-slate-400">Tgt ₹{r.salesTarget.toLocaleString('en-IN')}</div>
                    </td>
                    <td className="p-3 text-right font-mono font-bold">
                      <span className={r.targetPct >= 100 ? 'text-emerald-700 dark:text-emerald-400' : r.targetPct >= 60 ? 'text-blue-600' : 'text-amber-700'}>
                        {r.targetPct}%
                      </span>
                      {r.growthPct !== null && (
                        <div className={`text-[10px] ${r.growthPct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {r.growthPct >= 0 ? '+' : ''}{r.growthPct}% MoM
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-right font-mono">
                      {r.ordersCount} <span className="text-slate-400">({r.repeatOrdersCount})</span>
                    </td>
                    <td className="p-3 text-right font-mono">
                      {r.shopsVisited} / <span className="text-emerald-700 dark:text-emerald-400">+{r.newShopsAdded}</span>
                    </td>
                    <td className="p-3 text-right font-mono">
                      <div>₹{r.collectionAchieved.toLocaleString('en-IN')}</div>
                      <div className="text-[10px] text-slate-400">Rec {r.recoveryPct}%</div>
                    </td>
                    <td className="p-3 text-right font-mono">
                      <div className="text-emerald-700 dark:text-emerald-400 font-semibold">₹{r.incentivesEarned.toLocaleString('en-IN')}</div>
                      {r.incentivesPending > 0 && (
                        <div className="text-[10px] text-amber-600">₹{r.incentivesPending} pending</div>
                      )}
                    </td>
                    <td className="p-3 text-[11px]">
                      <div className="font-semibold text-slate-700 dark:text-slate-300">{r.closingStatus.replace(/_/g, ' ')}</div>
                      <div className="text-slate-400">{r.pendingTasksCount} pending tasks</div>
                    </td>
                    <td className="p-3 text-right">
                      <button
                        type="button"
                        onClick={() => setProfileStaff(r)}
                        className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-semibold cursor-pointer"
                      >
                        View Profile
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
              <span>Page {page} of {totalPages}</span>
              <div className="flex gap-1.5">
                <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer">Prev</button>
                <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer">Next</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: DAILY SALES */}
      {data && viewTab === 'DAILY' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                <th className="p-3">Date</th>
                <th className="p-3 text-right">Orders</th>
                <th className="p-3 text-right">Sales Value</th>
                <th className="p-3 text-right">Collections</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.byDay.map((d) => (
                <tr key={d.date}>
                  <td className="p-3 font-mono font-semibold">{d.date}</td>
                  <td className="p-3 text-right font-mono">{d.orders}</td>
                  <td className="p-3 text-right font-mono font-bold">₹{d.sales.toLocaleString('en-IN')}</td>
                  <td className="p-3 text-right font-mono text-emerald-700 dark:text-emerald-400">₹{d.collections.toLocaleString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* VIEW 3: COMPANY SALES */}
      {data && viewTab === 'COMPANY' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                <th className="p-3">Company / Brand</th>
                <th className="p-3 text-right">Order Lines</th>
                <th className="p-3 text-right">Cases Sold</th>
                <th className="p-3 text-right">Sales Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.byCompany.map((c) => (
                <tr key={c.name}>
                  <td className="p-3 font-semibold">{c.name}</td>
                  <td className="p-3 text-right font-mono">{c.orders}</td>
                  <td className="p-3 text-right font-mono">{c.cases}</td>
                  <td className="p-3 text-right font-mono font-bold">₹{Math.round(c.sales).toLocaleString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* VIEW 4: PRODUCT SALES */}
      {data && viewTab === 'PRODUCT' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                <th className="p-3">Product</th>
                <th className="p-3">Company</th>
                <th className="p-3 text-right">Qty / Cases</th>
                <th className="p-3 text-right">Sales Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.byProduct.map((p) => (
                <tr key={p.id}>
                  <td className="p-3 font-semibold">{p.name}</td>
                  <td className="p-3 text-slate-500">{p.company}</td>
                  <td className="p-3 text-right font-mono">{p.qty} ({p.cases} cs)</td>
                  <td className="p-3 text-right font-mono font-bold">₹{Math.round(p.sales).toLocaleString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* VIEW 5: VILLAGE & BEAT SALES */}
      {data && viewTab === 'VILLAGE_BEAT' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 text-xs font-bold">Village-wise Sales</div>
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                  <th className="p-2.5">Village</th>
                  <th className="p-2.5 text-right">Active Shops</th>
                  <th className="p-2.5 text-right">Orders</th>
                  <th className="p-2.5 text-right">Sales</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.byVillage.map((v) => (
                  <tr key={v.name}>
                    <td className="p-2.5 font-semibold">{v.name}</td>
                    <td className="p-2.5 text-right font-mono">{v.activeShops}</td>
                    <td className="p-2.5 text-right font-mono">{v.orders}</td>
                    <td className="p-2.5 text-right font-mono font-bold">₹{Math.round(v.sales).toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 text-xs font-bold">Beat-wise Sales</div>
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                  <th className="p-2.5">Beat</th>
                  <th className="p-2.5 text-right">Orders</th>
                  <th className="p-2.5 text-right">Sales</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.byBeat.map((b) => (
                  <tr key={b.id}>
                    <td className="p-2.5 font-semibold">{b.name}</td>
                    <td className="p-2.5 text-right font-mono">{b.orders}</td>
                    <td className="p-2.5 text-right font-mono font-bold">₹{Math.round(b.sales).toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 6: SHOP-WISE SALES */}
      {data && viewTab === 'SHOPS' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                <th className="p-3">Shop</th>
                <th className="p-3">Village</th>
                <th className="p-3 text-right">Orders</th>
                <th className="p-3 text-right">Sales Value</th>
                <th className="p-3 text-right">Current Due</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.byShop.slice(0, 60).map((s) => (
                <tr key={s.id}>
                  <td className="p-3 font-semibold">{s.name}</td>
                  <td className="p-3 text-slate-500">{s.village}</td>
                  <td className="p-3 text-right font-mono">{s.orders}</td>
                  <td className="p-3 text-right font-mono font-bold">₹{Math.round(s.sales).toLocaleString('en-IN')}</td>
                  <td className="p-3 text-right font-mono text-rose-600">₹{Math.round(s.due).toLocaleString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* VIEW 7: INCENTIVES */}
      {data && viewTab === 'INCENTIVES' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
            Rule-based incentive records (Admin manages rules &amp; approvals under Sales Targets &amp; Schemes).
          </div>
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                <th className="p-3">Employee</th>
                <th className="p-3">Month / Rule</th>
                <th className="p-3 text-right">Basis</th>
                <th className="p-3 text-right">Amount</th>
                <th className="p-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.incentivePayouts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-400">No incentive records calculated yet.</td>
                </tr>
              ) : (
                data.incentivePayouts.map((inc) => (
                  <tr key={inc.id}>
                    <td className="p-3 font-semibold">{inc.user_name}</td>
                    <td className="p-3">{inc.month} · {inc.rule_name}</td>
                    <td className="p-3 text-right font-mono">₹{Number(inc.basis_amount).toLocaleString('en-IN')}</td>
                    <td className="p-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      ₹{Number(inc.calculated_amount).toLocaleString('en-IN')}
                    </td>
                    <td className="p-3 font-bold">{inc.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* STAFF PROFILE MODAL (ALL 12 REQUIRED ITEMS) */}
      {profileStaff && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 text-xs shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-blue-600" />
                  <span>{profileStaff.name} ({profileStaff.employeeId})</span>
                </h3>
                <p className="text-slate-500">
                  {profileStaff.role} · {profileStaff.phone} · Status: {profileStaff.status}
                </p>
              </div>
              <button type="button" onClick={() => setProfileStaff(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800">
                <div className="text-slate-500">Sales Target</div>
                <div className="font-mono font-bold text-sm">₹{profileStaff.salesTarget.toLocaleString('en-IN')}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800">
                <div className="text-slate-500">Achieved Sales ({profileStaff.targetPct}%)</div>
                <div className="font-mono font-bold text-sm text-emerald-700 dark:text-emerald-400">
                  ₹{profileStaff.achievedSales.toLocaleString('en-IN')}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800">
                <div className="text-slate-500">Orders / Visits / New Shops</div>
                <div className="font-mono font-bold text-sm">
                  {profileStaff.ordersCount} / {profileStaff.shopsVisited} / +{profileStaff.newShopsAdded}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800">
                <div className="text-slate-500">Collection / Incentives</div>
                <div className="font-mono font-bold text-sm">
                  ₹{profileStaff.collectionAchieved.toLocaleString('en-IN')} · ₹{profileStaff.incentivesEarned.toLocaleString('en-IN')}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="font-bold mb-1">Assigned Beats ({profileStaff.assignedBeats.length})</div>
                <div className="text-slate-600 dark:text-slate-300">
                  {profileStaff.assignedBeats.length > 0 ? profileStaff.assignedBeats.join(', ') : 'No beats assigned'}
                </div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="font-bold mb-1">Assigned Villages ({profileStaff.assignedVillages.length})</div>
                <div className="text-slate-600 dark:text-slate-300">
                  {profileStaff.assignedVillages.length > 0 ? profileStaff.assignedVillages.join(', ') : 'No villages assigned'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <h4 className="font-bold mb-1.5">Monthly Performance History</h4>
                <table className="w-full text-left border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden tabular-nums">
                  <thead className="bg-slate-50 dark:bg-slate-800 text-[11px] text-slate-500">
                    <tr>
                      <th className="p-2">Month</th>
                      <th className="p-2 text-right">Orders</th>
                      <th className="p-2 text-right">Sales</th>
                      <th className="p-2 text-right">Collections</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {profileStaff.monthlyHistory.map((m) => (
                      <tr key={m.month}>
                        <td className="p-2 font-mono">{m.month}</td>
                        <td className="p-2 text-right font-mono">{m.orders}</td>
                        <td className="p-2 text-right font-mono font-semibold">₹{m.sales.toLocaleString('en-IN')}</td>
                        <td className="p-2 text-right font-mono text-emerald-700">₹{m.collections.toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div>
                <h4 className="font-bold mb-1.5">Recent Orders ({profileStaff.recentOrders.length})</h4>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto tabular-nums">
                  {profileStaff.recentOrders.map((o) => (
                    <div key={o.id} className="p-2 flex justify-between gap-2">
                      <div>
                        <div className="font-semibold">{o.retailerName}</div>
                        <div className="text-[10px] text-slate-400 font-mono">{o.id} · {o.date} · {o.status}</div>
                      </div>
                      <div className="font-mono font-bold">₹{o.totalAmount.toLocaleString('en-IN')}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

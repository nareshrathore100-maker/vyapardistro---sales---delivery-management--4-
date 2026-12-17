import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  Copy,
  Database,
  HardDrive,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  ArrowRight,
} from 'lucide-react';
import { erpApiFetch } from '../../utils/erpApi';
import { useApp } from '../../context/AppContext';

interface SystemHealthResponse {
  checkedAt: string;
  uptimeSeconds: number;
  memoryMb: number;
  database: {
    engine: string;
    integrityOk: boolean;
    integrityMsg: string;
    dbSizeKb: number;
    walSizeKb: number;
    tableCount: number;
    activeSessions: number;
  };
  records: {
    users: number;
    admins: number;
    shops: number;
    products: number;
    orders: number;
    payments: number;
    complaints: number;
    auditLogs: number;
  };
  backups: {
    count: number;
    latest: { name: string; sizeBytes: number; modifiedAt: string } | null;
  };
  integrations: {
    busyMode: string;
    busyCompanyCode: string;
    busyApiConfigured: boolean;
    busyStatusLabel: string;
    whatsappRelayMode: string;
    smsGatewayMode: string;
    paymentGatewayActive: boolean;
    paymentGatewayProvider: string;
  };
}

interface DuplicateGroup {
  id: string;
  entity: 'SHOP' | 'EMPLOYEE' | 'PRODUCT';
  reason: string;
  matchKey: string;
  records: Array<{ id: string; title: string; subtitle: string; status?: string }>;
}

interface SavedFilterItem {
  id: string;
  name: string;
  moduleKey: string;
  filters: Record<string, unknown>;
  createdByName: string;
  createdAt: string;
}

interface AdminSmartInsightsPanelProps {
  mode: 'HEALTH_AND_DUPLICATES' | 'SAVED_FILTERS' | 'BULK_ACTIONS';
  onNavigate?: (section: string, subTab?: string) => void;
  onApplySavedFilter?: (item: SavedFilterItem) => void;
}

export const AdminSmartInsightsPanel: React.FC<AdminSmartInsightsPanelProps> = ({
  mode,
  onNavigate,
  onApplySavedFilter,
}) => {
  const { orders, retailers, refreshBootstrap } = useApp();

  // Health & Duplicates state
  const [health, setHealth] = useState<SystemHealthResponse | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateGroup[]>([]);
  const [loadingHealth, setLoadingHealth] = useState(false);

  // Saved Filters state
  const [savedFilters, setSavedFilters] = useState<SavedFilterItem[]>([]);
  const [filterName, setFilterName] = useState('');
  const [filterModule, setFilterModule] = useState('SALES_REPORTS');
  const [filterPeriod, setFilterPeriod] = useState('THIS_MONTH');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterBusy, setFilterBusy] = useState(false);

  // Bulk Actions state
  const [bulkTab, setBulkTab] = useState<'ORDERS' | 'SHOPS' | 'NOTIFY'>('ORDERS');
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [selectedShopIds, setSelectedShopIds] = useState<string[]>([]);
  const [shopHoldMode, setShopHoldMode] = useState<'ACTIVE' | 'CREDIT_HOLD' | 'ORDER_HOLD'>('CREDIT_HOLD');
  const [notifyRoles, setNotifyRoles] = useState<string[]>(['BILLER', 'SALESMAN', 'PACKER', 'DELIVERY_BOY']);
  const [notifyTitle, setNotifyTitle] = useState('');
  const [bulkReason, setBulkReason] = useState('');
  const [bulkFeedback, setBulkFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const loadHealthAndDuplicates = useCallback(async () => {
    setLoadingHealth(true);
    try {
      const [h, d] = await Promise.all([
        erpApiFetch<SystemHealthResponse>('/api/admin/system-health'),
        erpApiFetch<{ groups: DuplicateGroup[] }>('/api/admin/duplicate-scan'),
      ]);
      setHealth(h);
      setDuplicates(Array.isArray(d.groups) ? d.groups : []);
    } catch {
      // handled gracefully in empty state
    } finally {
      setLoadingHealth(false);
    }
  }, []);

  const loadSavedFilters = useCallback(async () => {
    try {
      const res = await erpApiFetch<{ filters: SavedFilterItem[] }>('/api/admin/saved-filters');
      setSavedFilters(Array.isArray(res.filters) ? res.filters : []);
    } catch {
      setSavedFilters([]);
    }
  }, []);

  useEffect(() => {
    if (mode === 'HEALTH_AND_DUPLICATES') void loadHealthAndDuplicates();
    if (mode === 'SAVED_FILTERS') void loadSavedFilters();
  }, [mode, loadHealthAndDuplicates, loadSavedFilters]);

  if (mode === 'HEALTH_AND_DUPLICATES') {
    const uptimeMins = health ? Math.floor(health.uptimeSeconds / 60) : 0;
    return (
      <div className="space-y-5 text-xs">
        {/* Live System Health */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Activity className="w-4 h-4 text-blue-600" />
                <span>Live System Health &amp; Infrastructure Status</span>
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Real-time SQLite database integrity, active sessions, backup status, and BUSY Enterprises 21 sync configuration
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadHealthAndDuplicates()}
              disabled={loadingHealth}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingHealth ? 'animate-spin' : ''}`} />
              <span>Refresh Diagnostics</span>
            </button>
          </div>

          {!health ? (
            <div className="py-8 text-center text-slate-500">Loading real-time system health...</div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5 text-teal-600" />
                    <span>SQLite Database</span>
                  </div>
                  <div className="mt-1.5 text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {health.database.integrityOk ? 'Healthy (OK)' : 'Needs Check'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                    {health.database.dbSizeKb} KB DB · {health.database.tableCount} tables
                  </div>
                </div>

                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
                    <span>Active Sessions &amp; Uptime</span>
                  </div>
                  <div className="mt-1.5 text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {health.database.activeSessions} Active
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                    Uptime {uptimeMins}m · {health.memoryMb} MB RAM · {health.records.admins} Admin(s)
                  </div>
                </div>

                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Database Backups</span>
                  </div>
                  <div className="mt-1.5 text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {health.backups.count} Stored
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                    {health.backups.latest
                      ? `Latest: ${new Date(health.backups.latest.modifiedAt).toLocaleDateString('en-IN')}`
                      : 'No manual snapshot yet'}
                  </div>
                </div>

                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">BUSY &amp; Payment Gateway</div>
                  <div className="mt-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                    {health.integrations.busyApiConfigured ? 'BUSY API Ready' : 'BUSY CSV / PDF Mode'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                    Code: {health.integrations.busyCompanyCode} · Pay:{' '}
                    {health.integrations.paymentGatewayActive ? health.integrations.paymentGatewayProvider : 'Manual UPI / Bank'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                <div><span className="text-slate-500">Users:</span> <strong className="font-mono tabular-nums">{health.records.users}</strong></div>
                <div><span className="text-slate-500">Shops:</span> <strong className="font-mono tabular-nums">{health.records.shops}</strong></div>
                <div><span className="text-slate-500">Products:</span> <strong className="font-mono tabular-nums">{health.records.products}</strong></div>
                <div><span className="text-slate-500">Orders:</span> <strong className="font-mono tabular-nums">{health.records.orders}</strong></div>
                <div><span className="text-slate-500">Payments:</span> <strong className="font-mono tabular-nums">{health.records.payments}</strong></div>
                <div><span className="text-slate-500">Complaints:</span> <strong className="font-mono tabular-nums">{health.records.complaints}</strong></div>
                <div><span className="text-slate-500">Audit Logs:</span> <strong className="font-mono tabular-nums">{health.records.auditLogs}</strong></div>
              </div>
            </>
          )}
        </div>

        {/* Duplicate Master Record Scanner */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Copy className="w-4 h-4 text-amber-600" />
                <span>Duplicate Master Record Detection ({duplicates.length})</span>
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Automatically scans Shops (phone / name+village), Employees (phone), and Products (name+brand) for duplicates
              </p>
            </div>
          </div>

          {duplicates.length === 0 ? (
            <div className="p-5 rounded-lg border border-dashed border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 flex items-center gap-3 text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <div>
                <div className="font-semibold">Clean Master Data — No Duplicates Detected</div>
                <div className="text-[11px] opacity-85">All shop mobile numbers, shop names per village, employee phones, and product SKUs are unique.</div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {duplicates.map((grp) => (
                <div key={grp.id} className="p-3.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-200">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>{grp.reason}</span>
                      <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400">· {grp.matchKey}</span>
                    </div>
                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate(
                            grp.entity === 'SHOP' ? 'SEC_SHOPS' : grp.entity === 'EMPLOYEE' ? 'SEC_EMPLOYEES' : 'SEC_PRODUCTS',
                            grp.entity === 'SHOP' ? 'ALL_SHOPS' : grp.entity === 'EMPLOYEE' ? 'DIRECTORY' : 'PRODUCTS'
                          )
                        }
                        className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>Review in {grp.entity} Master</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  <div className="divide-y divide-amber-200/60 dark:divide-amber-900/40">
                    {grp.records.map((rec) => (
                      <div key={rec.id} className="py-1.5 flex items-center justify-between gap-2 text-[11px]">
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">{rec.title}</span>
                          <span className="text-slate-500 dark:text-slate-400"> · {rec.subtitle}</span>
                        </div>
                        <span className="font-mono text-slate-500">{rec.id} · {rec.status || 'ACTIVE'}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (mode === 'SAVED_FILTERS') {
    const handleSaveFilter = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!filterName.trim()) return;
      setFilterBusy(true);
      try {
        await erpApiFetch('/api/admin/saved-filters', {
          method: 'POST',
          body: JSON.stringify({
            name: filterName.trim(),
            moduleKey: filterModule,
            filters: { period: filterPeriod, status: filterStatus },
          }),
        });
        setFilterName('');
        await loadSavedFilters();
      } finally {
        setFilterBusy(false);
      }
    };

    const handleDeleteFilter = async (id: string) => {
      await erpApiFetch(`/api/admin/saved-filters/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await loadSavedFilters();
    };

    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Bookmark className="w-4 h-4 text-blue-600" />
              <span>Saved Report Filters ({savedFilters.length})</span>
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Save frequently used date range and module report views directly in the database
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveFilter} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Preset Name</label>
            <input
              type="text"
              required
              placeholder="e.g. Monthly Pending Bills"
              value={filterName}
              onChange={(e) => setFilterName(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Report Category</label>
            <select
              value={filterModule}
              onChange={(e) => setFilterModule(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              <option value="SALES_REPORTS">Sales Reports</option>
              <option value="OPERATIONS_REPORTS">Operations Reports</option>
              <option value="FINANCE_REPORTS">Finance &amp; Outstanding</option>
              <option value="EMPLOYEE_REPORTS">Employee &amp; Closing</option>
              <option value="AUDIT_LOGS">Audit &amp; Compliance</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Date Window</label>
            <select
              value={filterPeriod}
              onChange={(e) => setFilterPeriod(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              <option value="TODAY">Today</option>
              <option value="YESTERDAY">Yesterday</option>
              <option value="THIS_WEEK">This Week</option>
              <option value="THIS_MONTH">This Month</option>
              <option value="ALL">All Time</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={filterBusy || !filterName.trim()}
            className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold cursor-pointer whitespace-nowrap"
          >
            {filterBusy ? 'Saving...' : 'Save Filter Preset'}
          </button>
        </form>

        {savedFilters.length === 0 ? (
          <p className="text-[11px] text-slate-500 dark:text-slate-400 py-2">
            No saved presets yet. Create a preset above for 1-click access to recurring reports.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {savedFilters.map((sf) => (
              <div key={sf.id} className="py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{sf.name}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {sf.moduleKey.replace(/_/g, ' ')} · Window: {String(sf.filters?.period || 'ALL')} · Saved by {sf.createdByName}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {onApplySavedFilter && (
                    <button
                      type="button"
                      onClick={() => onApplySavedFilter(sf)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-600 hover:text-white font-semibold transition cursor-pointer"
                    >
                      Open
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDeleteFilter(sf.id)}
                    aria-label="Delete saved filter"
                    className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // BULK_ACTIONS mode
  const pendingOrders = orders.filter((o) => o.status === 'PENDING_APPROVAL');
  const handleRunBulk = async () => {
    if (!bulkReason.trim()) {
      setBulkFeedback({ ok: false, msg: 'Please enter a reason for the audit trail.' });
      return;
    }
    setBulkBusy(true);
    setBulkFeedback(null);
    try {
      let body: Record<string, unknown>;
      if (bulkTab === 'ORDERS') {
        body = { action: 'BULK_APPROVE_ORDERS', ids: selectedOrderIds, reason: bulkReason.trim() };
      } else if (bulkTab === 'SHOPS') {
        body = { action: 'BULK_SHOP_HOLD', ids: selectedShopIds, holdMode: shopHoldMode, reason: bulkReason.trim() };
      } else {
        body = {
          action: 'BULK_NOTIFY_STAFF',
          targetRoles: notifyRoles,
          title: notifyTitle.trim() || 'Admin Operational Notice',
          message: bulkReason.trim(),
          reason: bulkReason.trim(),
        };
      }
      const res = await erpApiFetch<{ affected?: number }>('/api/admin/bulk-action', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setBulkFeedback({ ok: true, msg: `Completed successfully (${res.affected ?? 0} record(s) updated & logged).` });
      setSelectedOrderIds([]);
      setSelectedShopIds([]);
      setBulkReason('');
      setNotifyTitle('');
      await refreshBootstrap();
    } catch (err) {
      setBulkFeedback({ ok: false, msg: err instanceof Error ? err.message : 'Bulk action failed' });
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Authorized Bulk Operations</h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Execute audited bulk approvals, shop status updates, or multi-role staff broadcasts
          </p>
        </div>
        <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 gap-1">
          {(['ORDERS', 'SHOPS', 'NOTIFY'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setBulkTab(t);
                setBulkFeedback(null);
              }}
              className={`px-3 py-1 rounded-md font-semibold cursor-pointer transition ${
                bulkTab === t
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t === 'ORDERS' ? `Approve Orders (${pendingOrders.length})` : t === 'SHOPS' ? 'Shop Hold Status' : 'Staff Broadcast'}
            </button>
          ))}
        </div>
      </div>

      {bulkFeedback && (
        <div
          className={`p-3 rounded-lg border font-medium ${
            bulkFeedback.ok
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
          }`}
        >
          {bulkFeedback.msg}
        </div>
      )}

      {bulkTab === 'ORDERS' && (
        <div className="space-y-2 max-h-56 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
          {pendingOrders.length === 0 ? (
            <p className="p-4 text-center text-slate-500">No pending approval orders right now.</p>
          ) : (
            pendingOrders.map((o) => {
              const checked = selectedOrderIds.includes(o.id);
              return (
                <label key={o.id} className="p-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer">
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedOrderIds((prev) => (checked ? prev.filter((x) => x !== o.id) : [...prev, o.id]))
                      }
                    />
                    <span className="font-mono font-semibold">{o.id}</span>
                    <span className="truncate text-slate-600 dark:text-slate-300">{o.retailerName}</span>
                  </span>
                  <span className="font-mono tabular-nums font-semibold">₹{(o.totalAmount || 0).toLocaleString('en-IN')}</span>
                </label>
              );
            })
          )}
        </div>
      )}

      {bulkTab === 'SHOPS' && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2">
            <label className="font-semibold text-slate-700 dark:text-slate-300">Target Hold Status:</label>
            <select
              value={shopHoldMode}
              onChange={(e) => setShopHoldMode(e.target.value as typeof shopHoldMode)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
            >
              <option value="ACTIVE">ACTIVE (Release Hold)</option>
              <option value="CREDIT_HOLD">CREDIT_HOLD</option>
              <option value="ORDER_HOLD">ORDER_HOLD</option>
            </select>
          </div>
          <div className="max-h-52 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
            {retailers.slice(0, 40).map((r) => {
              const checked = selectedShopIds.includes(r.id);
              return (
                <label key={r.id} className="p-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer">
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedShopIds((prev) => (checked ? prev.filter((x) => x !== r.id) : [...prev, r.id]))
                      }
                    />
                    <span className="font-semibold truncate">{r.shopName}</span>
                    <span className="text-slate-500 truncate">{r.village}</span>
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">Due ₹{(r.currentDue || 0).toLocaleString('en-IN')}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}

      {bulkTab === 'NOTIFY' && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap gap-2">
            {['BILLER', 'SALESMAN', 'PACKER', 'DELIVERY_BOY', 'DESIGN_MANAGER'].map((role) => {
              const active = notifyRoles.includes(role);
              return (
                <label
                  key={role}
                  className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer inline-flex items-center gap-1.5 ${
                    active
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={active}
                    onChange={() =>
                      setNotifyRoles((prev) => (active ? prev.filter((r) => r !== role) : [...prev, role]))
                    }
                  />
                  <span>{role}</span>
                </label>
              );
            })}
          </div>
          <input
            type="text"
            placeholder="Notice title (e.g. Same-Day Dispatch Cut-Off 4:30 PM)"
            value={notifyTitle}
            onChange={(e) => setNotifyTitle(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          />
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          placeholder={bulkTab === 'NOTIFY' ? 'Broadcast message & audit reason *' : 'Mandatory audit reason *'}
          value={bulkReason}
          onChange={(e) => setBulkReason(e.target.value)}
          className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
        />
        <button
          type="button"
          disabled={bulkBusy}
          onClick={() => void handleRunBulk()}
          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Send className="w-3.5 h-3.5" />
          <span>{bulkBusy ? 'Running...' : 'Execute Audited Action'}</span>
        </button>
      </div>
    </div>
  );
};

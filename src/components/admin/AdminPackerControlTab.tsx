import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  GitMerge,
  RefreshCw,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { BillerPackingCorrectionQuery, PackingForwardRecord } from '../../types';
import { DailyPackingReportPanel } from '../packing/DailyPackingReportPanel';

interface PackerControlSummary {
  stuckThresholdMinutes: number;
  counts: {
    pendingPacking: number;
    packingInProgress: number;
    onHold: number;
    forwarded: number;
    correctionRequired: number;
    packedBillPending: number;
    stuckOrders: number;
    mergedOrders: number;
  };
  packerWorkload: Array<{
    packerId: string;
    packerName: string;
    employeeId?: string;
    inProgressCount: number;
    onHoldCount: number;
    correctionCount: number;
    billPendingCount: number;
    activeOrders: Array<{
      id: string;
      orderNumber: string;
      retailerName: string;
      village: string;
      status: string;
      packingStartedAt?: string;
      holdReason?: string;
      correctionRequired: boolean;
    }>;
  }>;
  stuckOrders: Array<{
    id: string;
    orderNumber: string;
    retailerName: string;
    village: string;
    status: string;
    packerId?: string;
    packerName?: string;
    packingStartedAt?: string;
    holdReason?: string;
    elapsedMinutes: number;
  }>;
  forwardedOrders: Array<{
    id: string;
    orderNumber: string;
    retailerName: string;
    currentPackerName?: string;
    status: string;
    history: PackingForwardRecord[];
  }>;
  correctionQueue: Array<{
    id: string;
    orderNumber: string;
    retailerName: string;
    packerName?: string;
    activeCorrectionQuery?: BillerPackingCorrectionQuery;
  }>;
  mergeHistory: Array<{
    id: string;
    orderNumber: string;
    retailerName: string;
    village: string;
    mergedAt?: string;
    mergedByName?: string;
    mergedFromOrderNumbers: string[];
    status: string;
    busyInvoiceNumber?: string;
    itemCount: number;
  }>;
}

function getAuthHeaders(): Record<string, string> {
  const token = localStorage.getItem('vyapar_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export const AdminPackerControlTab: React.FC = () => {
  const { users, refreshBootstrap } = useApp();
  const [stuckMinutes, setStuckMinutes] = useState(45);
  const [data, setData] = useState<PackerControlSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const [overrideTarget, setOverrideTarget] = useState<{
    id: string;
    orderNumber: string;
    retailerName: string;
    packerId?: string;
    packerName?: string;
  } | null>(null);
  const [overrideAction, setOverrideAction] = useState<'REASSIGN' | 'RELEASE_LOCK'>('REASSIGN');
  const [overridePackerId, setOverridePackerId] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [overrideBusy, setOverrideBusy] = useState(false);

  const activePackers = users.filter((u) => u.role === 'PACKER' && !u.isDisabled && !u.isBlocked);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await fetch(`/api/admin/packer-control-summary?stuckMinutes=${stuckMinutes}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(json.error || 'Failed to load packer control data');
      setData(json);
    } catch (err) {
      setBanner({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Failed to load packer control data',
      });
    } finally {
      setLoading(false);
    }
  }, [stuckMinutes]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const activeLockedOrders = useMemo(() => {
    if (!data) return [];
    const byId = new globalThis.Map<
      string,
      {
        id: string;
        orderNumber: string;
        retailerName: string;
        village: string;
        packerId?: string;
        packerName?: string;
        status: string;
        elapsedMinutes: number;
        isStuck: boolean;
      }
    >();
    for (const s of data.stuckOrders || []) {
      byId.set(s.id, {
        id: s.id,
        orderNumber: s.orderNumber,
        retailerName: s.retailerName,
        village: s.village,
        packerId: s.packerId,
        packerName: s.packerName,
        status: s.status,
        elapsedMinutes: s.elapsedMinutes,
        isStuck: true,
      });
    }
    const nowMs = Date.now();
    for (const pw of data.packerWorkload || []) {
      for (const ao of pw.activeOrders || []) {
        if (byId.has(ao.id)) continue;
        const mins = ao.packingStartedAt
          ? Math.max(0, Math.floor((nowMs - Date.parse(ao.packingStartedAt)) / 60000))
          : 0;
        byId.set(ao.id, {
          id: ao.id,
          orderNumber: ao.orderNumber,
          retailerName: ao.retailerName,
          village: ao.village,
          packerId: pw.packerId,
          packerName: pw.packerName,
          status: ao.status,
          elapsedMinutes: mins,
          isStuck: mins >= stuckMinutes,
        });
      }
    }
    return Array.from(byId.values()).sort((a, b) => b.elapsedMinutes - a.elapsedMinutes);
  }, [data, stuckMinutes]);

  const flattenedForwards = useMemo(() => {
    if (!data) return [];
    const list: Array<{
      orderId: string;
      orderNumber: string;
      retailerName: string;
      rec: PackingForwardRecord;
    }> = [];
    for (const fo of data.forwardedOrders || []) {
      for (const rec of fo.history || []) {
        list.push({
          orderId: fo.id,
          orderNumber: fo.orderNumber,
          retailerName: fo.retailerName,
          rec,
        });
      }
    }
    return list.sort((a, b) => Date.parse(b.rec.forwardedAt) - Date.parse(a.rec.forwardedAt));
  }, [data]);

  const handleOverrideSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideTarget) return;
    if (overrideReason.trim().length < 3) {
      setBanner({ type: 'err', msg: 'Please enter a mandatory override reason.' });
      return;
    }
    if (overrideAction === 'REASSIGN' && !overridePackerId) {
      setBanner({ type: 'err', msg: 'Please select a target Packer.' });
      return;
    }
    setOverrideBusy(true);
    setBanner(null);
    try {
      const resp = await fetch(
        `/api/admin/orders/${encodeURIComponent(overrideTarget.id)}/packing-override`,
        {
          method: 'POST',
          credentials: 'include',
          headers: getAuthHeaders(),
          body: JSON.stringify({
            action: overrideAction === 'REASSIGN' ? 'REASSIGN' : 'RELEASE',
            targetPackerId: overrideAction === 'REASSIGN' ? overridePackerId : undefined,
            reason: overrideReason.trim(),
          }),
        }
      );
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(json.error || 'Admin override failed');
      setBanner({
        type: 'ok',
        msg:
          overrideAction === 'REASSIGN'
            ? `Order ${overrideTarget.orderNumber} reassigned with full progress preserved.`
            : `Order ${overrideTarget.orderNumber} lock released back to shared Pending Orders queue.`,
      });
      setOverrideTarget(null);
      setOverrideReason('');
      await Promise.all([loadSummary(), refreshBootstrap()]);
    } catch (err) {
      setBanner({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Override failed',
      });
    } finally {
      setOverrideBusy(false);
    }
  };

  const c = data?.counts;

  return (
    <div className="space-y-5 text-xs">
      <div className="mi-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[var(--erp-text)] flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#13A89E]" />
            <span>Admin Live Packer Control, Stuck Order Override &amp; Merge Audit</span>
          </h3>
          <p className="text-[11px] text-[var(--erp-muted)] mt-0.5">
            Monitor Packer workloads, atomic packing locks, forwarded handovers, Biller correction queues, and Order Merge history.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-[11px] font-semibold text-[var(--erp-muted)]">Stuck Threshold:</label>
          <select
            value={stuckMinutes}
            onChange={(e) => setStuckMinutes(Number(e.target.value) || 45)}
            className="mi-input !w-auto !py-1.5 text-xs font-semibold"
          >
            <option value={15}>15 mins</option>
            <option value={30}>30 mins</option>
            <option value={45}>45 mins</option>
            <option value={60}>60 mins</option>
            <option value={120}>120 mins</option>
          </select>
          <button
            type="button"
            onClick={() => void loadSummary()}
            className="mi-btn-outline px-3 py-1.5 inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`px-3.5 py-2.5 rounded-xl border font-semibold flex items-center gap-2 ${
            banner.type === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
          }`}
        >
          {banner.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          <span>{banner.msg}</span>
        </div>
      )}

      {/* 8 KPI Cards */}
      {c && (
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5">
          {[
            { label: 'Pending', value: c.pendingPacking, tone: 'text-[var(--erp-text)]' },
            { label: 'In Progress', value: c.packingInProgress, tone: 'text-sky-600 dark:text-sky-400' },
            { label: 'On Hold', value: c.onHold, tone: 'text-amber-600 dark:text-amber-400' },
            { label: 'Forwarded', value: c.forwarded, tone: 'text-indigo-600 dark:text-indigo-400' },
            { label: 'Correction Req.', value: c.correctionRequired, tone: 'text-rose-600 dark:text-rose-400' },
            { label: 'Bill Pending', value: c.packedBillPending, tone: 'text-teal-600 dark:text-teal-400' },
            { label: 'Stuck Orders', value: c.stuckOrders, tone: 'text-rose-600 dark:text-rose-400' },
            { label: 'Merged Orders', value: c.mergedOrders, tone: 'text-purple-600 dark:text-purple-400' },
          ].map((card) => (
            <div key={card.label} className="mi-card p-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--erp-muted)]">
                {card.label}
              </div>
              <div className={`text-xl font-black font-mono tabular-nums mt-1 ${card.tone}`}>{card.value}</div>
            </div>
          ))}
        </div>
      )}

      {/* Packer-wise Live Workload */}
      <div className="mi-card p-4 space-y-3">
        <h4 className="font-bold text-sm text-[var(--erp-text)] flex items-center gap-1.5">
          <UserCheck className="w-4 h-4 text-[#13A89E]" />
          <span>Packer-Wise Live Workload</span>
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {(data?.packerWorkload || []).map((pw) => (
            <div key={pw.packerId} className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-[var(--erp-text)]">{pw.packerName}</div>
                {pw.employeeId && <span className="font-mono text-[10px] text-[var(--erp-muted)]">{pw.employeeId}</span>}
              </div>
              <div className="grid grid-cols-4 gap-1 text-center font-mono text-[11px]">
                <div className="rounded-lg bg-[var(--erp-surface)] p-1.5">
                  <div className="font-black text-sky-600 dark:text-sky-400">{pw.inProgressCount}</div>
                  <div className="text-[9px] text-[var(--erp-muted)] font-sans">Active</div>
                </div>
                <div className="rounded-lg bg-[var(--erp-surface)] p-1.5">
                  <div className="font-black text-amber-600 dark:text-amber-400">{pw.onHoldCount}</div>
                  <div className="text-[9px] text-[var(--erp-muted)] font-sans">Hold</div>
                </div>
                <div className="rounded-lg bg-[var(--erp-surface)] p-1.5">
                  <div className="font-black text-rose-600 dark:text-rose-400">{pw.correctionCount}</div>
                  <div className="text-[9px] text-[var(--erp-muted)] font-sans">Corr.</div>
                </div>
                <div className="rounded-lg bg-[var(--erp-surface)] p-1.5">
                  <div className="font-black text-teal-600 dark:text-teal-400">{pw.billPendingCount}</div>
                  <div className="text-[9px] text-[var(--erp-muted)] font-sans">Bill P.</div>
                </div>
              </div>
            </div>
          ))}
          {data && data.packerWorkload.length === 0 && (
            <div className="col-span-full text-center py-4 text-[var(--erp-muted)]">No active Packers found.</div>
          )}
        </div>
      </div>

      {/* Active Locked & Stuck Orders */}
      <div className="mi-card p-4 space-y-3">
        <h4 className="font-bold text-sm text-[var(--erp-text)] flex items-center gap-1.5">
          <Clock className="w-4 h-4 text-amber-500" />
          <span>
            Active Locked &amp; Stuck Packing Orders ({activeLockedOrders.length} active ·{' '}
            {data?.stuckOrders.length || 0} stuck &gt;{stuckMinutes}m)
          </span>
        </h4>
        {activeLockedOrders.length === 0 ? (
          <div className="p-6 text-center text-[var(--erp-muted)] border border-dashed border-[var(--erp-border)] rounded-xl">
            No orders currently locked in active packing or hold.
          </div>
        ) : (
          <div className="erp-table-wrap">
            <table className="mi-table w-full text-left text-xs">
              <thead>
                <tr className="text-[11px]">
                  <th>Order #</th>
                  <th>Shop &amp; Village</th>
                  <th>Assigned Packer</th>
                  <th>Status</th>
                  <th>Elapsed</th>
                  <th className="text-right">Admin Override</th>
                </tr>
              </thead>
              <tbody>
                {activeLockedOrders.map((row) => (
                  <tr key={row.id} className={row.isStuck ? 'bg-rose-500/8' : undefined}>
                    <td className="font-mono font-bold text-[var(--erp-text)]">{row.orderNumber}</td>
                    <td>
                      <div className="font-semibold text-[var(--erp-text)]">{row.retailerName}</div>
                      <div className="text-[10px] text-[var(--erp-muted)]">{row.village}</div>
                    </td>
                    <td className="font-bold">{row.packerName || 'Unassigned'}</td>
                    <td>
                      <span className="px-2 py-0.5 rounded bg-[var(--erp-surface-2)] border border-[var(--erp-border)] text-[10px] font-bold">
                        {row.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className={`font-mono font-bold ${row.isStuck ? 'text-rose-600 dark:text-rose-400' : ''}`}>
                      {row.elapsedMinutes}m {row.isStuck ? '· STUCK' : ''}
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setOverrideTarget({
                            id: row.id,
                            orderNumber: row.orderNumber,
                            retailerName: row.retailerName,
                            packerId: row.packerId,
                            packerName: row.packerName,
                          });
                          setOverrideAction('REASSIGN');
                          setOverridePackerId(activePackers.find((p) => p.id !== row.packerId)?.id || '');
                          setOverrideReason('');
                        }}
                        className="mi-btn-outline px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
                      >
                        <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                        <span>Reassign / Release</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Forwarded History & Merge History */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="mi-card p-4 space-y-3">
          <h4 className="font-bold text-sm text-[var(--erp-text)] flex items-center gap-1.5">
            <ArrowRightLeft className="w-4 h-4 text-[#13A89E]" />
            <span>Packer Forward / Reassign History ({flattenedForwards.length})</span>
          </h4>
          {flattenedForwards.length === 0 ? (
            <div className="p-5 text-center text-[var(--erp-muted)] border border-dashed border-[var(--erp-border)] rounded-xl">
              No packing forwards recorded yet.
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {flattenedForwards.slice(0, 30).map((f) => (
                <div key={f.rec.id} className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[var(--erp-text)]">{f.orderNumber}</span>
                    <span className="font-mono text-[10px] text-[var(--erp-muted)]">
                      {new Date(f.rec.forwardedAt).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="font-semibold text-[var(--erp-text)]">
                    {f.rec.fromPackerName} → <span className="text-[#13A89E]">{f.rec.toPackerName}</span>
                  </div>
                  <div className="text-[11px] text-[var(--erp-muted)]">
                    {f.retailerName} · Reason: <strong className="text-[var(--erp-text)]">{f.rec.reason}</strong>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mi-card p-4 space-y-3">
          <h4 className="font-bold text-sm text-[var(--erp-text)] flex items-center gap-1.5">
            <GitMerge className="w-4 h-4 text-purple-500" />
            <span>Sales Order Merge History ({data?.mergeHistory.length || 0})</span>
          </h4>
          {(data?.mergeHistory.length || 0) === 0 ? (
            <div className="p-5 text-center text-[var(--erp-muted)] border border-dashed border-[var(--erp-border)] rounded-xl">
              No merged sales orders yet.
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {(data?.mergeHistory || []).slice(0, 30).map((m) => (
                <div key={m.id} className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[var(--erp-text)]">{m.orderNumber}</span>
                    <span className="px-2 py-0.5 rounded bg-purple-500/15 text-purple-700 dark:text-purple-300 text-[10px] font-bold">
                      {m.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="font-semibold text-[var(--erp-text)]">{m.retailerName}</div>
                  <div className="font-mono text-[10px] text-[var(--erp-muted)]">
                    Merged from: {m.mergedFromOrderNumbers.join(' + ')} · {m.itemCount} SKUs
                  </div>
                  <div className="text-[10px] text-[var(--erp-muted)]">
                    By {m.mergedByName || 'Biller'} · {m.mergedAt ? new Date(m.mergedAt).toLocaleString('en-IN') : ''}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Combined & Per-Packer Packing Reports with PDF / Excel / Print Export */}
      <div className="pt-2">
        <DailyPackingReportPanel />
      </div>

      {/* Admin Override Modal */}
      {overrideTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-[var(--erp-surface)] border border-[var(--erp-border)] rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--erp-border)] bg-[var(--erp-surface-2)] flex items-center justify-between">
              <div>
                <h4 className="font-bold text-sm text-[var(--erp-text)]">
                  Admin Packing Lock Override — {overrideTarget.orderNumber}
                </h4>
                <p className="text-[11px] text-[var(--erp-muted)]">
                  {overrideTarget.retailerName} · Current Packer: {overrideTarget.packerName || 'None'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOverrideTarget(null)}
                className="p-1.5 rounded-lg border border-[var(--erp-border)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleOverrideSubmit} className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1">Override Action</label>
                <select
                  value={overrideAction}
                  onChange={(e) => setOverrideAction(e.target.value as 'REASSIGN' | 'RELEASE_LOCK')}
                  className="mi-input w-full font-semibold"
                >
                  <option value="REASSIGN">Reassign to Another Packer (Preserve Progress)</option>
                  <option value="RELEASE_LOCK">Release Lock Back to Shared Pending Queue</option>
                </select>
              </div>
              {overrideAction === 'REASSIGN' && (
                <div>
                  <label className="block font-bold mb-1">Target Active Packer</label>
                  <select
                    required
                    value={overridePackerId}
                    onChange={(e) => setOverridePackerId(e.target.value)}
                    className="mi-input w-full font-semibold"
                  >
                    <option value="">— Select Packer —</option>
                    {activePackers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block font-bold mb-1">
                  Mandatory Audit Reason <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="e.g., Packer absent on urgent delivery cut-off, reassigned to Packer 2"
                  className="mi-input w-full"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--erp-border)]">
                <button type="button" onClick={() => setOverrideTarget(null)} className="mi-btn-outline px-3 py-1.5">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={overrideBusy || overrideReason.trim().length < 3}
                  className="mi-btn-primary px-4 py-1.5 disabled:opacity-50"
                >
                  {overrideBusy ? 'Applying...' : 'Confirm Override'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

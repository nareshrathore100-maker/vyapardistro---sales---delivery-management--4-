import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  RefreshCw,
  Settings,
  Copy,
  ExternalLink,
  Clock,
  CheckCircle2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { erpApiFetch, formatDateTime, formatInr } from '../../utils/erpApi';
import type { ExceptionAlertItem, ExceptionAlertThresholdConfig } from '../../types';

interface DuplicateWarningItem {
  pairKey: string;
  retailerId: string;
  shopName: string;
  village: string;
  orderA: { id: string; orderNumber: string; totalAmount: number; createdAt: string; status: string };
  orderB: { id: string; orderNumber: string; totalAmount: number; createdAt: string; status: string };
  overlapPercent?: number;
  similarityScore?: number;
  hoursApart?: number;
  timeDiffMinutes?: number;
  sharedProducts?: string[];
  reason?: string;
  reviewDecision?: { decision: string; decidedByName?: string; decidedAt?: string; remarks?: string };
  decision?: { decision: string; decidedByName: string; decidedAt: string; remarks?: string };
}

interface Props {
  onNavigateMenu?: (menuKey: string) => void;
  onOpenOrderTimeline?: (orderId: string) => void;
  onNotify?: (msg: string, type?: 'ok' | 'err') => void;
}

export const BillerExceptionAlertsPanel: React.FC<Props> = ({
  onNavigateMenu,
  onOpenOrderTimeline,
  onNotify,
}) => {
  const { currentUser } = useApp();
  const isAdmin = currentUser.role === 'ADMIN';

  const [alerts, setAlerts] = useState<ExceptionAlertItem[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [config, setConfig] = useState<ExceptionAlertThresholdConfig | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateWarningItem[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(false);
  const [showConfigModal, setShowConfigModal] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [altRes, dupRes] = await Promise.all([
        erpApiFetch<{
          alerts: ExceptionAlertItem[];
          countsByCategory?: Record<string, number>;
          counts?: Record<string, number>;
          config: ExceptionAlertThresholdConfig;
        }>('/api/biller/exception-alerts'),
        erpApiFetch<{ warnings: DuplicateWarningItem[] }>('/api/biller/duplicate-order-warnings'),
      ]);
      setAlerts(altRes.alerts || []);
      setCounts(altRes.countsByCategory || altRes.counts || {});
      setConfig(altRes.config || null);
      setDuplicates(dupRes.warnings || []);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Unable to load exception alerts', 'err');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleDuplicateDecision = async (
    w: DuplicateWarningItem,
    decision: 'KEEP_SEPARATE' | 'MERGE_ELIGIBLE' | 'REVIEW_LATER'
  ) => {
    try {
      await erpApiFetch('/api/biller/duplicate-order-warnings/decision', {
        method: 'POST',
        body: JSON.stringify({
          pairKey: w.pairKey,
          orderIdA: w.orderA.id,
          orderIdB: w.orderB.id,
          decision,
          remarks: `Marked ${decision.replace(/_/g, ' ')} from Exception Alert Center`,
        }),
      });
      onNotify?.(`Duplicate pair ${w.orderA.orderNumber} / ${w.orderB.orderNumber} marked ${decision.replace(/_/g, ' ')}.`, 'ok');
      void loadAll();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Failed to save duplicate decision', 'err');
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    try {
      await erpApiFetch('/api/biller/exception-alerts/config', {
        method: 'PATCH',
        body: JSON.stringify(config),
      });
      onNotify?.('Alert SLA thresholds updated.', 'ok');
      setShowConfigModal(false);
      void loadAll();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Failed to update SLA thresholds', 'err');
    }
  };

  const filteredAlerts = alerts.filter((a) => {
    if (categoryFilter !== 'ALL' && a.category !== categoryFilter) return false;
    if (priorityFilter !== 'ALL' && a.priority !== priorityFilter) return false;
    return true;
  });

  const activeCategories = Object.entries(counts)
    .filter(([, cnt]) => cnt > 0)
    .sort((a, b) => b[1] - a[1]);

  const unresolvedDuplicates = duplicates.filter((d) => {
    const dec = d.reviewDecision || d.decision;
    return !dec || dec.decision === 'REVIEW_LATER';
  });

  return (
    <div className="space-y-3 text-xs">
      {/* Duplicate Order Detection Warning Banner */}
      {unresolvedDuplicates.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="font-bold text-amber-950 flex items-center gap-1.5">
              <Copy className="w-4 h-4 text-amber-700" />
              <span>Possible Duplicate Orders Detected ({unresolvedDuplicates.length}) — Manual Review Required</span>
            </div>
            <span className="text-[11px] text-amber-800">System never auto-deletes or auto-merges</span>
          </div>
          <div className="space-y-1.5">
            {unresolvedDuplicates.slice(0, 5).map((w) => (
              <div
                key={w.pairKey}
                className="bg-white rounded-lg border border-amber-200 p-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <div className="font-bold text-[#18243A]">
                    {w.shopName} ({w.village}) —{' '}
                    <span className="font-mono text-[#315FEA]">{w.orderA.orderNumber}</span> ({formatInr(w.orderA.totalAmount)}) &amp;{' '}
                    <span className="font-mono text-[#315FEA]">{w.orderB.orderNumber}</span> ({formatInr(w.orderB.totalAmount)})
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {w.reason || `${(w.sharedProducts || []).length} shared item(s)`} ·{' '}
                    {w.hoursApart !== undefined ? `${w.hoursApart}h apart` : `${w.timeDiffMinutes ?? 0}m apart`} · Overlap{' '}
                    {w.overlapPercent ?? w.similarityScore ?? 0}%
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {onOpenOrderTimeline && (
                    <button
                      type="button"
                      onClick={() => onOpenOrderTimeline(w.orderA.id)}
                      className="px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 font-semibold cursor-pointer"
                    >
                      Inspect Order
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDuplicateDecision(w, 'MERGE_ELIGIBLE')}
                    className="px-2 py-1 rounded bg-blue-600 text-white font-semibold hover:bg-blue-700 cursor-pointer"
                  >
                    Merge Eligible
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDuplicateDecision(w, 'KEEP_SEPARATE')}
                    className="px-2 py-1 rounded bg-emerald-600 text-white font-semibold hover:bg-emerald-700 cursor-pointer"
                  >
                    Keep Separate
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDuplicateDecision(w, 'REVIEW_LATER')}
                    className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer"
                  >
                    Review Later
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Exception & Activity Alerts Card */}
      <div className="bg-white rounded-xl border border-[#E5EAF1] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#18243A] flex items-center gap-2">
              <BellRing className="w-4 h-4 text-rose-600" />
              <span>Order Exception & Activity Alert Center ({filteredAlerts.length})</span>
            </h3>
            <p className="text-[11px] text-[#718096]">
              Live stuck orders, packing holds, failed deliveries, cash mismatches, uncleared cheques, pending closings & unlock-eligible shops.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs"
            >
              <option value="ALL">All Priorities</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
            </select>
            <button
              type="button"
              onClick={loadAll}
              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            {isAdmin && config && (
              <button
                type="button"
                onClick={() => setShowConfigModal(true)}
                className="px-2.5 py-1 rounded-lg bg-[#111C35] text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" /> SLA Rules
              </button>
            )}
          </div>
        </div>

        {/* Category Filter Strip */}
        <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('ALL')}
            className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
              categoryFilter === 'ALL' ? 'bg-[#315FEA] text-white' : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            All ({alerts.length})
          </button>
          {activeCategories.map(([cat, cnt]) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                categoryFilter === cat ? 'bg-[#111C35] text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {cat.replace(/_/g, ' ')} ({cnt})
            </button>
          ))}
        </div>

        {/* Alert Rows */}
        <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 uppercase sticky top-0">
              <tr>
                <th className="px-3 py-2">Priority / Alert</th>
                <th className="px-3 py-2">Order / Ref & Shop</th>
                <th className="px-3 py-2">Responsible</th>
                <th className="px-3 py-2">Summary & Last Activity</th>
                <th className="px-3 py-2">Pending Since</th>
                <th className="px-3 py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAlerts.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-emerald-700 font-semibold">
                    <CheckCircle2 className="w-4 h-4 inline mr-1.5" />
                    No pending exception alerts for the selected filter.
                  </td>
                </tr>
              )}
              {filteredAlerts.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        a.priority === 'CRITICAL'
                          ? 'bg-rose-100 text-rose-800'
                          : a.priority === 'HIGH'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-blue-100 text-blue-800'
                      }`}
                    >
                      {a.priority}
                    </span>
                    <div className="text-[10px] font-semibold text-slate-600 mt-0.5">
                      {a.category.replace(/_/g, ' ')}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <div className="font-bold text-[#18243A]">{a.shopName}</div>
                    <div className="text-[11px] text-slate-500">
                      {a.orderNumber ? `${a.orderNumber} · ` : ''}
                      {a.village}
                    </div>
                  </td>
                  <td className="px-3 py-2 font-medium text-slate-800 whitespace-nowrap">
                    {a.responsibleEmployee}
                  </td>
                  <td className="px-3 py-2 max-w-sm">
                    <div className="font-semibold text-slate-900">{a.summary}</div>
                    <div className="text-[11px] text-slate-500 truncate">{a.lastActivity}</div>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap font-mono text-[11px] text-slate-600">
                    <div className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {a.pendingMinutes >= 60
                        ? `${Math.floor(a.pendingMinutes / 60)}h ${a.pendingMinutes % 60}m`
                        : `${a.pendingMinutes}m`}
                    </div>
                    <div className="text-[10px] text-slate-400">{formatDateTime(a.pendingSince)}</div>
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      {a.orderId && onOpenOrderTimeline && (
                        <button
                          type="button"
                          onClick={() => onOpenOrderTimeline(a.orderId!)}
                          className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
                        >
                          17-Stage
                        </button>
                      )}
                      {onNavigateMenu && (
                        <button
                          type="button"
                          onClick={() => onNavigateMenu(a.targetMenuKey)}
                          className="px-2 py-1 rounded bg-[#315FEA] text-white font-semibold hover:bg-blue-700 inline-flex items-center gap-1 cursor-pointer"
                        >
                          Open <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Admin SLA Threshold Modal */}
      {showConfigModal && config && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4">
          <form onSubmit={handleSaveConfig} className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-4 py-3 bg-[#111C35] text-white flex items-center justify-between">
              <span className="font-bold text-sm flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400" /> Admin Alert SLA Thresholds
              </span>
              <button type="button" onClick={() => setShowConfigModal(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 grid grid-cols-2 gap-3">
              {[
                { key: 'newOrderPendingMinutes', label: 'New Order Pending (min)' },
                { key: 'packingNotStartedMinutes', label: 'Packing Not Started (min)' },
                { key: 'packingOnHoldMinutes', label: 'Packing On Hold (min)' },
                { key: 'packingDelayedMinutes', label: 'Packing Delayed (min)' },
                { key: 'billingPendingMinutes', label: 'Billing Pending (min)' },
                { key: 'deliveryAssignPendingMinutes', label: 'Delivery Assign (min)' },
                { key: 'deliveryDelayedHours', label: 'Delivery Delayed (hrs)' },
                { key: 'paymentVerifyPendingHours', label: 'Payment Verify (hrs)' },
                { key: 'kycPendingHours', label: 'KYC Pending (hrs)' },
              ].map((f) => (
                <div key={f.key}>
                  <label className="font-semibold text-slate-700 block mb-1">{f.label}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number((config as unknown as Record<string, number>)[f.key] || 0)}
                    onChange={(e) =>
                      setConfig((prev) => (prev ? { ...prev, [f.key]: Number(e.target.value || 1) } : prev))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono"
                  />
                </div>
              ))}
            </div>
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#315FEA] text-white font-bold cursor-pointer">
                Save Thresholds
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

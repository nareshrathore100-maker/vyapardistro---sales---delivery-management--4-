import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { erpApiFetch } from '../../utils/erpApi';
import { AdminOrderTimelineModal } from './AdminOrderTimelinePanel';

interface AlertCategory {
  id: string;
  title: string;
  count: number;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'NORMAL';
  threshold: string;
  targetSection: string;
  targetSubTab: string;
  items: Array<{ id: string; label: string; meta: string }>;
}

interface AlertsCentrePayload {
  generatedAt: string;
  counts: { critical: number; high: number; medium: number; totalItems: number };
  alerts: AlertCategory[];
}

const ORDER_ALERT_IDS = new Set([
  'OVERDUE_PACKING',
  'READY_TO_BILL',
  'DELIVERY_ASSIGNMENT_PENDING',
  'FAILED_DELIVERY',
]);

function severityBadge(sev: AlertCategory['severity']): string {
  switch (sev) {
    case 'CRITICAL':
      return 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800';
    case 'HIGH':
      return 'bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800';
    case 'MEDIUM':
      return 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800';
    default:
      return 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
  }
}

export const AdminAlertWorkCentrePanel: React.FC<{
  onNavigate?: (section: string, subTab?: string) => void;
}> = ({ onNavigate }) => {
  const [data, setData] = useState<AlertsCentrePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [sevFilter, setSevFilter] = useState<'ALL' | 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'ACTIVE_ONLY'>('ALL');
  const [timelineOrderId, setTimelineOrderId] = useState<string | null>(null);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await erpApiFetch<AlertsCentrePayload>('/api/admin/alerts-centre');
      setData(res);
    } catch {
      // keep previous alerts state on transient error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  const visibleAlerts = useMemo(() => {
    const list = data?.alerts || [];
    if (sevFilter === 'ALL') return list;
    if (sevFilter === 'ACTIVE_ONLY') return list.filter((a) => a.count > 0);
    return list.filter((a) => a.severity === sevFilter);
  }, [data, sevFilter]);

  return (
    <div className="space-y-4 text-xs">
      <div className="mi-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-[var(--erp-text)] flex items-center gap-2">
              <Bell className="w-5 h-5 text-[#13A89E]" />
              <span>Centralized Admin Alert &amp; Pending Work Centre (15 Live Monitors)</span>
            </h2>
            <p className="text-[11px] text-[var(--erp-muted)] mt-0.5">
              Real-time operational queue across KYC, packing, billing, delivery, closings, payments, expenses, salary approvals, complaints, stock, credit limits, and integrations.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAlerts()}
            className="px-3.5 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Live Queue</span>
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="p-3 rounded-xl border border-rose-200 bg-rose-50/70 dark:bg-rose-950/20 dark:border-rose-800">
            <div className="text-[10px] font-bold uppercase text-rose-700 dark:text-rose-300">Critical Categories</div>
            <div className="text-xl font-black font-mono text-rose-700 dark:text-rose-300">{data?.counts.critical ?? 0}</div>
          </div>
          <div className="p-3 rounded-xl border border-orange-200 bg-orange-50/70 dark:bg-orange-950/20 dark:border-orange-800">
            <div className="text-[10px] font-bold uppercase text-orange-700 dark:text-orange-300">High Priority</div>
            <div className="text-xl font-black font-mono text-orange-700 dark:text-orange-300">{data?.counts.high ?? 0}</div>
          </div>
          <div className="p-3 rounded-xl border border-amber-200 bg-amber-50/70 dark:bg-amber-950/20 dark:border-amber-800">
            <div className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">Medium Priority</div>
            <div className="text-xl font-black font-mono text-amber-700 dark:text-amber-300">{data?.counts.medium ?? 0}</div>
          </div>
          <div className="p-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]">
            <div className="text-[10px] font-bold uppercase text-[var(--erp-muted)]">Total Pending Work Items</div>
            <div className="text-xl font-black font-mono text-[var(--erp-text)]">{data?.counts.totalItems ?? 0}</div>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'ALL', label: 'All 15 Monitors' },
              { id: 'ACTIVE_ONLY', label: 'Pending Only (>0)' },
              { id: 'CRITICAL', label: 'Critical' },
              { id: 'HIGH', label: 'High' },
              { id: 'MEDIUM', label: 'Medium' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setSevFilter(f.id)}
              className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer transition ${
                sevFilter === f.id
                  ? 'bg-[#0B1F3A] text-white dark:bg-[#13A89E]'
                  : 'bg-[var(--erp-surface-2)] text-[var(--erp-muted)] border border-[var(--erp-border)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* 15 Alert Category Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {visibleAlerts.map((alert) => (
          <div key={alert.id} className="mi-card p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="font-black text-sm text-[var(--erp-text)] flex items-center gap-1.5">
                  {alert.severity === 'CRITICAL' ? (
                    <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                  ) : alert.count > 0 ? (
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  )}
                  <span>{alert.title}</span>
                </div>
                <span className={`px-2 py-0.5 rounded-lg border text-[10px] font-black font-mono shrink-0 ${severityBadge(alert.severity)}`}>
                  {alert.severity} · {alert.count}
                </span>
              </div>

              <div className="text-[10px] text-[var(--erp-muted)]">Rule: {alert.threshold}</div>

              {alert.items.length > 0 && (
                <div className="space-y-1 pt-1">
                  {alert.items.slice(0, 4).map((it) => (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => {
                        if (ORDER_ALERT_IDS.has(alert.id)) {
                          setTimelineOrderId(it.id);
                        } else if (onNavigate) {
                          onNavigate(alert.targetSection, alert.targetSubTab);
                        }
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg bg-[var(--erp-surface-2)] hover:border-[#13A89E] border border-[var(--erp-border)] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="font-semibold text-[11px] truncate">{it.label}</span>
                      <span className="font-mono text-[10px] text-[var(--erp-muted)] shrink-0">{it.meta}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate(alert.targetSection, alert.targetSubTab)}
                className="w-full py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] hover:bg-[#142B3B] hover:text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <span>Open Filtered Queue</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ))}
      </div>

      <AdminOrderTimelineModal orderId={timelineOrderId} onClose={() => setTimelineOrderId(null)} />
    </div>
  );
};

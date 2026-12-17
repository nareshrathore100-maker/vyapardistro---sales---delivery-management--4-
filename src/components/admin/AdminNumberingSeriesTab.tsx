import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Hash,
  History,
  RefreshCw,
  Save,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import type {
  NumberingAuditEntry,
  NumberingSeriesConfig,
  SeriesResetFrequency,
  SeriesYearFormat,
} from '../../types';

function getAuthHeaders(): Record<string, string> {
  const token = localStorage.getItem('vyapar_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function computeClientPreview(cfg: NumberingSeriesConfig): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const fyStart = m >= 4 ? y : y - 1;
  const fyCode = `${String(fyStart).slice(-2)}-${String(fyStart + 1).slice(-2)}`;
  const nextNum = Math.max(cfg.startNumber || 1, (cfg.currentNumber || 0) + 1);
  const padded = String(nextNum).padStart(Math.max(2, Math.min(8, cfg.paddingDigits || 4)), '0');
  const parts: string[] = [];
  if (cfg.prefix?.trim()) parts.push(cfg.prefix.trim());
  if (cfg.yearFormat === 'FY') parts.push(fyCode);
  else if (cfg.yearFormat === 'CY') parts.push(String(y));
  parts.push(padded);
  let out = parts.join('/');
  if (cfg.suffix?.trim()) out = `${out}${cfg.suffix.trim()}`;
  return out;
}

export const AdminNumberingSeriesTab: React.FC = () => {
  const [seriesList, setSeriesList] = useState<NumberingSeriesConfig[]>([]);
  const [auditHistory, setAuditHistory] = useState<NumberingAuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await fetch('/api/admin/numbering-series', {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || 'Failed to load numbering series');
      setSeriesList(data.series || []);
      setAuditHistory(data.auditHistory || []);
    } catch (err) {
      setBanner({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Failed to load numbering series',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const updateField = <K extends keyof NumberingSeriesConfig>(
    seriesKey: string,
    field: K,
    value: NumberingSeriesConfig[K]
  ) => {
    setSeriesList((prev) =>
      prev.map((s) => (s.seriesKey === seriesKey ? { ...s, [field]: value } : s))
    );
  };

  const handleSave = async (cfg: NumberingSeriesConfig) => {
    setSavingKey(cfg.seriesKey);
    setBanner(null);
    try {
      const resp = await fetch(`/api/admin/numbering-series/${encodeURIComponent(cfg.seriesKey)}`, {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          label: cfg.label,
          prefix: cfg.prefix,
          suffix: cfg.suffix,
          startNumber: Number(cfg.startNumber) || 1,
          currentNumber: Number(cfg.currentNumber) || 0,
          paddingDigits: Number(cfg.paddingDigits) || 4,
          yearFormat: cfg.yearFormat,
          resetFrequency: cfg.resetFrequency,
          isActive: cfg.isActive,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || 'Failed to update series');
      setBanner({
        type: 'ok',
        msg: `${cfg.label} saved! Next generated number: ${data.series?.nextPreview || computeClientPreview(cfg)}. All historical numbers stay preserved.`,
      });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Could not save series',
      });
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="mi-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[var(--erp-text)] flex items-center gap-2">
            <Hash className="w-4 h-4 text-[#13A89E]" />
            <span>Document Numbering &amp; Series Settings (Admin Only)</span>
          </h3>
          <p className="text-[11px] text-[var(--erp-muted)] mt-0.5">
            Configure atomic, transaction-safe series for Sales Orders, Payment Receipts, Cash Receipts, Salesman Collections &amp; Credit Notes. Historical numbers are never modified.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="mi-btn-outline px-3 py-1.5 inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {banner && (
        <div
          className={`px-3.5 py-2.5 rounded-xl border font-semibold flex items-center gap-2 ${
            banner.type === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
          }`}
        >
          {banner.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{banner.msg}</span>
        </div>
      )}

      {loading && seriesList.length === 0 ? (
        <div className="mi-card p-8 text-center text-[var(--erp-muted)]">Loading numbering series...</div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {seriesList.map((cfg) => {
            const preview = computeClientPreview(cfg);
            return (
              <div key={cfg.seriesKey} className="mi-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--erp-border)] pb-2.5">
                  <div>
                    <div className="font-bold text-sm text-[var(--erp-text)]">{cfg.label}</div>
                    <div className="font-mono text-[10px] text-[var(--erp-muted)]">{cfg.seriesKey}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cfg.isActive}
                        onChange={(e) => updateField(cfg.seriesKey, 'isActive', e.target.checked)}
                        className="accent-[#13A89E]"
                      />
                      <span>{cfg.isActive ? 'Active' : 'Inactive'}</span>
                    </label>
                  </div>
                </div>

                {/* Live Preview */}
                <div className="rounded-xl border border-[#13A89E]/35 bg-[#13A89E]/10 px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[var(--erp-muted)]">Live Next Number Preview</span>
                  <span className="font-mono font-black text-sm text-[#0f8c84] dark:text-[#7ee6de]">{preview}</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-bold text-[11px] text-[var(--erp-muted)] mb-1">Prefix</label>
                    <input
                      type="text"
                      value={cfg.prefix}
                      onChange={(e) => updateField(cfg.seriesKey, 'prefix', e.target.value)}
                      className="mi-input w-full font-mono font-bold !py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[11px] text-[var(--erp-muted)] mb-1">Suffix (Optional)</label>
                    <input
                      type="text"
                      value={cfg.suffix || ''}
                      onChange={(e) => updateField(cfg.seriesKey, 'suffix', e.target.value)}
                      placeholder="e.g. -A"
                      className="mi-input w-full font-mono !py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[11px] text-[var(--erp-muted)] mb-1">Digits Padding</label>
                    <input
                      type="number"
                      min={2}
                      max={8}
                      value={cfg.paddingDigits}
                      onChange={(e) =>
                        updateField(cfg.seriesKey, 'paddingDigits', Math.max(2, Math.min(8, Number(e.target.value) || 4)))
                      }
                      className="mi-input w-full font-mono !py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[11px] text-[var(--erp-muted)] mb-1">Starting Number</label>
                    <input
                      type="number"
                      min={1}
                      value={cfg.startNumber}
                      onChange={(e) =>
                        updateField(cfg.seriesKey, 'startNumber', Math.max(1, Number(e.target.value) || 1))
                      }
                      className="mi-input w-full font-mono !py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[11px] text-[var(--erp-muted)] mb-1">Current Running #</label>
                    <input
                      type="number"
                      min={0}
                      value={cfg.currentNumber}
                      onChange={(e) =>
                        updateField(cfg.seriesKey, 'currentNumber', Math.max(0, Number(e.target.value) || 0))
                      }
                      className="mi-input w-full font-mono !py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[11px] text-[var(--erp-muted)] mb-1">Year Format</label>
                    <select
                      value={cfg.yearFormat}
                      onChange={(e) => updateField(cfg.seriesKey, 'yearFormat', e.target.value as SeriesYearFormat)}
                      className="mi-input w-full font-semibold !py-1.5"
                    >
                      <option value="FY">Financial Year (26-27)</option>
                      <option value="CY">Calendar Year (2026)</option>
                      <option value="NONE">No Year Segment</option>
                    </select>
                  </div>
                  <div className="col-span-2 sm:col-span-3">
                    <label className="block font-bold text-[11px] text-[var(--erp-muted)] mb-1">Auto-Reset Policy</label>
                    <select
                      value={cfg.resetFrequency}
                      onChange={(e) =>
                        updateField(cfg.seriesKey, 'resetFrequency', e.target.value as SeriesResetFrequency)
                      }
                      className="mi-input w-full font-semibold !py-1.5"
                    >
                      <option value="FINANCIAL_YEAR">Reset on New Financial Year (April 1)</option>
                      <option value="CALENDAR_YEAR">Reset on New Calendar Year (Jan 1)</option>
                      <option value="NEVER">Never Reset (Continuous)</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--erp-border)]">
                  <span className="text-[10px] text-[var(--erp-muted)]">
                    Last updated: {cfg.updatedAt ? new Date(cfg.updatedAt).toLocaleString('en-IN') : 'Default'}
                    {cfg.updatedBy ? ` by ${cfg.updatedBy}` : ''}
                  </span>
                  <button
                    type="button"
                    disabled={savingKey === cfg.seriesKey}
                    onClick={() => void handleSave(cfg)}
                    className="mi-btn-primary px-3.5 py-1.5 inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingKey === cfg.seriesKey ? 'Saving...' : 'Save Series'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Audit History Table */}
      <div className="mi-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-bold text-sm text-[var(--erp-text)] flex items-center gap-1.5">
            <History className="w-4 h-4 text-[#13A89E]" />
            <span>Numbering Series Change Audit History ({auditHistory.length})</span>
          </h4>
          <span className="text-[11px] text-[var(--erp-muted)] inline-flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            Immutable Admin Audit Log
          </span>
        </div>
        {auditHistory.length === 0 ? (
          <div className="p-6 text-center text-[var(--erp-muted)] border border-dashed border-[var(--erp-border)] rounded-xl">
            No series configuration changes recorded yet.
          </div>
        ) : (
          <div className="erp-table-wrap">
            <table className="mi-table w-full text-left text-xs">
              <thead>
                <tr className="text-[11px]">
                  <th>Date &amp; Time</th>
                  <th>Series</th>
                  <th>Admin</th>
                  <th>Previous Setting</th>
                  <th>New Setting</th>
                </tr>
              </thead>
              <tbody>
                {auditHistory.slice(0, 50).map((entry) => (
                  <tr key={entry.id}>
                    <td className="font-mono text-[11px] whitespace-nowrap">
                      {new Date(entry.changedAt).toLocaleString('en-IN')}
                    </td>
                    <td className="font-mono font-bold text-[var(--erp-text)]">{entry.seriesKey}</td>
                    <td className="font-semibold">{entry.changedByName}</td>
                    <td className="font-mono text-[11px] text-[var(--erp-muted)]">
                      {entry.oldValue
                        ? `${entry.oldValue.prefix} | Start:${entry.oldValue.startNumber} | Cur:${entry.oldValue.currentNumber} | ${entry.oldValue.yearFormat}`
                        : 'Initial'}
                    </td>
                    <td className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                      {entry.newValue
                        ? `${entry.newValue.prefix} | Start:${entry.newValue.startNumber} | Cur:${entry.newValue.currentNumber} | ${entry.newValue.yearFormat}`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

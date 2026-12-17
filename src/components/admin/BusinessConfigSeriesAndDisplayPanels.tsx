import React, { useEffect, useState } from 'react';
import {
  Hash,
  Calendar,
  FileText,
  Receipt,
  History,
  Plus,
  Save,
  ShieldCheck,
  Search,
  CheckCircle2,
  AlertTriangle,
  X,
} from 'lucide-react';
import { erpApiFetch, formatDateTime } from '../../utils/erpApi';
import { SensitiveConfirmModal, type SensitiveConfirmState } from './BusinessConfigPaymentPanels';
import type {
  BusinessConfigAuditEntry,
  FinancialYearArchiveRow,
  FinancialYearPolicySettings,
  InvoiceDisplaySettings,
  NumberingAuditEntry,
  NumberingSeriesConfig,
  ReceiptDisplaySettings,
  SeriesResetFrequency,
  SeriesYearFormat,
} from '../../types';

// ============================================================================
// 4. DOCUMENT NUMBER SERIES PANEL
// ============================================================================
export const DocumentNumberSeriesPanel: React.FC<{
  onChanged?: () => void;
}> = ({ onChanged }) => {
  const [seriesList, setSeriesList] = useState<NumberingSeriesConfig[]>([]);
  const [fyPolicy, setFyPolicy] = useState<FinancialYearPolicySettings | null>(null);
  const [auditHistory, setAuditHistory] = useState<NumberingAuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [draft, setDraft] = useState<{
    label: string;
    prefix: string;
    financialYear: string;
    separator: string;
    startNumber: number;
    nextNumber: number;
    paddingDigits: number;
    suffix: string;
    yearFormat: SeriesYearFormat;
    resetFrequency: SeriesResetFrequency;
    isActive: boolean;
  } | null>(null);
  const [livePreview, setLivePreview] = useState<string>('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [newSeries, setNewSeries] = useState({
    seriesKey: '',
    label: '',
    prefix: 'MI-DOC',
    financialYear: '26-27',
    separator: '/',
    startNumber: 1,
    paddingDigits: 0,
    suffix: '',
    yearFormat: 'FY' as SeriesYearFormat,
    resetFrequency: 'FINANCIAL_YEAR' as SeriesResetFrequency,
    busyControlled: false,
  });
  const [confirmState, setConfirmState] = useState<SensitiveConfirmState | null>(null);

  const loadSeries = async () => {
    setLoading(true);
    try {
      const data = await erpApiFetch<{
        series: NumberingSeriesConfig[];
        financialYear: FinancialYearPolicySettings;
        auditHistory: NumberingAuditEntry[];
      }>('/api/admin/business-config/series');
      setSeriesList(data.series || []);
      setFyPolicy(data.financialYear || null);
      setAuditHistory(data.auditHistory || []);
      if (data.financialYear?.activeFinancialYear) {
        setNewSeries((prev) => ({ ...prev, financialYear: data.financialYear.activeFinancialYear }));
      }
    } catch (e) {
      setBanner({ type: 'err', msg: e instanceof Error ? e.message : 'Failed to load document series.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSeries();
  }, []);

  useEffect(() => {
    if (!draft) return;
    const t = setTimeout(async () => {
      try {
        const res = await erpApiFetch<{ preview: string }>('/api/admin/business-config/series/preview', {
          method: 'POST',
          body: JSON.stringify({
            prefix: draft.prefix,
            financialYear: draft.financialYear,
            separator: draft.separator,
            nextNumber: draft.nextNumber,
            paddingDigits: draft.paddingDigits,
            suffix: draft.suffix,
            yearFormat: draft.yearFormat,
          }),
        });
        setLivePreview(res.preview);
      } catch {
        // ignore preview error
      }
    }, 180);
    return () => clearTimeout(t);
  }, [draft]);

  const startEdit = (s: NumberingSeriesConfig) => {
    setEditingKey(s.seriesKey);
    const nextNum = s.nextNumber ?? Math.max(s.startNumber, s.currentNumber + 1);
    setDraft({
      label: s.label,
      prefix: s.prefix,
      financialYear: s.financialYear || fyPolicy?.activeFinancialYear || '26-27',
      separator: s.separator ?? '/',
      startNumber: s.startNumber,
      nextNumber: nextNum,
      paddingDigits: s.paddingDigits,
      suffix: s.suffix || '',
      yearFormat: s.yearFormat,
      resetFrequency: s.resetFrequency,
      isActive: s.isActive,
    });
    setLivePreview(s.nextPreview || '');
  };

  const handleSaveEdit = (original: NumberingSeriesConfig) => {
    if (!draft) return;
    setConfirmState({
      title: `Confirm Series Change: ${original.label}`,
      description: `Pattern will change from "${original.nextPreview}" to "${livePreview}".`,
      impactNote:
        'Previously generated orders/receipts will NEVER be altered. Cancelled document numbers are permanently locked and never reused.',
      confirmLabel: 'Confirm & Update Series',
      onConfirm: async (reason) => {
        await erpApiFetch(`/api/admin/business-config/series/${encodeURIComponent(original.seriesKey)}`, {
          method: 'PUT',
          body: JSON.stringify({
            ...draft,
            confirmed: true,
            changeReason: reason,
          }),
        });
        setBanner({ type: 'ok', msg: `Series "${original.label}" updated. Next number: ${livePreview}` });
        setEditingKey(null);
        setDraft(null);
        await loadSeries();
        onChanged?.();
      },
    });
  };

  const handleCreateCustomSeries = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    try {
      await erpApiFetch('/api/admin/business-config/series', {
        method: 'POST',
        body: JSON.stringify({ ...newSeries, changeReason: 'Created custom document series' }),
      });
      setBanner({ type: 'ok', msg: `Document series "${newSeries.label}" created.` });
      setShowAddModal(false);
      setNewSeries({
        seriesKey: '',
        label: '',
        prefix: 'MI-DOC',
        financialYear: fyPolicy?.activeFinancialYear || '26-27',
        separator: '/',
        startNumber: 1,
        paddingDigits: 0,
        suffix: '',
        yearFormat: 'FY',
        resetFrequency: 'FINANCIAL_YEAR',
        busyControlled: false,
      });
      await loadSeries();
      onChanged?.();
    } catch (e) {
      setBanner({ type: 'err', msg: e instanceof Error ? e.message : 'Failed to create series.' });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
        <div>
          <h3 className="font-bold text-base text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Hash className="w-5 h-5 text-blue-600" />
            Document Number Series Configuration
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Centralized atomic number generator across all portals (Active FY: <strong>{fyPolicy?.fullLabel || '2026-27'}</strong>). Concurrent requests never collide and cancelled numbers are never reused.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Add Document Type
        </button>
      </div>

      <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-xs text-blue-900 dark:text-blue-200 flex items-center gap-2">
        <ShieldCheck className="w-4 h-4 shrink-0 text-blue-600" />
        <span>
          <strong>BUSY Enterprises 21 Statutory Compliance:</strong> Statutory GST Sales Invoice &amp; Credit Note numbering remains governed by BUSY Enterprises 21. ERP series below are used for Sales Orders, Receipts, Purchase Orders, Challans, Returns, Expenses, and ERP reference numbers.
        </span>
      </div>

      {banner && (
        <div
          className={`p-3 rounded-xl text-xs font-semibold flex items-center justify-between border ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span>{banner.msg}</span>
          <button type="button" onClick={() => setBanner(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 rounded-xl border">
          Loading document number series...
        </div>
      ) : (
        <div className="space-y-3">
          {seriesList.map((s) => {
            const isEditing = editingKey === s.seriesKey && draft;
            return (
              <div
                key={s.seriesKey}
                className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm">{s.label}</span>
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {s.seriesKey}
                      </span>
                      {s.busyControlled && (
                        <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px] font-bold">
                          BUSY Controlled Statutory Ref
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          s.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {s.isActive ? 'ACTIVE' : 'INACTIVE'}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      Next Expected Number:{' '}
                      <span className="font-mono font-bold text-blue-700 dark:text-blue-400 text-sm">
                        {isEditing ? livePreview : s.nextPreview}
                      </span>{' '}
                      · Last Issued: <strong>{s.currentNumber}</strong> · Reset: <strong>{s.resetFrequency}</strong>
                    </div>
                  </div>
                  {!isEditing ? (
                    <button
                      type="button"
                      onClick={() => startEdit(s)}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold cursor-pointer"
                    >
                      Configure Series
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingKey(null);
                          setDraft(null);
                        }}
                        className="px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(s)}
                        className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" /> Save Series
                      </button>
                    </div>
                  )}
                </div>

                {isEditing && draft && (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
                    <div>
                      <label className="block font-semibold mb-1">Prefix</label>
                      <input
                        value={draft.prefix}
                        onChange={(e) => setDraft({ ...draft, prefix: e.target.value.toUpperCase() })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Financial Year</label>
                      <input
                        value={draft.financialYear}
                        onChange={(e) => setDraft({ ...draft, financialYear: e.target.value })}
                        placeholder="26-27"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Separator</label>
                      <select
                        value={draft.separator}
                        onChange={(e) => setDraft({ ...draft, separator: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option value="/">Slash (/)</option>
                        <option value="-">Hyphen (-)</option>
                        <option value="">None</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Year Format</label>
                      <select
                        value={draft.yearFormat}
                        onChange={(e) => setDraft({ ...draft, yearFormat: e.target.value as SeriesYearFormat })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option value="FY">Financial Year (26-27)</option>
                        <option value="CY">Calendar Year (2026)</option>
                        <option value="NONE">No Year</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Starting Number</label>
                      <input
                        type="number"
                        min={1}
                        value={draft.startNumber}
                        onChange={(e) => setDraft({ ...draft, startNumber: Math.max(1, Number(e.target.value || 1)) })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Next Running Number</label>
                      <input
                        type="number"
                        min={1}
                        value={draft.nextNumber}
                        onChange={(e) => setDraft({ ...draft, nextNumber: Math.max(1, Number(e.target.value || 1)) })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Padding Digits (0 = 1, 2, 3)</label>
                      <input
                        type="number"
                        min={0}
                        max={8}
                        value={draft.paddingDigits}
                        onChange={(e) => setDraft({ ...draft, paddingDigits: Math.max(0, Math.min(8, Number(e.target.value || 0))) })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Reset Frequency</label>
                      <select
                        value={draft.resetFrequency}
                        onChange={(e) => setDraft({ ...draft, resetFrequency: e.target.value as SeriesResetFrequency })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option value="FINANCIAL_YEAR">Yearly (Financial Year)</option>
                        <option value="CALENDAR_YEAR">Yearly (Calendar Year)</option>
                        <option value="MONTHLY">Monthly</option>
                        <option value="NEVER">Never Reset</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Optional Suffix</label>
                      <input
                        value={draft.suffix}
                        onChange={(e) => setDraft({ ...draft, suffix: e.target.value.toUpperCase() })}
                        placeholder="Optional"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                    </div>
                    <div className="flex items-end pb-1.5">
                      <label className="flex items-center gap-2 font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.isActive}
                          onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })}
                        />
                        Series Active
                      </label>
                    </div>
                    <div className="col-span-2 flex items-end justify-end">
                      <div className="px-3 py-2 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs">
                        Live Preview: <strong className="font-mono text-blue-700 dark:text-blue-300">{livePreview}</strong>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Series Change Audit Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
        <h4 className="font-bold text-xs uppercase tracking-wider text-slate-500 mb-3">
          Number Series Audit History ({auditHistory.length})
        </h4>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2 pr-3">Timestamp</th>
                <th className="py-2 pr-3">Series</th>
                <th className="py-2 pr-3">Admin</th>
                <th className="py-2 pr-3">Old → New</th>
                <th className="py-2">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {auditHistory.slice(0, 20).map((a) => (
                <tr key={a.id}>
                  <td className="py-2 pr-3 whitespace-nowrap">{formatDateTime(a.changedAt)}</td>
                  <td className="py-2 pr-3 font-mono font-semibold">{a.seriesKey}</td>
                  <td className="py-2 pr-3">{a.changedByName}</td>
                  <td className="py-2 pr-3 font-mono text-[11px]">
                    {a.oldValue?.prefix || '—'} ({a.oldValue?.currentNumber ?? '—'}) → {a.newValue?.prefix || '—'} ({a.newValue?.currentNumber ?? '—'})
                  </td>
                  <td className="py-2 text-slate-600 dark:text-slate-300">{a.changeReason || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Custom Document Type Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateCustomSeries}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h4 className="font-bold text-sm">Add New Document Number Series</h4>
              <button type="button" onClick={() => setShowAddModal(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Document Label *</label>
                <input
                  required
                  value={newSeries.label}
                  onChange={(e) => setNewSeries({ ...newSeries, label: e.target.value })}
                  placeholder="e.g. Debit Note Reference"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Series Key *</label>
                <input
                  required
                  value={newSeries.seriesKey}
                  onChange={(e) => setNewSeries({ ...newSeries, seriesKey: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_') })}
                  placeholder="DEBIT_NOTE_REF"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Prefix *</label>
                <input
                  required
                  value={newSeries.prefix}
                  onChange={(e) => setNewSeries({ ...newSeries, prefix: e.target.value.toUpperCase() })}
                  placeholder="MI-DN"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Financial Year</label>
                <input
                  value={newSeries.financialYear}
                  onChange={(e) => setNewSeries({ ...newSeries, financialYear: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Starting Number</label>
                <input
                  type="number"
                  min={1}
                  value={newSeries.startNumber}
                  onChange={(e) => setNewSeries({ ...newSeries, startNumber: Math.max(1, Number(e.target.value || 1)) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Padding (0 = 1, 2, 3)</label>
                <input
                  type="number"
                  min={0}
                  max={8}
                  value={newSeries.paddingDigits}
                  onChange={(e) => setNewSeries({ ...newSeries, paddingDigits: Number(e.target.value || 0) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Reset Frequency</label>
                <select
                  value={newSeries.resetFrequency}
                  onChange={(e) => setNewSeries({ ...newSeries, resetFrequency: e.target.value as SeriesResetFrequency })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="FINANCIAL_YEAR">Financial Year</option>
                  <option value="CALENDAR_YEAR">Calendar Year</option>
                  <option value="MONTHLY">Monthly</option>
                  <option value="NEVER">Never</option>
                </select>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button type="button" onClick={() => setShowAddModal(false)} className="px-3.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold cursor-pointer">
                Create Document Series
              </button>
            </div>
          </form>
        </div>
      )}

      <SensitiveConfirmModal state={confirmState} onClose={() => setConfirmState(null)} />
    </div>
  );
};

// ============================================================================
// 5. FINANCIAL YEAR SETTINGS PANEL
// ============================================================================
export const FinancialYearSettingsPanel: React.FC<{
  onChanged?: () => void;
}> = ({ onChanged }) => {
  const [policy, setPolicy] = useState<FinancialYearPolicySettings | null>(null);
  const [archive, setArchive] = useState<FinancialYearArchiveRow[]>([]);
  const [targetFy, setTargetFy] = useState('26-27');
  const [autoRollover, setAutoRollover] = useState(true);
  const [preserveHistory, setPreserveHistory] = useState(true);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [confirmState, setConfirmState] = useState<SensitiveConfirmState | null>(null);

  const loadFy = async () => {
    setLoading(true);
    try {
      const data = await erpApiFetch<{
        financialYear: FinancialYearPolicySettings;
        archive: FinancialYearArchiveRow[];
      }>('/api/admin/business-config/financial-year');
      setPolicy(data.financialYear);
      setTargetFy(data.financialYear.activeFinancialYear);
      setAutoRollover(data.financialYear.autoRolloverOnApril1);
      setPreserveHistory(data.financialYear.preservePreviousFyHistory);
      setArchive(data.archive || []);
    } catch (e) {
      setBanner({ type: 'err', msg: e instanceof Error ? e.message : 'Failed to load financial year settings.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadFy();
  }, []);

  const handleSaveFy = () => {
    if (!policy) return;
    const isSwitching = targetFy.trim() !== policy.activeFinancialYear;
    setConfirmState({
      title: isSwitching
        ? `Switch Active Financial Year (${policy.activeFinancialYear} → ${targetFy})?`
        : 'Confirm Financial Year Policy Update',
      description: isSwitching
        ? `All Financial-Year document series will safely archive FY ${policy.activeFinancialYear} counters and start clean sequences under FY ${targetFy} (e.g. MI-SO-${targetFy}/1, MI-RN-${targetFy}/1).`
        : 'Update financial year rollover and archival settings.',
      impactNote:
        'Historical orders, receipts, invoices, and ledgers from previous financial years remain 100% untouched and auditable.',
      confirmLabel: isSwitching ? `Switch to FY ${targetFy}` : 'Save FY Policy',
      onConfirm: async (reason) => {
        await erpApiFetch('/api/admin/business-config/financial-year', {
          method: 'PUT',
          body: JSON.stringify({
            activeFinancialYear: targetFy.trim(),
            autoRolloverOnApril1: autoRollover,
            preservePreviousFyHistory: preserveHistory,
            confirmed: true,
            changeReason: reason,
          }),
        });
        setBanner({ type: 'ok', msg: `Financial Year updated to ${targetFy} successfully.` });
        await loadFy();
        onChanged?.();
      },
    });
  };

  if (loading) {
    return <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 rounded-xl border">Loading Financial Year settings...</div>;
  }

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-bold text-base flex items-center gap-2">
              <Calendar className="w-5 h-5 text-violet-600" />
              Financial Year Settings
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Active Financial Year: <strong className="text-violet-700 dark:text-violet-300">{policy?.fullLabel}</strong> ({policy?.activeFinancialYear})
            </p>
          </div>
          <span className="px-3 py-1 rounded-lg bg-violet-100 dark:bg-violet-950/40 text-violet-800 dark:text-violet-200 font-bold text-xs">
            FY {policy?.activeFinancialYear}
          </span>
        </div>

        {banner && (
          <div
            className={`p-3 rounded-xl text-xs font-semibold border ${
              banner.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {banner.msg}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-semibold mb-1">Active Financial Year Code (YY-YY)</label>
            <select
              value={targetFy}
              onChange={(e) => setTargetFy(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono font-bold"
            >
              {['25-26', '26-27', '27-28', '28-29', '29-30'].map((fy) => (
                <option key={fy} value={fy}>
                  FY 20{fy} ({fy})
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end pb-1">
            <label className="flex items-center gap-2 font-semibold cursor-pointer">
              <input type="checkbox" checked={autoRollover} onChange={(e) => setAutoRollover(e.target.checked)} />
              Auto-rollover FY on April 1
            </label>
          </div>
          <div className="flex items-end pb-1">
            <label className="flex items-center gap-2 font-semibold cursor-pointer">
              <input type="checkbox" checked={preserveHistory} onChange={(e) => setPreserveHistory(e.target.checked)} />
              Archive &amp; preserve previous FY series
            </label>
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={handleSaveFy}
            className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-4 h-4" /> Apply Financial Year Settings
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
        <h4 className="font-bold text-xs uppercase tracking-wider text-slate-500 mb-3">
          Archived Financial Year Sequences ({archive.length})
        </h4>
        {archive.length === 0 ? (
          <p className="text-xs text-slate-400">No previous financial year series archived yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-3">Archived FY</th>
                  <th className="py-2 pr-3">Document Series</th>
                  <th className="py-2 pr-3">Prefix</th>
                  <th className="py-2 pr-3">Last Number Issued</th>
                  <th className="py-2 pr-3">Archived By</th>
                  <th className="py-2">Archived At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {archive.map((row) => (
                  <tr key={row.id}>
                    <td className="py-2 pr-3 font-mono font-bold">{row.financialYear}</td>
                    <td className="py-2 pr-3 font-mono font-semibold">{row.seriesKey}</td>
                    <td className="py-2 pr-3 font-mono">{row.prefix}</td>
                    <td className="py-2 pr-3 font-bold">{row.lastIssuedNumber}</td>
                    <td className="py-2 pr-3">{row.archivedBy}</td>
                    <td className="py-2">{formatDateTime(row.archivedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <SensitiveConfirmModal state={confirmState} onClose={() => setConfirmState(null)} />
    </div>
  );
};

// ============================================================================
// 6 & 7. RECEIPT & INVOICE DISPLAY SETTINGS PANELS
// ============================================================================
export const ReceiptAndInvoiceDisplayPanel: React.FC<{
  mode: 'RECEIPT' | 'INVOICE';
  onChanged?: () => void;
}> = ({ mode, onChanged }) => {
  const [receipt, setReceipt] = useState<ReceiptDisplaySettings | null>(null);
  const [invoice, setInvoice] = useState<InvoiceDisplaySettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  useEffect(() => {
    setLoading(true);
    erpApiFetch<{ receiptSettings: ReceiptDisplaySettings; invoiceSettings: InvoiceDisplaySettings }>(
      '/api/admin/business-config/display-settings'
    )
      .then((d) => {
        setReceipt(d.receiptSettings);
        setInvoice(d.invoiceSettings);
      })
      .catch((e) => setBanner({ type: 'err', msg: e instanceof Error ? e.message : 'Failed to load settings.' }))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setBanner(null);
    try {
      const payload =
        mode === 'RECEIPT'
          ? { receiptSettings: receipt, changeReason: 'Updated Receipt Display Settings' }
          : { invoiceSettings: invoice, changeReason: 'Updated Invoice Display Settings' };
      const res = await erpApiFetch<{ receiptSettings: ReceiptDisplaySettings; invoiceSettings: InvoiceDisplaySettings }>(
        '/api/admin/business-config/display-settings',
        { method: 'PUT', body: JSON.stringify(payload) }
      );
      setReceipt(res.receiptSettings);
      setInvoice(res.invoiceSettings);
      setBanner({ type: 'ok', msg: `${mode === 'RECEIPT' ? 'Receipt' : 'Invoice'} display settings saved.` });
      onChanged?.();
    } catch (e) {
      setBanner({ type: 'err', msg: e instanceof Error ? e.message : 'Save failed.' });
    } finally {
      setSaving(false);
    }
  };

  if (loading || !receipt || !invoice) {
    return <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 rounded-xl border">Loading display settings...</div>;
  }

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          {mode === 'RECEIPT' ? <Receipt className="w-5 h-5 text-teal-600" /> : <FileText className="w-5 h-5 text-blue-600" />}
          <div>
            <h3 className="font-bold text-base">
              {mode === 'RECEIPT' ? 'Receipt Display Settings' : 'Invoice Display Settings'}
            </h3>
            <p className="text-slate-500">
              {mode === 'RECEIPT'
                ? 'Configure QR, UPI, bank details, and verification notes displayed on payment receipts.'
                : 'Configure ERP reference display, QR/Bank inclusion, and BUSY Enterprises 21 statutory notice on invoices.'}
            </p>
          </div>
        </div>
      </div>

      {banner && (
        <div
          className={`p-3 rounded-xl font-semibold border ${
            banner.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {banner.msg}
        </div>
      )}

      {mode === 'RECEIPT' ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={receipt.showQrOnReceipt}
                onChange={(e) => setReceipt({ ...receipt, showQrOnReceipt: e.target.checked })}
              />
              <span className="font-semibold">Show Active Payment QR Code on Receipts</span>
            </label>
            <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={receipt.showBankDetailsOnReceipt}
                onChange={(e) => setReceipt({ ...receipt, showBankDetailsOnReceipt: e.target.checked })}
              />
              <span className="font-semibold">Show Official Bank Account Details on Receipts</span>
            </label>
            <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={receipt.showUpiIdOnReceipt}
                onChange={(e) => setReceipt({ ...receipt, showUpiIdOnReceipt: e.target.checked })}
              />
              <span className="font-semibold">Show Official UPI ID on Receipts</span>
            </label>
            <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={receipt.showVerificationDisclaimer}
                onChange={(e) => setReceipt({ ...receipt, showVerificationDisclaimer: e.target.checked })}
              />
              <span className="font-semibold">Show Static QR / Verification Disclaimer</span>
            </label>
          </div>
          <div>
            <label className="block font-semibold mb-1">Receipt Header Subtitle</label>
            <input
              value={receipt.receiptHeaderSubtitle}
              onChange={(e) => setReceipt({ ...receipt, receiptHeaderSubtitle: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Receipt Footer Note</label>
            <textarea
              rows={2}
              value={receipt.receiptFooterNote}
              onChange={(e) => setReceipt({ ...receipt, receiptFooterNote: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="flex items-center gap-2.5 p-3 rounded-xl border border-purple-200 bg-purple-50/40 dark:bg-purple-950/20 cursor-pointer">
              <input
                type="checkbox"
                checked={invoice.busyControlsStatutoryNumbering}
                onChange={(e) => setInvoice({ ...invoice, busyControlsStatutoryNumbering: e.target.checked })}
              />
              <span className="font-semibold">BUSY Enterprises 21 Governs Statutory GST Invoice Numbering</span>
            </label>
            <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={invoice.showErpOrderRefOnInvoice}
                onChange={(e) => setInvoice({ ...invoice, showErpOrderRefOnInvoice: e.target.checked })}
              />
              <span className="font-semibold">Show ERP Sales Order Reference on Invoice</span>
            </label>
            <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={invoice.showQrOnInvoice}
                onChange={(e) => setInvoice({ ...invoice, showQrOnInvoice: e.target.checked })}
              />
              <span className="font-semibold">Show Active Payment QR Code on Invoice</span>
            </label>
            <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={invoice.showBankDetailsOnInvoice}
                onChange={(e) => setInvoice({ ...invoice, showBankDetailsOnInvoice: e.target.checked })}
              />
              <span className="font-semibold">Show Official Firm Bank Details on Invoice</span>
            </label>
          </div>
          <div>
            <label className="block font-semibold mb-1">Invoice Payment Terms Note</label>
            <textarea
              rows={2}
              value={invoice.invoicePaymentTermsNote}
              onChange={(e) => setInvoice({ ...invoice, invoicePaymentTermsNote: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Invoice Footer Disclaimer</label>
            <textarea
              rows={2}
              value={invoice.invoiceFooterDisclaimer}
              onChange={(e) => setInvoice({ ...invoice, invoiceFooterDisclaimer: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </div>
      )}

      <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Display Settings'}
        </button>
      </div>
    </div>
  );
};

// ============================================================================
// 8. CONFIGURATION AUDIT HISTORY PANEL
// ============================================================================
export const BusinessConfigHistoryPanel: React.FC = () => {
  const [logs, setLogs] = useState<BusinessConfigAuditEntry[]>([]);
  const [category, setCategory] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const loadLogs = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (category !== 'ALL') qs.set('category', category);
      if (search.trim()) qs.set('search', search.trim());
      qs.set('limit', '250');
      const data = await erpApiFetch<{ logs: BusinessConfigAuditEntry[] }>(
        `/api/admin/business-config/audit-logs?${qs.toString()}`
      );
      setLogs(data.logs || []);
    } catch {
      setLogs([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLogs();
  }, [category]);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-base flex items-center gap-2">
            <History className="w-5 h-5 text-slate-700 dark:text-slate-200" />
            Business Configuration Audit History
          </h3>
          <p className="text-xs text-slate-500">
            Immutable trail of every gateway, QR code, bank display, number series, financial year, receipt, and invoice setting change (secrets redacted).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="ALL">All Categories</option>
            <option value="PAYMENT_GATEWAY">Payment Gateway</option>
            <option value="QR_CODE">QR Code</option>
            <option value="BANK_ACCOUNT">Bank Account</option>
            <option value="NUMBER_SERIES">Document Number Series</option>
            <option value="FINANCIAL_YEAR">Financial Year</option>
            <option value="RECEIPT_SETTINGS">Receipt Settings</option>
            <option value="INVOICE_SETTINGS">Invoice Settings</option>
          </select>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void loadLogs();
              }}
              placeholder="Search admin, setting, reason..."
              className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <button
            type="button"
            onClick={() => void loadLogs()}
            className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-semibold cursor-pointer"
          >
            Filter
          </button>
        </div>
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-400">Loading audit logs...</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2 pr-3">Date &amp; Time</th>
                <th className="py-2 pr-3">Admin</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Setting / Action</th>
                <th className="py-2 pr-3">Reason</th>
                <th className="py-2">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400">
                    No matching configuration changes found.
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 pr-3 whitespace-nowrap">{formatDateTime(l.createdAt)}</td>
                    <td className="py-2 pr-3 font-semibold">
                      {l.adminName}
                      <span className="block text-[10px] text-slate-400 font-normal">{l.adminUserId}</span>
                    </td>
                    <td className="py-2 pr-3">
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-bold text-[10px]">
                        {l.category}
                      </span>
                    </td>
                    <td className="py-2 pr-3">
                      <div className="font-semibold">{l.settingName}</div>
                      <span className="text-[10px] text-blue-600 font-bold">{l.action}</span>
                    </td>
                    <td className="py-2 pr-3 text-slate-600 dark:text-slate-300 max-w-xs">{l.changeReason || '—'}</td>
                    <td className="py-2 font-mono text-[10px] text-slate-400">{l.ipAddress || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

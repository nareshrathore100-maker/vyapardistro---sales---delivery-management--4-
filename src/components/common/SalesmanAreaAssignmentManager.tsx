import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  Calendar,
  CheckCircle2,
  CheckSquare,
  History,
  Lock,
  MapPin,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Save,
  Search,
  Square,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { isAdminRole } from '../../types';
import { erpApiFetch } from '../../utils/erpApi';
import type {
  BeatAssignmentConflictDto,
  BeatAssignmentDto,
  BeatSystemOverviewPayload,
} from './beatSystemTypes';

interface SalesmanAreaAssignmentManagerProps {
  externalOverview?: BeatSystemOverviewPayload | null;
  onOverviewUpdated?: (overview: BeatSystemOverviewPayload) => void;
}

export const SalesmanAreaAssignmentManager: React.FC<SalesmanAreaAssignmentManagerProps> = ({
  externalOverview,
  onOverviewUpdated,
}) => {
  const { currentUser, refreshBootstrap } = useApp();
  const isAdmin = isAdminRole(currentUser.role);
  const canAssign =
    isAdmin || (currentUser.role === 'BILLER' && currentUser.billerPermissions?.assignSalesmanArea !== false);
  const disabledReason =
    currentUser.billerPermissions?.disabledReasons?.assignSalesmanArea ||
    currentUser.billerPermissions?.disabledReason ||
    'Admin has not enabled Salesman Beat Assignment permission for your Biller account.';

  const [overview, setOverview] = useState<BeatSystemOverviewPayload | null>(externalOverview || null);
  const [loading, setLoading] = useState(!externalOverview);
  const [selectedSalesmanId, setSelectedSalesmanId] = useState('');
  const [selectedBeatIds, setSelectedBeatIds] = useState<string[]>([]);
  const [beatSearch, setBeatSearch] = useState('');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState('');
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [notes, setNotes] = useState('');

  // Live conflict preview from backend
  const [previewLoading, setPreviewLoading] = useState(false);
  const [otherConflicts, setOtherConflicts] = useState<BeatAssignmentConflictDto[]>([]);
  const [sameSalesmanOverlaps, setSameSalesmanOverlaps] = useState<
    Array<{ villageId: string; villageName: string; beatNames: string[] }>
  >([]);
  const [combinedVillages, setCombinedVillages] = useState<
    Array<{ id: string; name: string; pincode: string; district: string; state: string; beatNames: string[] }>
  >([]);

  // Explicit conflict resolution controls
  const [allowSameSalesmanDuplicate, setAllowSameSalesmanDuplicate] = useState(false);
  const [conflictResolution, setConflictResolution] = useState<'' | 'ALLOW_SHARED' | 'TRANSFER_FROM_EXISTING'>('');
  const [conflictReason, setConflictReason] = useState('');

  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [filterSalesmanId, setFilterSalesmanId] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');

  const notify = (text: string, type: 'ok' | 'err' = 'ok') => {
    setBanner({ type, text });
    window.setTimeout(() => setBanner((curr) => (curr?.text === text ? null : curr)), 6000);
  };

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await erpApiFetch<BeatSystemOverviewPayload>('/api/beat-system/overview');
      if (!data || !Array.isArray(data.beats) || !Array.isArray(data.assignments)) {
        throw new Error('Unable to load Beat Assignment data. Please refresh and try again.');
      }
      setOverview(data);
      onOverviewUpdated?.(data);
      setSelectedSalesmanId((prev) => prev || (data.salesmen || []).find((s) => s.status === 'ACTIVE')?.id || '');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load Beat Assignment data.', 'err');
    } finally {
      setLoading(false);
    }
  }, [onOverviewUpdated]);

  useEffect(() => {
    if (externalOverview && Array.isArray(externalOverview.beats)) {
      setOverview(externalOverview);
      setLoading(false);
      setSelectedSalesmanId((prev) => prev || (externalOverview.salesmen || []).find((s) => s.status === 'ACTIVE')?.id || '');
    } else {
      void loadOverview();
    }
  }, [externalOverview, loadOverview]);

  // Live preview of combined villages & conflicts whenever Salesman or Selected Beats change
  useEffect(() => {
    if (!selectedSalesmanId || selectedBeatIds.length === 0) {
      setOtherConflicts([]);
      setSameSalesmanOverlaps([]);
      setCombinedVillages([]);
      setConflictResolution('');
      setAllowSameSalesmanDuplicate(false);
      return;
    }
    let active = true;
    setPreviewLoading(true);
    erpApiFetch<{
      otherSalesmanConflicts: BeatAssignmentConflictDto[];
      sameSalesmanOverlapVillages: Array<{ villageId: string; villageName: string; beatNames: string[] }>;
      combinedVillages: Array<{ id: string; name: string; pincode: string; district: string; state: string; beatNames: string[] }>;
    }>('/api/beat-system/assignments/preview', {
      method: 'POST',
      body: JSON.stringify({ salesmanId: selectedSalesmanId, beatIds: selectedBeatIds }),
    })
      .then((res) => {
        if (!active) return;
        setOtherConflicts(res.otherSalesmanConflicts || []);
        setSameSalesmanOverlaps(res.sameSalesmanOverlapVillages || []);
        setCombinedVillages(res.combinedVillages || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setPreviewLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedSalesmanId, selectedBeatIds]);

  const salesmen = useMemo(() => overview?.salesmen || [], [overview]);
  const activeBeats = useMemo(
    () => (overview?.beats || []).filter((b) => b.status === 'ACTIVE'),
    [overview]
  );

  const filteredBeats = useMemo(() => {
    const q = beatSearch.trim().toLowerCase();
    if (!q) return activeBeats;
    return activeBeats.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.beatCode.toLowerCase().includes(q) ||
        b.villages.some((v) => v.name.toLowerCase().includes(q) || v.pincode.includes(q))
    );
  }, [activeBeats, beatSearch]);

  const selectedSalesmanExistingAssignments = useMemo(
    () =>
      (overview?.assignments || []).filter(
        (a) => a.salesmanId === selectedSalesmanId && a.status === 'ACTIVE'
      ),
    [overview, selectedSalesmanId]
  );

  const filteredAssignments = useMemo(() => {
    return (overview?.assignments || []).filter((a) => {
      if (filterSalesmanId !== 'ALL' && a.salesmanId !== filterSalesmanId) return false;
      if (filterStatus !== 'ALL' && a.status !== filterStatus) return false;
      return true;
    });
  }, [overview, filterSalesmanId, filterStatus]);

  const toggleBeat = (beatId: string) => {
    setSelectedBeatIds((prev) =>
      prev.includes(beatId) ? prev.filter((id) => id !== beatId) : [...prev, beatId]
    );
  };

  const handleSaveAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAssign) return notify(disabledReason, 'err');
    if (!selectedSalesmanId) return notify('Select a Salesman first.', 'err');
    if (selectedBeatIds.length === 0) return notify('Select at least 1 Beat to assign.', 'err');

    if (status === 'ACTIVE' && sameSalesmanOverlaps.length > 0 && !allowSameSalesmanDuplicate) {
      return notify('Duplicate active village detected for this Salesman. Check the authorization exception box to proceed.', 'err');
    }
    if (status === 'ACTIVE' && otherConflicts.length > 0) {
      if (!conflictResolution) {
        return notify('Village conflict detected with another Salesman. Choose a conflict resolution option before saving.', 'err');
      }
      if (!conflictReason.trim()) {
        return notify('Enter an audit reason for resolving the Salesman village conflict.', 'err');
      }
    }

    setSaving(true);
    try {
      const res = await erpApiFetch<{ overview: BeatSystemOverviewPayload }>('/api/beat-system/assignments', {
        method: 'POST',
        body: JSON.stringify({
          salesmanId: selectedSalesmanId,
          beatIds: selectedBeatIds,
          startDate,
          endDate: endDate || undefined,
          status,
          notes: notes.trim() || undefined,
          allowSameSalesmanDuplicate,
          conflictResolution: conflictResolution || undefined,
          conflictReason: conflictReason.trim() || undefined,
        }),
      });
      setOverview(res.overview);
      onOverviewUpdated?.(res.overview);
      await refreshBootstrap();
      const smName = salesmen.find((s) => s.id === selectedSalesmanId)?.name || 'Salesman';
      notify(`Assigned ${selectedBeatIds.length} Beat(s) covering ${combinedVillages.length} village(s) to ${smName}.`);
      setSelectedBeatIds([]);
      setNotes('');
      setConflictResolution('');
      setConflictReason('');
      setAllowSameSalesmanDuplicate(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save Beat Assignment.', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateAssignmentStatus = async (
    assignment: BeatAssignmentDto,
    nextStatus: 'ACTIVE' | 'PAUSED' | 'INACTIVE' | 'ENDED'
  ) => {
    if (!canAssign) return notify(disabledReason, 'err');
    try {
      const res = await erpApiFetch<{ overview: BeatSystemOverviewPayload }>(
        `/api/beat-system/assignments/${assignment.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: nextStatus,
            reason: `Status updated to ${nextStatus} by ${currentUser.name}`,
          }),
        }
      );
      setOverview(res.overview);
      onOverviewUpdated?.(res.overview);
      await refreshBootstrap();
      notify(`Assignment for ${assignment.salesmanName} (${assignment.beatName}) marked ${nextStatus}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Status update failed.', 'err');
    }
  };

  const salesmanHistory = useMemo(
    () => (overview?.history || []).filter((h) => h.entityType === 'ASSIGNMENT' || h.entityType === 'CHANGE_REQUEST').slice(0, 30),
    [overview]
  );

  return (
    <div className="space-y-4 text-xs">
      {/* Header */}
      <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#18243A] flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-[#315FEA]" />
            <span>Salesman Beat Assignment Centre</span>
          </h2>
          <p className="text-[11px] text-[#718096] mt-0.5">
            Assign one or multiple multi-village Beats to a Salesman with live village preview and conflict protection.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview()}
          className="px-3 py-1.5 rounded-lg border border-[#E5EAF1] bg-white text-xs font-semibold text-[#18243A] hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {!canAssign && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900 font-semibold flex items-center gap-2">
          <Lock className="w-4 h-4 shrink-0" />
          <span>{disabledReason}</span>
        </div>
      )}

      {banner && (
        <div
          className={`rounded-xl border px-4 py-3 font-semibold flex items-center gap-2 ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {banner.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Assignment Builder */}
      <form onSubmit={handleSaveAssignment} className="rounded-xl border border-[#E5EAF1] bg-white p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="sm:col-span-2">
            <label className="block font-semibold text-[#18243A] mb-1">1. Select Salesman *</label>
            <select
              value={selectedSalesmanId}
              onChange={(e) => {
                setSelectedSalesmanId(e.target.value);
                setSelectedBeatIds([]);
                setConflictResolution('');
                setConflictReason('');
              }}
              className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs text-[#18243A] font-semibold"
            >
              <option value="">— Select Salesman —</option>
              {salesmen
                .filter((s) => s.status === 'ACTIVE')
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {s.employeeId ? `(${s.employeeId})` : ''}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-[#18243A] mb-1">Start Date *</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 font-mono text-xs"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#18243A] mb-1">End Date (Optional)</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 font-mono text-xs"
            />
          </div>
        </div>

        {/* Existing Active Assignments for Selected Salesman */}
        {selectedSalesmanId && (
          <div className="rounded-lg border border-[#E5EAF1] bg-[#F5F7FB] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] text-[#18243A]">
              <strong>Current Active Assignments:</strong>{' '}
              {selectedSalesmanExistingAssignments.length === 0 ? (
                <span className="text-[#718096]">No active beats assigned yet.</span>
              ) : (
                <span>
                  {selectedSalesmanExistingAssignments
                    .map((a) => `${a.beatName} (${a.villageCount} villages)`)
                    .join(' · ')}
                </span>
              )}
            </div>
            <span className="font-mono text-[11px] font-bold text-[#0F9D91] tabular-nums">
              {selectedSalesmanExistingAssignments.length} Active Beat(s)
            </span>
          </div>
        )}

        {/* Two-Column Multi-Beat Picker & Live Combined Village Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Select One or Multiple Beats */}
          <div className="lg:col-span-7 rounded-xl border border-[#E5EAF1] overflow-hidden flex flex-col">
            <div className="px-3.5 py-2.5 bg-[#F5F7FB] border-b border-[#E5EAF1] flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[#18243A]">
                2. Select One or Multiple Beats ({selectedBeatIds.length} selected)
              </span>
              <div className="relative w-52">
                <Search className="w-3.5 h-3.5 text-[#718096] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={beatSearch}
                  onChange={(e) => setBeatSearch(e.target.value)}
                  placeholder="Search beat or village..."
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white pl-8 pr-2.5 py-1 text-xs"
                />
              </div>
            </div>

            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
              {filteredBeats.length === 0 ? (
                <div className="p-6 text-center text-[#718096]">
                  No active Beats found. Create a Beat in Beat Management first.
                </div>
              ) : (
                filteredBeats.map((b) => {
                  const checked = selectedBeatIds.includes(b.id);
                  const alreadyOwned = selectedSalesmanExistingAssignments.some((a) => a.beatId === b.id);
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => toggleBeat(b.id)}
                      className={`w-full px-3.5 py-2.5 flex items-start justify-between gap-3 text-left transition cursor-pointer ${
                        checked ? 'bg-blue-50/70' : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-[#315FEA] shrink-0 mt-0.5" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <div className="font-bold text-[#18243A] flex flex-wrap items-center gap-1.5">
                            <span>{b.name}</span>
                            <span className="font-mono text-[10px] text-[#718096]">{b.beatCode}</span>
                            {alreadyOwned && (
                              <span className="text-[10px] font-semibold text-[#0F9D91]">Already Assigned</span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#718096] mt-0.5">
                            {b.scheduleSummary} · Next: <span className="font-mono">{b.nextScheduledDate || 'Manual'}</span>
                            {b.assignedSalesmanName && ` · Current: ${b.assignedSalesmanName}`}
                          </div>
                          <div className="text-[11px] text-[#18243A] mt-1 truncate">
                            {b.villages.slice(0, 6).map((v) => v.name).join(', ')}
                            {b.villages.length > 6 ? ` +${b.villages.length - 6} more` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0 font-mono tabular-nums">
                        <div className="font-bold text-[#315FEA]">{b.villages.length} villages</div>
                        <div className="text-[10px] text-[#718096]">{b.totalShops} shops</div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Live Combined Village List & Count */}
          <div className="lg:col-span-5 rounded-xl border border-[#E5EAF1] bg-[#FAFBFD] flex flex-col overflow-hidden">
            <div className="px-3.5 py-2.5 bg-[#F5F7FB] border-b border-[#E5EAF1] flex items-center justify-between">
              <span className="font-bold text-[#18243A] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#0F9D91]" />
                Combined Villages Being Assigned
              </span>
              <span className="font-mono font-bold text-[#0F9D91] tabular-nums">
                {previewLoading ? '...' : `${combinedVillages.length} Villages`}
              </span>
            </div>

            <div className="p-3 max-h-72 overflow-y-auto space-y-1.5 flex-1">
              {combinedVillages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-8 text-[#718096]">
                  <p className="font-semibold text-[#18243A]">Select one or more Beats</p>
                  <p className="text-[11px] mt-0.5">All villages from selected Beats will auto-populate here.</p>
                </div>
              ) : (
                combinedVillages.map((v, idx) => {
                  const hasConflict = otherConflicts.some((c) => c.villageId === v.id);
                  return (
                    <div
                      key={v.id}
                      className={`rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-2 ${
                        hasConflict ? 'border-rose-300 bg-rose-50/70' : 'border-[#E5EAF1] bg-white'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#18243A] truncate">
                          <span className="font-mono text-[10px] text-[#718096] mr-1.5 tabular-nums">{idx + 1}.</span>
                          {v.name}
                        </div>
                        <div className="text-[10px] text-[#718096] truncate">
                          {v.beatNames.join(' + ')} · {v.district}
                        </div>
                      </div>
                      <span className="font-mono text-[10px] font-semibold text-[#18243A] shrink-0 tabular-nums">
                        {v.pincode || '—'}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Same-Salesman Duplicate Village Warning */}
        {sameSalesmanOverlaps.length > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-2 text-amber-950">
            <div className="font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>Duplicate Active Village Detected for Selected Salesman</span>
            </div>
            <div className="text-[11px]">
              {sameSalesmanOverlaps.map((o) => `${o.villageName} (${o.beatNames.join(' & ')})`).join(' · ')}
            </div>
            <label className="flex items-center gap-2 font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={allowSameSalesmanDuplicate}
                onChange={(e) => setAllowSameSalesmanDuplicate(e.target.checked)}
                className="w-4 h-4"
              />
              <span>Authorize duplicate active village exception for this Salesman</span>
            </label>
          </div>
        )}

        {/* Other-Salesman Village Conflict Table (Never Silently Override!) */}
        {otherConflicts.length > 0 && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 space-y-3 text-rose-950">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">
                  Conflict Warning: {otherConflicts.length} Village(s) Already Actively Assigned to Another Salesman
                </div>
                <p className="text-[11px] text-rose-800 mt-0.5">
                  Existing assignments are protected and will not be silently removed. Review the conflict details and explicitly choose how to proceed.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-rose-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead className="bg-rose-100/70 text-rose-900">
                  <tr>
                    <th className="px-3 py-2">Village Name</th>
                    <th className="px-3 py-2">Existing Salesman</th>
                    <th className="px-3 py-2">Existing Beat</th>
                    <th className="px-3 py-2">Assignment Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rose-100">
                  {otherConflicts.map((c, idx) => (
                    <tr key={`${c.villageId}-${c.existingSalesmanId}-${idx}`}>
                      <td className="px-3 py-1.5 font-semibold text-[#18243A]">
                        {c.villageName} {c.pincode ? <span className="font-mono text-[10px] text-[#718096]">({c.pincode})</span> : null}
                      </td>
                      <td className="px-3 py-1.5 font-semibold text-rose-800">{c.existingSalesmanName}</td>
                      <td className="px-3 py-1.5">{c.existingBeatName} ({c.existingBeatCode})</td>
                      <td className="px-3 py-1.5 font-bold text-emerald-700">{c.assignmentStatus}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block font-semibold text-rose-900 mb-1">Authorized Conflict Resolution *</label>
                <select
                  value={conflictResolution}
                  onChange={(e) => setConflictResolution(e.target.value as '' | 'ALLOW_SHARED' | 'TRANSFER_FROM_EXISTING')}
                  className="w-full rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-semibold text-[#18243A]"
                >
                  <option value="">— Choose Resolution Action —</option>
                  <option value="ALLOW_SHARED">Keep Existing &amp; Allow Shared Assignment (Exception)</option>
                  <option value="TRANSFER_FROM_EXISTING">End Conflicting Assignment &amp; Transfer to Selected Salesman</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-rose-900 mb-1">Mandatory Audit Reason *</label>
                <input
                  type="text"
                  value={conflictReason}
                  onChange={(e) => setConflictReason(e.target.value)}
                  placeholder="e.g. Route rebalance approved by Biller"
                  className="w-full rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs text-[#18243A]"
                />
              </div>
            </div>
          </div>
        )}

        {/* Status, Notes & Submit */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end pt-1">
          <div className="sm:col-span-3">
            <label className="block font-semibold text-[#18243A] mb-1">Assignment Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'ACTIVE' | 'INACTIVE')}
              className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs"
            >
              <option value="ACTIVE">Active (Reflect in Salesman Portal)</option>
              <option value="INACTIVE">Inactive (Saved Draft)</option>
            </select>
          </div>
          <div className="sm:col-span-6">
            <label className="block font-semibold text-[#18243A] mb-1">Assignment Notes (Optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional instructions for Salesman..."
              className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs"
            />
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={!canAssign || saving || selectedBeatIds.length === 0}
              className="w-full rounded-lg bg-[#315FEA] text-white py-2 px-4 font-semibold hover:bg-[#254EC9] disabled:opacity-45 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Assignment'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Active & Past Assignments Table */}
      <div className="rounded-xl border border-[#E5EAF1] bg-white overflow-hidden">
        <div className="px-4 py-3 bg-[#F5F7FB] border-b border-[#E5EAF1] flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-[#18243A]">
            All Salesman Beat Assignments ({filteredAssignments.length})
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterSalesmanId}
              onChange={(e) => setFilterSalesmanId(e.target.value)}
              className="rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1 text-xs"
            >
              <option value="ALL">All Salesmen</option>
              {salesmen.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1 text-xs"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="PAUSED">Paused</option>
              <option value="INACTIVE">Inactive</option>
              <option value="ENDED">Ended</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5EAF1] bg-white text-[#718096]">
              <tr>
                <th className="px-3.5 py-2.5">Salesman</th>
                <th className="px-3.5 py-2.5">Assigned Beat</th>
                <th className="px-3.5 py-2.5">Villages</th>
                <th className="px-3.5 py-2.5">Schedule / Next Date</th>
                <th className="px-3.5 py-2.5">Validity</th>
                <th className="px-3.5 py-2.5">Status</th>
                {canAssign && <th className="px-3.5 py-2.5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAssignments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[#718096]">
                    No Beat assignments match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredAssignments.map((a) => (
                  <tr key={a.id} className="hover:bg-[#F5F7FB]">
                    <td className="px-3.5 py-2.5">
                      <div className="font-bold text-[#18243A]">{a.salesmanName}</div>
                      {a.salesmanEmployeeId && (
                        <div className="font-mono text-[10px] text-[#718096]">{a.salesmanEmployeeId}</div>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="font-semibold text-[#18243A]">{a.beatName}</div>
                      <div className="font-mono text-[10px] text-[#718096]">{a.beatCode}</div>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="font-mono font-bold text-[#315FEA] tabular-nums">{a.villageCount} villages</div>
                      <div className="text-[11px] text-[#718096] max-w-xs truncate">
                        {a.villages.map((v) => v.name).join(', ') || '—'}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="text-[#18243A]">{a.scheduleSummary}</div>
                      <div className="font-mono text-[10px] text-[#0F9D91] flex items-center gap-1 mt-0.5">
                        <Calendar className="w-3 h-3" />
                        <span>{a.nextScheduledDate || 'Manual'}</span>
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[11px] tabular-nums text-[#718096]">
                      <div>From {a.startDate}</div>
                      {a.endDate && <div>To {a.endDate}</div>}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <span
                        className={`font-bold text-[11px] ${
                          a.status === 'ACTIVE'
                            ? 'text-emerald-700'
                            : a.status === 'PAUSED'
                            ? 'text-amber-700'
                            : 'text-rose-700'
                        }`}
                      >
                        {a.status}
                      </span>
                    </td>
                    {canAssign && (
                      <td className="px-3.5 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {a.status === 'ACTIVE' ? (
                            <button
                              type="button"
                              onClick={() => void handleUpdateAssignmentStatus(a, 'PAUSED')}
                              className="px-2 py-1 rounded border border-amber-300 bg-amber-50 text-amber-800 font-semibold hover:bg-amber-100 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <PauseCircle className="w-3 h-3" /> Pause
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void handleUpdateAssignmentStatus(a, 'ACTIVE')}
                              className="px-2 py-1 rounded border border-emerald-300 bg-emerald-50 text-emerald-800 font-semibold hover:bg-emerald-100 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <PlayCircle className="w-3 h-3" /> Activate
                            </button>
                          )}
                          {a.status !== 'ENDED' && (
                            <button
                              type="button"
                              onClick={() => void handleUpdateAssignmentStatus(a, 'ENDED')}
                              className="px-2 py-1 rounded border border-rose-200 bg-white text-rose-700 font-semibold hover:bg-rose-50 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <XCircle className="w-3 h-3" /> End
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Assignment Audit History */}
      {salesmanHistory.length > 0 && (
        <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 space-y-2.5">
          <div className="font-bold text-[#18243A] flex items-center gap-2">
            <History className="w-4 h-4 text-[#0F9D91]" />
            <span>Recent Salesman Assignment History ({salesmanHistory.length})</span>
          </div>
          <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
            {salesmanHistory.map((h) => (
              <div key={h.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-[#18243A]">{h.action.replace(/_/g, ' ')}</span>
                  {h.salesmanName && <span className="text-[#718096]"> · {h.salesmanName}</span>}
                  {h.beatName && <span className="text-[#315FEA] font-semibold"> · {h.beatName}</span>}
                  {h.reason && <div className="text-[11px] text-[#718096]">{h.reason} · By {h.actorName}</div>}
                </div>
                <span className="font-mono text-[10px] text-[#718096] tabular-nums">
                  {new Date(h.createdAt).toLocaleString('en-IN')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

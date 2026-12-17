import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckSquare,
  MapPin,
  Save,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { erpApiFetch } from '../../utils/erpApi';
import {
  ALL_WEEKDAYS,
  BEAT_FREQUENCY_OPTIONS,
  previewNextBeatDate,
  type BeatFrequencyType,
  type BeatScheduleConfig,
  type BeatSystemOverviewPayload,
  type MasterBeatDto,
  type MasterVillageDto,
} from './beatSystemTypes';

interface BeatEditorModalProps {
  mode: 'CREATE' | 'EDIT';
  existingBeat?: MasterBeatDto | null;
  villages: MasterVillageDto[];
  salesmen: Array<{ id: string; name: string; employeeId?: string; status: string }>;
  areas: Array<{ id: string; areaName: string }>;
  nextDefaultCode: string;
  onClose: () => void;
  onSaved: (overview: BeatSystemOverviewPayload, message: string) => void;
}

export const BeatEditorModal: React.FC<BeatEditorModalProps> = ({
  mode,
  existingBeat,
  villages,
  salesmen,
  areas,
  nextDefaultCode,
  onClose,
  onSaved,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);

  const [name, setName] = useState(existingBeat?.name || '');
  const [beatCode, setBeatCode] = useState(existingBeat?.beatCode || nextDefaultCode);
  const [areaId, setAreaId] = useState(existingBeat?.areaId || '');
  const [assignedSalesmanId, setAssignedSalesmanId] = useState(existingBeat?.assignedSalesmanId || '');
  const [frequency, setFrequency] = useState<BeatFrequencyType>(existingBeat?.frequency || 'WEEKLY');
  const [startDate, setStartDate] = useState(existingBeat?.startDate || todayIso);
  const [endDate, setEndDate] = useState(existingBeat?.endDate || '');
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE'>(existingBeat?.status || 'ACTIVE');
  const [notes, setNotes] = useState(existingBeat?.notes || '');

  // Schedule detail states
  const [daysOfWeek, setDaysOfWeek] = useState<string[]>(
    existingBeat?.schedule?.daysOfWeek?.length ? existingBeat.schedule.daysOfWeek : ['MONDAY']
  );
  const [monthlyMode, setMonthlyMode] = useState<'DATES' | 'WEEK_DAY'>(
    existingBeat?.schedule?.monthlyMode || 'DATES'
  );
  const [monthlyDatesText, setMonthlyDatesText] = useState<string>(
    (existingBeat?.schedule?.monthlyDates || [1, 15]).join(', ')
  );
  const [monthlyWeek, setMonthlyWeek] = useState<number>(existingBeat?.schedule?.monthlyWeek || 1);
  const [monthlyWeekday, setMonthlyWeekday] = useState<string>(existingBeat?.schedule?.monthlyWeekday || 'MONDAY');
  const [alternateStartWeek, setAlternateStartWeek] = useState<string>(
    existingBeat?.schedule?.alternateStartWeek || existingBeat?.startDate || todayIso
  );
  const [alternateIntervalWeeks, setAlternateIntervalWeeks] = useState<number>(
    existingBeat?.schedule?.alternateIntervalWeeks || 2
  );
  const [customIntervalDays, setCustomIntervalDays] = useState<number>(
    existingBeat?.schedule?.customIntervalDays || 3
  );
  const [customDaysOfWeek, setCustomDaysOfWeek] = useState<string[]>(
    existingBeat?.schedule?.customDaysOfWeek || []
  );
  const [isManualActive, setIsManualActive] = useState<boolean>(
    Boolean(existingBeat?.schedule?.isManualActive)
  );
  const [manualRunDate, setManualRunDate] = useState<string>(
    existingBeat?.schedule?.manualRunDate || ''
  );

  // Multi-village selection (strictly Village Master IDs — ZERO free-text)
  const [selectedVillageIds, setSelectedVillageIds] = useState<string[]>(
    () => existingBeat?.villageIds || []
  );
  const [villageSearch, setVillageSearch] = useState('');
  const [districtFilter, setDistrictFilter] = useState('ALL');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removalWarning, setRemovalWarning] = useState<{
    message: string;
    affectedVillages: Array<{ villageId: string; villageName: string; shopCount: number; hasActiveAssignment: boolean }>;
  } | null>(null);

  // Only Active Villages from Village Master are selectable for new additions
  // (already-attached villages remain visible in EDIT mode so nothing is silently lost)
  const selectableVillages = useMemo(() => {
    const existingIds = new Set(existingBeat?.villageIds || []);
    return villages.filter((v) => v.status === 'ACTIVE' || existingIds.has(v.id));
  }, [villages, existingBeat]);

  const districts = useMemo(
    () => Array.from(new Set(selectableVillages.map((v) => v.district).filter(Boolean))).sort(),
    [selectableVillages]
  );

  const filteredVillages = useMemo(() => {
    const q = villageSearch.trim().toLowerCase();
    return selectableVillages.filter((v) => {
      if (districtFilter !== 'ALL' && v.district !== districtFilter) return false;
      if (!q) return true;
      return `${v.name} ${v.pincode || ''} ${v.district || ''} ${v.state || ''} ${v.villageCode || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [selectableVillages, villageSearch, districtFilter]);

  const selectedVillageObjects = useMemo(() => {
    const map = new Map(villages.map((v) => [v.id, v]));
    return selectedVillageIds.map((id) => map.get(id)).filter((x): x is MasterVillageDto => Boolean(x));
  }, [selectedVillageIds, villages]);

  const scheduleObj: BeatScheduleConfig = useMemo(() => {
    const parsedMonthlyDates = monthlyDatesText
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 31);
    return {
      daysOfWeek: frequency === 'WEEKLY' || frequency === 'ALTERNATE_WEEK' ? daysOfWeek : undefined,
      monthlyMode: frequency === 'MONTHLY' ? monthlyMode : undefined,
      monthlyDates: frequency === 'MONTHLY' && monthlyMode === 'DATES' ? (parsedMonthlyDates.length ? parsedMonthlyDates : [1]) : undefined,
      monthlyWeek: frequency === 'MONTHLY' && monthlyMode === 'WEEK_DAY' ? monthlyWeek : undefined,
      monthlyWeekday: frequency === 'MONTHLY' && monthlyMode === 'WEEK_DAY' ? monthlyWeekday : undefined,
      alternateStartWeek: frequency === 'ALTERNATE_WEEK' ? alternateStartWeek : undefined,
      alternateIntervalWeeks: frequency === 'ALTERNATE_WEEK' ? alternateIntervalWeeks : undefined,
      customIntervalDays: frequency === 'CUSTOM' ? customIntervalDays : undefined,
      customDaysOfWeek: frequency === 'CUSTOM' ? customDaysOfWeek : undefined,
      isManualActive: frequency === 'MANUAL' ? isManualActive : undefined,
      manualRunDate: frequency === 'MANUAL' && manualRunDate ? manualRunDate : undefined,
    };
  }, [
    frequency,
    daysOfWeek,
    monthlyMode,
    monthlyDatesText,
    monthlyWeek,
    monthlyWeekday,
    alternateStartWeek,
    alternateIntervalWeeks,
    customIntervalDays,
    customDaysOfWeek,
    isManualActive,
    manualRunDate,
  ]);

  const nextScheduledPreview = useMemo(
    () => previewNextBeatDate(frequency, scheduleObj, startDate, endDate || undefined),
    [frequency, scheduleObj, startDate, endDate]
  );

  const toggleVillage = (villageId: string) => {
    setError(null);
    setRemovalWarning(null);
    setSelectedVillageIds((prev) =>
      prev.includes(villageId) ? prev.filter((id) => id !== villageId) : [...prev, villageId]
    );
  };

  const selectAllFiltered = () => {
    setError(null);
    setRemovalWarning(null);
    setSelectedVillageIds((prev) => {
      const set = new Set(prev);
      filteredVillages.forEach((v) => {
        if (v.status === 'ACTIVE') set.add(v.id);
      });
      return Array.from(set);
    });
  };

  const clearAllSelected = () => {
    setError(null);
    setRemovalWarning(null);
    setSelectedVillageIds([]);
  };

  const toggleDay = (dayKey: string, target: 'MAIN' | 'CUSTOM') => {
    if (target === 'MAIN') {
      setDaysOfWeek((prev) => (prev.includes(dayKey) ? prev.filter((d) => d !== dayKey) : [...prev, dayKey]));
    } else {
      setCustomDaysOfWeek((prev) => (prev.includes(dayKey) ? prev.filter((d) => d !== dayKey) : [...prev, dayKey]));
    }
  };

  const submitBeat = async (confirmVillageRemoval = false) => {
    setError(null);
    if (!name.trim()) {
      setError('Beat Name is required.');
      return;
    }
    if (selectedVillageIds.length === 0) {
      setError('Please select at least 1 active village from Village Master before saving.');
      return;
    }
    if (frequency === 'WEEKLY' && daysOfWeek.length === 0) {
      setError('Select at least one weekday for Weekly Beat schedule.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        beatCode: beatCode.trim().toUpperCase(),
        areaId: areaId || undefined,
        assignedSalesmanId: assignedSalesmanId || undefined,
        frequency,
        schedule: scheduleObj,
        startDate,
        endDate: endDate || undefined,
        status,
        notes: notes.trim() || undefined,
        villageIds: Array.from(new Set(selectedVillageIds)),
        confirmVillageRemoval,
      };

      const url = mode === 'EDIT' && existingBeat ? `/api/beat-system/beats/${existingBeat.id}` : '/api/beat-system/beats';
      const method = mode === 'EDIT' ? 'PATCH' : 'POST';

      const resp = await fetch(url, {
        method,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await resp.json().catch(() => ({}));

      if (resp.status === 409 && data?.requiresRemovalConfirmation) {
        setRemovalWarning({
          message: data.error || 'Removing selected villages affects active shops or assignments.',
          affectedVillages: data.affectedVillages || [],
        });
        setSaving(false);
        return;
      }

      if (!resp.ok) {
        setError(data?.error || 'Failed to save Beat.');
        setSaving(false);
        return;
      }

      onSaved(
        data.overview,
        mode === 'EDIT'
          ? `Beat "${name.trim()}" updated with ${selectedVillageIds.length} village(s).`
          : `Beat "${name.trim()}" created with ${selectedVillageIds.length} village(s).`
      );
    } catch (err) {
      // Fallback via erpApiFetch if needed
      try {
        const res = await erpApiFetch<{ overview: BeatSystemOverviewPayload }>(
          mode === 'EDIT' && existingBeat ? `/api/beat-system/beats/${existingBeat.id}` : '/api/beat-system/beats',
          {
            method: mode === 'EDIT' ? 'PATCH' : 'POST',
            body: JSON.stringify({
              name: name.trim(),
              beatCode: beatCode.trim().toUpperCase(),
              areaId: areaId || undefined,
              assignedSalesmanId: assignedSalesmanId || undefined,
              frequency,
              schedule: scheduleObj,
              startDate,
              endDate: endDate || undefined,
              status,
              notes: notes.trim() || undefined,
              villageIds: Array.from(new Set(selectedVillageIds)),
              confirmVillageRemoval,
            }),
          }
        );
        onSaved(res.overview, `Beat "${name.trim()}" saved.`);
      } catch (e2) {
        setError(e2 instanceof Error ? e2.message : err instanceof Error ? err.message : 'Unable to save Beat.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-5xl rounded-xl border border-[#E5EAF1] bg-white shadow-2xl overflow-hidden my-auto max-h-[94vh] flex flex-col">
        {/* Top Bar */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#111C35] text-white shrink-0">
          <div>
            <h3 className="text-sm font-bold">
              {mode === 'EDIT' ? `Edit Beat — ${existingBeat?.name}` : 'Create New Beat (Multi-Village Route)'}
            </h3>
            <p className="text-[11px] text-slate-300">
              Attach 5, 10, 20+ saved villages from Village Master with a live repeat schedule
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-rose-800 font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {removalWarning && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 space-y-2.5 text-amber-950">
              <div className="flex items-start gap-2 font-bold">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <div>Confirm Village Removal Warning</div>
                  <p className="font-normal text-[11px] mt-0.5">{removalWarning.message}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {removalWarning.affectedVillages.map((av) => (
                  <span key={av.villageId} className="px-2 py-0.5 rounded bg-white border border-amber-300 text-[11px] font-semibold">
                    {av.villageName} · {av.shopCount} shop(s)
                  </span>
                ))}
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void submitBeat(true)}
                  className="px-3.5 py-1.5 rounded-lg bg-amber-700 text-white font-semibold hover:bg-amber-800 cursor-pointer"
                >
                  Confirm &amp; Remove Safely
                </button>
                <button
                  type="button"
                  onClick={() => setRemovalWarning(null)}
                  className="px-3 py-1.5 rounded-lg border border-amber-400 bg-white text-amber-900 font-semibold cursor-pointer"
                >
                  Keep Villages
                </button>
              </div>
            </div>
          )}

          {/* Section 1: Core Beat Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-[#18243A] mb-1">1. Beat Name *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Sojat Rural Beat 1"
                className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs text-[#18243A] focus:outline-none focus:border-[#315FEA]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#18243A] mb-1">2. Beat Code (Unique) *</label>
              <input
                type="text"
                value={beatCode}
                onChange={(e) => setBeatCode(e.target.value.toUpperCase())}
                placeholder="BEAT-001"
                className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 font-mono text-xs text-[#18243A] focus:outline-none focus:border-[#315FEA]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#18243A] mb-1">Beat Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'ACTIVE' | 'INACTIVE')}
                className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs text-[#18243A] bg-white"
              >
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#18243A] mb-1">Assigned Salesman (Optional)</label>
              <select
                value={assignedSalesmanId}
                onChange={(e) => setAssignedSalesmanId(e.target.value)}
                className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs text-[#18243A] bg-white"
              >
                <option value="">— Assign Later in Assignment Centre —</option>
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
              <label className="block font-semibold text-[#18243A] mb-1">Parent Area (Optional)</label>
              <select
                value={areaId}
                onChange={(e) => setAreaId(e.target.value)}
                className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs text-[#18243A] bg-white"
              >
                <option value="">— No Area Filter —</option>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.areaName}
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
                className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 font-mono text-xs text-[#18243A]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#18243A] mb-1">End Date (Optional)</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 font-mono text-xs text-[#18243A]"
              />
            </div>
          </div>

          {/* Section 2: Frequency & Repeat Schedule */}
          <div className="rounded-xl border border-[#E5EAF1] bg-[#F5F7FB] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-[#18243A]">
                <Calendar className="w-4 h-4 text-[#315FEA]" />
                <span>Beat Frequency &amp; Repeat Schedule</span>
              </div>
              <div className="text-[11px] font-semibold text-[#0F9D91] font-mono tabular-nums">
                Next Scheduled Beat Date: {nextScheduledPreview}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              {BEAT_FREQUENCY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setFrequency(opt.value)}
                  className={`px-3 py-2 rounded-lg border text-left transition cursor-pointer ${
                    frequency === opt.value
                      ? 'bg-[#315FEA] border-[#315FEA] text-white'
                      : 'bg-white border-[#E5EAF1] text-[#18243A] hover:border-slate-300'
                  }`}
                >
                  <div className="font-bold text-xs">{opt.label}</div>
                  <div className={`text-[10px] mt-0.5 ${frequency === opt.value ? 'text-blue-100' : 'text-[#718096]'}`}>
                    {opt.desc}
                  </div>
                </button>
              ))}
            </div>

            {/* Frequency-specific controls */}
            {frequency === 'WEEKLY' && (
              <div className="pt-1 space-y-1.5">
                <label className="block text-[11px] font-semibold text-[#18243A]">Select Weekly Repeat Days *</label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_WEEKDAYS.map((d) => {
                    const checked = daysOfWeek.includes(d.key);
                    return (
                      <button
                        key={d.key}
                        type="button"
                        onClick={() => toggleDay(d.key, 'MAIN')}
                        className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                          checked
                            ? 'bg-[#111C35] border-[#111C35] text-white'
                            : 'bg-white border-[#E5EAF1] text-[#18243A] hover:bg-slate-50'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {frequency === 'MONTHLY' && (
              <div className="pt-1 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#18243A] mb-1">Monthly Rule</label>
                  <select
                    value={monthlyMode}
                    onChange={(e) => setMonthlyMode(e.target.value as 'DATES' | 'WEEK_DAY')}
                    className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs"
                  >
                    <option value="DATES">Specific Dates of Month</option>
                    <option value="WEEK_DAY">Specific Week &amp; Weekday</option>
                  </select>
                </div>
                {monthlyMode === 'DATES' ? (
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-[#18243A] mb-1">
                      Day Numbers (1–31, comma separated e.g. 1, 15)
                    </label>
                    <input
                      type="text"
                      value={monthlyDatesText}
                      onChange={(e) => setMonthlyDatesText(e.target.value)}
                      placeholder="1, 15"
                      className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 font-mono text-xs"
                    />
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#18243A] mb-1">Week of Month</label>
                      <select
                        value={monthlyWeek}
                        onChange={(e) => setMonthlyWeek(Number(e.target.value))}
                        className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs"
                      >
                        <option value={1}>1st Week</option>
                        <option value={2}>2nd Week</option>
                        <option value={3}>3rd Week</option>
                        <option value={4}>4th Week</option>
                        <option value={5}>Last Week</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#18243A] mb-1">Weekday</label>
                      <select
                        value={monthlyWeekday}
                        onChange={(e) => setMonthlyWeekday(e.target.value)}
                        className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs"
                      >
                        {ALL_WEEKDAYS.map((d) => (
                          <option key={d.key} value={d.key}>{d.label}</option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
              </div>
            )}

            {frequency === 'ALTERNATE_WEEK' && (
              <div className="pt-1 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#18243A] mb-1">Starting Week Date</label>
                    <input
                      type="date"
                      value={alternateStartWeek}
                      onChange={(e) => setAlternateStartWeek(e.target.value)}
                      className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#18243A] mb-1">Repeat Every (Weeks)</label>
                    <input
                      type="number"
                      min={2}
                      max={8}
                      value={alternateIntervalWeeks}
                      onChange={(e) => setAlternateIntervalWeeks(Math.max(2, Number(e.target.value || 2)))}
                      className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 font-mono text-xs tabular-nums"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_WEEKDAYS.map((d) => {
                    const checked = daysOfWeek.includes(d.key);
                    return (
                      <button
                        key={d.key}
                        type="button"
                        onClick={() => toggleDay(d.key, 'MAIN')}
                        className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
                          checked ? 'bg-[#111C35] border-[#111C35] text-white' : 'bg-white border-[#E5EAF1] text-[#18243A]'
                        }`}
                      >
                        {d.short}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {frequency === 'CUSTOM' && (
              <div className="pt-1 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#18243A] mb-1">Repeat Interval (Days)</label>
                    <input
                      type="number"
                      min={1}
                      max={90}
                      value={customIntervalDays}
                      onChange={(e) => setCustomIntervalDays(Math.max(1, Number(e.target.value || 1)))}
                      className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 font-mono text-xs tabular-nums"
                    />
                  </div>
                  <div className="text-[11px] text-[#718096] flex items-end pb-1.5">
                    Optional: Also restrict custom interval to specific weekdays below.
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_WEEKDAYS.map((d) => {
                    const checked = customDaysOfWeek.includes(d.key);
                    return (
                      <button
                        key={d.key}
                        type="button"
                        onClick={() => toggleDay(d.key, 'CUSTOM')}
                        className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
                          checked ? 'bg-[#111C35] border-[#111C35] text-white' : 'bg-white border-[#E5EAF1] text-[#18243A]'
                        }`}
                      >
                        {d.short}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {frequency === 'MANUAL' && (
              <div className="pt-1 grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <label className="flex items-center gap-2 font-semibold text-[#18243A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isManualActive}
                    onChange={(e) => setIsManualActive(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300"
                  />
                  <span>Activate Beat Manually Right Now</span>
                </label>
                <div>
                  <label className="block text-[11px] font-semibold text-[#18243A] mb-1">Optional Scheduled Run Date</label>
                  <input
                    type="date"
                    value={manualRunDate}
                    onChange={(e) => setManualRunDate(e.target.value)}
                    className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 font-mono text-xs"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Section 3: MULTI-VILLAGE SELECTOR (FROM VILLAGE MASTER ONLY) */}
          <div className="rounded-xl border border-[#E5EAF1] bg-white overflow-hidden">
            <div className="px-4 py-3 bg-[#F5F7FB] border-b border-[#E5EAF1] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#0F9D91]" />
                <div>
                  <div className="font-bold text-[#18243A]">
                    3. Select Multiple Villages from Village Master *
                  </div>
                  <div className="text-[11px] text-[#718096]">
                    Only saved Active Villages can be attached. Add 5, 10, 20+ villages to this Beat.
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-[#315FEA] tabular-nums">
                  {selectedVillageIds.length} Selected
                </span>
                <button
                  type="button"
                  onClick={selectAllFiltered}
                  className="px-2.5 py-1 rounded-lg border border-[#E5EAF1] bg-white font-semibold text-[#18243A] hover:bg-slate-50 cursor-pointer"
                >
                  Select All Filtered ({filteredVillages.filter((v) => v.status === 'ACTIVE').length})
                </button>
                <button
                  type="button"
                  onClick={clearAllSelected}
                  disabled={selectedVillageIds.length === 0}
                  className="px-2.5 py-1 rounded-lg border border-rose-200 bg-white font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-40 cursor-pointer"
                >
                  Clear Selection
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#E5EAF1]">
              {/* Left: Searchable Village Checkbox List */}
              <div className="lg:col-span-7 p-3.5 space-y-2.5">
                <div className="flex flex-wrap gap-2">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="w-3.5 h-3.5 text-[#718096] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={villageSearch}
                      onChange={(e) => setVillageSearch(e.target.value)}
                      placeholder="Search village by name or PIN Code..."
                      className="w-full rounded-lg border border-[#E5EAF1] pl-8 pr-3 py-1.5 text-xs text-[#18243A]"
                    />
                  </div>
                  <select
                    value={districtFilter}
                    onChange={(e) => setDistrictFilter(e.target.value)}
                    className="rounded-lg border border-[#E5EAF1] px-2.5 py-1.5 text-xs bg-white text-[#18243A]"
                  >
                    <option value="ALL">All Districts</option>
                    {districts.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>

                {filteredVillages.length === 0 ? (
                  <div className="py-8 text-center text-[#718096]">
                    No active villages match your search. Add villages in Village Master first.
                  </div>
                ) : (
                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-[#E5EAF1] rounded-lg">
                    {filteredVillages.map((v) => {
                      const isChecked = selectedVillageIds.includes(v.id);
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => toggleVillage(v.id)}
                          className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition cursor-pointer ${
                            isChecked ? 'bg-blue-50/70' : 'bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {isChecked ? (
                              <CheckSquare className="w-4 h-4 text-[#315FEA] shrink-0" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-400 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-[#18243A] truncate">
                                {v.name}
                                {v.status === 'INACTIVE' && (
                                  <span className="ml-1.5 text-[10px] text-rose-600">(Inactive)</span>
                                )}
                              </div>
                              <div className="text-[11px] text-[#718096]">
                                {v.district}, {v.state} · {v.shopCount} shop(s)
                              </div>
                            </div>
                          </div>
                          <div className="font-mono text-[11px] font-semibold text-[#18243A] shrink-0 tabular-nums">
                            {v.pincode || 'No PIN'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Right: Selected Villages Preview & Removable List */}
              <div className="lg:col-span-5 p-3.5 bg-[#FAFBFD] flex flex-col">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-bold text-[#18243A]">
                    Selected Villages ({selectedVillageObjects.length})
                  </span>
                  <span className="text-[11px] text-[#718096]">
                    Total Shops: {selectedVillageObjects.reduce((s, v) => s + v.shopCount, 0)}
                  </span>
                </div>

                {selectedVillageObjects.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center py-8 text-[#718096] border border-dashed border-[#E5EAF1] rounded-lg">
                    <MapPin className="w-5 h-5 mb-1.5 text-slate-400" />
                    <p className="font-semibold text-[#18243A]">No villages selected yet</p>
                    <p className="text-[11px] mt-0.5">Tick checkboxes on the left to add villages to this Beat.</p>
                  </div>
                ) : (
                  <div className="max-h-64 overflow-y-auto space-y-1.5 pr-0.5">
                    {selectedVillageObjects.map((v, idx) => (
                      <div
                        key={v.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[10px] text-[#718096] w-5 tabular-nums">
                            {idx + 1}.
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-[#18243A] truncate">{v.name}</div>
                            <div className="text-[10px] text-[#718096] font-mono tabular-nums">
                              PIN {v.pincode || '—'} · {v.district}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleVillage(v.id)}
                          className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                          title={`Remove ${v.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block font-semibold text-[#18243A] mb-1">Route Notes / Remarks (Optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional instructions for Salesman or route timing..."
              className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs text-[#18243A]"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-[#F5F7FB] border-t border-[#E5EAF1] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] text-[#718096] flex items-center gap-2">
            <Check className="w-3.5 h-3.5 text-[#0F9D91]" />
            <span>
              <strong className="text-[#18243A]">{selectedVillageIds.length}</strong> village(s) · Next date:{' '}
              <strong className="font-mono text-[#18243A]">{nextScheduledPreview}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#E5EAF1] bg-white text-xs font-semibold text-[#18243A] hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void submitBeat(false)}
              className="px-4 py-2 rounded-lg bg-[#315FEA] text-white text-xs font-semibold hover:bg-[#254EC9] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : mode === 'EDIT' ? 'Save Beat Changes' : 'Create Beat'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

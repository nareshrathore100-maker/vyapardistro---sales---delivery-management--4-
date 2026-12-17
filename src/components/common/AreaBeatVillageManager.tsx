import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Edit,
  Eye,
  History,
  Lock,
  MapPin,
  MessageSquare,
  Plus,
  RefreshCw,
  Save,
  Search,
  Store,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AreaRecord, isAdminRole } from '../../types';
import { erpApiFetch } from '../../utils/erpApi';
import { BulkImportModal } from './BulkImportModal';
import { BeatEditorModal } from './BeatEditorModal';
import { SalesmanAreaAssignmentManager } from './SalesmanAreaAssignmentManager';
import {
  BEAT_FREQUENCY_OPTIONS,
  type BeatChangeRequestDto,
  type BeatSystemOverviewPayload,
  type MasterBeatDto,
  type MasterVillageDto,
} from './beatSystemTypes';

export type TerritoryScreenTab =
  | 'BEAT_OVERVIEW'
  | 'VILLAGES'
  | 'BEATS'
  | 'ASSIGNMENT'
  | 'CHANGE_REQUESTS'
  | 'HISTORY'
  | 'AREAS';

interface AreaBeatVillageManagerProps {
  initialTab?: TerritoryScreenTab;
}

export const AreaBeatVillageManager: React.FC<AreaBeatVillageManagerProps> = ({
  initialTab = 'BEAT_OVERVIEW',
}) => {
  const {
    currentUser,
    areas,
    retailers,
    users,
    createArea,
    updateArea,
    toggleAreaStatus,
    refreshBootstrap,
  } = useApp();

  const isAdmin = isAdminRole(currentUser.role);
  const canManageAbv =
    isAdmin || (currentUser.role === 'BILLER' && currentUser.billerPermissions?.manageAreasBeatsVillages !== false);
  const disabledReason =
    currentUser.billerPermissions?.disabledReasons?.manageAreasBeatsVillages ||
    currentUser.billerPermissions?.disabledReason ||
    'Admin has not enabled Area, Beat & Village Management permission for your Biller account.';

  const [tab, setTab] = useState<TerritoryScreenTab>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const [overview, setOverview] = useState<BeatSystemOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Filters
  const [villageSearch, setVillageSearch] = useState('');
  const [villageStatusFilter, setVillageStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  const [beatSearch, setBeatSearch] = useState('');
  const [beatVillageFilter, setBeatVillageFilter] = useState('ALL');
  const [beatSalesmanFilter, setBeatSalesmanFilter] = useState('ALL');
  const [beatFrequencyFilter, setBeatFrequencyFilter] = useState('ALL');
  const [beatStatusFilter, setBeatStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'VILLAGE' | 'BEAT' | 'ASSIGNMENT' | 'CHANGE_REQUEST'>('ALL');

  // Modals & Drawers
  const [villageModal, setVillageModal] = useState<{ mode: 'CREATE' | 'EDIT'; target?: MasterVillageDto } | null>(null);
  const [vForm, setVForm] = useState({
    name: '',
    pincode: '',
    district: 'Pali',
    state: 'Rajasthan',
    tehsil: '',
    areaId: '',
    status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE',
    notes: '',
  });
  const [savingVillage, setSavingVillage] = useState(false);

  const [beatEditor, setBeatEditor] = useState<{ mode: 'CREATE' | 'EDIT'; target?: MasterBeatDto } | null>(null);
  const [beatDetail, setBeatDetail] = useState<MasterBeatDto | null>(null);
  const [showBulkVillageModal, setShowBulkVillageModal] = useState(false);
  const [shopsDrawer, setShopsDrawer] = useState<{ title: string; shops: typeof retailers } | null>(null);

  // Change Request Review Modal
  const [reviewTarget, setReviewTarget] = useState<{
    req: BeatChangeRequestDto;
    action: 'APPROVE' | 'REJECT' | 'CLARIFICATION_REQUIRED';
  } | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  // Area Modal (preserved)
  const [areaModalOpen, setAreaModalOpen] = useState(false);
  const [editingArea, setEditingArea] = useState<AreaRecord | null>(null);
  const [areaForm, setAreaForm] = useState({
    areaName: '',
    areaCode: '',
    district: 'Pali',
    cityTown: '',
    description: '',
    isActive: true,
    assignedSalesmanId: '',
    backupSalesmanId: '',
    assignedDeliveryBoyId: '',
    deliveryRouteName: '',
  });

  const notify = (text: string, type: 'ok' | 'err' = 'ok') => {
    setBanner({ type, text });
    window.setTimeout(() => setBanner((curr) => (curr?.text === text ? null : curr)), 6000);
  };

  const applyOverviewSafe = useCallback((next: BeatSystemOverviewPayload | null | undefined) => {
    if (next && Array.isArray(next.villages) && Array.isArray(next.beats)) {
      setOverview({
        ...next,
        villages: Array.isArray(next.villages) ? next.villages : [],
        beats: Array.isArray(next.beats) ? next.beats : [],
        assignments: Array.isArray(next.assignments) ? next.assignments : [],
        changeRequests: Array.isArray(next.changeRequests) ? next.changeRequests : [],
        history: Array.isArray(next.history) ? next.history : [],
        salesmen: Array.isArray(next.salesmen) ? next.salesmen : [],
      });
    }
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await erpApiFetch<BeatSystemOverviewPayload>('/api/beat-system/overview');
      if (!data || !Array.isArray(data.villages) || !Array.isArray(data.beats)) {
        throw new Error('Beat & Village data could not be loaded. Please click Refresh.');
      }
      applyOverviewSafe(data);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load Beat & Village master data.', 'err');
    } finally {
      setLoading(false);
    }
  }, [applyOverviewSafe]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const safeAreas = useMemo(() => (Array.isArray(areas) ? areas : []), [areas]);
  const safeRetailers = useMemo(() => (Array.isArray(retailers) ? retailers : []), [retailers]);
  const safeUsers = useMemo(() => (Array.isArray(users) ? users : []), [users]);
  const villages = useMemo(() => (Array.isArray(overview?.villages) ? overview.villages : []), [overview]);
  const beats = useMemo(() => (Array.isArray(overview?.beats) ? overview.beats : []), [overview]);
  const assignments = useMemo(() => (Array.isArray(overview?.assignments) ? overview.assignments : []), [overview]);
  const changeRequests = useMemo(() => (Array.isArray(overview?.changeRequests) ? overview.changeRequests : []), [overview]);
  const history = useMemo(() => (Array.isArray(overview?.history) ? overview.history : []), [overview]);
  const salesmen = useMemo(() => (Array.isArray(overview?.salesmen) ? overview.salesmen : []), [overview]);
  const deliveryBoys = useMemo(() => safeUsers.filter((u) => u.role === 'DELIVERY_BOY' && u.status === 'ACTIVE'), [safeUsers]);
  const activeAssignmentCount = useMemo(
    () => assignments.filter((a) => a.status === 'ACTIVE').length,
    [assignments]
  );

  const pendingChangeReqCount = useMemo(
    () => changeRequests.filter((r) => r.status === 'PENDING' || r.status === 'CLARIFICATION_REQUIRED').length,
    [changeRequests]
  );

  // Filtered Village Master
  const filteredVillages = useMemo(() => {
    const q = villageSearch.trim().toLowerCase();
    return villages.filter((v) => {
      if (villageStatusFilter !== 'ALL' && v.status !== villageStatusFilter) return false;
      if (!q) return true;
      return `${v.name} ${v.pincode} ${v.district} ${v.state} ${v.villageCode} ${v.tehsil || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [villages, villageSearch, villageStatusFilter]);

  // Filtered Beats
  const filteredBeats = useMemo(() => {
    const q = beatSearch.trim().toLowerCase();
    return beats.filter((b) => {
      if (beatStatusFilter !== 'ALL' && b.status !== beatStatusFilter) return false;
      if (beatFrequencyFilter !== 'ALL' && b.frequency !== beatFrequencyFilter) return false;
      if (beatSalesmanFilter !== 'ALL') {
        const matchesSm =
          b.assignedSalesmanId === beatSalesmanFilter ||
          b.activeSalesmen.some((s) => s.salesmanId === beatSalesmanFilter);
        if (!matchesSm) return false;
      }
      if (beatVillageFilter !== 'ALL' && !b.villageIds.includes(beatVillageFilter)) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.beatCode.toLowerCase().includes(q) ||
        (b.assignedSalesmanName || '').toLowerCase().includes(q) ||
        b.villages.some((v) => v.name.toLowerCase().includes(q) || v.pincode.includes(q))
      );
    });
  }, [beats, beatSearch, beatVillageFilter, beatSalesmanFilter, beatFrequencyFilter, beatStatusFilter]);

  const filteredHistory = useMemo(
    () => history.filter((h) => historyFilter === 'ALL' || h.entityType === historyFilter),
    [history, historyFilter]
  );

  // Village Master Actions
  const openCreateVillage = () => {
    setVForm({
      name: '',
      pincode: '',
      district: 'Pali',
      state: 'Rajasthan',
      tehsil: '',
      areaId: areas[0]?.id || '',
      status: 'ACTIVE',
      notes: '',
    });
    setVillageModal({ mode: 'CREATE' });
  };

  const openEditVillage = (v: MasterVillageDto) => {
    setVForm({
      name: v.name,
      pincode: v.pincode || '',
      district: v.district || '',
      state: v.state || 'Rajasthan',
      tehsil: v.tehsil || '',
      areaId: v.areaId || '',
      status: v.status,
      notes: v.notes || '',
    });
    setVillageModal({ mode: 'EDIT', target: v });
  };

  const handleSaveVillage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageAbv) return notify(disabledReason, 'err');
    if (!vForm.name.trim() || !vForm.district.trim()) {
      return notify('Village Name and District are required.', 'err');
    }
    const cleanPin = vForm.pincode.replace(/\D/g, '');
    if (cleanPin && cleanPin.length !== 6) {
      return notify('PIN Code must be 6 digits.', 'err');
    }
    setSavingVillage(true);
    try {
      const isEdit = villageModal?.mode === 'EDIT' && villageModal.target;
      const res = await erpApiFetch<{ overview: BeatSystemOverviewPayload }>(
        isEdit ? `/api/beat-system/villages/${villageModal.target!.id}` : '/api/beat-system/villages',
        {
          method: isEdit ? 'PATCH' : 'POST',
          body: JSON.stringify({
            name: vForm.name.trim(),
            pincode: cleanPin,
            district: vForm.district.trim(),
            state: vForm.state.trim() || 'Rajasthan',
            tehsil: vForm.tehsil.trim() || undefined,
            areaId: vForm.areaId || undefined,
            status: vForm.status,
            notes: vForm.notes.trim() || undefined,
          }),
        }
      );
      applyOverviewSafe(res?.overview);
      await refreshBootstrap();
      notify(`Village "${vForm.name.trim()}" ${isEdit ? 'updated' : 'saved'} in Village Master.`);
      setVillageModal(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save village.', 'err');
    } finally {
      setSavingVillage(false);
    }
  };

  const handleToggleVillageStatus = async (v: MasterVillageDto) => {
    if (!canManageAbv) return notify(disabledReason, 'err');
    const nextStatus = v.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      const res = await erpApiFetch<{ overview: BeatSystemOverviewPayload }>(
        `/api/beat-system/villages/${v.id}/status`,
        {
          method: 'POST',
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      applyOverviewSafe(res?.overview);
      await refreshBootstrap();
      notify(`Village "${v.name}" marked ${nextStatus}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update village status.', 'err');
    }
  };

  const handleToggleBeatStatus = async (b: MasterBeatDto) => {
    if (!canManageAbv) return notify(disabledReason, 'err');
    const nextStatus = b.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      const res = await erpApiFetch<{ overview: BeatSystemOverviewPayload }>(
        `/api/beat-system/beats/${b.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      applyOverviewSafe(res?.overview);
      await refreshBootstrap();
      notify(`Beat "${b.name}" marked ${nextStatus}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update beat status.', 'err');
    }
  };

  const handleReviewChangeRequest = async () => {
    if (!reviewTarget) return;
    if ((reviewTarget.action === 'REJECT' || reviewTarget.action === 'CLARIFICATION_REQUIRED') && !reviewNote.trim()) {
      return notify('Enter a reason / clarification note first.', 'err');
    }
    setReviewBusy(true);
    try {
      const res = await erpApiFetch<{ overview: BeatSystemOverviewPayload }>(
        `/api/beat-system/change-requests/${reviewTarget.req.id}/review`,
        {
          method: 'POST',
          body: JSON.stringify({
            action: reviewTarget.action,
            reviewNote: reviewNote.trim() || undefined,
          }),
        }
      );
      applyOverviewSafe(res?.overview);
      await refreshBootstrap();
      notify(`Beat Change Request ${reviewTarget.req.requestNumber} marked ${reviewTarget.action}.`);
      setReviewTarget(null);
      setReviewNote('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Review action failed.', 'err');
    } finally {
      setReviewBusy(false);
    }
  };

  // Shops helper for village / beat drilldown
  const getShopsForVillage = (vId: string, vName: string) =>
    safeRetailers.filter(
      (r) => r.status !== 'BLOCKED' && (r.villageId === vId || (!r.villageId && (r.village || '').toLowerCase() === vName.toLowerCase()))
    );

  // Area Handlers (preserved)
  const openNewArea = () => {
    setEditingArea(null);
    setAreaForm({
      areaName: '',
      areaCode: `AREA-${String(areas.length + 1).padStart(3, '0')}`,
      district: 'Pali',
      cityTown: '',
      description: '',
      isActive: true,
      assignedSalesmanId: salesmen[0]?.id || '',
      backupSalesmanId: '',
      assignedDeliveryBoyId: deliveryBoys[0]?.id || '',
      deliveryRouteName: '',
    });
    setAreaModalOpen(true);
  };

  const handleSaveArea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageAbv) return notify(disabledReason, 'err');
    const res = editingArea ? await updateArea(editingArea.id, areaForm) : await createArea(areaForm);
    if (!res.success) return notify(res.error || 'Area save failed', 'err');
    notify(`Area "${areaForm.areaName}" saved.`);
    setAreaModalOpen(false);
  };

  const nextDefaultBeatCode = `BEAT-${String(beats.length + 1).padStart(3, '0')}`;

  return (
    <div className="space-y-4 text-xs">
      {/* Unified Header & Screen Switcher */}
      <div className="rounded-xl border border-[#E5EAF1] bg-white p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5EAF1] pb-3.5">
          <div>
            <h2 className="text-base font-bold text-[#18243A] flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#0F9D91]" />
              <span>Village Master, Multi-Village Beats &amp; Salesman Route Management</span>
            </h2>
            <p className="text-[11px] text-[#718096] mt-0.5">
              Centralized Village Master · One Beat = Multiple Villages · One Salesman = Multiple Beats · Automatic Salesman Portal Sync
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="px-3 py-1.5 rounded-lg border border-[#E5EAF1] bg-white font-semibold text-[#18243A] hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            {canManageAbv && (
              <>
                <button
                  type="button"
                  onClick={openCreateVillage}
                  className="px-3 py-1.5 rounded-lg border border-[#E5EAF1] bg-white font-semibold text-[#18243A] hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#0F9D91]" />
                  <span>Add Village</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBeatEditor({ mode: 'CREATE' })}
                  className="px-3.5 py-1.5 rounded-lg bg-[#315FEA] text-white font-semibold hover:bg-[#254EC9] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create Beat</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* 7 Clean Segmented Screen Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 bg-[#F5F7FB] p-1 rounded-xl border border-[#E5EAF1]">
          {[
            { id: 'BEAT_OVERVIEW' as const, label: `Beat Overview (${beats.length})` },
            { id: 'VILLAGES' as const, label: `Village Master (${villages.length})` },
            { id: 'BEATS' as const, label: `Beat Management (${beats.length})` },
            { id: 'ASSIGNMENT' as const, label: `Beat Assignment (${activeAssignmentCount})` },
            { id: 'CHANGE_REQUESTS' as const, label: `Beat Change Requests${pendingChangeReqCount > 0 ? ` (${pendingChangeReqCount})` : ''}` },
            { id: 'HISTORY' as const, label: `Assignment History (${history.length})` },
            { id: 'AREAS' as const, label: `Areas (${safeAreas.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-1.5 rounded-lg font-semibold transition whitespace-nowrap cursor-pointer ${
                tab === item.id
                  ? 'bg-[#111C35] text-white shadow-xs'
                  : 'text-[#18243A] hover:bg-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {!canManageAbv && (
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

      {/* SCREEN 1 & 3: BEAT OVERVIEW / BEAT MANAGEMENT */}
      {(tab === 'BEAT_OVERVIEW' || tab === 'BEATS') && (
        <div className="rounded-xl border border-[#E5EAF1] bg-white overflow-hidden">
          {/* Search & Filter Toolbar */}
          <div className="p-3.5 bg-[#F5F7FB] border-b border-[#E5EAF1] flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[#718096] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={beatSearch}
                onChange={(e) => setBeatSearch(e.target.value)}
                placeholder="Search Beat name, code, village, PIN or salesman..."
                className="w-full rounded-lg border border-[#E5EAF1] bg-white pl-8 pr-3 py-1.5 text-xs text-[#18243A]"
              />
            </div>
            <select
              value={beatVillageFilter}
              onChange={(e) => setBeatVillageFilter(e.target.value)}
              className="rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">All Villages</option>
              {villages.map((v) => (
                <option key={v.id} value={v.id}>{v.name} {v.pincode ? `(${v.pincode})` : ''}</option>
              ))}
            </select>
            <select
              value={beatSalesmanFilter}
              onChange={(e) => setBeatSalesmanFilter(e.target.value)}
              className="rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">All Salesmen</option>
              {salesmen.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <select
              value={beatFrequencyFilter}
              onChange={(e) => setBeatFrequencyFilter(e.target.value)}
              className="rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">All Frequencies</option>
              {BEAT_FREQUENCY_OPTIONS.map((f) => (
                <option key={f.value} value={f.value}>{f.label}</option>
              ))}
            </select>
            <select
              value={beatStatusFilter}
              onChange={(e) => setBeatStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}
              className="rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">All Status</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E5EAF1] bg-white text-[#718096]">
                <tr>
                  <th className="px-3.5 py-2.5">Beat Name</th>
                  <th className="px-3.5 py-2.5">Beat Code</th>
                  <th className="px-3.5 py-2.5">Villages</th>
                  <th className="px-3.5 py-2.5">Salesman</th>
                  <th className="px-3.5 py-2.5">Frequency</th>
                  <th className="px-3.5 py-2.5">Next Date</th>
                  <th className="px-3.5 py-2.5">Status</th>
                  <th className="px-3.5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredBeats.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-[#718096]">
                      No Beats found. Click "Create Beat" to create a multi-village route from Village Master.
                    </td>
                  </tr>
                ) : (
                  filteredBeats.map((b) => (
                    <tr key={b.id} className="hover:bg-[#F5F7FB]">
                      <td className="px-3.5 py-2.5">
                        <button
                          type="button"
                          onClick={() => setBeatDetail(b)}
                          className="font-bold text-[#315FEA] hover:underline text-left cursor-pointer"
                        >
                          {b.name}
                        </button>
                        <div className="text-[11px] text-[#718096] tabular-nums">
                          {b.totalShops} shop(s) · {b.completedVisitsToday} visited / {b.pendingVisitsToday} pending today
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono font-semibold text-[#18243A]">{b.beatCode}</td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-mono font-bold text-[#18243A] tabular-nums">
                          {b.villages.length} village(s)
                        </div>
                        <div className="text-[11px] text-[#718096] max-w-xs truncate">
                          {b.villages.map((v) => v.name).join(', ') || 'No villages attached'}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        {b.activeSalesmen.length > 0 ? (
                          <div>
                            <div className="font-semibold text-[#18243A]">
                              {b.activeSalesmen.map((s) => s.salesmanName).join(', ')}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[#718096]">{b.assignedSalesmanName || 'Unassigned'}</span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-semibold text-[#18243A]">{b.frequency.replace('_', ' ')}</div>
                        <div className="text-[11px] text-[#718096]">{b.scheduleSummary}</div>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono tabular-nums">
                        <div className={b.isActiveToday ? 'font-bold text-[#0F9D91]' : 'text-[#18243A]'}>
                          {b.nextScheduledDate || 'Manual'}
                        </div>
                        {b.isActiveToday && <div className="text-[10px] text-[#0F9D91] font-semibold">Active Today</div>}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span className={`font-bold text-[11px] ${b.status === 'ACTIVE' ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {b.status}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setBeatDetail(b)}
                            className="px-2 py-1 rounded border border-[#E5EAF1] bg-white text-[#18243A] font-semibold hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" /> View
                          </button>
                          {canManageAbv && (
                            <>
                              <button
                                type="button"
                                onClick={() => setBeatEditor({ mode: 'EDIT', target: b })}
                                className="px-2 py-1 rounded border border-amber-300 bg-amber-50 text-amber-800 font-semibold hover:bg-amber-100 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Edit className="w-3 h-3" /> Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleBeatStatus(b)}
                                className="px-2 py-1 rounded border border-[#E5EAF1] bg-white text-[#718096] font-semibold hover:bg-slate-50 cursor-pointer"
                              >
                                {b.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SCREEN 2: VILLAGE MASTER */}
      {tab === 'VILLAGES' && (
        <div className="rounded-xl border border-[#E5EAF1] bg-white overflow-hidden">
          <div className="p-3.5 bg-[#F5F7FB] border-b border-[#E5EAF1] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-3.5 h-3.5 text-[#718096] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={villageSearch}
                  onChange={(e) => setVillageSearch(e.target.value)}
                  placeholder="Search village by name, PIN Code, district, state..."
                  className="w-full rounded-lg border border-[#E5EAF1] bg-white pl-8 pr-3 py-1.5 text-xs"
                />
              </div>
              <select
                value={villageStatusFilter}
                onChange={(e) => setVillageStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}
                className="rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">All Status ({villages.length})</option>
                <option value="ACTIVE">Active ({villages.filter((v) => v.status === 'ACTIVE').length})</option>
                <option value="INACTIVE">Inactive ({villages.filter((v) => v.status === 'INACTIVE').length})</option>
              </select>
            </div>
            {canManageAbv && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowBulkVillageModal(true)}
                  className="px-3 py-1.5 rounded-lg border border-[#E5EAF1] bg-white font-semibold text-[#18243A] hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-[#315FEA]" /> Bulk Import
                </button>
                <button
                  type="button"
                  onClick={openCreateVillage}
                  className="px-3 py-1.5 rounded-lg bg-[#0F9D91] text-white font-semibold hover:bg-[#0c857b] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add New Village
                </button>
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E5EAF1] bg-white text-[#718096]">
                <tr>
                  <th className="px-3.5 py-2.5">Village Name</th>
                  <th className="px-3.5 py-2.5">PIN Code</th>
                  <th className="px-3.5 py-2.5">District / State</th>
                  <th className="px-3.5 py-2.5 text-right">Beats</th>
                  <th className="px-3.5 py-2.5 text-right">Shops</th>
                  <th className="px-3.5 py-2.5">Created</th>
                  <th className="px-3.5 py-2.5">Status</th>
                  {canManageAbv && <th className="px-3.5 py-2.5 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredVillages.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-[#718096]">
                      No villages match your filter. Add a village to start creating Beats.
                    </td>
                  </tr>
                ) : (
                  filteredVillages.map((v) => {
                    const vShops = getShopsForVillage(v.id, v.name);
                    return (
                      <tr key={v.id} className="hover:bg-[#F5F7FB]">
                        <td className="px-3.5 py-2.5">
                          <div className="font-bold text-[#18243A]">{v.name}</div>
                          <div className="font-mono text-[10px] text-[#718096]">
                            {v.villageCode} {v.tehsil ? `· ${v.tehsil}` : ''}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 font-mono font-semibold tabular-nums text-[#18243A]">
                          {v.pincode || '—'}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <div className="font-semibold text-[#18243A]">{v.district}</div>
                          <div className="text-[11px] text-[#718096]">{v.state}</div>
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                          <div className="font-bold text-[#315FEA]">{v.beatCount}</div>
                          {v.assignedBeats.length > 0 && (
                            <div className="text-[10px] text-[#718096] truncate max-w-[140px] ml-auto">
                              {v.assignedBeats.map((ab) => ab.beatName).join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                          <button
                            type="button"
                            onClick={() => setShopsDrawer({ title: `${v.name} — Shops (${vShops.length})`, shops: vShops })}
                            className="font-bold text-[#0F9D91] hover:underline cursor-pointer"
                          >
                            {v.shopCount}
                          </button>
                        </td>
                        <td className="px-3.5 py-2.5 text-[11px] text-[#718096]">
                          <div className="font-mono">{v.createdAt.slice(0, 10)}</div>
                          <div>{v.createdByName || 'System'}</div>
                        </td>
                        <td className="px-3.5 py-2.5">
                          <span className={`font-bold text-[11px] ${v.status === 'ACTIVE' ? 'text-emerald-700' : 'text-rose-700'}`}>
                            {v.status}
                          </span>
                        </td>
                        {canManageAbv && (
                          <td className="px-3.5 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditVillage(v)}
                                className="px-2 py-1 rounded border border-amber-300 bg-amber-50 text-amber-800 font-semibold hover:bg-amber-100 cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleVillageStatus(v)}
                                className="px-2 py-1 rounded border border-[#E5EAF1] bg-white text-[#18243A] font-semibold hover:bg-slate-50 cursor-pointer"
                              >
                                {v.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SCREEN 4: BEAT ASSIGNMENT CENTRE */}
      {tab === 'ASSIGNMENT' && (
        <SalesmanAreaAssignmentManager
          externalOverview={overview}
          onOverviewUpdated={(next) => applyOverviewSafe(next)}
        />
      )}

      {/* SCREEN 5: BEAT CHANGE REQUESTS (PENDING BILLER APPROVAL) */}
      {tab === 'CHANGE_REQUESTS' && (
        <div className="rounded-xl border border-[#E5EAF1] bg-white overflow-hidden">
          <div className="px-4 py-3 bg-[#F5F7FB] border-b border-[#E5EAF1] flex items-center justify-between">
            <div className="font-bold text-[#18243A] flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-[#315FEA]" />
              <span>Salesman Beat Change Requests ({changeRequests.length})</span>
            </div>
            <span className="text-[11px] text-[#718096]">
              Changes remain inactive until explicitly approved by Biller / Admin.
            </span>
          </div>

          {changeRequests.length === 0 ? (
            <div className="p-8 text-center text-[#718096]">
              No Beat Change Requests submitted by Salesmen yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {changeRequests.map((req) => (
                <div key={req.id} className="p-4 space-y-2.5 hover:bg-[#FAFBFD]">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-[#18243A]">{req.requestNumber}</span>
                        <span className="font-bold text-[#315FEA]">{req.salesmanName}</span>
                        <span className="text-[11px] text-[#718096]">
                          · {req.requestType.replace(/_/g, ' ')} · {new Date(req.createdAt).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <p className="text-xs text-[#18243A] mt-1">
                        <strong>Reason:</strong> {req.reason}
                      </p>
                    </div>
                    <span
                      className={`font-bold text-xs ${
                        req.status === 'APPROVED'
                          ? 'text-emerald-700'
                          : req.status === 'REJECTED'
                          ? 'text-rose-700'
                          : req.status === 'CLARIFICATION_REQUIRED'
                          ? 'text-purple-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {req.status.replace(/_/g, ' ')}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] bg-[#F5F7FB] rounded-lg p-3 border border-[#E5EAF1]">
                    <div>
                      <div className="font-semibold text-[#718096]">Old Beat(s) &amp; Villages</div>
                      <div className="text-[#18243A] mt-0.5">
                        <strong>Beats:</strong> {req.oldBeatNames.join(', ') || 'None'}
                      </div>
                      <div className="text-[#718096]">
                        <strong>Villages:</strong> {req.oldVillageNames.join(', ') || 'None'}
                      </div>
                    </div>
                    <div>
                      <div className="font-semibold text-[#315FEA]">Requested Beat(s) &amp; Villages</div>
                      <div className="text-[#18243A] mt-0.5">
                        <strong>Beats:</strong> {req.requestedBeatNames.join(', ') || '—'}
                      </div>
                      <div className="text-[#18243A]">
                        <strong>Villages:</strong> {req.newVillageNames.join(', ') || '—'}
                      </div>
                    </div>
                  </div>

                  {req.reviewNote && (
                    <div className="text-[11px] text-[#718096]">
                      <strong>Review Note:</strong> {req.reviewNote} ({req.reviewedByName} · {req.reviewedAt ? new Date(req.reviewedAt).toLocaleString('en-IN') : ''})
                    </div>
                  )}

                  {(req.status === 'PENDING' || req.status === 'CLARIFICATION_REQUIRED') && canManageAbv && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setReviewTarget({ req, action: 'APPROVE' });
                          setReviewNote('');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Activate
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReviewTarget({ req, action: 'CLARIFICATION_REQUIRED' });
                          setReviewNote('');
                        }}
                        className="px-3 py-1.5 rounded-lg border border-purple-300 bg-purple-50 text-purple-800 font-semibold hover:bg-purple-100 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" /> Request Clarification
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReviewTarget({ req, action: 'REJECT' });
                          setReviewNote('');
                        }}
                        className="px-3 py-1.5 rounded-lg border border-rose-300 bg-white text-rose-700 font-semibold hover:bg-rose-50 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SCREEN 6: ASSIGNMENT & BEAT AUDIT HISTORY */}
      {tab === 'HISTORY' && (
        <div className="rounded-xl border border-[#E5EAF1] bg-white overflow-hidden">
          <div className="px-4 py-3 bg-[#F5F7FB] border-b border-[#E5EAF1] flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-[#18243A] flex items-center gap-2">
              <History className="w-4 h-4 text-[#0F9D91]" />
              <span>Beat, Village &amp; Salesman Assignment History ({filteredHistory.length})</span>
            </div>
            <select
              value={historyFilter}
              onChange={(e) => setHistoryFilter(e.target.value as typeof historyFilter)}
              className="rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1 text-xs"
            >
              <option value="ALL">All Events</option>
              <option value="BEAT">Beat Changes</option>
              <option value="ASSIGNMENT">Salesman Assignments</option>
              <option value="VILLAGE">Village Master</option>
              <option value="CHANGE_REQUEST">Change Requests</option>
            </select>
          </div>
          <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
            {filteredHistory.length === 0 ? (
              <div className="p-8 text-center text-[#718096]">No history entries recorded yet.</div>
            ) : (
              filteredHistory.map((h) => (
                <div key={h.id} className="px-4 py-3 flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="font-bold text-[#18243A]">
                      {h.action.replace(/_/g, ' ')}
                      {h.beatName && <span className="text-[#315FEA]"> · {h.beatName}</span>}
                      {h.salesmanName && <span className="text-[#0F9D91]"> · {h.salesmanName}</span>}
                    </div>
                    <div className="text-[11px] text-[#718096]">
                      {h.reason || 'Recorded audit event'} · Actor: <strong>{h.actorName}</strong> ({h.actorRole})
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-[#718096] tabular-nums">
                    {new Date(h.createdAt).toLocaleString('en-IN')}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* SCREEN 7: AREAS (PRESERVED) */}
      {tab === 'AREAS' && (
        <div className="space-y-3">
          {canManageAbv && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={openNewArea}
                className="px-3.5 py-1.5 rounded-lg bg-[#111C35] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> New Area
              </button>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {areas.map((a) => (
              <div key={a.id} className="rounded-xl border border-[#E5EAF1] bg-white p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-[11px] text-[#718096]">{a.areaCode}</div>
                    <h3 className="text-sm font-bold text-[#18243A]">{a.areaName}</h3>
                    <p className="text-[11px] text-[#718096]">{a.district}{a.cityTown ? ` · ${a.cityTown}` : ''}</p>
                  </div>
                  <span className={`font-bold text-[11px] ${a.isActive ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {a.isActive ? 'ACTIVE' : 'INACTIVE'}
                  </span>
                </div>
                {canManageAbv && (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingArea(a);
                        setAreaForm({
                          areaName: a.areaName,
                          areaCode: a.areaCode,
                          district: a.district,
                          cityTown: a.cityTown,
                          description: a.description || '',
                          isActive: a.isActive,
                          assignedSalesmanId: a.assignedSalesmanId || '',
                          backupSalesmanId: a.backupSalesmanId || '',
                          assignedDeliveryBoyId: a.assignedDeliveryBoyId || '',
                          deliveryRouteName: a.deliveryRouteName || '',
                        });
                        setAreaModalOpen(true);
                      }}
                      className="px-2.5 py-1 rounded border border-amber-300 bg-amber-50 text-amber-800 font-semibold cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await toggleAreaStatus(a.id, !a.isActive);
                        if (!res.success) notify(res.error || 'Failed', 'err');
                        else notify(`Area ${a.isActive ? 'deactivated' : 'activated'}.`);
                      }}
                      className="px-2.5 py-1 rounded border border-[#E5EAF1] bg-white text-[#18243A] font-semibold cursor-pointer"
                    >
                      {a.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* BEAT DETAIL DRAWER / MODAL (CLICK ANY BEAT IN OVERVIEW) */}
      {beatDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
          <div className="w-full max-w-3xl rounded-xl border border-[#E5EAF1] bg-white shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-3.5 bg-[#111C35] text-white flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm font-bold">{beatDetail.name} ({beatDetail.beatCode})</h3>
                <p className="text-[11px] text-slate-300">
                  {beatDetail.scheduleSummary} · Next Scheduled: {beatDetail.nextScheduledDate || 'Manual'}
                </p>
              </div>
              <button type="button" onClick={() => setBeatDetail(null)} className="text-slate-300 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {/* Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div className="rounded-lg border border-[#E5EAF1] bg-[#F5F7FB] p-2.5">
                  <div className="text-[11px] text-[#718096]">Villages</div>
                  <div className="font-mono text-base font-bold text-[#315FEA] tabular-nums">{beatDetail.villages.length}</div>
                </div>
                <div className="rounded-lg border border-[#E5EAF1] bg-[#F5F7FB] p-2.5">
                  <div className="text-[11px] text-[#718096]">Total Shops</div>
                  <div className="font-mono text-base font-bold text-[#18243A] tabular-nums">{beatDetail.totalShops}</div>
                </div>
                <div className="rounded-lg border border-[#E5EAF1] bg-[#F5F7FB] p-2.5">
                  <div className="text-[11px] text-[#718096]">Completed Visits Today</div>
                  <div className="font-mono text-base font-bold text-[#0F9D91] tabular-nums">{beatDetail.completedVisitsToday}</div>
                </div>
                <div className="rounded-lg border border-[#E5EAF1] bg-[#F5F7FB] p-2.5">
                  <div className="text-[11px] text-[#718096]">Pending Visits Today</div>
                  <div className="font-mono text-base font-bold text-amber-700 tabular-nums">{beatDetail.pendingVisitsToday}</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs border-y border-[#E5EAF1] py-2.5">
                <div>
                  <span className="text-[#718096]">Assigned Salesman: </span>
                  <strong className="text-[#18243A]">
                    {beatDetail.activeSalesmen.map((s) => s.salesmanName).join(', ') || beatDetail.assignedSalesmanName || 'Unassigned'}
                  </strong>
                </div>
                <div className="font-mono text-[11px] text-[#718096]">
                  Start: {beatDetail.startDate}{beatDetail.endDate ? ` · End: ${beatDetail.endDate}` : ''}
                </div>
              </div>

              {/* Complete Village List with PIN Codes & Shops in Each Village */}
              <div className="space-y-2">
                <h4 className="font-bold text-[#18243A]">
                  Complete Village List ({beatDetail.villages.length}) &amp; Shops per Village
                </h4>
                <div className="divide-y divide-slate-100 border border-[#E5EAF1] rounded-lg max-h-72 overflow-y-auto">
                  {beatDetail.villages.map((v, idx) => {
                    const vShops = getShopsForVillage(v.id, v.name);
                    return (
                      <div key={v.id} className="p-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-[#18243A]">
                            <span className="font-mono text-[#718096] mr-1.5">{idx + 1}.</span>
                            {v.name}
                          </div>
                          <div className="text-[11px] text-[#718096] font-mono">
                            PIN: {v.pincode || '—'} · {v.district}, {v.state}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShopsDrawer({ title: `${v.name} — Shops (${vShops.length})`, shops: vShops })}
                          className="text-[#0F9D91] font-bold hover:underline inline-flex items-center gap-1 cursor-pointer tabular-nums"
                        >
                          <Store className="w-3.5 h-3.5" />
                          <span>{vShops.length} Shop(s)</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Beat Assignment History */}
              <div className="space-y-1.5">
                <h4 className="font-bold text-[#18243A]">Beat History</h4>
                <div className="divide-y divide-slate-100 border border-[#E5EAF1] rounded-lg max-h-40 overflow-y-auto">
                  {history
                    .filter((h) => h.beatId === beatDetail.id || h.entityId === beatDetail.id)
                    .slice(0, 12)
                    .map((h) => (
                      <div key={h.id} className="px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                        <div>
                          <strong className="text-[#18243A]">{h.action.replace(/_/g, ' ')}</strong>
                          <span className="text-[#718096]"> · {h.reason || ''} · {h.actorName}</span>
                        </div>
                        <span className="font-mono text-[10px] text-[#718096]">{new Date(h.createdAt).toLocaleString('en-IN')}</span>
                      </div>
                    ))}
                </div>
              </div>
            </div>

            <div className="px-5 py-3 bg-[#F5F7FB] border-t border-[#E5EAF1] flex justify-end gap-2 shrink-0">
              {canManageAbv && (
                <button
                  type="button"
                  onClick={() => {
                    const target = beatDetail;
                    setBeatDetail(null);
                    setBeatEditor({ mode: 'EDIT', target });
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-[#315FEA] text-white font-semibold hover:bg-[#254EC9] cursor-pointer"
                >
                  Edit Beat &amp; Villages
                </button>
              )}
              <button
                type="button"
                onClick={() => setBeatDetail(null)}
                className="px-3.5 py-1.5 rounded-lg border border-[#E5EAF1] bg-white font-semibold text-[#18243A] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE / EDIT BEAT MODAL */}
      {beatEditor && (
        <BeatEditorModal
          mode={beatEditor.mode}
          existingBeat={beatEditor.target}
          villages={villages}
          salesmen={salesmen}
          areas={areas}
          nextDefaultCode={nextDefaultBeatCode}
          onClose={() => setBeatEditor(null)}
          onSaved={async (nextOverview, message) => {
            applyOverviewSafe(nextOverview);
            setBeatEditor(null);
            await refreshBootstrap();
            notify(message);
          }}
        />
      )}

      {/* ADD / EDIT VILLAGE MASTER MODAL */}
      {villageModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E5EAF1] bg-white shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-[#111C35] text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {villageModal.mode === 'EDIT' ? `Edit Village — ${villageModal.target?.name}` : 'Add New Village to Village Master'}
              </h3>
              <button type="button" onClick={() => setVillageModal(null)} className="text-slate-300 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveVillage} className="p-5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-[#18243A] mb-1">Village Name *</label>
                  <input
                    type="text"
                    required
                    value={vForm.name}
                    onChange={(e) => setVForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. Sojat Road"
                    className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#18243A] mb-1">PIN Code (6 Digits)</label>
                  <input
                    type="text"
                    maxLength={6}
                    value={vForm.pincode}
                    onChange={(e) => setVForm((p) => ({ ...p, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) }))}
                    placeholder="306103"
                    className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#18243A] mb-1">District *</label>
                  <input
                    type="text"
                    required
                    value={vForm.district}
                    onChange={(e) => setVForm((p) => ({ ...p, district: e.target.value }))}
                    placeholder="e.g. Pali"
                    className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#18243A] mb-1">State *</label>
                  <input
                    type="text"
                    required
                    value={vForm.state}
                    onChange={(e) => setVForm((p) => ({ ...p, state: e.target.value }))}
                    placeholder="e.g. Rajasthan"
                    className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#18243A] mb-1">Status</label>
                  <select
                    value={vForm.status}
                    onChange={(e) => setVForm((p) => ({ ...p, status: e.target.value as 'ACTIVE' | 'INACTIVE' }))}
                    className="w-full rounded-lg border border-[#E5EAF1] bg-white px-3 py-2 text-xs"
                  >
                    <option value="ACTIVE">Active (Available for Beats &amp; Shops)</option>
                    <option value="INACTIVE">Inactive</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-[#18243A] mb-1">Notes (Optional)</label>
                  <input
                    type="text"
                    value={vForm.notes}
                    onChange={(e) => setVForm((p) => ({ ...p, notes: e.target.value }))}
                    placeholder="Optional landmark or tehsil notes..."
                    className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setVillageModal(null)}
                  className="px-4 py-2 rounded-lg border border-[#E5EAF1] bg-white font-semibold text-[#18243A] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingVillage}
                  className="px-4 py-2 rounded-lg bg-[#315FEA] text-white font-semibold hover:bg-[#254EC9] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingVillage ? 'Saving...' : 'Save Village'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REVIEW BEAT CHANGE REQUEST MODAL */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E5EAF1] bg-white p-5 space-y-3.5">
            <h3 className="text-sm font-bold text-[#18243A]">
              {reviewTarget.action.replace(/_/g, ' ')} — {reviewTarget.req.requestNumber}
            </h3>
            <p className="text-[11px] text-[#718096]">
              Salesman: <strong>{reviewTarget.req.salesmanName}</strong> · Type: {reviewTarget.req.requestType.replace(/_/g, ' ')}
            </p>
            <textarea
              rows={3}
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              placeholder={
                reviewTarget.action === 'APPROVE'
                  ? 'Optional approval note...'
                  : 'Enter mandatory reason or clarification question...'
              }
              className="w-full rounded-lg border border-[#E5EAF1] p-2.5 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="px-3.5 py-1.5 rounded-lg border border-[#E5EAF1] bg-white font-semibold text-[#18243A] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={reviewBusy}
                onClick={() => void handleReviewChangeRequest()}
                className="px-3.5 py-1.5 rounded-lg bg-[#315FEA] text-white font-semibold hover:bg-[#254EC9] disabled:opacity-50 cursor-pointer"
              >
                {reviewBusy ? 'Saving...' : `Confirm ${reviewTarget.action.replace(/_/g, ' ')}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SHOPS DRAWER MODAL */}
      {shopsDrawer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-2xl rounded-xl border border-[#E5EAF1] bg-white overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 bg-[#111C35] text-white flex items-center justify-between">
              <div className="font-bold text-sm flex items-center gap-2">
                <Store className="w-4 h-4 text-[#0F9D91]" />
                <span>{shopsDrawer.title}</span>
              </div>
              <button type="button" onClick={() => setShopsDrawer(null)} className="text-slate-300 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 max-h-[65vh] overflow-y-auto divide-y divide-slate-100">
              {shopsDrawer.shops.length === 0 ? (
                <p className="py-6 text-center text-[#718096]">No shops registered in this village yet.</p>
              ) : (
                shopsDrawer.shops.map((s) => (
                  <div key={s.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-[#18243A]">{s.shopName}</div>
                      <div className="text-[11px] text-[#718096]">
                        {s.ownerName} · {s.phone} · {s.village} · {s.address}
                      </div>
                    </div>
                    <span className="font-mono text-[10px] font-bold text-[#0F9D91]">{s.status}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* AREA MODAL (PRESERVED) */}
      {areaModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E5EAF1] bg-white overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 bg-[#111C35] text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">{editingArea ? 'Edit Area' : 'Create Area'}</h3>
              <button type="button" onClick={() => setAreaModalOpen(false)} className="text-slate-300 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveArea} className="p-5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Area Name *</label>
                  <input
                    type="text"
                    required
                    value={areaForm.areaName}
                    onChange={(e) => setAreaForm((p) => ({ ...p, areaName: e.target.value }))}
                    className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Area Code *</label>
                  <input
                    type="text"
                    required
                    value={areaForm.areaCode}
                    onChange={(e) => setAreaForm((p) => ({ ...p, areaCode: e.target.value }))}
                    className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">District *</label>
                  <input
                    type="text"
                    required
                    value={areaForm.district}
                    onChange={(e) => setAreaForm((p) => ({ ...p, district: e.target.value }))}
                    className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">City / Town</label>
                  <input
                    type="text"
                    value={areaForm.cityTown}
                    onChange={(e) => setAreaForm((p) => ({ ...p, cityTown: e.target.value }))}
                    className="w-full rounded-lg border border-[#E5EAF1] px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAreaModalOpen(false)} className="px-4 py-2 rounded-lg border border-[#E5EAF1] bg-white font-semibold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-[#315FEA] text-white font-semibold cursor-pointer">
                  Save Area
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BULK VILLAGE IMPORT MODAL */}
      {showBulkVillageModal && (
        <BulkImportModal
          isOpen={showBulkVillageModal}
          entityType="VILLAGES"
          onClose={() => {
            setShowBulkVillageModal(false);
            void loadOverview();
          }}
        />
      )}
    </div>
  );
};

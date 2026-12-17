import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  Factory,
  FileEdit,
  LogOut,
  Package,
  Plus,
  Save,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { disposableFetch, formatNumber, useProtectedMediaUrl } from './api';
import {
  CUPS_PER_PACKET,
  type CartonDraftInput,
  type DisposableUser,
  type ProductionReportRecord,
  type VerificationStatus,
  type WastageDraftInput,
} from './types';

interface Props {
  user: DisposableUser;
  onLogout: () => void;
}

interface OperatorTodayPayload {
  todayDate: string;
  cupsPerPacket: number;
  operator: DisposableUser;
  drafts: ProductionReportRecord[];
  submitted: ProductionReportRecord[];
}

function verBadgeClass(status: VerificationStatus | string): string {
  switch (status) {
    case 'VERIFIED':
    case 'APPROVED':
      return 'text-[#15803D] border-[#BBF7D0] bg-[#F0FDF4]';
    case 'PARTIALLY_VERIFIED':
      return 'text-[#0369A1] border-[#BAE6FD] bg-[#F0F9FF]';
    case 'REJECTED':
      return 'text-[#B91C1C] border-[#FECACA] bg-[#FEF2F2]';
    case 'CORRECTION_REQUESTED':
      return 'text-[#92400E] border-[#FDE68A] bg-[#FFFBEB]';
    default:
      return 'text-[#B45309] border-[#FDE68A] bg-[#FFFBEB]';
  }
}

function verLabel(status: VerificationStatus | string): string {
  switch (status) {
    case 'PENDING_VERIFICATION':
      return 'Pending Verification';
    case 'PARTIALLY_VERIFIED':
      return 'Partially Verified';
    case 'VERIFIED':
      return 'Verified & Numbered';
    case 'APPROVED':
      return 'Approved';
    case 'REJECTED':
      return 'Rejected';
    case 'CORRECTION_REQUESTED':
      return 'Correction Requested';
    default:
      return status;
  }
}

const WastageThumb: React.FC<{ filename: string | null | undefined; label?: string }> = ({
  filename,
  label,
}) => {
  const url = useProtectedMediaUrl(filename);
  if (!filename) return null;
  if (!url) {
    return (
      <div className="w-16 h-16 rounded-lg border border-[#DDE2DC] bg-[#F4F5F3] flex items-center justify-center text-[11px] text-[#6B7C71]">
        Photo
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={label || 'Paper wastage photo'}
      className="w-16 h-16 rounded-lg object-cover border border-[#DDE2DC]"
    />
  );
};

export const OperatorTodayWorkPortal: React.FC<Props> = ({ user, onLogout }) => {
  const [data, setData] = useState<OperatorTodayPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'TODAY_WORK' | 'MY_HISTORY'>('TODAY_WORK');

  // Form state
  const [draftId, setDraftId] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(
    () => `SUB-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );
  const [productionDate, setProductionDate] = useState<string>('');
  const [machineShift, setMachineShift] = useState<string>(user.machineShift || '');
  const [manualTotalCups, setManualTotalCups] = useState<string>('');
  const [rowsToAdd, setRowsToAdd] = useState<string>('1');
  const [cartonPackingDetails, setCartonPackingDetails] = useState<string>('');
  const [productionRemarks, setProductionRemarks] = useState<string>('');

  // Section B: Individual custom carton entries with TEMPORARY numbers only (never permanent carton numbers)
  const [cartons, setCartons] = useState<CartonDraftInput[]>([]);

  // Section C: Loose packets (tracked separately, 1 packet = 3 cups)
  const [totalLoosePackets, setTotalLoosePackets] = useState<string>('0');
  const [loosePackingDetails, setLoosePackingDetails] = useState<string>('');
  const [looseRemarks, setLooseRemarks] = useState<string>('');

  // Section D: Paper wastage entries
  const [wastages, setWastages] = useState<WastageDraftInput[]>([]);
  const [uploadingIdx, setUploadingIdx] = useState<number | null>(null);

  // UI feedback
  const [savingDraft, setSavingDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [confirmedReport, setConfirmedReport] = useState<ProductionReportRecord | null>(null);
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  // Correction request modal state
  const [correctionTarget, setCorrectionTarget] = useState<ProductionReportRecord | null>(null);
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionCups, setCorrectionCups] = useState('');
  const [correctionRemarks, setCorrectionRemarks] = useState('');
  const [sendingCorrection, setSendingCorrection] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await disposableFetch<OperatorTodayPayload>('/operator/today');
      setData(res);
      setProductionDate((prev) => prev || res.todayDate);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to load Today Work data.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totalPackedPackets = useMemo(
    () => cartons.reduce((sum, c) => sum + Math.max(0, Math.floor(Number(c.packets || 0))), 0),
    [cartons]
  );
  const totalPackedCups = totalPackedPackets * CUPS_PER_PACKET;
  const loosePacketsNum = Math.max(0, Math.floor(Number(totalLoosePackets || 0)));
  const totalLooseCups = loosePacketsNum * CUPS_PER_PACKET;
  const autoCalculatedTotalCups = totalPackedCups + totalLooseCups;
  const effectiveTotalCups =
    manualTotalCups !== '' && Number(manualTotalCups) > 0
      ? Math.floor(Number(manualTotalCups))
      : autoCalculatedTotalCups;

  const totalWastageKg = useMemo(
    () =>
      Number(
        wastages
          .reduce(
            (sum, w) =>
              sum + (w.weightUnit === 'GRAM' ? Number(w.weightValue || 0) / 1000 : Number(w.weightValue || 0)),
            0
          )
          .toFixed(3)
      ),
    [wastages]
  );

  const resetForm = (dateOverride?: string) => {
    setDraftId(null);
    setIdempotencyKey(`SUB-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    setProductionDate(dateOverride || data?.todayDate || '');
    setMachineShift(user.machineShift || '');
    setManualTotalCups('');
    setRowsToAdd('1');
    setCartonPackingDetails('');
    setProductionRemarks('');
    setCartons([]);
    setTotalLoosePackets('0');
    setLoosePackingDetails('');
    setLooseRemarks('');
    setWastages([]);
  };

  const loadDraftIntoForm = (draft: ProductionReportRecord) => {
    setDraftId(draft.id);
    setIdempotencyKey(`SUB-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    setProductionDate(draft.productionDate);
    setMachineShift(draft.machineShift || user.machineShift || '');
    setManualTotalCups(draft.totalCups ? String(draft.totalCups) : '');
    setCartonPackingDetails(draft.cartonPackingDetails || '');
    setProductionRemarks(draft.productionRemarks || '');
    setTotalLoosePackets(String(draft.totalLoosePackets || 0));
    setLoosePackingDetails(draft.loosePackingDetails || '');
    setLooseRemarks(draft.looseRemarks || '');
    setCartons(draft.draftPayload?.cartons || []);
    setWastages(draft.draftPayload?.wastages || []);
    setActiveTab('TODAY_WORK');
    setBanner({ type: 'success', text: `Draft ${draft.reportNumber} loaded into Today Work.` });
  };

  const handleAddCartonRows = () => {
    const count = Math.min(50, Math.max(1, Math.floor(Number(rowsToAdd || 1))));
    const pDate = productionDate || data?.todayDate || '';
    setCartons((prev) => {
      const startIdx = prev.length;
      const added: CartonDraftInput[] = Array.from({ length: count }, (_, idx) => ({
        tempEntryNumber: `TMP-${String(startIdx + idx + 1).padStart(2, '0')}`,
        packets: 0,
        packingDate: pDate,
        packingRemarks: '',
      }));
      return [...prev, ...added];
    });
  };

  const handleUpdateCarton = (idx: number, patch: Partial<CartonDraftInput>) => {
    setCartons((prev) => prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
  };

  const handleRemoveCarton = (idx: number) => {
    setCartons((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAddWastage = () => {
    setWastages((prev) => [...prev, { weightValue: 0, weightUnit: 'KG', pieceCount: 0, remarks: '' }]);
  };

  const handleUpdateWastage = (idx: number, patch: Partial<WastageDraftInput>) => {
    setWastages((prev) => prev.map((w, i) => (i === idx ? { ...w, ...patch } : w)));
  };

  const handleRemoveWastage = (idx: number) => {
    setWastages((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleWastagePhotoSelect = async (idx: number, file: File | null) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setBanner({ type: 'error', text: 'Please upload a JPEG, PNG, or WebP wastage photo.' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setBanner({ type: 'error', text: 'Wastage photo must be under 5 MB.' });
      return;
    }
    setUploadingIdx(idx);
    setBanner(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });
      const uploaded = await disposableFetch<{ filename: string; originalName: string }>('/media/upload', {
        method: 'POST',
        body: { dataUrl, originalName: file.name },
      });
      handleUpdateWastage(idx, {
        photoFilename: uploaded.filename,
        photoOriginalName: uploaded.originalName,
      });
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Photo upload failed.' });
    } finally {
      setUploadingIdx(null);
    }
  };

  const handleSaveDraft = async () => {
    setSavingDraft(true);
    setBanner(null);
    try {
      const res = await disposableFetch<{ draft: ProductionReportRecord }>('/operator/draft', {
        method: 'POST',
        body: {
          draftId,
          productionDate: productionDate || data?.todayDate,
          machineShift,
          totalCups: effectiveTotalCups,
          cartonPackingDetails,
          productionRemarks,
          totalLoosePackets: loosePacketsNum,
          loosePackingDetails,
          looseRemarks,
          cartons,
          wastages,
        },
      });
      setDraftId(res.draft.id);
      setBanner({ type: 'success', text: `Draft saved (${res.draft.reportNumber}).` });
      await loadData();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to save draft.' });
    } finally {
      setSavingDraft(false);
    }
  };

  const handleDeleteDraft = async (id: string) => {
    try {
      await disposableFetch(`/operator/draft/${id}`, { method: 'DELETE' });
      if (draftId === id) resetForm();
      await loadData();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to delete draft.' });
    }
  };

  const handleSubmitTodayWork = async () => {
    const emptyCarton = cartons.find((c) => !c.packets || Number(c.packets) <= 0);
    if (emptyCarton) {
      setBanner({
        type: 'error',
        text: `Enter actual packet quantity (> 0) for carton row ${emptyCarton.tempEntryNumber || ''} or remove empty rows.`,
      });
      return;
    }

    setSubmitting(true);
    setBanner(null);
    try {
      const res = await disposableFetch<{ report: ProductionReportRecord }>('/operator/submit', {
        method: 'POST',
        body: {
          draftId,
          idempotencyKey,
          productionDate: productionDate || data?.todayDate,
          machineShift,
          totalCups: effectiveTotalCups,
          cartonPackingDetails,
          productionRemarks,
          totalLoosePackets: loosePacketsNum,
          loosePackingDetails,
          looseRemarks,
          cartons,
          wastages,
        },
      });
      setShowPreviewModal(false);
      setConfirmedReport(res.report);
      resetForm(data?.todayDate);
      await loadData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to submit Today Work.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const openCorrectionModal = (rep: ProductionReportRecord) => {
    setCorrectionTarget(rep);
    setCorrectionReason('');
    setCorrectionCups(String(rep.totalCups));
    setCorrectionRemarks(rep.productionRemarks || '');
  };

  const handleSubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctionTarget || !correctionReason.trim()) return;
    setSendingCorrection(true);
    try {
      await disposableFetch(`/operator/reports/${correctionTarget.id}/correction-request`, {
        method: 'POST',
        body: {
          reason: correctionReason.trim(),
          proposedChanges: {
            totalCups: Number(correctionCups || correctionTarget.totalCups),
            productionRemarks: correctionRemarks,
          },
        },
      });
      setCorrectionTarget(null);
      setBanner({
        type: 'success',
        text: `Correction request sent to Disposable Accountant for ${correctionTarget.reportNumber}.`,
      });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to send correction request.',
      });
    } finally {
      setSendingCorrection(false);
    }
  };

  return (
    <div
      className="min-h-screen bg-[#F4F5F3] text-[#14261C] pb-16"
      style={{ fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif" }}
    >
      {/* Mobile-First Operator Top Bar — ONLY Today Work & Sign Out */}
      <header className="sticky top-0 z-30 bg-[#14261C] text-white border-b border-[#253D30]">
        <div className="max-w-3xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#253D30] flex items-center justify-center shrink-0">
              <Factory className="w-5 h-5 text-[#F59E0B]" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">{user.name}</div>
              <div className="text-xs text-[#A6B8AD] font-mono truncate">
                {user.userId} &middot; Machine Operator
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="h-9 px-3 rounded-lg border border-[#355343] text-xs font-semibold text-[#E2EAE5] hover:bg-[#1F3A2B] flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>

        <div className="max-w-3xl mx-auto px-4 pb-2.5 flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('TODAY_WORK')}
            className={`flex-1 h-10 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'TODAY_WORK'
                ? 'bg-white text-[#14261C]'
                : 'bg-[#1D3528] text-[#C8D6CD] hover:bg-[#254233]'
            }`}
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>TODAY WORK</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('MY_HISTORY')}
            className={`flex-1 h-10 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'MY_HISTORY'
                ? 'bg-white text-[#14261C]'
                : 'bg-[#1D3528] text-[#C8D6CD] hover:bg-[#254233]'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>My Submissions ({data?.submitted.length || 0})</span>
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-5 space-y-5">
        {banner && (
          <div
            role="alert"
            className={`px-4 py-3 rounded-lg border text-sm font-medium flex items-center justify-between gap-3 ${
              banner.type === 'error'
                ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
            }`}
          >
            <span>{banner.text}</span>
            <button type="button" onClick={() => setBanner(null)} className="p-1 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Submission Confirmation Card — Shows Temporary Carton Entries Awaiting Accountant Verification */}
        {confirmedReport && (
          <section className="bg-white border border-[#15803D] rounded-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-7 h-7 text-[#15803D] shrink-0" />
                <div>
                  <h2 className="text-base font-bold text-[#14261C]">
                    Today Work Submitted — Pending Accountant Verification
                  </h2>
                  <p className="text-xs text-[#5A6B60]">
                    Report <span className="font-mono font-semibold text-[#14261C]">{confirmedReport.reportNumber}</span>{' '}
                    recorded on {confirmedReport.submissionDate} at {confirmedReport.submissionTime}. Permanent Carton Numbers
                    will be assigned by the Disposable Accountant after verification.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmedReport(null)}
                className="text-xs font-semibold text-[#5A6B60] hover:text-[#14261C] cursor-pointer"
              >
                Dismiss
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#E6EBE5] text-xs">
              <div>
                <div className="text-[#5A6B60]">Total Paper Cups</div>
                <div className="font-mono font-bold text-sm text-[#14261C] tabular-nums">
                  {formatNumber(confirmedReport.totalCups)}
                </div>
              </div>
              <div>
                <div className="text-[#5A6B60]">Cartons Packed</div>
                <div className="font-mono font-bold text-sm text-[#14261C] tabular-nums">
                  {confirmedReport.totalCartons}
                </div>
              </div>
              <div>
                <div className="text-[#5A6B60]">Packed Pkts / Cups</div>
                <div className="font-mono font-bold text-sm text-[#14261C] tabular-nums">
                  {formatNumber(confirmedReport.totalPackedPackets)} / {formatNumber(confirmedReport.totalPackedCups)}
                </div>
              </div>
              <div>
                <div className="text-[#5A6B60]">Loose Pkts / Cups</div>
                <div className="font-mono font-bold text-sm text-[#B45309] tabular-nums">
                  {formatNumber(confirmedReport.totalLoosePackets)} / {formatNumber(confirmedReport.totalLooseCups)}
                </div>
              </div>
            </div>

            {confirmedReport.cartonEntries && confirmedReport.cartonEntries.length > 0 && (
              <div className="pt-2 border-t border-[#E6EBE5]">
                <div className="text-xs font-semibold text-[#435349] mb-2">
                  Submitted Temporary Carton Entries (Awaiting Permanent Number Assignment):
                </div>
                <div className="flex flex-wrap gap-2">
                  {confirmedReport.cartonEntries.map((e) => (
                    <span
                      key={e.id}
                      className="px-2.5 py-1 rounded border border-[#FDE68A] bg-[#FFFBEB] font-mono text-xs font-semibold text-[#92400E]"
                    >
                      {e.tempEntryNumber}: {e.packets} pkts = {e.calculatedCups} cups (Pending)
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {loading && !data ? (
          <div className="bg-white border border-[#DDE2DC] rounded-xl p-8 text-center text-sm text-[#5A6B60]">
            Loading Today Work form...
          </div>
        ) : activeTab === 'TODAY_WORK' ? (
          <>
            {/* Saved Drafts Quick Resume */}
            {data && data.drafts.length > 0 && (
              <section className="bg-white border border-[#DDE2DC] rounded-xl p-4">
                <div className="text-xs font-bold uppercase tracking-wider text-[#B45309] mb-2.5">
                  Saved Drafts ({data.drafts.length})
                </div>
                <div className="space-y-2">
                  {data.drafts.map((d) => (
                    <div
                      key={d.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-[#F8F9F7] border border-[#E2E7E1]"
                    >
                      <div className="text-xs">
                        <span className="font-mono font-bold text-[#14261C]">{d.reportNumber}</span>
                        <span className="text-[#5A6B60] ml-2">
                          {d.productionDate} &middot; {d.totalCartons} cartons ({d.totalPackedPackets} pkts = {d.totalPackedCups} cups)
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => loadDraftIntoForm(d)}
                          className="h-8 px-3 rounded bg-[#14261C] text-white text-xs font-semibold cursor-pointer"
                        >
                          Resume Draft
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteDraft(d.id)}
                          className="h-8 px-2.5 rounded border border-[#FECACA] text-[#B91C1C] text-xs font-semibold cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Operator Identity & Confirmed Packing Rule Strip */}
            <section className="bg-white border border-[#DDE2DC] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E6EBE5]">
                <div>
                  <h1 className="text-lg font-bold text-[#14261C]">Today Work Entry</h1>
                  <p className="text-xs text-[#5A6B60]">
                    1 Packet = <strong>{CUPS_PER_PACKET} Paper Cups</strong> &middot; Enter actual packets separately for every carton.
                  </p>
                </div>
                <div className="text-xs font-mono font-semibold text-[#B45309]">
                  Accountant Assigns Permanent Carton #
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#435349] mb-1">Operator ID &amp; Name</label>
                  <input
                    type="text"
                    readOnly
                    value={`${user.userId} — ${user.name}`}
                    className="w-full h-11 px-3 rounded-lg border border-[#E2E7E1] bg-[#F8F9F7] text-sm font-medium text-[#435349]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#435349] mb-1">Production Date</label>
                  <input
                    type="date"
                    value={productionDate}
                    onChange={(e) => setProductionDate(e.target.value)}
                    className="w-full h-11 px-3 rounded-lg border border-[#CFD7CE] bg-white text-sm font-mono text-[#14261C] focus:outline-none focus:border-[#14261C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#435349] mb-1">Machine / Shift</label>
                  <input
                    type="text"
                    value={machineShift}
                    onChange={(e) => setMachineShift(e.target.value)}
                    placeholder="e.g. Machine 1 - Day Shift"
                    className="w-full h-11 px-3 rounded-lg border border-[#CFD7CE] bg-white text-sm text-[#14261C] focus:outline-none focus:border-[#14261C]"
                  />
                </div>
              </div>
            </section>

            {/* Section A: Production Totals (Packets & Cups Displayed Separately) */}
            <section className="bg-white border border-[#DDE2DC] rounded-xl p-5 space-y-4">
              <div className="border-b border-[#E6EBE5] pb-3">
                <h2 className="text-sm font-bold uppercase tracking-wider text-[#14261C]">
                  A. Production Summary (1 Packet = 3 Cups)
                </h2>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg bg-[#F8F9F7] border border-[#E2E7E1]">
                  <div className="text-[11px] text-[#5A6B60]">Cartons Packed</div>
                  <div className="font-mono text-lg font-bold text-[#14261C] tabular-nums">{cartons.length}</div>
                </div>
                <div className="p-3 rounded-lg bg-[#F8F9F7] border border-[#E2E7E1]">
                  <div className="text-[11px] text-[#5A6B60]">Packed Packets</div>
                  <div className="font-mono text-lg font-bold text-[#14261C] tabular-nums">
                    {formatNumber(totalPackedPackets)}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#F8F9F7] border border-[#E2E7E1]">
                  <div className="text-[11px] text-[#5A6B60]">Packed Cups (&times;3)</div>
                  <div className="font-mono text-lg font-bold text-[#15803D] tabular-nums">
                    {formatNumber(totalPackedCups)}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#F8F9F7] border border-[#E2E7E1]">
                  <div className="text-[11px] text-[#5A6B60]">Auto Total Cups</div>
                  <div className="font-mono text-lg font-bold text-[#14261C] tabular-nums">
                    {formatNumber(autoCalculatedTotalCups)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#435349] mb-1">
                    Total Paper Cups Produced
                  </label>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={manualTotalCups}
                    onChange={(e) => setManualTotalCups(e.target.value)}
                    placeholder={`Auto: ${autoCalculatedTotalCups}`}
                    className="w-full h-11 px-3 rounded-lg border border-[#CFD7CE] text-sm font-mono tabular-nums focus:outline-none focus:border-[#14261C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#435349] mb-1">
                    Packing Details / Cup Spec
                  </label>
                  <input
                    type="text"
                    value={cartonPackingDetails}
                    onChange={(e) => setCartonPackingDetails(e.target.value)}
                    placeholder="e.g. 150ml Tea Cup — 3 cups/packet"
                    className="w-full h-11 px-3 rounded-lg border border-[#CFD7CE] text-sm focus:outline-none focus:border-[#14261C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#435349] mb-1">Production Remarks</label>
                  <input
                    type="text"
                    value={productionRemarks}
                    onChange={(e) => setProductionRemarks(e.target.value)}
                    placeholder="Shift notes or batch details"
                    className="w-full h-11 px-3 rounded-lg border border-[#CFD7CE] text-sm focus:outline-none focus:border-[#14261C]"
                  />
                </div>
              </div>
            </section>

            {/* Section B: Individual Custom Carton Entries (Temporary Entry Numbers Only) */}
            <section className="bg-white border border-[#DDE2DC] rounded-xl p-5 space-y-4">
              <div className="border-b border-[#E6EBE5] pb-3">
                <h2 className="text-sm font-bold uppercase tracking-wider text-[#14261C]">
                  B. Individual Carton Entries (Custom Packets Per Carton)
                </h2>
                <p className="text-xs text-[#5A6B60] mt-0.5">
                  Packets per carton are NOT fixed. Enter the actual packet count for each carton separately (e.g. 100, 80, 120, 65). Cups calculate automatically (&times;3).
                </p>
              </div>

              <div className="flex flex-wrap items-end gap-3 p-3.5 rounded-lg bg-[#F8F9F7] border border-[#E2E7E1]">
                <div className="w-36">
                  <label className="block text-[11px] font-semibold text-[#435349] mb-1">Number of Cartons</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    inputMode="numeric"
                    value={rowsToAdd}
                    onChange={(e) => setRowsToAdd(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-[#CFD7CE] bg-white text-sm font-mono tabular-nums"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddCartonRows}
                  className="h-10 px-4 rounded-lg bg-[#14261C] hover:bg-[#1F3A2B] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Custom Carton Row(s)</span>
                </button>
              </div>

              {cartons.length === 0 ? (
                <div className="py-6 text-center text-xs text-[#5A6B60] border border-dashed border-[#CFD7CE] rounded-lg">
                  No cartons added yet. Tap &ldquo;Add Custom Carton Row(s)&rdquo; and enter each carton&apos;s actual packet count.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {cartons.map((c, idx) => {
                    const pkts = Math.max(0, Math.floor(Number(c.packets || 0)));
                    const calcCups = pkts * CUPS_PER_PACKET;
                    return (
                      <div
                        key={idx}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end p-3 rounded-lg border border-[#E2E7E1] bg-white"
                      >
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] uppercase tracking-wider text-[#5A6B60] mb-0.5">
                            Temp Entry #
                          </label>
                          <input
                            type="text"
                            value={c.tempEntryNumber || `TMP-${String(idx + 1).padStart(2, '0')}`}
                            onChange={(e) => handleUpdateCarton(idx, { tempEntryNumber: e.target.value })}
                            className="w-full h-9 px-2 rounded border border-[#CFD7CE] font-mono text-xs font-bold text-[#14261C]"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] uppercase tracking-wider text-[#5A6B60] mb-0.5">
                            Actual Packets *
                          </label>
                          <input
                            type="number"
                            min={1}
                            inputMode="numeric"
                            value={c.packets || ''}
                            onChange={(e) =>
                              handleUpdateCarton(idx, { packets: Math.max(0, Math.floor(Number(e.target.value))) })
                            }
                            placeholder="e.g. 80"
                            className="w-full h-9 px-2.5 rounded border border-[#CFD7CE] text-sm font-mono font-bold tabular-nums"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <div className="text-[10px] uppercase tracking-wider text-[#5A6B60] mb-0.5">
                            Calc. Cups (&times;3)
                          </div>
                          <div className="h-9 px-2.5 rounded border border-[#E2E7E1] bg-[#F8F9F7] flex items-center font-mono text-xs font-bold text-[#15803D] tabular-nums">
                            {formatNumber(calcCups)} cups
                          </div>
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] uppercase tracking-wider text-[#5A6B60] mb-0.5">
                            Packing Date
                          </label>
                          <input
                            type="date"
                            value={c.packingDate || productionDate}
                            onChange={(e) => handleUpdateCarton(idx, { packingDate: e.target.value })}
                            className="w-full h-9 px-2 rounded border border-[#CFD7CE] font-mono text-[11px]"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[10px] uppercase tracking-wider text-[#5A6B60] mb-0.5">
                            Remarks
                          </label>
                          <input
                            type="text"
                            value={c.packingRemarks || ''}
                            onChange={(e) => handleUpdateCarton(idx, { packingRemarks: e.target.value })}
                            placeholder="Optional carton note"
                            className="w-full h-9 px-2.5 rounded border border-[#CFD7CE] text-xs"
                          />
                        </div>
                        <div className="sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => handleRemoveCarton(idx)}
                            aria-label="Remove carton row"
                            className="h-9 w-9 rounded border border-[#E2E7E1] text-[#6B7C71] hover:text-[#B91C1C] hover:border-[#FECACA] flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Section C: Loose Packets (Tracked Separately, 3 Cups/Packet) */}
            <section className="bg-white border border-[#DDE2DC] rounded-xl p-5 space-y-4">
              <div className="border-b border-[#E6EBE5] pb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-wider text-[#14261C]">
                    C. Loose Packets (Tracked Separately)
                  </h2>
                  <p className="text-xs text-[#5A6B60] mt-0.5">
                    Stored in separate Loose Packet Stock &mdash; never combined with numbered cartons.
                  </p>
                </div>
                <div className="font-mono text-xs font-bold text-[#B45309] tabular-nums">
                  {loosePacketsNum} pkts = {formatNumber(totalLooseCups)} cups
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#435349] mb-1">Loose Packet Quantity</label>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={totalLoosePackets}
                    onChange={(e) => setTotalLoosePackets(e.target.value)}
                    className="w-full h-11 px-3 rounded-lg border border-[#CFD7CE] text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#435349] mb-1">Loose Packing Details</label>
                  <input
                    type="text"
                    value={loosePackingDetails}
                    onChange={(e) => setLoosePackingDetails(e.target.value)}
                    placeholder="e.g. Poly bag, Rack B"
                    className="w-full h-11 px-3 rounded-lg border border-[#CFD7CE] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#435349] mb-1">Remarks</label>
                  <input
                    type="text"
                    value={looseRemarks}
                    onChange={(e) => setLooseRemarks(e.target.value)}
                    placeholder="Optional note"
                    className="w-full h-11 px-3 rounded-lg border border-[#CFD7CE] text-sm"
                  />
                </div>
              </div>
            </section>

            {/* Section D: Paper Wastage Details */}
            <section className="bg-white border border-[#DDE2DC] rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-3 border-b border-[#E6EBE5] pb-3">
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-wider text-[#14261C]">
                    D. Paper Wastage Details
                  </h2>
                  <p className="text-xs text-[#5A6B60] mt-0.5">
                    Log scrap weight (KG/GRAM), piece count, and upload a wastage photo.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddWastage}
                  className="h-9 px-3 rounded-lg border border-[#14261C] text-[#14261C] hover:bg-[#14261C] hover:text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Wastage</span>
                </button>
              </div>

              {wastages.length === 0 ? (
                <div className="py-5 text-center text-xs text-[#5A6B60] border border-dashed border-[#CFD7CE] rounded-lg">
                  No wastage entries added. Tap &ldquo;Add Wastage&rdquo; to log paper scrap.
                </div>
              ) : (
                <div className="space-y-3">
                  {wastages.map((w, idx) => (
                    <div key={idx} className="p-4 rounded-lg border border-[#E2E7E1] bg-[#FAFBFA] space-y-3">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-[#435349] mb-1">Weight</label>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={w.weightValue}
                            onChange={(e) =>
                              handleUpdateWastage(idx, { weightValue: Math.max(0, Number(e.target.value)) })
                            }
                            className="w-full h-10 px-2.5 rounded border border-[#CFD7CE] bg-white text-sm font-mono tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#435349] mb-1">Unit</label>
                          <select
                            value={w.weightUnit}
                            onChange={(e) =>
                              handleUpdateWastage(idx, {
                                weightUnit: e.target.value === 'GRAM' ? 'GRAM' : 'KG',
                              })
                            }
                            className="w-full h-10 px-2.5 rounded border border-[#CFD7CE] bg-white text-sm font-semibold"
                          >
                            <option value="KG">KG</option>
                            <option value="GRAM">GRAM</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#435349] mb-1">Piece Count</label>
                          <input
                            type="number"
                            min={0}
                            value={w.pieceCount}
                            onChange={(e) =>
                              handleUpdateWastage(idx, {
                                pieceCount: Math.max(0, Math.floor(Number(e.target.value))),
                              })
                            }
                            className="w-full h-10 px-2.5 rounded border border-[#CFD7CE] bg-white text-sm font-mono tabular-nums"
                          />
                        </div>
                        <div className="flex items-end justify-end">
                          <button
                            type="button"
                            onClick={() => handleRemoveWastage(idx)}
                            className="h-10 px-3 rounded border border-[#FECACA] text-[#B91C1C] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                        <div>
                          <label className="block text-[11px] font-semibold text-[#435349] mb-1">Remarks</label>
                          <input
                            type="text"
                            value={w.remarks || ''}
                            onChange={(e) => handleUpdateWastage(idx, { remarks: e.target.value })}
                            placeholder="Reason (e.g. paper reel splice)"
                            className="w-full h-10 px-2.5 rounded border border-[#CFD7CE] bg-white text-xs"
                          />
                        </div>
                        <div className="flex items-center gap-3">
                          <label className="flex-1 h-10 px-3 rounded-lg border border-[#CFD7CE] bg-white hover:border-[#14261C] text-xs font-semibold text-[#14261C] flex items-center justify-center gap-2 cursor-pointer">
                            <Camera className="w-4 h-4 text-[#B45309]" />
                            <span>
                              {uploadingIdx === idx
                                ? 'Uploading...'
                                : w.photoFilename
                                  ? 'Change Photo'
                                  : 'Upload Wastage Photo'}
                            </span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              capture="environment"
                              className="hidden"
                              onChange={(e) => handleWastagePhotoSelect(idx, e.target.files?.[0] || null)}
                            />
                          </label>
                          {w.photoFilename && (
                            <WastageThumb filename={w.photoFilename} label={w.photoOriginalName} />
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Section E: Action Bar */}
            <section className="bg-white border border-[#DDE2DC] rounded-xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="text-xs text-[#5A6B60] font-mono">
                {cartons.length} cartons &middot; {formatNumber(totalPackedPackets)} pkts ({formatNumber(totalPackedCups)}{' '}
                cups) &middot; {loosePacketsNum} loose ({formatNumber(totalLooseCups)} cups) &middot; {totalWastageKg} kg
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  disabled={savingDraft || submitting}
                  className="flex-1 sm:flex-none h-11 px-4 rounded-lg border border-[#CFD7CE] bg-white hover:bg-[#F8F9F7] text-[#14261C] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{savingDraft ? 'Saving...' : 'Save Draft'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPreviewModal(true)}
                  disabled={submitting}
                  className="flex-1 sm:flex-none h-11 px-4 rounded-lg border border-[#14261C] text-[#14261C] hover:bg-[#F4F5F3] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  <span>Preview</span>
                </button>
                <button
                  type="button"
                  onClick={handleSubmitTodayWork}
                  disabled={submitting}
                  className="w-full sm:w-auto h-11 px-5 rounded-lg bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>{submitting ? 'Submitting...' : 'Submit for Verification'}</span>
                </button>
              </div>
            </section>
          </>
        ) : (
          /* Own Submission History ONLY */
          <section className="space-y-3">
            <div className="bg-white border border-[#DDE2DC] rounded-xl p-4">
              <h2 className="text-base font-bold text-[#14261C]">My Production Submissions</h2>
              <p className="text-xs text-[#5A6B60]">
                Track verification status and permanent Carton Numbers assigned by the Disposable Accountant.
              </p>
            </div>

            {!data?.submitted.length ? (
              <div className="bg-white border border-[#DDE2DC] rounded-xl p-8 text-center text-sm text-[#5A6B60]">
                No production reports submitted yet.
              </div>
            ) : (
              data.submitted.map((rep) => (
                <article key={rep.id} className="bg-white border border-[#DDE2DC] rounded-xl p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-[#E6EBE5]">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-[#14261C]">{rep.reportNumber}</span>
                        <span
                          className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${verBadgeClass(
                            rep.verificationStatus
                          )}`}
                        >
                          {verLabel(rep.verificationStatus)}
                        </span>
                        {rep.isDemo && (
                          <span className="text-[10px] font-bold uppercase text-[#B45309]">[DEMO]</span>
                        )}
                      </div>
                      <div className="text-xs text-[#5A6B60] mt-0.5">
                        Prod Date: <span className="font-mono">{rep.productionDate}</span> &middot; Submitted:{' '}
                        <span className="font-mono">
                          {rep.submissionDate} {rep.submissionTime}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openCorrectionModal(rep)}
                      className="h-8 px-3 rounded-lg border border-[#CFD7CE] hover:border-[#14261C] text-xs font-semibold text-[#14261C] flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileEdit className="w-3.5 h-3.5" />
                      <span>Request Correction</span>
                    </button>
                  </div>

                  {rep.verificationNote && (
                    <div className="px-3 py-2 rounded-lg bg-[#F8F9F7] border border-[#E2E7E1] text-xs text-[#435349]">
                      <strong>Accountant Note:</strong> {rep.verificationNote}
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <div className="text-[#5A6B60]">Total Cups</div>
                      <div className="font-mono font-bold text-sm text-[#14261C] tabular-nums">
                        {formatNumber(rep.totalCups)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#5A6B60]">Packed Pkts / Cups</div>
                      <div className="font-mono font-bold text-sm text-[#14261C] tabular-nums">
                        {formatNumber(rep.totalPackedPackets)} / {formatNumber(rep.totalPackedCups)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#5A6B60]">Loose Pkts / Cups</div>
                      <div className="font-mono font-bold text-sm text-[#B45309] tabular-nums">
                        {formatNumber(rep.totalLoosePackets)} / {formatNumber(rep.totalLooseCups)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#5A6B60]">Paper Wastage</div>
                      <div className="font-mono font-bold text-sm text-[#14261C] tabular-nums">
                        {rep.wastageTotalKg || 0} KG
                      </div>
                    </div>
                  </div>

                  {rep.cartonEntries && rep.cartonEntries.length > 0 && (
                    <div className="pt-2 border-t border-[#F0F2EF]">
                      <div className="text-[11px] font-semibold text-[#5A6B60] mb-1.5 flex items-center gap-1">
                        <Package className="w-3.5 h-3.5" />
                        <span>Carton Entries ({rep.cartonEntries.length}):</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {rep.cartonEntries.map((e) => (
                          <span
                            key={e.id}
                            className={`px-2 py-0.5 rounded border font-mono text-[11px] ${verBadgeClass(
                              e.verificationStatus
                            )}`}
                          >
                            {e.assignedCartonNumber ? `${e.assignedCartonNumber} (${e.tempEntryNumber})` : e.tempEntryNumber}:{' '}
                            {e.packets}p / {e.calculatedCups}c
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {rep.wastages && rep.wastages.length > 0 && (
                    <div className="pt-2 border-t border-[#F0F2EF] flex flex-wrap gap-3">
                      {rep.wastages.map((w) => (
                        <div key={w.id} className="flex items-center gap-2.5 text-xs">
                          <WastageThumb filename={w.photoFilename} label={w.remarks} />
                          <div>
                            <div className="font-mono font-semibold text-[#14261C]">
                              {w.weightValue} {w.weightUnit} ({w.pieceCount} pcs)
                            </div>
                            {w.remarks && <div className="text-[#5A6B60]">{w.remarks}</div>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              ))
            )}
          </section>
        )}
      </main>

      {/* Preview Modal */}
      {showPreviewModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white border border-[#DDE2DC] rounded-xl max-w-lg w-full max-h-[85vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E6EBE5] pb-3">
              <h3 className="text-base font-bold text-[#14261C]">Preview Today Work Before Submit</h3>
              <button type="button" onClick={() => setShowPreviewModal(false)} className="p-1 cursor-pointer">
                <X className="w-5 h-5 text-[#5A6B60]" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-[#5A6B60]">Operator</div>
                <div className="font-semibold text-[#14261C]">
                  {user.name} ({user.userId})
                </div>
              </div>
              <div>
                <div className="text-[#5A6B60]">Production Date</div>
                <div className="font-mono font-semibold text-[#14261C]">{productionDate}</div>
              </div>
              <div>
                <div className="text-[#5A6B60]">Packed Packets / Cups</div>
                <div className="font-mono font-bold text-[#14261C]">
                  {formatNumber(totalPackedPackets)} pkts / {formatNumber(totalPackedCups)} cups
                </div>
              </div>
              <div>
                <div className="text-[#5A6B60]">Loose Packets / Cups</div>
                <div className="font-mono font-bold text-[#B45309]">
                  {formatNumber(loosePacketsNum)} pkts / {formatNumber(totalLooseCups)} cups
                </div>
              </div>
              <div>
                <div className="text-[#5A6B60]">Total Paper Cups</div>
                <div className="font-mono font-bold text-[#14261C]">{formatNumber(effectiveTotalCups)}</div>
              </div>
              <div>
                <div className="text-[#5A6B60]">Paper Wastage</div>
                <div className="font-mono font-bold text-[#14261C]">
                  {totalWastageKg} KG ({wastages.length} entries)
                </div>
              </div>
            </div>

            {cartons.length > 0 && (
              <div className="pt-2 border-t border-[#E6EBE5]">
                <div className="text-xs font-semibold text-[#435349] mb-1.5">
                  Temporary Carton Entries ({cartons.length}):
                </div>
                <div className="space-y-1">
                  {cartons.map((c, idx) => (
                    <div key={idx} className="text-xs font-mono flex justify-between px-2.5 py-1.5 rounded bg-[#F8F9F7]">
                      <span>{c.tempEntryNumber || `TMP-${String(idx + 1).padStart(2, '0')}`}</span>
                      <span>
                        {c.packets} pkts = {Number(c.packets || 0) * CUPS_PER_PACKET} cups
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="p-3 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Submitted cartons stay in <strong>PENDING VERIFICATION</strong> until the Disposable Accountant verifies
                them and assigns permanent Carton Numbers.
              </span>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowPreviewModal(false)}
                className="h-10 px-4 rounded-lg border border-[#CFD7CE] text-sm font-semibold cursor-pointer"
              >
                Back to Edit
              </button>
              <button
                type="button"
                onClick={handleSubmitTodayWork}
                disabled={submitting}
                className="h-10 px-5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-sm font-semibold cursor-pointer"
              >
                {submitting ? 'Submitting...' : 'Confirm & Submit'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Controlled Correction Request Modal */}
      {correctionTarget && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitCorrection}
            className="bg-white border border-[#DDE2DC] rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E6EBE5] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#14261C]">Request Controlled Correction</h3>
                <p className="text-xs font-mono text-[#5A6B60]">{correctionTarget.reportNumber}</p>
              </div>
              <button type="button" onClick={() => setCorrectionTarget(null)} className="p-1 cursor-pointer">
                <X className="w-5 h-5 text-[#5A6B60]" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#435349] mb-1">Corrected Total Paper Cups</label>
              <input
                type="number"
                min={0}
                value={correctionCups}
                onChange={(e) => setCorrectionCups(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#435349] mb-1">Updated Production Remarks</label>
              <input
                type="text"
                value={correctionRemarks}
                onChange={(e) => setCorrectionRemarks(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#435349] mb-1">Correction Reason *</label>
              <textarea
                rows={3}
                required
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                placeholder="Explain what needs correction"
                className="w-full p-3 rounded-lg border border-[#CFD7CE] text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCorrectionTarget(null)}
                className="h-10 px-4 rounded-lg border border-[#CFD7CE] text-sm font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sendingCorrection}
                className="h-10 px-4 rounded-lg bg-[#14261C] text-white text-sm font-semibold cursor-pointer"
              >
                {sendingCorrection ? 'Sending...' : 'Submit Correction Request'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

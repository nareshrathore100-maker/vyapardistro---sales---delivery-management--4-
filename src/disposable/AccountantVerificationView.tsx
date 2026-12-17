import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  FileEdit,
  Hash,
  Settings,
  XCircle,
} from 'lucide-react';
import { disposableFetch, formatNumber } from './api';
import type {
  CartonNumberingConfig,
  DataScope,
  ProductionReportRecord,
} from './types';

interface Props {
  scope: DataScope;
  onVerified: () => void;
  onOpenNumberingSettings: () => void;
  onInspectCarton: (cartonNumber: string) => void;
}

function statusPillClass(status: string): string {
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

export const AccountantVerificationView: React.FC<Props> = ({
  scope,
  onVerified,
  onOpenNumberingSettings,
  onInspectCarton,
}) => {
  const [filterStatus, setFilterStatus] = useState<'PENDING' | 'VERIFIED' | 'REJECTED' | 'CORRECTION_REQUESTED' | 'ALL'>('PENDING');
  const [reports, setReports] = useState<ProductionReportRecord[]>([]);
  const [numbering, setNumbering] = useState<CartonNumberingConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [noteByReport, setNoteByReport] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const res = await disposableFetch<{
        reports: ProductionReportRecord[];
        numbering: CartonNumberingConfig;
      }>(`/accountant/verification?scope=${scope}&verificationStatus=${filterStatus}`);
      setReports(res.reports);
      setNumbering(res.numbering);
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to load verification queue.' });
    } finally {
      setLoading(false);
    }
  }, [scope, filterStatus]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const handleApproveAll = async (report: ProductionReportRecord) => {
    setBusyKey(`all-${report.id}`);
    setFeedback(null);
    try {
      const res = await disposableFetch<{
        assignedCartons: { cartonNumber: string }[];
      }>(`/accountant/verification/${report.id}/approve`, {
        method: 'POST',
        body: { approveAll: true, note: noteByReport[report.id] || '' },
      });
      setFeedback({
        type: 'success',
        text: `Approved ${res.assignedCartons.length} carton(s) in ${report.reportNumber} and assigned: ${res.assignedCartons
          .map((c) => c.cartonNumber)
          .join(', ')}`,
      });
      await loadQueue();
      onVerified();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to approve cartons.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleApproveSingle = async (reportId: string, entryId: string, tempLabel: string) => {
    setBusyKey(`one-${entryId}`);
    setFeedback(null);
    try {
      const res = await disposableFetch<{
        assignedCartons: { cartonNumber: string }[];
      }>(`/accountant/verification/${reportId}/approve`, {
        method: 'POST',
        body: { entryIds: [entryId], note: noteByReport[reportId] || '' },
      });
      setFeedback({
        type: 'success',
        text: `Approved ${tempLabel} and assigned permanent Carton Number ${res.assignedCartons[0]?.cartonNumber || ''}. Stock is now IN STOCK.`,
      });
      await loadQueue();
      onVerified();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to approve carton.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleRejectSingle = async (reportId: string, entryId: string) => {
    const reason = (noteByReport[reportId] || '').trim();
    if (!reason) {
      setFeedback({ type: 'error', text: 'Enter a rejection reason in the Verification Note box before rejecting.' });
      return;
    }
    setBusyKey(`rej-${entryId}`);
    setFeedback(null);
    try {
      await disposableFetch(`/accountant/verification/${reportId}/reject`, {
        method: 'POST',
        body: { entryId, reason },
      });
      setFeedback({ type: 'success', text: 'Carton entry rejected. It will not enter available stock.' });
      await loadQueue();
      onVerified();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to reject entry.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleRejectReport = async (report: ProductionReportRecord) => {
    const reason = (noteByReport[report.id] || '').trim();
    if (!reason) {
      setFeedback({ type: 'error', text: `Enter a rejection reason for ${report.reportNumber} first.` });
      return;
    }
    setBusyKey(`rejrep-${report.id}`);
    setFeedback(null);
    try {
      await disposableFetch(`/accountant/verification/${report.id}/reject`, {
        method: 'POST',
        body: { reason },
      });
      setFeedback({
        type: 'success',
        text: `Report ${report.reportNumber} rejected. Pending cartons were excluded from available stock.`,
      });
      await loadQueue();
      onVerified();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to reject report.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleRequestCorrection = async (report: ProductionReportRecord) => {
    const reason = (noteByReport[report.id] || '').trim();
    if (!reason) {
      setFeedback({ type: 'error', text: `Enter correction instructions for ${report.reportNumber} first.` });
      return;
    }
    setBusyKey(`corr-${report.id}`);
    setFeedback(null);
    try {
      await disposableFetch(`/accountant/verification/${report.id}/request-correction`, {
        method: 'POST',
        body: { reason },
      });
      setFeedback({
        type: 'success',
        text: `Correction requested on ${report.reportNumber}. Cartons remain locked out of saleable stock.`,
      });
      await loadQueue();
      onVerified();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to request correction.' });
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#14261C]">
            Production Verification &amp; Carton Number Assignment
          </h1>
          <p className="text-xs text-[#5A6B60]">
            Only verified cartons approved here receive permanent unique Carton Numbers and enter Available Stock (1 packet = 3 cups).
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {numbering && (
            <div className="px-3.5 py-2 rounded-lg bg-[#14261C] text-white flex items-center gap-2.5">
              <Hash className="w-4 h-4 text-[#F59E0B]" />
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[#A6B8AD]">Next Permanent Carton #</div>
                <div className="font-mono text-xs font-bold">{numbering.previewNext}</div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={onOpenNumberingSettings}
            className="h-10 px-3.5 rounded-lg border border-[#CFD7CE] bg-white hover:border-[#14261C] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Edit Pattern</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-lg border text-sm font-medium ${
            feedback.type === 'error'
              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
              : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-white border border-[#DDE2DC] rounded-xl p-3">
        {(
          [
            ['PENDING', 'Awaiting Verification'],
            ['VERIFIED', 'Verified & Numbered'],
            ['CORRECTION_REQUESTED', 'Correction Requested'],
            ['REJECTED', 'Rejected'],
            ['ALL', 'All Reports'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilterStatus(key)}
            className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
              filterStatus === key ? 'bg-[#14261C] text-white' : 'bg-[#F4F5F3] text-[#435349]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="bg-white border border-[#DDE2DC] rounded-xl p-8 text-center text-sm text-[#5A6B60]">
          Loading verification queue...
        </div>
      ) : reports.length === 0 ? (
        <div className="bg-white border border-[#DDE2DC] rounded-xl p-10 text-center space-y-2">
          <ClipboardCheck className="w-8 h-8 text-[#15803D] mx-auto" />
          <div className="text-sm font-semibold text-[#14261C]">No production reports in this queue</div>
          <p className="text-xs text-[#5A6B60]">
            When a Machine Operator submits Today Work, their temporary carton entries will appear here for verification.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {reports.map((rep) => {
            const entries = rep.cartonEntries || [];
            const pendingCount = entries.filter(
              (e) => e.verificationStatus === 'PENDING_VERIFICATION' || e.verificationStatus === 'CORRECTION_REQUESTED'
            ).length;

            return (
              <section key={rep.id} className="bg-white border border-[#DDE2DC] rounded-xl overflow-hidden">
                {/* Report Header */}
                <div className="p-4 bg-[#FAFBFA] border-b border-[#DDE2DC] flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-[#14261C]">{rep.reportNumber}</span>
                      <span
                        className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${statusPillClass(
                          rep.verificationStatus
                        )}`}
                      >
                        {rep.verificationStatus.replace(/_/g, ' ')}
                      </span>
                      {rep.isDemo && (
                        <span className="text-[10px] font-bold uppercase text-[#B45309]">[DEMO]</span>
                      )}
                    </div>
                    <div className="text-xs text-[#5A6B60] mt-1">
                      Operator: <strong className="text-[#14261C]">{rep.operatorName}</strong> ({rep.operatorCode}) &middot;
                      Prod Date: <span className="font-mono">{rep.productionDate}</span> &middot; Submitted:{' '}
                      <span className="font-mono">
                        {rep.submissionDate} {rep.submissionTime}
                      </span>
                    </div>
                  </div>
                  <div className="text-right text-xs font-mono">
                    <div className="font-bold text-[#14261C]">
                      {rep.totalCartons} Cartons &middot; {formatNumber(rep.totalPackedPackets)} Pkts /{' '}
                      {formatNumber(rep.totalPackedCups)} Cups
                    </div>
                    {rep.totalLoosePackets > 0 && (
                      <div className="text-[#B45309]">
                        Loose: {formatNumber(rep.totalLoosePackets)} Pkts ({formatNumber(rep.totalLooseCups)} Cups)
                      </div>
                    )}
                  </div>
                </div>

                {/* Individual Carton Entries Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F8F9F7] text-[#435349] border-b border-[#E6EBE5]">
                      <tr>
                        <th className="text-left px-3.5 py-2 font-semibold">Temp Entry #</th>
                        <th className="text-left px-3.5 py-2 font-semibold">Packing Date</th>
                        <th className="text-right px-3.5 py-2 font-semibold">Actual Packets</th>
                        <th className="text-right px-3.5 py-2 font-semibold">Calculated Cups (&times;3)</th>
                        <th className="text-left px-3.5 py-2 font-semibold">Packing Remarks</th>
                        <th className="text-left px-3.5 py-2 font-semibold">Status / Assigned Carton #</th>
                        <th className="text-right px-3.5 py-2 font-semibold">Carton Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFF2EE]">
                      {entries.map((entry) => {
                        const canApprove =
                          entry.verificationStatus === 'PENDING_VERIFICATION' ||
                          entry.verificationStatus === 'CORRECTION_REQUESTED';
                        return (
                          <tr key={entry.id} className="hover:bg-[#FAFBF9]">
                            <td className="px-3.5 py-2.5 font-mono font-bold text-[#14261C]">
                              {entry.tempEntryNumber}
                            </td>
                            <td className="px-3.5 py-2.5 font-mono text-[#5A6B60]">{entry.packingDate}</td>
                            <td className="px-3.5 py-2.5 text-right font-mono font-bold tabular-nums">
                              {formatNumber(entry.packets)} pkts
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono font-bold text-[#15803D] tabular-nums">
                              {formatNumber(entry.calculatedCups)} cups
                            </td>
                            <td className="px-3.5 py-2.5 text-[#5A6B60]">{entry.packingRemarks || '—'}</td>
                            <td className="px-3.5 py-2.5">
                              {entry.assignedCartonNumber ? (
                                <button
                                  type="button"
                                  onClick={() => onInspectCarton(entry.assignedCartonNumber!)}
                                  className="font-mono font-bold text-[#15803D] underline cursor-pointer"
                                >
                                  {entry.assignedCartonNumber} (IN STOCK)
                                </button>
                              ) : (
                                <span
                                  className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${statusPillClass(
                                    entry.verificationStatus
                                  )}`}
                                >
                                  {entry.verificationStatus.replace(/_/g, ' ')}
                                </span>
                              )}
                              {entry.rejectionReason && (
                                <div className="text-[11px] text-[#B91C1C] mt-0.5">{entry.rejectionReason}</div>
                              )}
                            </td>
                            <td className="px-3.5 py-2.5 text-right whitespace-nowrap space-x-2">
                              {canApprove ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={busyKey !== null}
                                    onClick={() => handleApproveSingle(rep.id, entry.id, entry.tempEntryNumber)}
                                    className="px-2.5 py-1 rounded bg-[#15803D] hover:bg-[#166534] text-white text-[11px] font-semibold cursor-pointer"
                                  >
                                    {busyKey === `one-${entry.id}` ? 'Assigning...' : 'Approve & Assign #'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyKey !== null}
                                    onClick={() => handleRejectSingle(rep.id, entry.id)}
                                    className="px-2 py-1 rounded border border-[#FECACA] text-[#B91C1C] text-[11px] font-semibold cursor-pointer"
                                  >
                                    Reject
                                  </button>
                                </>
                              ) : (
                                <span className="text-[11px] text-[#6B7C71] font-mono">Processed</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Report-level Action Bar */}
                {pendingCount > 0 && (
                  <div className="p-4 bg-[#FAFBFA] border-t border-[#E6EBE5] flex flex-wrap items-center gap-2.5">
                    <input
                      type="text"
                      value={noteByReport[rep.id] || ''}
                      onChange={(e) => setNoteByReport((prev) => ({ ...prev, [rep.id]: e.target.value }))}
                      placeholder="Verification note (required when rejecting or requesting correction)"
                      className="flex-1 min-w-[220px] h-9 px-3 rounded-lg border border-[#CFD7CE] bg-white text-xs"
                    />
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => handleApproveAll(rep)}
                      className="h-9 px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {busyKey === `all-${rep.id}`
                          ? 'Approving...'
                          : `Approve All ${pendingCount} Valid Carton(s)`}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => handleRequestCorrection(rep)}
                      className="h-9 px-3 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileEdit className="w-3.5 h-3.5" />
                      <span>Request Correction</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => handleRejectReport(rep)}
                      className="h-9 px-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject Report</span>
                    </button>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};

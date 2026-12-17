import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  Hash,
  KeyRound,
  Printer,
  Search,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import { disposableFetch, downloadExcelCsv, formatNumber, useProtectedMediaUrl } from './api';
import type {
  CartonNumberingConfig,
  CorrectionRequestRecord,
  DataScope,
  DisposableAuditLog,
  DisposableUser,
  ProductionReportRecord,
  WastageEntryRecord,
} from './types';

const ProtectedPhotoViewer: React.FC<{
  filename: string | null | undefined;
  alt?: string;
  onZoom?: (filename: string) => void;
}> = ({ filename, alt, onZoom }) => {
  const url = useProtectedMediaUrl(filename);
  if (!filename) return <span className="text-[#8E9C93]">No Photo</span>;
  if (!url) return <span className="text-[11px] text-[#6B7C71]">Loading...</span>;
  return (
    <button
      type="button"
      onClick={() => onZoom?.(filename)}
      className="group relative inline-block cursor-pointer"
      title="View full wastage photo"
    >
      <img
        src={url}
        alt={alt || 'Wastage evidence'}
        className="w-12 h-12 rounded object-cover border border-[#CFD7CE] group-hover:border-[#14261C]"
      />
    </button>
  );
};

export const PhotoLightboxModal: React.FC<{ filename: string | null; onClose: () => void }> = ({
  filename,
  onClose,
}) => {
  const url = useProtectedMediaUrl(filename);
  if (!filename) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-white rounded-xl max-w-2xl w-full p-4 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E6EBE5] pb-2">
          <div className="text-xs font-mono font-semibold text-[#14261C]">Preserved Wastage Photo: {filename}</div>
          <button type="button" onClick={onClose} className="p-1 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex items-center justify-center bg-[#F4F5F3] rounded-lg min-h-[240px] p-3">
          {url ? (
            <img src={url} alt="Preserved paper wastage" className="max-h-[65vh] object-contain rounded" />
          ) : (
            <div className="text-sm text-[#5A6B60]">Loading original wastage photo...</div>
          )}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// PRODUCTION REPORTS VIEW (Daily, Operator-wise, Monthly, Date/Carton Filters)
// ============================================================================
export const ProductionReportsView: React.FC<{
  scope: DataScope;
  operators: DisposableUser[];
  initialDate?: string;
  onInspectCarton: (cartonNumber: string) => void;
  onZoomPhoto: (filename: string) => void;
}> = ({ scope, operators, initialDate = '', onInspectCarton, onZoomPhoto }) => {
  const [viewMode, setViewMode] = useState<'DETAILED' | 'DAILY' | 'OPERATOR' | 'MONTHLY'>('DETAILED');
  const [fromDate, setFromDate] = useState(initialDate);
  const [toDate, setToDate] = useState(initialDate);
  const [operatorId, setOperatorId] = useState('');
  const [cartonSearch, setCartonSearch] = useState('');
  const [status, setStatus] = useState<'SUBMITTED' | 'DRAFT'>('SUBMITTED');
  const [loading, setLoading] = useState(true);
  const [reports, setReports] = useState<ProductionReportRecord[]>([]);
  const [dailySummary, setDailySummary] = useState<
    { date: string; reports: number; cups: number; cartons: number; packedPackets: number; loosePackets: number; wastageKg: number }[]
  >([]);
  const [operatorSummary, setOperatorSummary] = useState<
    { operatorId: string; operatorCode: string; operatorName: string; reports: number; cups: number; cartons: number; packedPackets: number; loosePackets: number; wastageKg: number }[]
  >([]);
  const [monthlySummary, setMonthlySummary] = useState<
    { month: string; reports: number; cups: number; cartons: number; packedPackets: number; loosePackets: number; wastageKg: number }[]
  >([]);
  const [selectedReport, setSelectedReport] = useState<ProductionReportRecord | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ scope, status });
      if (fromDate) qs.set('fromDate', fromDate);
      if (toDate) qs.set('toDate', toDate);
      if (operatorId) qs.set('operatorId', operatorId);
      if (cartonSearch.trim()) qs.set('cartonNumber', cartonSearch.trim());
      const res = await disposableFetch<{
        reports: ProductionReportRecord[];
        dailySummary: typeof dailySummary;
        operatorSummary: typeof operatorSummary;
        monthlySummary: typeof monthlySummary;
      }>(`/accountant/reports?${qs.toString()}`);
      setReports(res.reports);
      setDailySummary(res.dailySummary);
      setOperatorSummary(res.operatorSummary);
      setMonthlySummary(res.monthlySummary);
    } finally {
      setLoading(false);
    }
  }, [scope, status, fromDate, toDate, operatorId, cartonSearch]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleExport = () => {
    if (viewMode === 'DAILY') {
      downloadExcelCsv(
        'production_daily_summary.csv',
        ['Date', 'Reports', 'Total Cups', 'Total Cartons', 'Packed Packets', 'Loose Packets', 'Wastage (KG)'],
        dailySummary.map((d) => [d.date, d.reports, d.cups, d.cartons, d.packedPackets, d.loosePackets, d.wastageKg])
      );
      return;
    }
    if (viewMode === 'OPERATOR') {
      downloadExcelCsv(
        'production_operator_summary.csv',
        ['Operator Code', 'Operator Name', 'Reports', 'Total Cups', 'Total Cartons', 'Packed Packets', 'Loose Packets', 'Wastage (KG)'],
        operatorSummary.map((o) => [
          o.operatorCode,
          o.operatorName,
          o.reports,
          o.cups,
          o.cartons,
          o.packedPackets,
          o.loosePackets,
          o.wastageKg,
        ])
      );
      return;
    }
    if (viewMode === 'MONTHLY') {
      downloadExcelCsv(
        'production_monthly_summary.csv',
        ['Month', 'Reports', 'Total Cups', 'Total Cartons', 'Packed Packets', 'Loose Packets', 'Wastage (KG)'],
        monthlySummary.map((m) => [m.month, m.reports, m.cups, m.cartons, m.packedPackets, m.loosePackets, m.wastageKg])
      );
      return;
    }
    downloadExcelCsv(
      'production_reports_detailed.csv',
      [
        'Report Number',
        'Production Date',
        'Submitted At',
        'Operator',
        'Shift',
        'Verification Status',
        'Total Cups Produced',
        'Cartons',
        'Packed Packets',
        'Packed Cups (x3)',
        'Loose Packets',
        'Loose Cups (x3)',
        'Wastage (KG)',
        'Assigned Carton Numbers',
        'Demo Flag',
      ],
      reports.map((r) => [
        r.reportNumber,
        r.productionDate,
        r.submissionDate ? `${r.submissionDate} ${r.submissionTime || ''}` : 'Draft',
        `${r.operatorName} (${r.operatorCode})`,
        r.machineShift,
        r.verificationStatus,
        r.totalCups,
        r.totalCartons,
        r.totalPackedPackets,
        r.totalPackedCups,
        r.totalLoosePackets,
        r.totalLooseCups,
        r.wastageTotalKg || 0,
        (r.cartons || []).map((c) => c.cartonNumber).join(' | '),
        r.isDemo ? 'DEMO' : 'REAL',
      ])
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#14261C]">Production Reports</h1>
          <p className="text-xs text-[#5A6B60]">
            Daily, Operator-wise, Monthly, and Carton-wise production history (1 Packet = 3 Cups) with Excel &amp; Print/PDF export.
          </p>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={handleExport}
            className="h-9 px-3 rounded-lg border border-[#CFD7CE] bg-white hover:border-[#14261C] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="h-9 px-3 rounded-lg bg-[#14261C] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / PDF</span>
          </button>
        </div>
      </div>

      {/* Filters & Report View Switcher */}
      <div className="bg-white border border-[#DDE2DC] rounded-xl p-4 space-y-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['DETAILED', 'Detailed Reports'],
                ['DAILY', 'Daily Report'],
                ['OPERATOR', 'Operator-Wise'],
                ['MONTHLY', 'Monthly Report'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setViewMode(key)}
                className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                  viewMode === key ? 'bg-[#14261C] text-white' : 'bg-[#F4F5F3] text-[#435349]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as 'SUBMITTED' | 'DRAFT')}
            className="h-8 px-2.5 rounded-lg border border-[#CFD7CE] text-xs font-semibold bg-white"
          >
            <option value="SUBMITTED">Submitted Reports</option>
            <option value="DRAFT">Operator Drafts</option>
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            title="From Date"
            className="h-9 px-2.5 rounded-lg border border-[#CFD7CE] text-xs font-mono"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            title="To Date"
            className="h-9 px-2.5 rounded-lg border border-[#CFD7CE] text-xs font-mono"
          />
          <select
            value={operatorId}
            onChange={(e) => setOperatorId(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-[#CFD7CE] text-xs bg-white"
          >
            <option value="">All Operators</option>
            {operators.map((op) => (
              <option key={op.id} value={op.id}>
                {op.name} ({op.userId})
              </option>
            ))}
          </select>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6B7C71] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={cartonSearch}
              onChange={(e) => setCartonSearch(e.target.value)}
              placeholder="Filter by Carton #..."
              className="w-full h-9 pl-8 pr-3 rounded-lg border border-[#CFD7CE] text-xs font-mono"
            />
          </div>
        </div>
      </div>

      {/* Report Table */}
      <div className="bg-white border border-[#DDE2DC] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          {viewMode === 'DETAILED' && (
            <table className="w-full text-xs">
              <thead className="bg-[#F8F9F7] text-[#435349] border-b border-[#DDE2DC]">
                <tr>
                  <th className="text-left px-3.5 py-2.5 font-semibold">Report #</th>
                  <th className="text-left px-3.5 py-2.5 font-semibold">Prod. Date</th>
                  <th className="text-left px-3.5 py-2.5 font-semibold">Operator</th>
                  <th className="text-left px-3.5 py-2.5 font-semibold">Verification</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Cups Produced</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Cartons</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Packed Pkts / Cups</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Loose Pkts / Cups</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Wastage KG</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold print:hidden">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF2EE]">
                {loading ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-[#5A6B60]">
                      Loading production reports...
                    </td>
                  </tr>
                ) : reports.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-[#5A6B60]">
                      No production reports match your filters.
                    </td>
                  </tr>
                ) : (
                  reports.map((r) => (
                    <tr key={r.id} className="hover:bg-[#FAFBF9]">
                      <td className="px-3.5 py-2.5 font-mono font-bold text-[#14261C]">
                        {r.reportNumber}
                        {r.isDemo && <span className="ml-1.5 font-sans text-[10px] text-[#B45309]">[DEMO]</span>}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[#5A6B60]">{r.productionDate}</td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-medium text-[#14261C]">{r.operatorName}</div>
                        <div className="text-[11px] font-mono text-[#6B7C71]">{r.operatorCode}</div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`text-[11px] font-semibold ${
                            r.verificationStatus === 'VERIFIED'
                              ? 'text-[#15803D]'
                              : r.verificationStatus === 'REJECTED'
                                ? 'text-[#B91C1C]'
                                : 'text-[#B45309]'
                          }`}
                        >
                          {r.verificationStatus.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">{formatNumber(r.totalCups)}</td>
                      <td className="px-3.5 py-2.5 text-right font-mono font-bold tabular-nums">{r.totalCartons}</td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                        <div className="font-semibold text-[#14261C]">{formatNumber(r.totalPackedPackets)} pkts</div>
                        <div className="text-[10px] text-[#6B7C71]">{formatNumber(r.totalPackedCups)} cups</div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                        <div className="font-semibold text-[#B45309]">{formatNumber(r.totalLoosePackets)} pkts</div>
                        <div className="text-[10px] text-[#6B7C71]">{formatNumber(r.totalLooseCups)} cups</div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">{r.wastageTotalKg || 0}</td>
                      <td className="px-3.5 py-2.5 text-right print:hidden">
                        <button
                          type="button"
                          onClick={() => setSelectedReport(r)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#14261C] underline cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Details</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {viewMode === 'DAILY' && (
            <table className="w-full text-xs">
              <thead className="bg-[#F8F9F7] text-[#435349] border-b border-[#DDE2DC]">
                <tr>
                  <th className="text-left px-3.5 py-2.5 font-semibold">Production Date</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Reports</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Paper Cups</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Cartons</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Packed Pkts / Cups</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Loose Pkts / Cups</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Wastage (KG)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF2EE]">
                {dailySummary.map((d) => (
                  <tr key={d.date}>
                    <td className="px-3.5 py-2.5 font-mono font-bold text-[#14261C]">{d.date}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono">{d.reports}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono">{formatNumber(d.cups)}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-bold">{d.cartons}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono">
                      <div>{formatNumber(d.packedPackets)} pkts</div>
                      <div className="text-[10px] text-[#6B7C71]">{formatNumber(d.packedPackets * 3)} cups</div>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono">
                      <div className="text-[#B45309]">{formatNumber(d.loosePackets)} pkts</div>
                      <div className="text-[10px] text-[#6B7C71]">{formatNumber(d.loosePackets * 3)} cups</div>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono">{d.wastageKg}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {viewMode === 'OPERATOR' && (
            <table className="w-full text-xs">
              <thead className="bg-[#F8F9F7] text-[#435349] border-b border-[#DDE2DC]">
                <tr>
                  <th className="text-left px-3.5 py-2.5 font-semibold">Operator</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Reports</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Paper Cups</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Cartons</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Packed Pkts / Cups</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Loose Pkts / Cups</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Wastage (KG)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF2EE]">
                {operatorSummary.map((o) => (
                  <tr key={o.operatorId}>
                    <td className="px-3.5 py-2.5 font-semibold text-[#14261C]">
                      {o.operatorName} <span className="font-mono text-[#6B7C71]">({o.operatorCode})</span>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono">{o.reports}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono">{formatNumber(o.cups)}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-bold">{o.cartons}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono">
                      <div>{formatNumber(o.packedPackets)} pkts</div>
                      <div className="text-[10px] text-[#6B7C71]">{formatNumber(o.packedPackets * 3)} cups</div>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono">
                      <div className="text-[#B45309]">{formatNumber(o.loosePackets)} pkts</div>
                      <div className="text-[10px] text-[#6B7C71]">{formatNumber(o.loosePackets * 3)} cups</div>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono">{o.wastageKg}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {viewMode === 'MONTHLY' && (
            <table className="w-full text-xs">
              <thead className="bg-[#F8F9F7] text-[#435349] border-b border-[#DDE2DC]">
                <tr>
                  <th className="text-left px-3.5 py-2.5 font-semibold">Month</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Reports</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Paper Cups</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Cartons</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Packed Pkts / Cups</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Loose Pkts / Cups</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Wastage (KG)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF2EE]">
                {monthlySummary.map((m) => (
                  <tr key={m.month}>
                    <td className="px-3.5 py-2.5 font-mono font-bold text-[#14261C]">{m.month}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono">{m.reports}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono">{formatNumber(m.cups)}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-bold">{m.cartons}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono">
                      <div>{formatNumber(m.packedPackets)} pkts</div>
                      <div className="text-[10px] text-[#6B7C71]">{formatNumber(m.packedPackets * 3)} cups</div>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono">
                      <div className="text-[#B45309]">{formatNumber(m.loosePackets)} pkts</div>
                      <div className="text-[10px] text-[#6B7C71]">{formatNumber(m.loosePackets * 3)} cups</div>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono">{m.wastageKg}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Report Detail Modal */}
      {selectedReport && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white border border-[#DDE2DC] rounded-xl max-w-3xl w-full max-h-[88vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between border-b border-[#E6EBE5] pb-3">
              <div>
                <div className="text-xs uppercase tracking-wider text-[#5A6B60]">
                  Production Report Details &middot; {selectedReport.verificationStatus.replace(/_/g, ' ')}
                </div>
                <h3 className="text-lg font-bold font-mono text-[#14261C]">{selectedReport.reportNumber}</h3>
                <p className="text-xs text-[#5A6B60]">
                  {selectedReport.operatorName} ({selectedReport.operatorCode}) &middot; Prod Date:{' '}
                  {selectedReport.productionDate} &middot; Submitted: {selectedReport.submissionDate}{' '}
                  {selectedReport.submissionTime}
                </p>
              </div>
              <button type="button" onClick={() => setSelectedReport(null)} className="p-1 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-lg bg-[#F8F9F7] border border-[#E2E7E1] text-xs">
              <div>
                <div className="text-[#5A6B60]">Total Cups Produced</div>
                <div className="font-mono font-bold text-sm">{formatNumber(selectedReport.totalCups)}</div>
              </div>
              <div>
                <div className="text-[#5A6B60]">Packed ({selectedReport.totalCartons} cartons)</div>
                <div className="font-mono font-bold text-sm">
                  {formatNumber(selectedReport.totalPackedPackets)} pkts
                </div>
                <div className="text-[11px] font-mono text-[#5A6B60]">
                  {formatNumber(selectedReport.totalPackedCups)} cups (x3)
                </div>
              </div>
              <div>
                <div className="text-[#5A6B60]">Loose Packets</div>
                <div className="font-mono font-bold text-sm text-[#B45309]">
                  {formatNumber(selectedReport.totalLoosePackets)} pkts
                </div>
                <div className="text-[11px] font-mono text-[#5A6B60]">
                  {formatNumber(selectedReport.totalLooseCups)} cups (x3)
                </div>
              </div>
              <div>
                <div className="text-[#5A6B60]">Wastage</div>
                <div className="font-mono font-bold text-sm">{selectedReport.wastageTotalKg || 0} KG</div>
              </div>
            </div>

            {selectedReport.cartonPackingDetails && (
              <div className="text-xs">
                <strong>Packing Details:</strong> {selectedReport.cartonPackingDetails}
              </div>
            )}
            {selectedReport.productionRemarks && (
              <div className="text-xs">
                <strong>Production Remarks:</strong> {selectedReport.productionRemarks}
              </div>
            )}

            {selectedReport.cartonEntries && selectedReport.cartonEntries.length > 0 && (
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#435349] mb-2">
                  Carton Breakdown ({selectedReport.cartonEntries.length} Entries &middot; 1 Packet = 3 Cups)
                </h4>
                <div className="border border-[#E2E7E1] rounded-lg overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F8F9F7] text-[#435349] border-b border-[#E2E7E1]">
                      <tr>
                        <th className="text-left px-3 py-2 font-semibold">Temp Entry #</th>
                        <th className="text-right px-3 py-2 font-semibold">Packets</th>
                        <th className="text-right px-3 py-2 font-semibold">Cups (x3)</th>
                        <th className="text-left px-3 py-2 font-semibold">Verification</th>
                        <th className="text-left px-3 py-2 font-semibold">Permanent Carton #</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFF2EE]">
                      {selectedReport.cartonEntries.map((entry) => (
                        <tr key={entry.id}>
                          <td className="px-3 py-2 font-mono">{entry.tempEntryNumber}</td>
                          <td className="px-3 py-2 text-right font-mono font-semibold">
                            {formatNumber(entry.packets)} pkts
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-[#5A6B60]">
                            {formatNumber(entry.calculatedCups)} cups
                          </td>
                          <td className="px-3 py-2 text-[11px] font-semibold">
                            {entry.verificationStatus.replace(/_/g, ' ')}
                          </td>
                          <td className="px-3 py-2 font-mono">
                            {entry.assignedCartonNumber ? (
                              <button
                                type="button"
                                onClick={() => {
                                  const num = entry.assignedCartonNumber;
                                  setSelectedReport(null);
                                  if (num) onInspectCarton(num);
                                }}
                                className="font-bold text-[#14261C] underline cursor-pointer"
                              >
                                {entry.assignedCartonNumber}
                              </button>
                            ) : (
                              <span className="text-[#8E9C93]">Not Assigned</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {selectedReport.cartons && selectedReport.cartons.length > 0 && (
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#435349] mb-2">
                  Approved &amp; Active Cartons ({selectedReport.cartons.length})
                </h4>
                <div className="flex flex-wrap gap-2">
                  {selectedReport.cartons.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedReport(null);
                        onInspectCarton(c.cartonNumber);
                      }}
                      className="px-2.5 py-1 rounded border border-[#CFD7CE] hover:border-[#14261C] bg-[#F8F9F7] font-mono text-xs cursor-pointer"
                    >
                      {c.cartonNumber} ({c.availablePackets}/{c.originalPackets}p &middot; {c.availableCups} cups)
                    </button>
                  ))}
                </div>
              </div>
            )}

            {selectedReport.wastages && selectedReport.wastages.length > 0 && (
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#435349] mb-2">
                  Paper Wastage Entries ({selectedReport.wastages.length})
                </h4>
                <div className="space-y-2">
                  {selectedReport.wastages.map((w) => (
                    <div key={w.id} className="p-3 rounded-lg border border-[#E2E7E1] flex items-center gap-3 text-xs">
                      <ProtectedPhotoViewer filename={w.photoFilename} alt={w.remarks} onZoom={onZoomPhoto} />
                      <div>
                        <div className="font-mono font-bold text-[#14261C]">
                          {w.weightValue} {w.weightUnit} ({w.weightKg} KG) &middot; {w.pieceCount} pieces
                        </div>
                        <div className="text-[#5A6B60] mt-0.5">{w.remarks || 'No remarks'}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// PAPER WASTAGE REGISTER VIEW
// ============================================================================
export const WastageRegisterView: React.FC<{
  scope: DataScope;
  operators: DisposableUser[];
  onZoomPhoto: (filename: string) => void;
}> = ({ scope, operators, onZoomPhoto }) => {
  const [tab, setTab] = useState<'ENTRIES' | 'DAILY' | 'OPERATOR' | 'MONTHLY'>('ENTRIES');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [operatorId, setOperatorId] = useState('');
  const [data, setData] = useState<{
    entries: WastageEntryRecord[];
    dailySummary: { date: string; entries: number; weightKg: number; pieces: number }[];
    operatorSummary: { operatorId: string; operatorCode: string; operatorName: string; entries: number; weightKg: number; pieces: number }[];
    monthlySummary: { month: string; entries: number; weightKg: number; pieces: number }[];
    totals: { entriesCount: number; totalWeightKg: number; totalPieces: number; withPhotosCount: number };
  } | null>(null);

  const loadWastage = useCallback(async () => {
    const qs = new URLSearchParams({ scope });
    if (fromDate) qs.set('fromDate', fromDate);
    if (toDate) qs.set('toDate', toDate);
    if (operatorId) qs.set('operatorId', operatorId);
    const res = await disposableFetch<NonNullable<typeof data>>(`/accountant/wastage?${qs.toString()}`);
    setData(res);
  }, [scope, fromDate, toDate, operatorId]);

  useEffect(() => {
    loadWastage();
  }, [loadWastage]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#14261C]">Paper Wastage Register</h1>
          <p className="text-xs text-[#5A6B60]">
            Daily, Operator-wise, and Monthly paper wastage weights, pieces, remarks, and preserved original photos.
          </p>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={() =>
              data &&
              downloadExcelCsv(
                'paper_wastage_register.csv',
                ['Date', 'Report #', 'Operator', 'Weight', 'Unit', 'Weight (KG)', 'Pieces', 'Photo File', 'Remarks'],
                data.entries.map((e) => [
                  e.productionDate,
                  e.reportNumber,
                  `${e.operatorName} (${e.operatorCode})`,
                  e.weightValue,
                  e.weightUnit,
                  e.weightKg,
                  e.pieceCount,
                  e.photoOriginalName || e.photoFilename || '',
                  e.remarks,
                ])
              )
            }
            className="h-9 px-3 rounded-lg border border-[#CFD7CE] bg-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="h-9 px-3 rounded-lg bg-[#14261C] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / PDF</span>
          </button>
        </div>
      </div>

      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white border border-[#DDE2DC] rounded-lg p-3.5">
            <div className="text-[11px] text-[#5A6B60]">Total Wastage Weight</div>
            <div className="font-mono text-xl font-bold text-[#B91C1C] tabular-nums mt-0.5">
              {data.totals.totalWeightKg} KG
            </div>
          </div>
          <div className="bg-white border border-[#DDE2DC] rounded-lg p-3.5">
            <div className="text-[11px] text-[#5A6B60]">Total Waste Pieces</div>
            <div className="font-mono text-xl font-bold text-[#14261C] tabular-nums mt-0.5">
              {formatNumber(data.totals.totalPieces)}
            </div>
          </div>
          <div className="bg-white border border-[#DDE2DC] rounded-lg p-3.5">
            <div className="text-[11px] text-[#5A6B60]">Wastage Entries</div>
            <div className="font-mono text-xl font-bold text-[#14261C] tabular-nums mt-0.5">
              {data.totals.entriesCount}
            </div>
          </div>
          <div className="bg-white border border-[#DDE2DC] rounded-lg p-3.5">
            <div className="text-[11px] text-[#5A6B60]">With Preserved Photos</div>
            <div className="font-mono text-xl font-bold text-[#15803D] tabular-nums mt-0.5">
              {data.totals.withPhotosCount}
            </div>
          </div>
        </div>
      )}

      <div className="bg-white border border-[#DDE2DC] rounded-xl p-4 space-y-3 print:hidden">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['ENTRIES', 'All Wastage Entries'],
              ['DAILY', 'Daily Wastage'],
              ['OPERATOR', 'Operator-Wise'],
              ['MONTHLY', 'Monthly Wastage'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === k ? 'bg-[#14261C] text-white' : 'bg-[#F4F5F3] text-[#435349]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-[#CFD7CE] text-xs font-mono"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-[#CFD7CE] text-xs font-mono"
          />
          <select
            value={operatorId}
            onChange={(e) => setOperatorId(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-[#CFD7CE] text-xs bg-white"
          >
            <option value="">All Operators</option>
            {operators.map((op) => (
              <option key={op.id} value={op.id}>
                {op.name} ({op.userId})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="bg-white border border-[#DDE2DC] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          {tab === 'ENTRIES' && (
            <table className="w-full text-xs">
              <thead className="bg-[#F8F9F7] text-[#435349] border-b border-[#DDE2DC]">
                <tr>
                  <th className="text-left px-3.5 py-2.5 font-semibold">Date</th>
                  <th className="text-left px-3.5 py-2.5 font-semibold">Report #</th>
                  <th className="text-left px-3.5 py-2.5 font-semibold">Operator</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Weight</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Pieces</th>
                  <th className="text-left px-3.5 py-2.5 font-semibold">Photo</th>
                  <th className="text-left px-3.5 py-2.5 font-semibold">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF2EE]">
                {!data?.entries.length ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[#5A6B60]">
                      No paper wastage entries found.
                    </td>
                  </tr>
                ) : (
                  data.entries.map((e) => (
                    <tr key={e.id}>
                      <td className="px-3.5 py-2.5 font-mono">{e.productionDate}</td>
                      <td className="px-3.5 py-2.5 font-mono font-semibold">{e.reportNumber}</td>
                      <td className="px-3.5 py-2.5">{e.operatorName}</td>
                      <td className="px-3.5 py-2.5 text-right font-mono font-bold text-[#B91C1C]">
                        {e.weightValue} {e.weightUnit}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono">{formatNumber(e.pieceCount)}</td>
                      <td className="px-3.5 py-2.5">
                        <ProtectedPhotoViewer filename={e.photoFilename} alt={e.remarks} onZoom={onZoomPhoto} />
                      </td>
                      <td className="px-3.5 py-2.5 text-[#5A6B60]">{e.remarks || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === 'DAILY' && data && (
            <table className="w-full text-xs">
              <thead className="bg-[#F8F9F7] text-[#435349] border-b border-[#DDE2DC]">
                <tr>
                  <th className="text-left px-3.5 py-2.5 font-semibold">Date</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Entries</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Weight (KG)</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Pieces</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF2EE]">
                {data.dailySummary.map((d) => (
                  <tr key={d.date}>
                    <td className="px-3.5 py-2.5 font-mono font-bold">{d.date}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono">{d.entries}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-bold text-[#B91C1C]">{d.weightKg}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono">{formatNumber(d.pieces)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'OPERATOR' && data && (
            <table className="w-full text-xs">
              <thead className="bg-[#F8F9F7] text-[#435349] border-b border-[#DDE2DC]">
                <tr>
                  <th className="text-left px-3.5 py-2.5 font-semibold">Operator</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Entries</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Weight (KG)</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Pieces</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF2EE]">
                {data.operatorSummary.map((o) => (
                  <tr key={o.operatorId}>
                    <td className="px-3.5 py-2.5 font-semibold">
                      {o.operatorName} <span className="font-mono text-[#6B7C71]">({o.operatorCode})</span>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono">{o.entries}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-bold text-[#B91C1C]">{o.weightKg}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono">{formatNumber(o.pieces)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'MONTHLY' && data && (
            <table className="w-full text-xs">
              <thead className="bg-[#F8F9F7] text-[#435349] border-b border-[#DDE2DC]">
                <tr>
                  <th className="text-left px-3.5 py-2.5 font-semibold">Month</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Entries</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Weight (KG)</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Pieces</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF2EE]">
                {data.monthlySummary.map((m) => (
                  <tr key={m.month}>
                    <td className="px-3.5 py-2.5 font-mono font-bold">{m.month}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono">{m.entries}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-bold text-[#B91C1C]">{m.weightKg}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono">{formatNumber(m.pieces)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// MACHINE OPERATOR MANAGEMENT VIEW
// ============================================================================
export const OperatorManagementView: React.FC<{
  onOperatorsChanged: () => void;
}> = ({ onOperatorsChanged }) => {
  const [operators, setOperators] = useState<
    (DisposableUser & { reportsCount: number; totalCartons: number; totalPackets: number; totalWastageKg: number })[]
  >([]);
  const [name, setName] = useState('');
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [mobile, setMobile] = useState('');
  const [joiningDate, setJoiningDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [machineShift, setMachineShift] = useState('');
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [resetTarget, setResetTarget] = useState<DisposableUser | null>(null);
  const [resetPassword, setResetPassword] = useState('');

  const loadOperators = useCallback(async () => {
    const res = await disposableFetch<{ operators: typeof operators }>('/accountant/operators');
    setOperators(res.operators);
  }, []);

  useEffect(() => {
    loadOperators();
  }, [loadOperators]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setMessage(null);
    try {
      await disposableFetch('/accountant/operators', {
        method: 'POST',
        body: { name, userId, password, mobile, joiningDate, machineShift, isActive: true },
      });
      setName('');
      setUserId('');
      setPassword('');
      setMobile('');
      setMachineShift('');
      setMessage({ type: 'success', text: 'Machine Operator account created with unique User ID.' });
      await loadOperators();
      onOperatorsChanged();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Unable to create operator.' });
    } finally {
      setCreating(false);
    }
  };

  const toggleActive = async (op: DisposableUser) => {
    await disposableFetch(`/accountant/operators/${op.id}`, {
      method: 'PATCH',
      body: { isActive: !op.isActive, reason: op.isActive ? 'Deactivated by Accountant' : 'Activated by Accountant' },
    });
    await loadOperators();
    onOperatorsChanged();
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await disposableFetch(`/accountant/operators/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: { newPassword: resetPassword },
      });
      setMessage({ type: 'success', text: `Password reset for ${resetTarget.userId}.` });
      setResetTarget(null);
      setResetPassword('');
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to reset password.' });
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#14261C]">Machine Operator Management</h1>
        <p className="text-xs text-[#5A6B60]">
          Create and manage Machine Operator accounts (unique User ID enforced). Isolated from FMCG ERP users.
        </p>
      </div>

      {message && (
        <div
          className={`px-4 py-3 rounded-lg border text-sm font-medium ${
            message.type === 'error'
              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
              : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
          }`}
        >
          {message.text}
        </div>
      )}

      <form onSubmit={handleCreate} className="bg-white border border-[#DDE2DC] rounded-xl p-5 space-y-4">
        <div className="text-xs font-bold uppercase tracking-wider text-[#435349] flex items-center gap-1.5">
          <UserPlus className="w-4 h-4" />
          <span>Add New Machine Operator</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Operator Full Name *"
            className="h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm"
          />
          <input
            type="text"
            required
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            placeholder="Unique User ID * (e.g. DM-OP-03)"
            className="h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm font-mono"
          />
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Initial Password * (min 6 chars)"
            className="h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm"
          />
          <input
            type="tel"
            value={mobile}
            onChange={(e) => setMobile(e.target.value)}
            placeholder="Mobile Number (Optional)"
            className="h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm font-mono"
          />
          <input
            type="date"
            value={joiningDate}
            onChange={(e) => setJoiningDate(e.target.value)}
            className="h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm font-mono"
          />
          <input
            type="text"
            value={machineShift}
            onChange={(e) => setMachineShift(e.target.value)}
            placeholder="Machine / Shift (e.g. Machine 3 - Night)"
            className="h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm"
          />
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={creating}
            className="h-10 px-5 rounded-lg bg-[#14261C] hover:bg-[#1F3A2B] text-white text-xs font-semibold cursor-pointer"
          >
            {creating ? 'Creating Operator...' : 'Create Machine Operator'}
          </button>
        </div>
      </form>

      <div className="bg-white border border-[#DDE2DC] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F8F9F7] text-[#435349] border-b border-[#DDE2DC]">
              <tr>
                <th className="text-left px-3.5 py-2.5 font-semibold">User ID</th>
                <th className="text-left px-3.5 py-2.5 font-semibold">Operator Name</th>
                <th className="text-left px-3.5 py-2.5 font-semibold">Mobile / Shift</th>
                <th className="text-right px-3.5 py-2.5 font-semibold">Reports</th>
                <th className="text-right px-3.5 py-2.5 font-semibold">Cartons</th>
                <th className="text-right px-3.5 py-2.5 font-semibold">Wastage KG</th>
                <th className="text-left px-3.5 py-2.5 font-semibold">Status</th>
                <th className="text-right px-3.5 py-2.5 font-semibold">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFF2EE]">
              {operators.map((op) => (
                <tr key={op.id}>
                  <td className="px-3.5 py-2.5 font-mono font-bold text-[#14261C]">{op.userId}</td>
                  <td className="px-3.5 py-2.5 font-medium">
                    {op.name}
                    {op.isDemo && <span className="ml-1.5 text-[10px] font-bold text-[#B45309]">[DEMO]</span>}
                  </td>
                  <td className="px-3.5 py-2.5 text-[#5A6B60]">
                    <div>{op.mobile || '—'}</div>
                    <div className="text-[11px]">{op.machineShift || 'Unassigned'}</div>
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono">{op.reportsCount}</td>
                  <td className="px-3.5 py-2.5 text-right font-mono font-bold">{op.totalCartons}</td>
                  <td className="px-3.5 py-2.5 text-right font-mono">{op.totalWastageKg}</td>
                  <td className="px-3.5 py-2.5">
                    <span
                      className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                        op.isActive
                          ? 'text-[#15803D] border-[#BBF7D0] bg-[#F0FDF4]'
                          : 'text-[#B91C1C] border-[#FECACA] bg-[#FEF2F2]'
                      }`}
                    >
                      {op.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-3.5 py-2.5 text-right space-x-2">
                    <button
                      type="button"
                      onClick={() => {
                        setResetTarget(op);
                        setResetPassword('');
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#14261C] hover:underline cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Reset PW</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleActive(op)}
                      className="text-xs font-semibold text-[#B45309] hover:underline cursor-pointer"
                    >
                      {op.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleResetPassword}
            className="bg-white border border-[#DDE2DC] rounded-xl max-w-sm w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E6EBE5] pb-2">
              <h3 className="text-sm font-bold">Reset Password — {resetTarget.userId}</h3>
              <button type="button" onClick={() => setResetTarget(null)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="password"
              required
              minLength={6}
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
              placeholder="Enter new password (min 6 chars)"
              className="w-full h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="h-9 px-3 rounded-lg border border-[#CFD7CE] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-[#14261C] text-white text-xs font-semibold cursor-pointer"
              >
                Update Password
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// CENTRAL CARTON NUMBERING SETTINGS VIEW
// ============================================================================
export const CartonNumberingView: React.FC = () => {
  const [cfg, setCfg] = useState<CartonNumberingConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  useEffect(() => {
    disposableFetch<{ config: CartonNumberingConfig }>('/accountant/numbering').then((res) => setCfg(res.config));
  }, []);

  if (!cfg) return <div className="text-sm text-[#5A6B60]">Loading carton numbering configuration...</div>;

  const preview = `${cfg.prefix}-${cfg.financialYear}${cfg.separator}${String(cfg.nextRunningNumber).padStart(
    cfg.numberPadding,
    '0'
  )}`;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await disposableFetch<{ config: CartonNumberingConfig }>('/accountant/numbering', {
        method: 'PUT',
        body: cfg,
      });
      setCfg(res.config);
      setMsg({
        type: 'success',
        text: `Numbering format updated. Next issued carton will be ${res.config.previewNext}. Previously issued carton numbers remain untouched.`,
      });
    } catch (err) {
      setMsg({ type: 'error', text: err instanceof Error ? err.message : 'Unable to save settings.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 max-w-2xl">
      <div>
        <h1 className="text-xl font-bold text-[#14261C]">Central Carton Numbering Settings</h1>
        <p className="text-xs text-[#5A6B60]">
          Controls automatic permanent unique carton number generation. Already-issued carton numbers are never overwritten or reused.
        </p>
      </div>

      {msg && (
        <div
          className={`px-4 py-3 rounded-lg border text-sm font-medium ${
            msg.type === 'error'
              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
              : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
          }`}
        >
          {msg.text}
        </div>
      )}

      <form onSubmit={handleSave} className="bg-white border border-[#DDE2DC] rounded-xl p-6 space-y-5">
        <div className="p-4 rounded-lg bg-[#14261C] text-white flex items-center justify-between">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#A6B8AD]">Next Issued Carton Preview</div>
            <div className="font-mono text-2xl font-bold mt-0.5">{preview}</div>
          </div>
          <Hash className="w-7 h-7 text-[#F59E0B]" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#435349] mb-1">Prefix</label>
            <input
              type="text"
              required
              value={cfg.prefix}
              onChange={(e) => setCfg({ ...cfg, prefix: e.target.value.toUpperCase() })}
              className="w-full h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#435349] mb-1">Financial Year</label>
            <input
              type="text"
              required
              value={cfg.financialYear}
              onChange={(e) => setCfg({ ...cfg, financialYear: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#435349] mb-1">Separator</label>
            <select
              value={cfg.separator}
              onChange={(e) => setCfg({ ...cfg, separator: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm font-mono bg-white"
            >
              <option value="/">/ (Slash)</option>
              <option value="-">- (Hyphen)</option>
              <option value="_">_ (Underscore)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#435349] mb-1">Zero Padding Digits</label>
            <input
              type="number"
              min={2}
              max={8}
              value={cfg.numberPadding}
              onChange={(e) => setCfg({ ...cfg, numberPadding: Number(e.target.value) })}
              className="w-full h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#435349] mb-1">Starting Number</label>
            <input
              type="number"
              min={1}
              value={cfg.startingNumber}
              onChange={(e) => setCfg({ ...cfg, startingNumber: Number(e.target.value) })}
              className="w-full h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#435349] mb-1">Next Running Number</label>
            <input
              type="number"
              min={1}
              value={cfg.nextRunningNumber}
              onChange={(e) => setCfg({ ...cfg, nextRunningNumber: Number(e.target.value) })}
              className="w-full h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm font-mono"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-[#E6EBE5]">
          <button
            type="submit"
            disabled={saving}
            className="h-10 px-5 rounded-lg bg-[#14261C] hover:bg-[#1F3A2B] text-white text-xs font-semibold cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Numbering Settings'}
          </button>
        </div>
      </form>
    </div>
  );
};

// ============================================================================
// CORRECTION REQUESTS & IMMUTABLE AUDIT HISTORY VIEWS
// ============================================================================
export const CorrectionsView: React.FC<{ onReviewed: () => void }> = ({ onReviewed }) => {
  const [corrections, setCorrections] = useState<CorrectionRequestRecord[]>([]);
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadCorrections = useCallback(async () => {
    const res = await disposableFetch<{ corrections: CorrectionRequestRecord[] }>('/accountant/corrections');
    setCorrections(res.corrections);
  }, []);

  useEffect(() => {
    loadCorrections();
  }, [loadCorrections]);

  const handleReview = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    setBusyId(id);
    try {
      await disposableFetch(`/accountant/corrections/${id}/review`, {
        method: 'POST',
        body: { decision, reviewNote: noteById[id] || '' },
      });
      await loadCorrections();
      onReviewed();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-[#14261C]">Production Correction Requests</h1>
        <p className="text-xs text-[#5A6B60]">
          Review operator correction requests. Original submitted snapshots are preserved permanently in the audit log.
        </p>
      </div>

      {corrections.length === 0 ? (
        <div className="bg-white border border-[#DDE2DC] rounded-xl p-8 text-center text-sm text-[#5A6B60]">
          No correction requests submitted yet.
        </div>
      ) : (
        <div className="space-y-3">
          {corrections.map((c) => (
            <div key={c.id} className="bg-white border border-[#DDE2DC] rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6EBE5] pb-2.5">
                <div>
                  <span className="font-mono font-bold text-sm text-[#14261C]">{c.reportNumber}</span>
                  <span className="text-xs text-[#5A6B60] ml-2">
                    by {c.operatorName} ({c.operatorCode}) &middot; {c.createdAt.slice(0, 16).replace('T', ' ')}
                  </span>
                </div>
                <span className="font-mono text-xs font-bold text-[#14261C]">{c.status}</span>
              </div>
              <div className="text-xs text-[#14261C]">
                <strong>Operator Reason:</strong> {c.reason}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded bg-[#F8F9F7] border border-[#E2E7E1]">
                  <div className="font-semibold text-[#5A6B60] mb-1">Original Submitted Values</div>
                  <pre className="font-mono text-[11px] whitespace-pre-wrap text-[#14261C]">
                    {JSON.stringify(c.originalSnapshot, null, 2)}
                  </pre>
                </div>
                <div className="p-3 rounded bg-[#FFFBEB] border border-[#FDE68A]">
                  <div className="font-semibold text-[#92400E] mb-1">Proposed Changes</div>
                  <pre className="font-mono text-[11px] whitespace-pre-wrap text-[#14261C]">
                    {JSON.stringify(c.proposedChanges, null, 2)}
                  </pre>
                </div>
              </div>
              {c.status === 'PENDING' ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={noteById[c.id] || ''}
                    onChange={(e) => setNoteById((prev) => ({ ...prev, [c.id]: e.target.value }))}
                    placeholder="Accountant review note (optional)"
                    className="flex-1 min-w-[200px] h-9 px-3 rounded-lg border border-[#CFD7CE] text-xs"
                  />
                  <button
                    type="button"
                    disabled={busyId === c.id}
                    onClick={() => handleReview(c.id, 'APPROVED')}
                    className="h-9 px-3.5 rounded-lg bg-[#15803D] text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Approve &amp; Log</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === c.id}
                    onClick={() => handleReview(c.id, 'REJECTED')}
                    className="h-9 px-3.5 rounded-lg border border-[#FECACA] text-[#B91C1C] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                </div>
              ) : (
                <div className="text-xs text-[#5A6B60]">
                  Reviewed by <strong>{c.reviewedByName}</strong> {c.reviewNote ? `— "${c.reviewNote}"` : ''}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const AuditHistoryView: React.FC = () => {
  const [logs, setLogs] = useState<DisposableAuditLog[]>([]);
  const [search, setSearch] = useState('');
  const [action, setAction] = useState('');

  const loadAudit = useCallback(async () => {
    const qs = new URLSearchParams();
    if (search.trim()) qs.set('search', search.trim());
    if (action) qs.set('action', action);
    const res = await disposableFetch<{ logs: DisposableAuditLog[] }>(`/accountant/audit?${qs.toString()}`);
    setLogs(res.logs);
  }, [search, action]);

  useEffect(() => {
    loadAudit();
  }, [loadAudit]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#14261C]">Complete Audit History</h1>
          <p className="text-xs text-[#5A6B60]">
            Immutable record of production submissions, carton creation, partial &amp; full sales, stock adjustments, and operator actions.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            downloadExcelCsv(
              'disposable_audit_history.csv',
              ['Timestamp', 'Action', 'Entity Ref', 'Actor', 'Role', 'Reason'],
              logs.map((l) => [l.createdAt, l.action, l.entityRef, l.actorName, l.actorRole, l.reason])
            )
          }
          className="h-9 px-3 rounded-lg border border-[#CFD7CE] bg-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Audit CSV</span>
        </button>
      </div>

      <div className="bg-white border border-[#DDE2DC] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#6B7C71] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Carton #, Report #, User, or Reason..."
            className="w-full h-9 pl-8 pr-3 rounded-lg border border-[#CFD7CE] text-xs"
          />
        </div>
        <select
          value={action}
          onChange={(e) => setAction(e.target.value)}
          className="h-9 px-2.5 rounded-lg border border-[#CFD7CE] text-xs bg-white"
        >
          <option value="">All Audit Actions</option>
          <option value="PRODUCTION_REPORT_SUBMITTED">Production Report Submitted</option>
          <option value="CARTON_CREATED">Carton Created</option>
          <option value="CARTON_SOLD">Carton Sold (Full)</option>
          <option value="PARTIAL_SALE">Partial Sale</option>
          <option value="LOOSE_PACKETS_SOLD">Loose Packets Sold</option>
          <option value="STOCK_ADJUSTMENT">Stock Adjustment</option>
          <option value="CARTON_MARKED_DAMAGED">Carton Marked Damaged</option>
          <option value="PRODUCTION_DATA_CORRECTED">Production Data Corrected</option>
          <option value="OPERATOR_CREATED">Operator Created</option>
          <option value="NUMBERING_CONFIG_UPDATED">Numbering Config Updated</option>
        </select>
      </div>

      <div className="bg-white border border-[#DDE2DC] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F8F9F7] text-[#435349] border-b border-[#DDE2DC]">
              <tr>
                <th className="text-left px-3.5 py-2.5 font-semibold">Date / Time</th>
                <th className="text-left px-3.5 py-2.5 font-semibold">Action</th>
                <th className="text-left px-3.5 py-2.5 font-semibold">Related Record</th>
                <th className="text-left px-3.5 py-2.5 font-semibold">User</th>
                <th className="text-left px-3.5 py-2.5 font-semibold">Reason / Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFF2EE]">
              {logs.map((l) => (
                <tr key={l.id} className="hover:bg-[#FAFBF9]">
                  <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#5A6B60] whitespace-nowrap">
                    {l.createdAt.slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="px-3.5 py-2.5 font-mono font-bold text-[#14261C]">{l.action}</td>
                  <td className="px-3.5 py-2.5 font-mono text-[#14261C]">{l.entityRef}</td>
                  <td className="px-3.5 py-2.5">
                    <div className="font-medium text-[#14261C]">{l.actorName}</div>
                    <div className="text-[10px] font-mono text-[#6B7C71]">{l.actorRole}</div>
                  </td>
                  <td className="px-3.5 py-2.5 text-[#5A6B60]">{l.reason || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

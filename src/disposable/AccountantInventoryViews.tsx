import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Download,
  History,
  Layers,
  Printer,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react';
import { disposableFetch, downloadExcelCsv, formatNumber } from './api';
import {
  CUPS_PER_PACKET,
  type CartonRecord,
  type CartonSaleRecord,
  type CartonStatus,
  type DataScope,
  type DisposableAuditLog,
  type DisposableUser,
  type LoosePacketRecord,
  type LoosePacketSaleRecord,
  type ProductionReportRecord,
} from './types';

export function statusColorClass(status: CartonStatus): string {
  switch (status) {
    case 'IN_STOCK':
      return 'text-[#15803D] border-[#BBF7D0] bg-[#F0FDF4]';
    case 'PARTIALLY_SOLD':
      return 'text-[#B45309] border-[#FDE68A] bg-[#FFFBEB]';
    case 'SOLD':
      return 'text-[#475569] border-[#CBD5E1] bg-[#F8FAFC]';
    case 'DAMAGED':
      return 'text-[#B91C1C] border-[#FECACA] bg-[#FEF2F2]';
    case 'HOLD':
      return 'text-[#7C2D12] border-[#FED7AA] bg-[#FFF7ED]';
  }
}

export function statusLabel(status: CartonStatus): string {
  switch (status) {
    case 'IN_STOCK':
      return 'In Stock';
    case 'PARTIALLY_SOLD':
      return 'Partially Sold';
    case 'SOLD':
      return 'Sold';
    case 'DAMAGED':
      return 'Damaged';
    case 'HOLD':
      return 'Hold';
  }
}

// ============================================================================
// CARTON LIFECYCLE LOOKUP MODAL (Packets & Cups Displayed Separately)
// ============================================================================
export const CartonLookupModal: React.FC<{
  cartonNumber: string | null;
  onClose: () => void;
  onUpdated: () => void;
}> = ({ cartonNumber, onClose, onUpdated }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState<{
    carton: CartonRecord;
    productionReport: ProductionReportRecord | null;
    salesHistory: CartonSaleRecord[];
    auditHistory: DisposableAuditLog[];
  } | null>(null);

  const [adjustStatus, setAdjustStatus] = useState<CartonStatus>('DAMAGED');
  const [adjustReason, setAdjustReason] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);

  const fetchLookup = useCallback(async () => {
    if (!cartonNumber) return;
    setLoading(true);
    setError('');
    try {
      const res = await disposableFetch<{
        carton: CartonRecord;
        productionReport: ProductionReportRecord | null;
        salesHistory: CartonSaleRecord[];
        auditHistory: DisposableAuditLog[];
      }>(`/accountant/cartons/lookup/${encodeURIComponent(cartonNumber)}`);
      setDetail(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Carton not found.');
      setDetail(null);
    } finally {
      setLoading(false);
    }
  }, [cartonNumber]);

  useEffect(() => {
    fetchLookup();
  }, [fetchLookup]);

  if (!cartonNumber) return null;

  const handleStatusChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !adjustReason.trim()) return;
    setSavingStatus(true);
    setError('');
    try {
      await disposableFetch(`/accountant/cartons/${detail.carton.id}/status`, {
        method: 'POST',
        body: { status: adjustStatus, reason: adjustReason.trim() },
      });
      setAdjustReason('');
      await fetchLookup();
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update carton status.');
    } finally {
      setSavingStatus(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
      <div className="bg-white border border-[#DDE2DC] rounded-xl max-w-3xl w-full max-h-[88vh] overflow-y-auto p-6 space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-[#E6EBE5] pb-3">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[#5A6B60]">
              Complete Carton Lifecycle Lookup (1 Packet = 3 Cups)
            </div>
            <h3 className="text-xl font-bold font-mono text-[#14261C] mt-0.5">{cartonNumber}</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-[#5A6B60] hover:text-[#14261C] cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {loading && <div className="py-8 text-center text-sm text-[#5A6B60]">Loading carton history...</div>}
        {error && (
          <div className="px-4 py-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-sm">
            {error}
          </div>
        )}

        {detail && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-lg bg-[#F8F9F7] border border-[#E2E7E1] text-xs">
              <div>
                <div className="text-[#5A6B60]">Current Status</div>
                <div className="mt-1">
                  <span
                    className={`inline-block px-2 py-0.5 rounded border text-xs font-semibold ${statusColorClass(
                      detail.carton.status
                    )}`}
                  >
                    {statusLabel(detail.carton.status)}
                  </span>
                </div>
              </div>
              <div>
                <div className="text-[#5A6B60]">Original Pkts / Cups</div>
                <div className="font-mono text-sm font-bold text-[#14261C] tabular-nums mt-0.5">
                  {formatNumber(detail.carton.originalPackets)} pkts / {formatNumber(detail.carton.originalCups)} cups
                </div>
              </div>
              <div>
                <div className="text-[#5A6B60]">Sold Pkts / Cups</div>
                <div className="font-mono text-sm font-bold text-[#B45309] tabular-nums mt-0.5">
                  {formatNumber(detail.carton.soldPackets)} pkts / {formatNumber(detail.carton.soldCups)} cups
                </div>
              </div>
              <div>
                <div className="text-[#5A6B60]">Available Pkts / Cups</div>
                <div className="font-mono text-sm font-bold text-[#15803D] tabular-nums mt-0.5">
                  {formatNumber(detail.carton.availablePackets)} pkts / {formatNumber(detail.carton.availableCups)} cups
                </div>
              </div>
              <div>
                <div className="text-[#5A6B60]">Produced By</div>
                <div className="font-semibold text-[#14261C] mt-0.5">
                  {detail.carton.operatorName} ({detail.carton.operatorCode})
                </div>
              </div>
              <div>
                <div className="text-[#5A6B60]">Production Date</div>
                <div className="font-mono font-semibold text-[#14261C] mt-0.5">{detail.carton.productionDate}</div>
              </div>
              <div>
                <div className="text-[#5A6B60]">Report / Temp Entry</div>
                <div className="font-mono font-semibold text-[#14261C] mt-0.5">
                  {detail.carton.reportNumber} {detail.carton.tempEntryNumber ? `(${detail.carton.tempEntryNumber})` : ''}
                </div>
              </div>
              <div>
                <div className="text-[#5A6B60]">Last Sale Date</div>
                <div className="font-mono font-semibold text-[#14261C] mt-0.5">
                  {detail.carton.lastSaleDate || 'Not sold yet'}
                </div>
              </div>
            </div>

            {detail.carton.packingRemarks && (
              <div className="text-xs text-[#435349]">
                <span className="font-semibold">Packing Remarks:</span> {detail.carton.packingRemarks}
              </div>
            )}
            {detail.carton.statusRemarks && (
              <div className="text-xs text-[#B91C1C]">
                <span className="font-semibold">Status Note:</span> {detail.carton.statusRemarks}
              </div>
            )}

            {/* Sales History Table */}
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#435349] mb-2">
                Sales / Dispatch History ({detail.salesHistory.length})
              </h4>
              {detail.salesHistory.length === 0 ? (
                <div className="p-4 rounded-lg border border-dashed border-[#CFD7CE] text-xs text-[#5A6B60] text-center">
                  No sales recorded for this carton yet.
                </div>
              ) : (
                <div className="overflow-x-auto border border-[#E2E7E1] rounded-lg">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F8F9F7] text-[#435349] border-b border-[#E2E7E1]">
                      <tr>
                        <th className="text-left px-3 py-2 font-semibold">Sale Ref</th>
                        <th className="text-left px-3 py-2 font-semibold">Date &amp; Time</th>
                        <th className="text-left px-3 py-2 font-semibold">Customer / Party</th>
                        <th className="text-right px-3 py-2 font-semibold">Pkts Sold</th>
                        <th className="text-right px-3 py-2 font-semibold">Cups Sold</th>
                        <th className="text-right px-3 py-2 font-semibold">Amount</th>
                        <th className="text-left px-3 py-2 font-semibold">Remarks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFF2EE]">
                      {detail.salesHistory.map((s) => (
                        <tr key={s.id}>
                          <td className="px-3 py-2 font-mono font-semibold text-[#14261C]">{s.saleRef}</td>
                          <td className="px-3 py-2 font-mono text-[#5A6B60]">
                            {s.saleDate} {s.saleTime}
                          </td>
                          <td className="px-3 py-2 font-medium text-[#14261C]">{s.customerName}</td>
                          <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">{s.packetsSold}</td>
                          <td className="px-3 py-2 text-right font-mono text-[#15803D] tabular-nums">{s.cupsSold}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {s.saleAmount !== null ? `₹${formatNumber(s.saleAmount)}` : '—'}
                          </td>
                          <td className="px-3 py-2 text-[#5A6B60]">{s.remarks || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {detail.carton.status !== 'SOLD' && (
              <form
                onSubmit={handleStatusChange}
                className="p-4 rounded-lg border border-[#E2E7E1] bg-[#FAFBFA] space-y-3"
              >
                <div className="text-xs font-bold uppercase tracking-wider text-[#435349]">
                  Stock Control Adjustment (Audited)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <select
                    value={adjustStatus}
                    onChange={(e) => setAdjustStatus(e.target.value as CartonStatus)}
                    className="sm:col-span-3 h-9 px-2.5 rounded border border-[#CFD7CE] bg-white text-xs font-semibold"
                  >
                    <option value="DAMAGED">Mark Damaged</option>
                    <option value="HOLD">Place on Hold</option>
                    <option value="IN_STOCK">Restore Available</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={adjustReason}
                    onChange={(e) => setAdjustReason(e.target.value)}
                    placeholder="Mandatory audit reason"
                    className="sm:col-span-6 h-9 px-3 rounded border border-[#CFD7CE] bg-white text-xs"
                  />
                  <button
                    type="submit"
                    disabled={savingStatus}
                    className="sm:col-span-3 h-9 px-3 rounded bg-[#14261C] text-white text-xs font-semibold cursor-pointer"
                  >
                    {savingStatus ? 'Updating...' : 'Apply Status'}
                  </button>
                </div>
              </form>
            )}

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#435349] mb-2 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5" />
                <span>Immutable Audit Trail ({detail.auditHistory.length})</span>
              </h4>
              <div className="space-y-1.5">
                {detail.auditHistory.map((a) => (
                  <div
                    key={a.id}
                    className="px-3 py-2 rounded border border-[#EFF2EE] bg-white text-xs flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-mono font-bold text-[#14261C]">{a.action}</span>
                      <span className="text-[#5A6B60] ml-2">{a.reason}</span>
                    </div>
                    <div className="text-[#5A6B60] font-mono text-[11px]">
                      {a.actorName} &middot; {a.createdAt.slice(0, 19).replace('T', ' ')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// CARTON STOCK REGISTER VIEW (Verified Cartons ONLY — Packets & Cups Separate)
// ============================================================================
export const CartonStockRegisterView: React.FC<{
  scope: DataScope;
  operators: DisposableUser[];
  initialBucket?: string;
  onInspectCarton: (cartonNumber: string) => void;
  refreshTrigger: number;
}> = ({ scope, operators, initialBucket = 'ALL', onInspectCarton, refreshTrigger }) => {
  const [bucket, setBucket] = useState<string>(initialBucket);
  const [productionDate, setProductionDate] = useState('');
  const [saleDate, setSaleDate] = useState('');
  const [operatorId, setOperatorId] = useState('');
  const [searchCarton, setSearchCarton] = useState('');
  const [loading, setLoading] = useState(true);
  const [cartons, setCartons] = useState<CartonRecord[]>([]);
  const [summary, setSummary] = useState({
    totalCount: 0,
    fullAvailableCount: 0,
    partialCount: 0,
    soldCount: 0,
    damagedHoldCount: 0,
    originalPacketsTotal: 0,
    originalCupsTotal: 0,
    soldPacketsTotal: 0,
    soldCupsTotal: 0,
    availablePacketsTotal: 0,
    availableCupsTotal: 0,
  });

  useEffect(() => {
    setBucket(initialBucket);
  }, [initialBucket]);

  const loadCartons = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ scope, bucket });
      if (productionDate) qs.set('productionDate', productionDate);
      if (saleDate) qs.set('saleDate', saleDate);
      if (operatorId) qs.set('operatorId', operatorId);
      if (searchCarton.trim()) qs.set('cartonNumber', searchCarton.trim());
      const res = await disposableFetch<{
        cartons: CartonRecord[];
        summary: typeof summary;
      }>(`/accountant/cartons?${qs.toString()}`);
      setCartons(res.cartons);
      setSummary(res.summary);
    } finally {
      setLoading(false);
    }
  }, [scope, bucket, productionDate, saleDate, operatorId, searchCarton]);

  useEffect(() => {
    loadCartons();
  }, [loadCartons, refreshTrigger]);

  const handleExportCsv = () => {
    downloadExcelCsv(
      `carton_stock_register_${bucket.toLowerCase()}.csv`,
      [
        'Carton Number',
        'Production Date',
        'Operator',
        'Report Number',
        'Original Packets',
        'Original Cups',
        'Sold Packets',
        'Sold Cups',
        'Available Packets',
        'Available Cups',
        'Status',
        'Last Sale Date',
        'Demo Flag',
      ],
      cartons.map((c) => [
        c.cartonNumber,
        c.productionDate,
        `${c.operatorName} (${c.operatorCode})`,
        c.reportNumber,
        c.originalPackets,
        c.originalCups,
        c.soldPackets,
        c.soldCups,
        c.availablePackets,
        c.availableCups,
        statusLabel(c.status),
        c.lastSaleDate || '',
        c.isDemo ? 'DEMO' : 'REAL',
      ])
    );
  };

  const buckets = [
    { key: 'ALL', label: 'All Verified Cartons' },
    { key: 'FULL_AVAILABLE', label: 'Full Available' },
    { key: 'PARTIAL', label: 'Partial Cartons' },
    { key: 'AVAILABLE_FOR_SALE', label: 'All Sellable' },
    { key: 'SOLD', label: 'Sold Cartons' },
    { key: 'DAMAGED_HOLD', label: 'Damaged / Hold' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#14261C]">Carton-Wise Stock Register</h1>
          <p className="text-xs text-[#5A6B60]">
            Contains ONLY Accountant-verified cartons with permanent Carton Numbers (1 packet = 3 cups). Unverified entries never appear here.
          </p>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={handleExportCsv}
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

      {/* Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="bg-white border border-[#DDE2DC] rounded-lg p-3.5">
          <div className="text-[11px] text-[#5A6B60]">Verified Cartons</div>
          <div className="font-mono text-xl font-bold text-[#14261C] tabular-nums mt-0.5">{summary.totalCount}</div>
          <div className="text-[11px] font-mono text-[#5A6B60]">
            {summary.fullAvailableCount} full &middot; {summary.partialCount} partial
          </div>
        </div>
        <div className="bg-white border border-[#DDE2DC] rounded-lg p-3.5">
          <div className="text-[11px] text-[#5A6B60]">Original Pkts / Cups</div>
          <div className="font-mono text-base font-bold text-[#14261C] tabular-nums mt-1">
            {formatNumber(summary.originalPacketsTotal)} pkts
          </div>
          <div className="text-[11px] font-mono text-[#5A6B60]">{formatNumber(summary.originalCupsTotal)} cups</div>
        </div>
        <div className="bg-white border border-[#DDE2DC] rounded-lg p-3.5">
          <div className="text-[11px] text-[#5A6B60]">Sold Pkts / Cups</div>
          <div className="font-mono text-base font-bold text-[#B45309] tabular-nums mt-1">
            {formatNumber(summary.soldPacketsTotal)} pkts
          </div>
          <div className="text-[11px] font-mono text-[#5A6B60]">{formatNumber(summary.soldCupsTotal)} cups</div>
        </div>
        <div className="bg-white border border-[#DDE2DC] rounded-lg p-3.5">
          <div className="text-[11px] text-[#5A6B60]">Available Packets</div>
          <div className="font-mono text-xl font-bold text-[#15803D] tabular-nums mt-0.5">
            {formatNumber(summary.availablePacketsTotal)}
          </div>
        </div>
        <div className="bg-white border border-[#DDE2DC] rounded-lg p-3.5">
          <div className="text-[11px] text-[#5A6B60]">Available Cups (&times;3)</div>
          <div className="font-mono text-xl font-bold text-[#15803D] tabular-nums mt-0.5">
            {formatNumber(summary.availableCupsTotal)}
          </div>
        </div>
      </div>

      {/* Bucket Tabs + Filters */}
      <div className="bg-white border border-[#DDE2DC] rounded-xl p-4 space-y-3 print:hidden">
        <div className="flex flex-wrap gap-1.5">
          {buckets.map((b) => (
            <button
              key={b.key}
              type="button"
              onClick={() => setBucket(b.key)}
              className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                bucket === b.key
                  ? 'bg-[#14261C] text-white'
                  : 'bg-[#F4F5F3] text-[#435349] hover:bg-[#E7EBE6]'
              }`}
            >
              {b.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6B7C71] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchCarton}
              onChange={(e) => setSearchCarton(e.target.value)}
              placeholder="Search Carton Number..."
              className="w-full h-9 pl-8 pr-3 rounded-lg border border-[#CFD7CE] text-xs font-mono"
            />
          </div>
          <select
            value={operatorId}
            onChange={(e) => setOperatorId(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-[#CFD7CE] text-xs bg-white"
          >
            <option value="">All Machine Operators</option>
            {operators.map((op) => (
              <option key={op.id} value={op.id}>
                {op.name} ({op.userId})
              </option>
            ))}
          </select>
          <input
            type="date"
            value={productionDate}
            onChange={(e) => setProductionDate(e.target.value)}
            title="Filter by Production Date"
            className="h-9 px-2.5 rounded-lg border border-[#CFD7CE] text-xs font-mono"
          />
          <input
            type="date"
            value={saleDate}
            onChange={(e) => setSaleDate(e.target.value)}
            title="Filter by Sale Date"
            className="h-9 px-2.5 rounded-lg border border-[#CFD7CE] text-xs font-mono"
          />
        </div>
      </div>

      {/* Register Table */}
      <div className="bg-white border border-[#DDE2DC] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F8F9F7] text-[#435349] border-b border-[#DDE2DC]">
              <tr>
                <th className="text-left px-3 py-2.5 font-semibold">Carton Number</th>
                <th className="text-left px-3 py-2.5 font-semibold">Prod. Date</th>
                <th className="text-left px-3 py-2.5 font-semibold">Operator</th>
                <th className="text-right px-3 py-2.5 font-semibold">Orig. Pkts / Cups</th>
                <th className="text-right px-3 py-2.5 font-semibold">Sold Pkts / Cups</th>
                <th className="text-right px-3 py-2.5 font-semibold">Avail. Pkts / Cups</th>
                <th className="text-left px-3 py-2.5 font-semibold">Status</th>
                <th className="text-right px-3 py-2.5 font-semibold print:hidden">Trace</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFF2EE]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[#5A6B60]">
                    Loading carton register...
                  </td>
                </tr>
              ) : cartons.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[#5A6B60]">
                    No verified cartons match the selected filters.
                  </td>
                </tr>
              ) : (
                cartons.map((c) => (
                  <tr key={c.id} className="hover:bg-[#FAFBF9]">
                    <td className="px-3 py-2.5 font-mono font-bold text-[#14261C]">
                      <button
                        type="button"
                        onClick={() => onInspectCarton(c.cartonNumber)}
                        className="hover:underline text-left cursor-pointer"
                      >
                        {c.cartonNumber}
                      </button>
                      {c.isDemo && (
                        <span className="ml-1.5 text-[10px] font-sans font-bold text-[#B45309]">[DEMO]</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[#5A6B60]">{c.productionDate}</td>
                    <td className="px-3 py-2.5 text-[#14261C]">{c.operatorName}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {c.originalPackets}p / {c.originalCups}c
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#B45309]">
                      {c.soldPackets}p / {c.soldCups}c
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-[#15803D]">
                      {c.availablePackets}p / {c.availableCups}c
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-block px-2 py-0.5 rounded border text-[11px] font-semibold ${statusColorClass(
                          c.status
                        )}`}
                      >
                        {statusLabel(c.status)}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right print:hidden">
                      <button
                        type="button"
                        onClick={() => onInspectCarton(c.cartonNumber)}
                        className="text-xs font-semibold text-[#14261C] underline cursor-pointer"
                      >
                        History
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// CARTON SALES / DISPATCH ENTRY VIEW (Shows Packets, Cups & Previous Sales)
// ============================================================================
export const CartonSalesView: React.FC<{
  scope: DataScope;
  onSaleRecorded: () => void;
  onInspectCarton: (cartonNumber: string) => void;
}> = ({ scope, onSaleRecorded, onInspectCarton }) => {
  const [availableCartons, setAvailableCartons] = useState<CartonRecord[]>([]);
  const [sales, setSales] = useState<CartonSaleRecord[]>([]);
  const [cartonSearch, setCartonSearch] = useState('');
  const [selectedCartonId, setSelectedCartonId] = useState('');
  const [selectedCartonSales, setSelectedCartonSales] = useState<CartonSaleRecord[]>([]);
  const [saleDate, setSaleDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [packetsSold, setPacketsSold] = useState('');
  const [ratePerPacket, setRatePerPacket] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<'PAID' | 'PENDING' | 'PARTIAL' | 'CREDIT'>('PAID');
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(
    () => `SALE-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  );

  const loadSalesAndStock = useCallback(async () => {
    const [stockRes, salesRes] = await Promise.all([
      disposableFetch<{ cartons: CartonRecord[] }>(
        `/accountant/cartons?scope=${scope}&bucket=AVAILABLE_FOR_SALE`
      ),
      disposableFetch<{ sales: CartonSaleRecord[] }>(`/accountant/sales?scope=${scope}`),
    ]);
    setAvailableCartons(stockRes.cartons);
    setSales(salesRes.sales);
  }, [scope]);

  useEffect(() => {
    loadSalesAndStock();
  }, [loadSalesAndStock]);

  const filteredAvailable = useMemo(() => {
    const q = cartonSearch.trim().toLowerCase();
    if (!q) return availableCartons;
    return availableCartons.filter(
      (c) =>
        c.cartonNumber.toLowerCase().includes(q) ||
        c.operatorName.toLowerCase().includes(q) ||
        c.productionDate.includes(q)
    );
  }, [availableCartons, cartonSearch]);

  const selectedCarton = useMemo(
    () => availableCartons.find((c) => c.id === selectedCartonId) || null,
    [availableCartons, selectedCartonId]
  );

  useEffect(() => {
    if (!selectedCarton) {
      setSelectedCartonSales([]);
      return;
    }
    disposableFetch<{ salesHistory: CartonSaleRecord[] }>(
      `/accountant/cartons/lookup/${encodeURIComponent(selectedCarton.cartonNumber)}`
    )
      .then((res) => setSelectedCartonSales(res.salesHistory || []))
      .catch(() => setSelectedCartonSales([]));
  }, [selectedCarton]);

  const pktsNum = Math.max(0, Math.floor(Number(packetsSold || 0)));
  const previewCupsSold = pktsNum * CUPS_PER_PACKET;
  const remainingAfterSalePkts = selectedCarton ? Math.max(0, selectedCarton.availablePackets - pktsNum) : 0;
  const remainingAfterSaleCups = remainingAfterSalePkts * CUPS_PER_PACKET;

  const computedAmount = useMemo(() => {
    const rate = Number(ratePerPacket || 0);
    if (pktsNum > 0 && rate > 0) return Number((pktsNum * rate).toFixed(2));
    return null;
  }, [pktsNum, ratePerPacket]);

  const handleSelectCarton = (c: CartonRecord) => {
    setSelectedCartonId(c.id);
    setPacketsSold(String(c.availablePackets));
    setFeedback(null);
  };

  const handleSubmitSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCarton) {
      setFeedback({ type: 'error', text: 'Select a verified available carton first.' });
      return;
    }
    if (pktsNum <= 0 || pktsNum > selectedCarton.availablePackets) {
      setFeedback({
        type: 'error',
        text: `Packets sold must be between 1 and ${selectedCarton.availablePackets} (${selectedCarton.availableCups} cups).`,
      });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await disposableFetch<{ sale: CartonSaleRecord; carton: CartonRecord }>(
        '/accountant/sales',
        {
          method: 'POST',
          body: {
            cartonId: selectedCarton.id,
            saleDate,
            customerName: customerName.trim(),
            customerMobile: customerMobile.trim(),
            packetsSold: pktsNum,
            ratePerPacket: ratePerPacket !== '' ? Number(ratePerPacket) : null,
            saleAmount: computedAmount,
            paymentStatus,
            remarks: remarks.trim(),
            idempotencyKey,
          },
        }
      );
      setFeedback({
        type: 'success',
        text: `Sale ${res.sale.saleRef} recorded for ${res.carton.cartonNumber} (${res.sale.packetsSold} pkts = ${res.sale.cupsSold} cups). Status: ${statusLabel(
          res.carton.status
        )} | Remaining: ${res.carton.availablePackets} pkts (${res.carton.availableCups} cups).`,
      });
      setSelectedCartonId('');
      setPacketsSold('');
      setCustomerName('');
      setCustomerMobile('');
      setRatePerPacket('');
      setRemarks('');
      setIdempotencyKey(`SALE-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
      await loadSalesAndStock();
      onSaleRecorded();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to record sale.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#14261C]">Carton Sales &amp; Dispatch</h1>
          <p className="text-xs text-[#5A6B60]">
            Sell full or partial quantities strictly from Accountant-verified cartons (1 packet = 3 cups). Negative stock &amp; overselling blocked.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            downloadExcelCsv(
              'carton_sales_register.csv',
              ['Sale Ref', 'Date', 'Carton Number', 'Customer', 'Mobile', 'Packets Sold', 'Cups Sold', 'Rate', 'Amount', 'Payment', 'Remarks'],
              sales.map((s) => [
                s.saleRef,
                s.saleDate,
                s.cartonNumber,
                s.customerName,
                s.customerMobile,
                s.packetsSold,
                s.cupsSold,
                s.ratePerPacket ?? '',
                s.saleAmount ?? '',
                s.paymentStatus,
                s.remarks,
              ])
            )
          }
          className="h-9 px-3 rounded-lg border border-[#CFD7CE] bg-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Sales Excel</span>
        </button>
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Verified Sellable Carton Picker */}
        <div className="lg:col-span-5 bg-white border border-[#DDE2DC] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#435349]">
              Verified Sellable Cartons ({availableCartons.length})
            </h2>
            <span className="text-[11px] text-[#5A6B60]">Pending / Sold Excluded</span>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6B7C71] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={cartonSearch}
              onChange={(e) => setCartonSearch(e.target.value)}
              placeholder="Search Carton # or Operator..."
              className="w-full h-9 pl-8 pr-3 rounded-lg border border-[#CFD7CE] text-xs font-mono"
            />
          </div>
          <div className="max-h-[460px] overflow-y-auto divide-y divide-[#EFF2EE] border border-[#E2E7E1] rounded-lg">
            {filteredAvailable.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#5A6B60]">
                No verified sellable cartons available. Approve pending production reports first.
              </div>
            ) : (
              filteredAvailable.map((c) => {
                const active = c.id === selectedCartonId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSelectCarton(c)}
                    className={`w-full text-left p-3 transition-colors cursor-pointer ${
                      active ? 'bg-[#14261C] text-white' : 'hover:bg-[#F8F9F7]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold">{c.cartonNumber}</span>
                      <span
                        className={`text-[11px] font-mono font-bold tabular-nums ${
                          active ? 'text-[#86EFAC]' : 'text-[#15803D]'
                        }`}
                      >
                        {c.availablePackets}p ({c.availableCups}c) avail
                      </span>
                    </div>
                    <div
                      className={`text-[11px] mt-0.5 flex items-center justify-between ${
                        active ? 'text-[#C8D6CD]' : 'text-[#5A6B60]'
                      }`}
                    >
                      <span>
                        {c.operatorName} &middot; Orig {c.originalPackets}p ({c.originalCups}c)
                      </span>
                      <span className="font-mono">{c.productionDate}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Sale Entry Form + Selected Carton Summary + Previous Sale History */}
        <div className="lg:col-span-7 space-y-4">
          <form
            onSubmit={handleSubmitSale}
            className="bg-white border border-[#DDE2DC] rounded-xl p-5 space-y-4"
          >
            <div className="border-b border-[#E6EBE5] pb-3 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-[#14261C]">Record Carton Sale / Dispatch</h2>
                <p className="text-xs text-[#5A6B60]">
                  {selectedCarton
                    ? `Selected ${selectedCarton.cartonNumber} — ${selectedCarton.availablePackets} packets (${selectedCarton.availableCups} cups) available`
                    : 'Select a verified Carton Number on the left to record a full or partial sale.'}
                </p>
              </div>
              <ShoppingBag className="w-5 h-5 text-[#B45309]" />
            </div>

            {selectedCarton && (
              <div className="p-3.5 rounded-lg bg-[#F8F9F7] border border-[#E2E7E1] space-y-2.5 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <div className="text-[#5A6B60]">Carton #</div>
                    <div className="font-mono font-bold text-[#14261C]">{selectedCarton.cartonNumber}</div>
                  </div>
                  <div>
                    <div className="text-[#5A6B60]">Operator / Date</div>
                    <div className="font-semibold text-[#14261C] truncate">
                      {selectedCarton.operatorName} ({selectedCarton.productionDate})
                    </div>
                  </div>
                  <div>
                    <div className="text-[#5A6B60]">Original Pkts / Cups</div>
                    <div className="font-mono font-bold">
                      {selectedCarton.originalPackets}p / {selectedCarton.originalCups}c
                    </div>
                  </div>
                  <div>
                    <div className="text-[#5A6B60]">Available Pkts / Cups</div>
                    <div className="font-mono font-bold text-[#15803D]">
                      {selectedCarton.availablePackets}p / {selectedCarton.availableCups}c
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E7E1]">
                  <span className="font-mono text-[11px] text-[#435349]">
                    Selling: <strong>{pktsNum} pkts ({previewCupsSold} cups)</strong> &rarr; Remaining:{' '}
                    <strong>
                      {remainingAfterSalePkts} pkts ({remainingAfterSaleCups} cups)
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setPacketsSold(String(selectedCarton.availablePackets))}
                    className="px-2.5 py-1 rounded bg-[#14261C] text-white font-semibold cursor-pointer"
                  >
                    Sell Full Remaining ({selectedCarton.availablePackets} pkts)
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#435349] mb-1">Sale Date</label>
                <input
                  type="date"
                  required
                  value={saleDate}
                  onChange={(e) => setSaleDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#CFD7CE] text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#435349] mb-1">
                  Packets Sold {selectedCarton ? `(Max ${selectedCarton.availablePackets})` : ''}
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={selectedCarton?.availablePackets || undefined}
                  value={packetsSold}
                  onChange={(e) => setPacketsSold(e.target.value)}
                  placeholder="e.g. 40 or 80"
                  className="w-full h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#435349] mb-1">Customer / Party Name</label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Party / Distributor Name"
                  className="w-full h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#435349] mb-1">Customer Mobile (Optional)</label>
                <input
                  type="tel"
                  value={customerMobile}
                  onChange={(e) => setCustomerMobile(e.target.value)}
                  placeholder="10-digit mobile"
                  className="w-full h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#435349] mb-1">Rate Per Packet (₹ Optional)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={ratePerPacket}
                  onChange={(e) => setRatePerPacket(e.target.value)}
                  placeholder="e.g. 25"
                  className="w-full h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#435349] mb-1">Payment Status</label>
                <select
                  value={paymentStatus}
                  onChange={(e) => setPaymentStatus(e.target.value as typeof paymentStatus)}
                  className="w-full h-10 px-3 rounded-lg border border-[#CFD7CE] text-xs font-semibold bg-white"
                >
                  <option value="PAID">Paid</option>
                  <option value="PARTIAL">Partial</option>
                  <option value="PENDING">Pending</option>
                  <option value="CREDIT">Credit</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#435349] mb-1">Dispatch Remarks</label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Vehicle number, slip reference, or partial sale note"
                className="w-full h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm"
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[#E6EBE5]">
              <div className="text-xs text-[#5A6B60]">
                {computedAmount !== null ? (
                  <span>
                    Total Amount:{' '}
                    <strong className="font-mono text-sm text-[#14261C]">₹{formatNumber(computedAmount)}</strong>
                  </span>
                ) : (
                  <span>Cups Sold = Packets &times; 3 ({formatNumber(previewCupsSold)} cups)</span>
                )}
              </div>
              <button
                type="submit"
                disabled={submitting || !selectedCarton}
                className="h-10 px-5 rounded-lg bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
              >
                {submitting ? 'Recording...' : 'Confirm Carton Sale'}
              </button>
            </div>
          </form>

          {/* Previous Sale History for Currently Selected Carton */}
          {selectedCarton && (
            <div className="bg-white border border-[#DDE2DC] rounded-xl p-4 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-[#435349]">
                Previous Sale History for {selectedCarton.cartonNumber} ({selectedCartonSales.length})
              </div>
              {selectedCartonSales.length === 0 ? (
                <div className="text-xs text-[#5A6B60]">No previous partial sales on this carton yet.</div>
              ) : (
                <div className="space-y-1.5">
                  {selectedCartonSales.map((s) => (
                    <div
                      key={s.id}
                      className="px-3 py-2 rounded bg-[#F8F9F7] border border-[#E2E7E1] text-xs flex flex-wrap justify-between gap-2"
                    >
                      <span>
                        <strong className="font-mono">{s.saleRef}</strong> &middot; {s.customerName}
                      </span>
                      <span className="font-mono font-bold text-[#B45309]">
                        {s.packetsSold} pkts ({s.cupsSold} cups) on {s.saleDate}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* All Carton Sales Table */}
      <div className="bg-white border border-[#DDE2DC] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#DDE2DC]">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#435349]">
            Carton Sales Register ({sales.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F8F9F7] text-[#435349] border-b border-[#DDE2DC]">
              <tr>
                <th className="text-left px-3.5 py-2.5 font-semibold">Sale Ref</th>
                <th className="text-left px-3.5 py-2.5 font-semibold">Date</th>
                <th className="text-left px-3.5 py-2.5 font-semibold">Carton Number</th>
                <th className="text-left px-3.5 py-2.5 font-semibold">Customer / Party</th>
                <th className="text-right px-3.5 py-2.5 font-semibold">Pkts Sold</th>
                <th className="text-right px-3.5 py-2.5 font-semibold">Cups Sold (&times;3)</th>
                <th className="text-right px-3.5 py-2.5 font-semibold">Amount</th>
                <th className="text-left px-3.5 py-2.5 font-semibold">Payment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFF2EE]">
              {sales.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[#5A6B60]">
                    No carton sales recorded yet.
                  </td>
                </tr>
              ) : (
                sales.map((s) => (
                  <tr key={s.id} className="hover:bg-[#FAFBF9]">
                    <td className="px-3.5 py-2.5 font-mono font-semibold text-[#14261C]">{s.saleRef}</td>
                    <td className="px-3.5 py-2.5 font-mono text-[#5A6B60]">{s.saleDate}</td>
                    <td className="px-3.5 py-2.5 font-mono font-bold text-[#14261C]">
                      <button
                        type="button"
                        onClick={() => onInspectCarton(s.cartonNumber)}
                        className="hover:underline cursor-pointer"
                      >
                        {s.cartonNumber}
                      </button>
                    </td>
                    <td className="px-3.5 py-2.5 font-medium text-[#14261C]">{s.customerName}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-bold tabular-nums">{s.packetsSold}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono text-[#15803D] tabular-nums">{s.cupsSold}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                      {s.saleAmount !== null ? `₹${formatNumber(s.saleAmount)}` : '—'}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[11px]">{s.paymentStatus}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// LOOSE PACKET INVENTORY VIEW (Packets & Cups = Packets * 3, Strictly Separate)
// ============================================================================
export const LoosePacketInventoryView: React.FC<{
  scope: DataScope;
  onUpdated: () => void;
}> = ({ scope, onUpdated }) => {
  const [records, setRecords] = useState<LoosePacketRecord[]>([]);
  const [sales, setSales] = useState<LoosePacketSaleRecord[]>([]);
  const [summary, setSummary] = useState({
    totalProduced: 0,
    totalProducedCups: 0,
    totalSold: 0,
    totalSoldCups: 0,
    totalRemaining: 0,
    totalRemainingCups: 0,
  });
  const [sellTarget, setSellTarget] = useState<LoosePacketRecord | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [packetsSold, setPacketsSold] = useState('');
  const [ratePerPacket, setRatePerPacket] = useState('');
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadLoose = useCallback(async () => {
    const res = await disposableFetch<{
      records: LoosePacketRecord[];
      sales: LoosePacketSaleRecord[];
      summary: typeof summary;
    }>(`/accountant/loose-packets?scope=${scope}`);
    setRecords(res.records);
    setSales(res.sales);
    setSummary(res.summary);
  }, [scope]);

  useEffect(() => {
    loadLoose();
  }, [loadLoose]);

  const handleSellLoose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sellTarget) return;
    setSubmitting(true);
    setError('');
    try {
      await disposableFetch(`/accountant/loose-packets/${sellTarget.id}/sell`, {
        method: 'POST',
        body: {
          customerName: customerName.trim(),
          packetsSold: Number(packetsSold || 0),
          ratePerPacket: ratePerPacket !== '' ? Number(ratePerPacket) : null,
          remarks: remarks.trim(),
        },
      });
      setSellTarget(null);
      setCustomerName('');
      setPacketsSold('');
      setRatePerPacket('');
      setRemarks('');
      await loadLoose();
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record loose packet sale.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#14261C]">Loose Packet Inventory</h1>
          <p className="text-xs text-[#5A6B60]">
            Tracked separately from carton stock &mdash; Loose Cups = Loose Packets &times; 3.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-[#B45309] font-semibold">
          <Layers className="w-4 h-4" />
          <span>Separate from Carton Register</span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-[#DDE2DC] rounded-lg p-4">
          <div className="text-xs text-[#5A6B60]">Total Loose Produced</div>
          <div className="font-mono text-xl font-bold text-[#14261C] tabular-nums mt-1">
            {formatNumber(summary.totalProduced)} pkts ({formatNumber(summary.totalProducedCups)} cups)
          </div>
        </div>
        <div className="bg-white border border-[#DDE2DC] rounded-lg p-4">
          <div className="text-xs text-[#5A6B60]">Loose Sold</div>
          <div className="font-mono text-xl font-bold text-[#B45309] tabular-nums mt-1">
            {formatNumber(summary.totalSold)} pkts ({formatNumber(summary.totalSoldCups)} cups)
          </div>
        </div>
        <div className="bg-white border border-[#DDE2DC] rounded-lg p-4">
          <div className="text-xs text-[#5A6B60]">Remaining Loose Stock</div>
          <div className="font-mono text-xl font-bold text-[#15803D] tabular-nums mt-1">
            {formatNumber(summary.totalRemaining)} pkts ({formatNumber(summary.totalRemainingCups)} cups)
          </div>
        </div>
      </div>

      <div className="bg-white border border-[#DDE2DC] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F8F9F7] text-[#435349] border-b border-[#DDE2DC]">
              <tr>
                <th className="text-left px-3.5 py-2.5 font-semibold">Date Produced</th>
                <th className="text-left px-3.5 py-2.5 font-semibold">Report #</th>
                <th className="text-left px-3.5 py-2.5 font-semibold">Operator</th>
                <th className="text-right px-3.5 py-2.5 font-semibold">Total Pkts / Cups</th>
                <th className="text-right px-3.5 py-2.5 font-semibold">Sold Pkts / Cups</th>
                <th className="text-right px-3.5 py-2.5 font-semibold">Remaining Pkts / Cups</th>
                <th className="text-right px-3.5 py-2.5 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFF2EE]">
              {records.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[#5A6B60]">
                    No loose packet batches recorded yet.
                  </td>
                </tr>
              ) : (
                records.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3.5 py-2.5 font-mono">{r.productionDate}</td>
                    <td className="px-3.5 py-2.5 font-mono font-semibold text-[#14261C]">{r.reportNumber}</td>
                    <td className="px-3.5 py-2.5">{r.operatorName}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                      {r.totalLoosePackets}p / {r.totalLooseCups}c
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-[#B45309]">
                      {r.soldLoosePackets}p / {r.soldLooseCups}c
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-bold tabular-nums text-[#15803D]">
                      {r.remainingLoosePackets}p / {r.remainingLooseCups}c
                    </td>
                    <td className="px-3.5 py-2.5 text-right">
                      {r.remainingLoosePackets > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSellTarget(r);
                            setPacketsSold(String(r.remainingLoosePackets));
                            setError('');
                          }}
                          className="px-2.5 py-1 rounded bg-[#14261C] text-white font-semibold cursor-pointer"
                        >
                          Sell Loose
                        </button>
                      ) : (
                        <span className="text-[#6B7C71] font-mono">Cleared</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {sales.length > 0 && (
        <div className="bg-white border border-[#DDE2DC] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#DDE2DC] text-xs font-bold uppercase tracking-wider text-[#435349]">
            Loose Packet Sales History ({sales.length})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F8F9F7] text-[#435349] border-b border-[#DDE2DC]">
                <tr>
                  <th className="text-left px-3.5 py-2 font-semibold">Sale Date</th>
                  <th className="text-left px-3.5 py-2 font-semibold">Source Report</th>
                  <th className="text-left px-3.5 py-2 font-semibold">Customer</th>
                  <th className="text-right px-3.5 py-2 font-semibold">Pkts Sold</th>
                  <th className="text-right px-3.5 py-2 font-semibold">Cups Sold (&times;3)</th>
                  <th className="text-right px-3.5 py-2 font-semibold">Amount</th>
                  <th className="text-left px-3.5 py-2 font-semibold">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF2EE]">
                {sales.map((s) => (
                  <tr key={s.id}>
                    <td className="px-3.5 py-2 font-mono">{s.saleDate}</td>
                    <td className="px-3.5 py-2 font-mono">{s.reportNumber}</td>
                    <td className="px-3.5 py-2 font-medium">{s.customerName}</td>
                    <td className="px-3.5 py-2 text-right font-mono font-bold">{s.packetsSold}</td>
                    <td className="px-3.5 py-2 text-right font-mono text-[#15803D]">{s.cupsSold}</td>
                    <td className="px-3.5 py-2 text-right font-mono">
                      {s.saleAmount !== null ? `₹${formatNumber(s.saleAmount)}` : '—'}
                    </td>
                    <td className="px-3.5 py-2 text-[#5A6B60]">{s.remarks || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {sellTarget && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSellLoose}
            className="bg-white border border-[#DDE2DC] rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E6EBE5] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#14261C]">Sell Loose Packets</h3>
                <p className="text-xs text-[#5A6B60]">
                  Batch {sellTarget.reportNumber} &middot; {sellTarget.remainingLoosePackets} pkts (
                  {sellTarget.remainingLooseCups} cups) remaining
                </p>
              </div>
              <button type="button" onClick={() => setSellTarget(null)} className="p-1 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            {error && (
              <div className="px-3 py-2 rounded bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs">
                {error}
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-[#435349] mb-1">Customer / Party Name</label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#435349] mb-1">
                  Packets Sold ({Number(packetsSold || 0) * CUPS_PER_PACKET} cups)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={sellTarget.remainingLoosePackets}
                  value={packetsSold}
                  onChange={(e) => setPacketsSold(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#435349] mb-1">Rate/Pkt (₹ Opt)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={ratePerPacket}
                  onChange={(e) => setRatePerPacket(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#435349] mb-1">Remarks</label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#CFD7CE] text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSellTarget(null)}
                className="h-9 px-4 rounded-lg border border-[#CFD7CE] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-9 px-4 rounded-lg bg-[#15803D] text-white text-xs font-semibold cursor-pointer"
              >
                {submitting ? 'Saving...' : 'Confirm Loose Sale'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  RefreshCw,
  PackageCheck,
  Search,
  X,
} from 'lucide-react';
import jsPDF from 'jspdf';
import * as XLSX from 'xlsx';
import { useApp } from '../../context/AppContext';

type RangePreset = 'TODAY' | 'YESTERDAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'CUSTOM' | 'ALL';

interface ReportOrderItemRow {
  productId: string;
  productName: string;
  orderedQty: number;
  packedQty: number;
  unit: string;
  cartons: number;
  boxes: number;
  packets: number;
  nag: number;
  pieces: number;
  shortQty: number;
  excessQty: number;
  removedDuringPacking?: boolean;
  removedReason?: string;
  addedDuringPacking?: boolean;
  addedReason?: string;
  remarks: string;
}

interface ReportCompletionHistoryRow {
  version: number;
  type: 'INITIAL_COMPLETION' | 'CORRECTION_RECOMPLETION';
  completedAt: string;
  completedById: string;
  completedByName: string;
  totalNagCount?: number;
  notes?: string;
}

interface ReportOrderRow {
  id: string;
  orderNumber: string;
  retailerId: string;
  retailerName: string;
  village: string;
  placedByRole: string;
  salesmanName: string;
  status: string;
  isEmergency: boolean;
  packingPriority: string;
  packerId: string;
  packerName: string;
  activePackingRefNumber?: string;
  busyInvoiceNumber?: string;
  deliveredAt?: string;
  deliveryBoyName?: string;
  totalItemsCount: number;
  originalItemsCount?: number;
  addedItemsCount?: number;
  removedItemsCount?: number;
  qtyChangesCount?: number;
  billingStatus?: string;
  deliveredStatus?: string;
  packedBoxesCount: number;
  packedBoxesPackageCount: number;
  packedPacketsPackageCount: number;
  packedPiecesPackageCount: number;
  packedTheliCount: number;
  packedKattaCount: number;
  otherPackageCount: number;
  totalNagCount: number;
  packingDurationSeconds: number;
  packingNotes?: string;
  createdAt: string;
  packingClaimedAt?: string;
  packingStartedAt?: string;
  packingCompletedAt?: string;
  initialPackingCompletedAt?: string;
  packingCompletionHistory?: ReportCompletionHistoryRow[];
  billerPackingDiffApprovalStatus?: string;
  customPackingUnitCounts?: Record<string, number>;
  items: ReportOrderItemRow[];
}

export const DailyPackingReportPanel: React.FC = () => {
  const { users, currentUser, fetchDailyPackingReport } = useApp();
  const isPackerSelf = currentUser.role === 'PACKER';

  const [range, setRange] = useState<RangePreset>('TODAY');
  const [startDate, setStartDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [packerFilter, setPackerFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [shopSearch, setShopSearch] = useState<string>('');
  const [villageFilter, setVillageFilter] = useState<string>('');
  const [orderNumberFilter, setOrderNumberFilter] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [report, setReport] = useState<any>(null);
  const [selectedOrderDetail, setSelectedOrderDetail] = useState<ReportOrderRow | null>(null);

  const packersList = useMemo(
    () => users.filter((u) => u.role === 'PACKER' && !u.isDisabled),
    [users]
  );

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchDailyPackingReport({
        range: range === 'CUSTOM' || range === 'ALL' ? undefined : range,
        startDate: range === 'CUSTOM' ? startDate : undefined,
        endDate: range === 'CUSTOM' ? endDate : undefined,
        packerId: isPackerSelf ? currentUser.id : packerFilter || undefined,
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        shopSearch: shopSearch.trim() || undefined,
        village: villageFilter.trim() || undefined,
        orderNumber: orderNumberFilter.trim() || undefined,
      });
      setReport(data);
    } finally {
      setLoading(false);
    }
  }, [
    fetchDailyPackingReport,
    range,
    startDate,
    endDate,
    isPackerSelf,
    currentUser.id,
    packerFilter,
    statusFilter,
    shopSearch,
    villageFilter,
    orderNumberFilter,
  ]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const summary = report?.summary;
  const mat = summary?.materialsTotals || {
    carton: 0,
    boxes: 0,
    packets: 0,
    thaila: 0,
    katta: 0,
    loose: 0,
    pieces: 0,
    totalPackages: 0,
  };
  const orderRows: ReportOrderRow[] = report?.orders || [];

  const fmtDuration = (sec: number) => {
    if (!sec || sec <= 0) return '-';
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return mins > 0 ? `${mins}m ${rem}s` : `${rem}s`;
  };

  const fmtDateTime = (iso?: string) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
    } catch {
      return iso;
    }
  };

  const handleExportExcel = () => {
    const sheetRows = orderRows.map((o) => ({
      'Packer Name': o.packerName,
      'Order No.': o.orderNumber,
      'Shop Name': o.retailerName,
      Village: o.village,
      'Packing Started Date & Time': fmtDateTime(o.packingStartedAt || o.packingClaimedAt),
      'Packing Completed Date & Time': fmtDateTime(o.packingCompletedAt || o.createdAt),
      'Initial Completed At': o.initialPackingCompletedAt ? fmtDateTime(o.initialPackingCompletedAt) : fmtDateTime(o.packingCompletedAt),
      'Original Items': o.originalItemsCount ?? o.totalItemsCount,
      'Added Items': o.addedItemsCount ?? 0,
      'Removed Items': o.removedItemsCount ?? 0,
      'Qty Changes': o.qtyChangesCount ?? 0,
      Cartons: o.packedBoxesCount,
      Boxes: o.packedBoxesPackageCount,
      Packets: o.packedPacketsPackageCount,
      Thaila: o.packedTheliCount || 0,
      Katta: o.packedKattaCount || 0,
      Loose: o.otherPackageCount || 0,
      'Total Nag': o.totalNagCount,
      'Packing Remarks': o.packingNotes || '-',
      'Billing Status': o.billingStatus || (o.busyInvoiceNumber ? `Billed (${o.busyInvoiceNumber})` : 'Bill Pending'),
      'Delivered Status': o.deliveredStatus || (o.status === 'DELIVERED' ? 'Delivered Complete' : 'Pending'),
      Status: o.status,
    }));
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(sheetRows);
    XLSX.utils.book_append_sheet(wb, ws, 'Packing Report');
    XLSX.writeFile(wb, `monika-packing-report-${range.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleExportPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    doc.setFontSize(14);
    doc.text('Monika Industries — Packer-Wise Packing Report', 36, 36);
    doc.setFontSize(9);
    doc.text(
      `Range: ${range} | Generated: ${new Date().toLocaleString('en-IN')} | Completed: ${summary?.completed ?? 0} | Cartons: ${mat.carton} | Boxes: ${mat.boxes} | Packets: ${mat.packets} | Total Nag: ${mat.totalPackages}`,
      36,
      54
    );
    let y = 78;
    doc.setFontSize(8);
    doc.text('Completed Date & Time', 36, y);
    doc.text('Shop Name', 155, y);
    doc.text('Order No.', 290, y);
    doc.text('Items', 380, y);
    doc.text('Ctn', 415, y);
    doc.text('Box', 448, y);
    doc.text('Pkt', 480, y);
    doc.text('Nag', 515, y);
    doc.text('Packed By', 555, y);
    doc.text('Status', 670, y);
    y += 14;
    for (const o of orderRows.slice(0, 45)) {
      if (y > 550) {
        doc.addPage();
        y = 40;
      }
      doc.text(fmtDateTime(o.packingCompletedAt || o.createdAt).slice(0, 22), 36, y);
      doc.text(String(o.retailerName || '').slice(0, 24), 155, y);
      doc.text(String(o.orderNumber || ''), 290, y);
      doc.text(String(o.totalItemsCount || 0), 380, y);
      doc.text(String(o.packedBoxesCount || 0), 415, y);
      doc.text(String(o.packedBoxesPackageCount || 0), 448, y);
      doc.text(String(o.packedPacketsPackageCount || 0), 480, y);
      doc.text(String(o.totalNagCount || 0), 515, y);
      doc.text(String(o.packerName || '-').slice(0, 18), 555, y);
      doc.text(String(o.status || ''), 670, y);
      y += 14;
    }
    doc.save(`monika-packing-report-${range.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Header + Export Controls */}
      <div className="mi-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[var(--erp-text)] flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-[#0D9488]" />
              <span>{isPackerSelf ? 'My Packing Reports (मेरी पैकिंग रिपोर्ट्स)' : 'Packer-Wise Packing Reports (एडमिन / बिलर रिपोर्ट)'}</span>
            </h3>
            <p className="text-[11px] text-[var(--erp-muted)]">
              दैनिक / साप्ताहिक / मासिक पैकिंग सारांश · किसी भी Shop Name पर क्लिक करके Product-Wise पैकिंग विवरण देखें
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadReport()}
              className="mi-btn-outline px-2.5 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="px-3 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#16345C] text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>PDF Download</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="px-3 py-2 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel Download</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="mi-btn-outline px-3 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Report</span>
            </button>
          </div>
        </div>

        {/* Date Range Quick Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--erp-border)]">
          {(
            [
              { id: 'TODAY', label: 'Today (आज)' },
              { id: 'YESTERDAY', label: 'Yesterday (कल)' },
              { id: 'THIS_WEEK', label: 'This Week' },
              { id: 'THIS_MONTH', label: 'This Month' },
              { id: 'CUSTOM', label: 'Custom Range' },
              { id: 'ALL', label: 'All Time' },
            ] as Array<{ id: RangePreset; label: string }>
          ).map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRange(r.id)}
              className={`px-3 py-1.5 rounded-lg font-bold text-xs cursor-pointer transition ${
                range === r.id
                  ? 'bg-[#0B1F3A] text-white'
                  : 'bg-[var(--erp-surface-2)] text-[var(--erp-muted)] hover:text-[var(--erp-text)]'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        {/* Filters Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
          {range === 'CUSTOM' && (
            <>
              <div>
                <label className="block text-[10px] font-bold text-[var(--erp-muted)] mb-1">From Date</label>
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="mi-input w-full !py-1.5" />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[var(--erp-muted)] mb-1">To Date</label>
                <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="mi-input w-full !py-1.5" />
              </div>
            </>
          )}
          <div className="relative">
            <label className="block text-[10px] font-bold text-[var(--erp-muted)] mb-1">Shop Name</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--erp-muted)]" />
              <input
                type="text"
                value={shopSearch}
                onChange={(e) => setShopSearch(e.target.value)}
                placeholder="Search shop..."
                className="mi-input w-full !py-1.5 !pl-8"
              />
            </div>
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[var(--erp-muted)] mb-1">Order Number</label>
            <input
              type="text"
              value={orderNumberFilter}
              onChange={(e) => setOrderNumberFilter(e.target.value)}
              placeholder="ORD-..."
              className="mi-input w-full !py-1.5"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[var(--erp-muted)] mb-1">Village / Area</label>
            <input
              type="text"
              value={villageFilter}
              onChange={(e) => setVillageFilter(e.target.value)}
              placeholder="Village..."
              className="mi-input w-full !py-1.5"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[var(--erp-muted)] mb-1">Status</label>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="mi-input w-full !py-1.5">
              <option value="ALL">All Status</option>
              <option value="COMPLETED_PACKING">Completed Packing</option>
              <option value="BILLING_COMPLETE">Billing Complete</option>
              <option value="DELIVERED">Delivered Complete</option>
              <option value="ON_HOLD">On Hold</option>
              <option value="CORRECTION">Correction Required</option>
            </select>
          </div>
          {!isPackerSelf && (
            <div>
              <label className="block text-[10px] font-bold text-[var(--erp-muted)] mb-1">Packer</label>
              <select value={packerFilter} onChange={(e) => setPackerFilter(e.target.value)} className="mi-input w-full !py-1.5">
                <option value="">All Packers (Combined)</option>
                {packersList.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {[
          { label: 'Orders Packed Today', value: summary?.ordersPackedToday ?? 0, tone: 'text-[#0B1F3A] dark:text-white' },
          { label: 'Packing Completed', value: summary?.completed ?? 0, tone: 'text-emerald-600' },
          { label: 'Cartons / Boxes', value: `${mat.carton} / ${mat.boxes}`, tone: 'text-[#1D4ED8] dark:text-blue-400' },
          { label: 'Packets / Total Nag', value: `${mat.packets} / ${mat.totalPackages}`, tone: 'text-[#0D9488]' },
          { label: 'On Hold / Forwarded', value: `${summary?.onHold ?? 0} / ${summary?.forwarded ?? 0}`, tone: 'text-amber-600' },
          { label: 'Billing / Delivered', value: `${summary?.billingComplete ?? 0} / ${summary?.deliveredComplete ?? 0}`, tone: 'text-emerald-700 dark:text-emerald-400' },
        ].map((kpi) => (
          <div key={kpi.label} className="mi-card p-3">
            <p className="text-[11px] text-[var(--erp-muted)] font-semibold">{kpi.label}</p>
            <p className={`text-lg font-black font-mono mt-0.5 tabular-nums ${kpi.tone}`}>{kpi.value}</p>
          </div>
        ))}
      </div>

      {/* Packer-Wise Productivity Table (visible to Admin/Biller, or self summary) */}
      {!isPackerSelf && (report?.packerWorkHistory || []).length > 0 && (
        <div className="mi-card p-4 space-y-2">
          <h4 className="font-bold text-[var(--erp-text)]">Packer-Wise Performance Summary</h4>
          <div className="overflow-x-auto">
            <table className="mi-table w-full text-left">
              <thead>
                <tr>
                  <th>Packer Name</th>
                  <th className="text-right">Completed</th>
                  <th className="text-right">Held</th>
                  <th className="text-right">Forwarded</th>
                  <th className="text-right">Corrections</th>
                  <th className="text-right">Cartons</th>
                  <th className="text-right">Boxes</th>
                  <th className="text-right">Packets</th>
                  <th className="text-right">Total Nag</th>
                  <th className="text-right">Billed</th>
                  <th className="text-right">Delivered</th>
                  <th className="text-right">Avg Time</th>
                </tr>
              </thead>
              <tbody>
                {(report?.packerWorkHistory || []).map((pw: any) => (
                  <tr key={pw.packerId}>
                    <td className="font-bold text-[var(--erp-text)]">{pw.packerName}</td>
                    <td className="text-right font-mono font-bold text-emerald-600">{pw.totalCompleted}</td>
                    <td className="text-right font-mono text-amber-600">{pw.holdCount}</td>
                    <td className="text-right font-mono text-blue-600">{pw.forwardedCount || 0}</td>
                    <td className="text-right font-mono text-rose-600">{pw.correctionCount || 0}</td>
                    <td className="text-right font-mono">{pw.totalCartons}</td>
                    <td className="text-right font-mono">{pw.totalBoxes || 0}</td>
                    <td className="text-right font-mono">{pw.totalPackets || 0}</td>
                    <td className="text-right font-mono font-bold text-[#0D9488]">{pw.totalPackages}</td>
                    <td className="text-right font-mono">{pw.billingCompleteCount || 0}</td>
                    <td className="text-right font-mono text-emerald-600">{pw.deliveredCount || 0}</td>
                    <td className="text-right font-mono">{fmtDuration(pw.avgPackingTimeSeconds)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Detailed Report Table with Clickable Shop Name */}
      <div className="mi-card p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-bold text-[var(--erp-text)]">
            Detailed Packing Report ({orderRows.length} Orders)
          </h4>
          <span className="text-[11px] text-[#0D9488] font-semibold">
            Tip: Click any Shop Name to inspect Product-Wise Packing Details
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="mi-table w-full text-left">
            <thead>
              <tr>
                <th>Started / Completed Date &amp; Time</th>
                <th>Shop Name (Click Details)</th>
                <th>Order No.</th>
                <th className="text-right">Orig / +Add / -Rem / ΔQty</th>
                <th className="text-right">Cartons</th>
                <th className="text-right">Boxes</th>
                <th className="text-right">Packets</th>
                <th className="text-right">Total Nag</th>
                <th>Packed By</th>
                <th>Billing &amp; Delivery</th>
              </tr>
            </thead>
            <tbody>
              {orderRows.map((o) => (
                <tr key={o.id}>
                  <td className="font-mono text-[11px] whitespace-nowrap">
                    {o.packingStartedAt && (
                      <div className="text-[10px] text-[var(--erp-muted)]">
                        Start: {fmtDateTime(o.packingStartedAt)}
                      </div>
                    )}
                    <div className="font-semibold text-[var(--erp-text)]">
                      Done: {fmtDateTime(o.packingCompletedAt || o.createdAt)}
                    </div>
                    {(o.packingCompletionHistory?.length || 0) > 1 && (
                      <div className="text-[10px] text-amber-600 font-semibold">
                        Revised v{o.packingCompletionHistory!.length} (1st: {fmtDateTime(o.initialPackingCompletedAt)})
                      </div>
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      onClick={() => setSelectedOrderDetail(o)}
                      className="text-left font-bold text-[#1D4ED8] dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      {o.retailerName}
                    </button>
                    <div className="text-[10px] text-[var(--erp-muted)]">{o.village}</div>
                    {o.packingNotes && (
                      <div className="text-[10px] text-[var(--erp-muted)] truncate max-w-[180px]" title={o.packingNotes}>
                        Note: {o.packingNotes}
                      </div>
                    )}
                  </td>
                  <td className="font-mono font-bold text-[var(--erp-text)]">
                    {o.orderNumber}
                    {o.billerPackingDiffApprovalStatus === 'PENDING_APPROVAL' && (
                      <div className="text-[10px] text-indigo-600 font-semibold">Biller Diff Pending</div>
                    )}
                  </td>
                  <td className="text-right font-mono text-[11px] whitespace-nowrap">
                    <span>{o.originalItemsCount ?? o.totalItemsCount}</span>
                    <span className="text-indigo-600"> / +{o.addedItemsCount ?? 0}</span>
                    <span className="text-rose-600"> / -{o.removedItemsCount ?? 0}</span>
                    <span className="text-amber-600"> / Δ{o.qtyChangesCount ?? 0}</span>
                  </td>
                  <td className="text-right font-mono">{o.packedBoxesCount}</td>
                  <td className="text-right font-mono">{o.packedBoxesPackageCount || 0}</td>
                  <td className="text-right font-mono">{o.packedPacketsPackageCount || 0}</td>
                  <td className="text-right font-mono font-bold text-[#0D9488]">{o.totalNagCount}</td>
                  <td className="font-semibold text-[var(--erp-text)]">{o.packerName}</td>
                  <td className="text-[10px] space-y-0.5 whitespace-nowrap">
                    <div className={`font-bold ${o.busyInvoiceNumber ? 'text-emerald-600' : 'text-amber-600'}`}>
                      {o.billingStatus || (o.busyInvoiceNumber ? `Billed (${o.busyInvoiceNumber})` : 'Bill Pending')}
                    </div>
                    <div className="text-[var(--erp-muted)]">
                      {o.deliveredStatus || (o.status === 'DELIVERED' ? 'Delivered Complete' : o.status.replace(/_/g, ' '))}
                    </div>
                  </td>
                </tr>
              ))}
              {orderRows.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-[var(--erp-muted)]">
                    चयनित फ़िल्टर के लिए कोई पैकिंग रिकॉर्ड नहीं मिला।
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Clickable Shop Name → Product-Wise Packing Details Modal */}
      {selectedOrderDetail && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <div className="bg-[var(--erp-surface)] border border-[var(--erp-border)] rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3.5 bg-[#0B1F3A] text-white flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold">
                  {selectedOrderDetail.retailerName} ({selectedOrderDetail.village}) — {selectedOrderDetail.orderNumber}
                </h4>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Packed By: {selectedOrderDetail.packerName} · Completed At:{' '}
                  <strong>{fmtDateTime(selectedOrderDetail.packingCompletedAt || selectedOrderDetail.createdAt)}</strong> · Total Nag:{' '}
                  {selectedOrderDetail.totalNagCount} · Cartons: {selectedOrderDetail.packedBoxesCount} · Boxes:{' '}
                  {selectedOrderDetail.packedBoxesPackageCount || 0} · Packets:{' '}
                  {selectedOrderDetail.packedPacketsPackageCount || 0}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrderDetail(null)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              <div className="overflow-x-auto border border-[var(--erp-border)] rounded-xl">
                <table className="mi-table w-full text-left">
                  <thead>
                    <tr>
                      <th>Product Name</th>
                      <th className="text-right">Ordered Qty</th>
                      <th className="text-right">Packed Qty</th>
                      <th>Unit</th>
                      <th className="text-right">Cartons</th>
                      <th className="text-right">Boxes</th>
                      <th className="text-right">Nag / Pcs</th>
                      <th className="text-right">Status / Diff</th>
                      <th>Reason / Remarks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedOrderDetail.items || []).map((it) => (
                      <tr
                        key={it.productId}
                        className={
                          it.removedDuringPacking
                            ? 'bg-rose-50/60 dark:bg-rose-950/20'
                            : it.addedDuringPacking
                            ? 'bg-indigo-50/60 dark:bg-indigo-950/20'
                            : ''
                        }
                      >
                        <td className="font-semibold text-[var(--erp-text)]">
                          <div>{it.productName}</div>
                          {it.addedDuringPacking && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[9px] font-bold uppercase">
                              Added During Packing
                            </span>
                          )}
                          {it.removedDuringPacking && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-bold uppercase">
                              Removed
                            </span>
                          )}
                        </td>
                        <td className="text-right font-mono">{it.orderedQty}</td>
                        <td className="text-right font-mono font-bold text-[#0D9488]">{it.packedQty}</td>
                        <td>{it.unit}</td>
                        <td className="text-right font-mono">{it.cartons}</td>
                        <td className="text-right font-mono">{it.boxes}</td>
                        <td className="text-right font-mono">
                          {it.nag} / {it.pieces}
                        </td>
                        <td className="text-right font-mono">
                          {it.removedDuringPacking ? (
                            <span className="text-rose-600 font-bold">Removed (0)</span>
                          ) : it.addedDuringPacking ? (
                            <span className="text-indigo-600 font-bold">+{it.packedQty} New</span>
                          ) : it.shortQty > 0 ? (
                            <span className="text-amber-600 font-bold">-{it.shortQty}</span>
                          ) : it.excessQty > 0 ? (
                            <span className="text-blue-600 font-bold">+{it.excessQty}</span>
                          ) : (
                            <span className="text-emerald-600">Exact</span>
                          )}
                        </td>
                        <td className="text-[11px] text-[var(--erp-muted)]">
                          {it.removedReason || it.addedReason || it.remarks || '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {selectedOrderDetail.packingNotes && (
                <div className="p-3 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)] text-xs">
                  <strong>Order Packing Remarks:</strong> {selectedOrderDetail.packingNotes}
                </div>
              )}
              {(selectedOrderDetail.packingCompletionHistory?.length || 0) > 0 && (
                <div className="p-3 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)] text-xs space-y-1.5">
                  <div className="font-bold text-[var(--erp-text)]">
                    Packing Completion &amp; Correction History (Server-Recorded)
                  </div>
                  {selectedOrderDetail.packingCompletionHistory!.map((rec) => (
                    <div key={`${rec.version}-${rec.completedAt}`} className="flex flex-wrap items-center justify-between gap-2 text-[11px] border-t border-[var(--erp-border)] pt-1.5">
                      <div>
                        <span className="font-mono font-bold text-[#0D9488]">v{rec.version}</span> ·{' '}
                        <span className="font-semibold">
                          {rec.type === 'CORRECTION_RECOMPLETION' ? 'Correction Re-Completed' : 'Initial Packing Completed'}
                        </span>{' '}
                        by {rec.completedByName}
                        {rec.notes ? <span className="text-[var(--erp-muted)]"> — {rec.notes}</span> : null}
                      </div>
                      <span className="font-mono font-bold text-[var(--erp-text)]">{fmtDateTime(rec.completedAt)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

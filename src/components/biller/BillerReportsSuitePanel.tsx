import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  Printer,
  Archive,
  RefreshCw,
} from 'lucide-react';
import jsPDF from 'jspdf';
import * as XLSX from 'xlsx';
import { useApp } from '../../context/AppContext';
import { BillerReportKey } from '../../types';

interface BillerReportsSuitePanelProps {
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
}

type ReportGroupName =
  | 'ALL'
  | 'Orders & Billing'
  | 'Packing'
  | 'Delivery'
  | 'Collections & Closing'
  | 'Recovery & Credit'
  | 'Ledger & Stock'
  | 'Team & Governance';

const REPORT_CATALOG: Array<{
  key: BillerReportKey;
  label: string;
  group: Exclude<ReportGroupName, 'ALL'>;
}> = [
  { key: 'DAILY_SALES_BILLING', label: '1. Daily Sales / Billing', group: 'Orders & Billing' },
  { key: 'ORDER_SOURCE', label: '2. Order Source', group: 'Orders & Billing' },
  { key: 'PENDING_ORDERS', label: '3. Pending Orders', group: 'Orders & Billing' },
  { key: 'PACKING_PROGRESS_PACKED', label: '4. Packing Progress / Packed', group: 'Packing' },
  { key: 'PACKER_WORK', label: '5. Packer Work', group: 'Packing' },
  { key: 'SELF_PACKING', label: '6. Self Packing', group: 'Packing' },
  { key: 'DELIVERY_ASSIGNED_DISPATCH', label: '7. Delivery Assigned / Dispatch', group: 'Delivery' },
  { key: 'DELIVERY_BOY_WISE', label: '8. Delivery Boy Wise', group: 'Delivery' },
  { key: 'DELIVERED_ORDERS', label: '9. Delivered Orders', group: 'Delivery' },
  { key: 'RETURNED_FAILED_PARTIAL', label: '10. Returned / Failed / Partial', group: 'Delivery' },
  { key: 'SALESMAN_ORDERS', label: '11. Salesman Orders', group: 'Orders & Billing' },
  { key: 'SALESMAN_COLLECTIONS', label: '12. Salesman Collections', group: 'Collections & Closing' },
  { key: 'DELIVERY_COLLECTIONS', label: '13. Delivery Collections', group: 'Collections & Closing' },
  { key: 'MODE_WISE_COLLECTIONS', label: '14. Mode Wise Collection', group: 'Collections & Closing' },
  { key: 'PAYMENT_PENDING_VERIFICATION', label: '15. Payment Pending Verify', group: 'Collections & Closing' },
  { key: 'CASH_HANDOVER', label: '16. Cash Handover', group: 'Collections & Closing' },
  { key: 'DAILY_CLOSING', label: '17. Daily Closing', group: 'Collections & Closing' },
  { key: 'OUTSTANDING_ADJUSTMENTS', label: '18. Outstanding & Adjustments', group: 'Recovery & Credit' },
  { key: 'PRODUCT_STOCK_MOVEMENT', label: '19. Product Stock Movement', group: 'Ledger & Stock' },
  { key: 'DAYBOOK_FINANCIAL_SUMMARY', label: '20. Daybook Financial Summary', group: 'Ledger & Stock' },
  { key: 'OUTSTANDING_AGEING', label: '21. Outstanding Ageing (6-Bucket)', group: 'Recovery & Credit' },
  { key: 'VILLAGE_WISE_RECOVERY', label: '22. Village-wise Recovery', group: 'Recovery & Credit' },
  { key: 'PAYMENT_PROMISE_REPORT', label: '23. Payment Promise vs Actual', group: 'Recovery & Credit' },
  { key: 'CREDIT_LIMIT_REPORT', label: '24. Credit Limit & Over-Limit', group: 'Recovery & Credit' },
  { key: 'STOCK_DIFFERENCE_AUDIT', label: '25. Stock Difference / Audit', group: 'Ledger & Stock' },
  { key: 'STOCK_ADJUSTMENT_HISTORY', label: '26. Stock Adjustment History', group: 'Ledger & Stock' },
  { key: 'LOW_STOCK_REPORT', label: '27. Low Stock & Out-of-Stock', group: 'Ledger & Stock' },
  { key: 'EXPIRY_STOCK_REPORT', label: '28. Expiry / Near-Expiry Stock', group: 'Ledger & Stock' },
  { key: 'RATE_CHANGE_HISTORY_REPORT', label: '29. Rate Change History', group: 'Ledger & Stock' },
  { key: 'RETURN_DAMAGE_REPORT', label: '30. Return & Damage Report', group: 'Delivery' },
  { key: 'EMPLOYEE_ACTIVITY_REPORT', label: '31. Employee Activity & Audit', group: 'Team & Governance' },
  { key: 'PACKER_PERFORMANCE_REPORT', label: '32. Packer Performance', group: 'Team & Governance' },
  { key: 'DELIVERY_BOY_PERFORMANCE_REPORT', label: '33. Delivery Boy Performance', group: 'Team & Governance' },
  { key: 'SALESMAN_PERFORMANCE_REPORT', label: '34. Salesman Performance', group: 'Team & Governance' },
  { key: 'DUPLICATE_ORDER_WARNING_REPORT', label: '35. Duplicate Order Warnings', group: 'Orders & Billing' },
  { key: 'COMPLAINT_RESOLUTION_REPORT', label: '36. Complaint Resolution', group: 'Team & Governance' },
  { key: 'DOCUMENT_EXPIRY_REPORT', label: '37. Document Expiry & Re-KYC', group: 'Team & Governance' },
];

export const BillerReportsSuitePanel: React.FC<BillerReportsSuitePanelProps> = ({
  onNotify,
}) => {
  const {
    users,
    retailers,
    companySettings,
    currentUser,
    fetchBillerSuiteReport,
    archiveBillerSuiteReport,
  } = useApp();

  const [reportGroup, setReportGroup] = useState<ReportGroupName>('ALL');
  const [reportKey, setReportKey] = useState<BillerReportKey>('DAILY_SALES_BILLING');
  const [date, setDate] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [village, setVillage] = useState('');
  const [shopkeeperQuery, setShopkeeperQuery] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [archiving, setArchiving] = useState(false);

  const [reportData, setReportData] = useState<{
    reportKey: BillerReportKey;
    title: string;
    generatedAt: string;
    filters: Record<string, string>;
    summaryCards: Array<{ label: string; value: string | number }>;
    columns: Array<{ key: string; label: string; align?: 'left' | 'right' }>;
    rows: Array<Record<string, string | number>>;
  } | null>(null);

  const isAdmin = currentUser.role === 'ADMIN';
  const canArchive = isAdmin || currentUser.billerPermissions?.viewReportHistory !== false;

  const employees = users.filter((u) => u.role !== 'RETAILER');
  const villages = Array.from(new Set(retailers.map((r) => r.village))).filter(Boolean).sort();

  const loadReport = async (keyOverride?: BillerReportKey) => {
    setLoading(true);
    const data = await fetchBillerSuiteReport({
      reportKey: keyOverride || reportKey,
      date: date || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      employeeId: employeeId || undefined,
      village: village || undefined,
      shopkeeperQuery: shopkeeperQuery.trim() || undefined,
      orderNumber: orderNumber.trim() || undefined,
      status: status.trim() || undefined,
    });
    setLoading(false);
    setReportData(data);
  };

  useEffect(() => {
    void loadReport('DAILY_SALES_BILLING');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleExportPdf = () => {
    if (!reportData) return;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    doc.setFontSize(14);
    doc.text(`${companySettings.companyName || 'Monika Industries ERP'} — ${reportData.title}`, 12, 14);
    doc.setFontSize(8.5);
    doc.text(
      `Generated: ${new Date(reportData.generatedAt).toLocaleString('en-IN')} | Rows: ${reportData.rows.length}`,
      12,
      20
    );

    const cols = reportData.columns.slice(0, 9);
    const colWidth = Math.floor(270 / Math.max(1, cols.length));
    let y = 28;

    doc.setFontSize(8);
    cols.forEach((c, idx) => {
      doc.text(String(c.label).slice(0, 18), 12 + idx * colWidth, y);
    });
    y += 5;

    reportData.rows.forEach((row) => {
      if (y > 195) {
        doc.addPage();
        y = 18;
      }
      cols.forEach((c, idx) => {
        const val = String(row[c.key] ?? '').slice(0, 20);
        doc.text(val, 12 + idx * colWidth, y);
      });
      y += 4.5;
    });
    doc.save(`${reportData.reportKey.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const handleExportExcel = () => {
    if (!reportData) return;
    const headerRow = reportData.columns.map((c) => c.label);
    const dataRows = reportData.rows.map((r) =>
      reportData.columns.map((c) => r[c.key] ?? '')
    );
    const ws = XLSX.utils.aoa_to_sheet([
      [reportData.title],
      [`Generated: ${new Date(reportData.generatedAt).toLocaleString('en-IN')}`],
      [],
      headerRow,
      ...dataRows,
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Report');
    XLSX.writeFile(
      wb,
      `${reportData.reportKey.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  };

  const handleArchiveReport = async () => {
    setArchiving(true);
    const res = await archiveBillerSuiteReport({
      reportKey,
      date: date || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      employeeId: employeeId || undefined,
      village: village || undefined,
      shopkeeperQuery: shopkeeperQuery.trim() || undefined,
      status: status.trim() || undefined,
    });
    setArchiving(false);
    if (!res.success) {
      onNotify(res.error || 'Archive failed', 'err');
    } else {
      onNotify(
        `Report archived permanently: ${res.savedReport?.reportNumber || res.savedReport?.title}`
      );
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Header & 20 Report Selector Pills */}
      <div className="mi-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#0F9D91]" />
            <div>
              <h2 className="text-sm font-bold text-[var(--erp-text)]">
                बिलर सम्पूर्ण 37-रिपोर्ट सूट (All 37 Operational, Recovery, Audit &amp; Performance Reports)
              </h2>
              <p className="text-[11px] text-[var(--erp-muted)]">
                Live Preview · Multi-Filter · PDF (`jsPDF`) · Excel (`.xlsx`) · Print A4 · Permanent History Archive
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={!reportData}
              onClick={handleExportPdf}
              className="mi-btn-primary px-3 py-1.5 text-[11px] inline-flex items-center gap-1 disabled:opacity-45"
            >
              <Download className="w-3.5 h-3.5" /> PDF
            </button>
            <button
              type="button"
              disabled={!reportData}
              onClick={handleExportExcel}
              className="mi-btn-secondary px-3 py-1.5 text-[11px] inline-flex items-center gap-1 disabled:opacity-45"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="mi-btn-outline px-3 py-1.5 text-[11px] inline-flex items-center gap-1"
            >
              <Printer className="w-3.5 h-3.5" /> Print A4
            </button>
            {canArchive && (
              <button
                type="button"
                disabled={archiving || !reportData}
                onClick={handleArchiveReport}
                className="px-3 py-1.5 rounded-xl bg-amber-500/20 text-amber-900 dark:text-amber-200 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
              >
                <Archive className="w-3.5 h-3.5" /> {archiving ? 'Saving...' : 'Save Snapshot'}
              </button>
            )}
          </div>
        </div>

        {/* Group Filter Strip */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--erp-border)] pb-2">
          {(['ALL', 'Orders & Billing', 'Packing', 'Delivery', 'Collections & Closing', 'Recovery & Credit', 'Ledger & Stock', 'Team & Governance'] as ReportGroupName[]).map((grp) => (
            <button
              key={grp}
              type="button"
              onClick={() => setReportGroup(grp)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                reportGroup === grp ? 'bg-[#111C35] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {grp === 'ALL' ? `All (${REPORT_CATALOG.length})` : grp}
            </button>
          ))}
        </div>

        {/* Report Selector Buttons */}
        <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
          {REPORT_CATALOG.filter((r) => reportGroup === 'ALL' || r.group === reportGroup).map((rep) => {
            const active = reportKey === rep.key;
            return (
              <button
                key={rep.key}
                type="button"
                onClick={() => {
                  setReportKey(rep.key);
                  void loadReport(rep.key);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-[#315FEA] text-white'
                    : 'bg-[var(--erp-surface-2)] text-[var(--erp-text)] border border-[var(--erp-border)] hover:border-[#0F9D91]'
                }`}
              >
                {rep.label}
              </button>
            );
          })}
        </div>

        {/* Filter Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 pt-2 border-t border-[var(--erp-border)]">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            title="Exact Date"
            className="mi-input py-1.5"
          />
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            title="From Date"
            className="mi-input py-1.5"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            title="To Date"
            className="mi-input py-1.5"
          />
          <select
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
            className="mi-input py-1.5"
          >
            <option value="">All Employees</option>
            {employees.map((em) => (
              <option key={em.id} value={em.id}>
                {em.name} ({em.role})
              </option>
            ))}
          </select>
          <select
            value={village}
            onChange={(e) => setVillage(e.target.value)}
            className="mi-input py-1.5"
          >
            <option value="">All Villages</option>
            {villages.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={shopkeeperQuery}
            onChange={(e) => setShopkeeperQuery(e.target.value)}
            placeholder="Shopkeeper..."
            className="mi-input py-1.5"
          />
          <input
            type="text"
            value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value)}
            placeholder="Order #..."
            className="mi-input py-1.5"
          />
          <input
            type="text"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            placeholder="Status filter..."
            className="mi-input py-1.5"
          />
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadReport()}
            className="mi-btn-primary py-1.5 px-3 inline-flex items-center justify-center gap-1 col-span-2 sm:col-span-4 lg:col-span-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Loading...' : 'Generate'}</span>
          </button>
        </div>
      </div>

      {/* Report Summary Cards & Data Table */}
      {reportData && (
        <div className="mi-card p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-sm text-[var(--erp-text)]">{reportData.title}</h3>
            <span className="text-[11px] font-mono text-[var(--erp-muted)]">
              {reportData.rows.length} rows ·{' '}
              {new Date(reportData.generatedAt).toLocaleString('en-IN')}
            </span>
          </div>

          {reportData.summaryCards.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {reportData.summaryCards.map((sc) => (
                <div
                  key={sc.label}
                  className="p-3 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)]"
                >
                  <div className="text-[10px] text-[var(--erp-muted)]">{sc.label}</div>
                  <div className="text-sm font-mono font-black tabular-nums text-[var(--erp-text)]">
                    {sc.value}
                  </div>
                </div>
              ))}
            </div>
          )}

          {reportData.rows.length === 0 ? (
            <p className="text-center py-8 text-[var(--erp-muted)]">
              चयनित फ़िल्टर के लिए कोई डेटा नहीं मिला।
            </p>
          ) : (
            <div className="erp-table-wrap">
              <table className="mi-table w-full text-left">
                <thead>
                  <tr>
                    {reportData.columns.map((c) => (
                      <th key={c.key} className={c.align === 'right' ? 'text-right' : ''}>
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {reportData.rows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-[var(--erp-surface-2)]/60">
                      {reportData.columns.map((c) => (
                        <td
                          key={c.key}
                          className={
                            c.align === 'right'
                              ? 'text-right font-mono font-bold tabular-nums'
                              : ''
                          }
                        >
                          {String(row[c.key] ?? '-')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

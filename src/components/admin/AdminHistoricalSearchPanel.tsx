import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Download,
  ExternalLink,
  Printer,
  RefreshCw,
  Search,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import { useApp } from '../../context/AppContext';
import { erpApiFetch } from '../../utils/erpApi';
import { AdminOrderTimelineModal } from './AdminOrderTimelinePanel';

type SearchEntityType =
  | 'ALL'
  | 'SHOP'
  | 'EMPLOYEE'
  | 'ORDER'
  | 'INVOICE'
  | 'PAYMENT'
  | 'COMPLAINT'
  | 'PRODUCT'
  | 'VILLAGE'
  | 'BEAT';

interface SearchResultRow {
  uid: string;
  entityType: Exclude<SearchEntityType, 'ALL'>;
  recordId: string;
  code: string;
  title: string;
  subtitle: string;
  status: string;
  date: string;
  amount?: number;
  isInactiveOrBlocked?: boolean;
  targetSection: string;
  targetSubTab: string;
}

interface SearchResponse {
  results: SearchResultRow[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export const AdminHistoricalSearchPanel: React.FC<{
  onNavigate?: (section: string, subTab?: string) => void;
}> = ({ onNavigate }) => {
  const { users, retailers } = useApp();
  const [q, setQ] = useState('');
  const [entityType, setEntityType] = useState<SearchEntityType>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [shopId, setShopId] = useState('');
  const [page, setPage] = useState(1);

  const [data, setData] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [timelineOrderId, setTimelineOrderId] = useState<string | null>(null);

  const runSearch = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        type: entityType,
        page: String(page),
        limit: '25',
      });
      if (q.trim()) qs.set('q', q.trim());
      if (dateFrom) qs.set('from', dateFrom);
      if (dateTo) qs.set('to', dateTo);
      if (statusFilter.trim()) qs.set('status', statusFilter.trim());
      if (employeeId) qs.set('employeeId', employeeId);
      if (shopId) qs.set('shopId', shopId);

      const res = await erpApiFetch<SearchResponse>(`/api/admin/historical-search?${qs.toString()}`);
      setData(res);
    } catch {
      // keep previous state on transient error
    } finally {
      setLoading(false);
    }
  }, [q, entityType, dateFrom, dateTo, statusFilter, employeeId, shopId, page]);

  useEffect(() => {
    void runSearch();
  }, [runSearch]);

  const handleExportCsv = () => {
    if (!data || data.results.length === 0) return;
    const headers = ['Entity', 'Code', 'Title', 'Details', 'Status', 'Date', 'Amount', 'InactiveOrBlocked'];
    const rows = [
      headers.join(','),
      ...data.results.map((r) =>
        [
          r.entityType,
          r.code,
          r.title,
          r.subtitle,
          r.status,
          r.date,
          r.amount ?? '',
          r.isInactiveOrBlocked ? 'YES' : 'NO',
        ]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(',')
      ),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Monika-Historical-Search-${entityType}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportPdf = () => {
    if (!data) return;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    let y = 40;
    doc.setFontSize(14);
    doc.text('Monika Industries — Global Historical Search Export', 40, y);
    y += 18;
    doc.setFontSize(9);
    doc.text(
      `Entity: ${entityType} | Query: ${q || 'All'} | Total Matches: ${data.pagination.total}`,
      40,
      y
    );
    y += 20;
    for (const r of data.results) {
      if (y > 760) {
        doc.addPage();
        y = 40;
      }
      doc.setFontSize(9.5);
      doc.text(`[${r.entityType}] ${r.code} — ${r.title}`, 40, y);
      y += 12;
      doc.setFontSize(8);
      doc.text(
        `${r.subtitle} | Status: ${r.status}${r.date ? ` | Date: ${r.date}` : ''}${
          r.amount !== undefined ? ` | Amt: Rs.${r.amount}` : ''
        }`,
        48,
        y
      );
      y += 16;
    }
    doc.save(`Monika-Historical-Search-${entityType}.pdf`);
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="mi-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-[var(--erp-text)] flex items-center gap-2">
              <Search className="w-5 h-5 text-[#13A89E]" />
              <span>Global Historical Search (All 9 ERP Entities)</span>
            </h2>
            <p className="text-[11px] text-[var(--erp-muted)] mt-0.5">
              Search Shops, Employees, Orders, Invoices, Payments, Complaints, Products, Villages, and Beats across all historical dates — including inactive employees and blocked shops.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#13A89E]" />
              <span>Export Excel (CSV)</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="px-3 py-2 rounded-xl bg-[#142B3B] hover:bg-[#13A89E] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export PDF</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
          </div>
        </div>

        {/* Entity Filter Pills */}
        <div className="flex flex-wrap gap-1.5">
          {(
            ['ALL', 'SHOP', 'EMPLOYEE', 'ORDER', 'INVOICE', 'PAYMENT', 'COMPLAINT', 'PRODUCT', 'VILLAGE', 'BEAT'] as SearchEntityType[]
          ).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setEntityType(t);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer transition ${
                entityType === t
                  ? 'bg-[#0B1F3A] text-white dark:bg-[#13A89E]'
                  : 'bg-[var(--erp-surface-2)] text-[var(--erp-muted)] border border-[var(--erp-border)]'
              }`}
            >
              {t === 'ALL' ? 'All 9 Entities' : t}
            </button>
          ))}
        </div>

        {/* Multi-Field Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
          <div className="lg:col-span-2 relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--erp-muted)]" />
            <input
              type="text"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Search ID, name, mobile, GST, order #, bill #, UTR..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
            />
          </div>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
            title="From Date"
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
            title="To Date"
          />

          <select
            value={employeeId}
            onChange={(e) => {
              setEmployeeId(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
          >
            <option value="">All Employees</option>
            {users
              .filter((u) => u.role !== 'RETAILER')
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.role})
                </option>
              ))}
          </select>

          <select
            value={shopId}
            onChange={(e) => {
              setShopId(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
          >
            <option value="">All Shops</option>
            {retailers.map((r) => (
              <option key={r.id} value={r.id}>
                {r.shopName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Results Table */}
      <div className="mi-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-black text-xs uppercase text-[var(--erp-muted)]">
            Matching Historical Records ({data?.pagination.total ?? 0})
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              placeholder="Status filter (e.g. DELIVERED)"
              className="px-2.5 py-1 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[11px]"
            />
            <button
              type="button"
              onClick={() => void runSearch()}
              className="p-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="text-[10px] uppercase text-[var(--erp-muted)] border-b border-[var(--erp-border)]">
                <th className="py-2 pr-3">Entity</th>
                <th className="py-2 pr-3">Unique Code / Title</th>
                <th className="py-2 pr-3">Details</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Date / Amount</th>
                <th className="py-2">Action</th>
              </tr>
            </thead>
            <tbody>
              {(data?.results || []).map((row) => (
                <tr key={row.uid} className="border-b border-[var(--erp-border)]/60 hover:bg-[var(--erp-surface-2)]/50">
                  <td className="py-2 pr-3">
                    <span className="px-2 py-0.5 rounded bg-[#0B1F3A] text-white font-mono text-[9px] font-bold">
                      {row.entityType}
                    </span>
                    {row.isInactiveOrBlocked && (
                      <span className="block mt-1 px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[9px] font-bold w-fit">
                        INACTIVE / BLOCKED
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    <div className="font-bold text-[var(--erp-text)]">{row.title}</div>
                    <div className="text-[10px] font-mono text-[var(--erp-muted)]">{row.code}</div>
                  </td>
                  <td className="py-2 pr-3 text-[11px] text-[var(--erp-muted)]">{row.subtitle}</td>
                  <td className="py-2 pr-3">
                    <span className="px-2 py-0.5 rounded bg-[var(--erp-surface-2)] border border-[var(--erp-border)] font-bold text-[10px]">
                      {row.status}
                    </span>
                  </td>
                  <td className="py-2 pr-3 font-mono text-[10px]">
                    <div>{row.date || '—'}</div>
                    {row.amount !== undefined && (
                      <div className="font-bold text-[var(--erp-text)]">
                        ₹{Number(row.amount).toLocaleString('en-IN')}
                      </div>
                    )}
                  </td>
                  <td className="py-2">
                    {row.entityType === 'ORDER' || row.entityType === 'INVOICE' ? (
                      <button
                        type="button"
                        onClick={() => setTimelineOrderId(row.recordId)}
                        className="px-2.5 py-1 rounded-lg bg-[#13A89E]/15 hover:bg-[#13A89E] hover:text-white text-[#0F766E] dark:text-[#2DD4BF] font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer transition"
                      >
                        <Clock className="w-3 h-3" />
                        <span>12-Step Timeline</span>
                      </button>
                    ) : (
                      onNavigate && (
                        <button
                          type="button"
                          onClick={() => onNavigate(row.targetSection, row.targetSubTab)}
                          className="px-2.5 py-1 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] hover:bg-[#142B3B] hover:text-white font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer transition"
                        >
                          <span>Open</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      )
                    )}
                  </td>
                </tr>
              ))}
              {(data?.results || []).length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[var(--erp-muted)]">
                    No records matched your search criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {data && data.pagination.totalPages > 1 && (
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-lg border border-[var(--erp-border)] disabled:opacity-40 cursor-pointer font-bold"
            >
              Prev
            </button>
            <span className="font-mono text-[11px]">
              Page {data.pagination.page} of {data.pagination.totalPages}
            </span>
            <button
              type="button"
              disabled={page >= data.pagination.totalPages}
              onClick={() => setPage((p) => Math.min(data.pagination.totalPages, p + 1))}
              className="px-3 py-1.5 rounded-lg border border-[var(--erp-border)] disabled:opacity-40 cursor-pointer font-bold"
            >
              Next
            </button>
          </div>
        )}
      </div>

      <AdminOrderTimelineModal orderId={timelineOrderId} onClose={() => setTimelineOrderId(null)} />
    </div>
  );
};

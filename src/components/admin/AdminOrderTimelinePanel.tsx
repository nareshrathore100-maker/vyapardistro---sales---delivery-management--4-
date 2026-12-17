import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Package,
  Printer,
  RefreshCw,
  Search,
  Truck,
  User,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import { useApp } from '../../context/AppContext';
import { erpApiFetch } from '../../utils/erpApi';

export interface TimelineStep {
  stepNumber: number;
  key: string;
  title: string;
  status: 'COMPLETED' | 'IN_PROGRESS' | 'PENDING' | 'NOT_STARTED' | 'NO_CORRECTION' | 'PARTIAL' | 'FAILED' | 'CANCELLED';
  employeeName: string;
  employeeId: string;
  timestamp: string | null;
  availabilityNote: string | null;
  actionDescription: string;
  oldStatus: string;
  newStatus: string;
  remarks: string;
  details: Record<string, unknown>;
  attachments: Array<{ label: string; url: string }>;
}

export interface OrderTimelinePayload {
  order: {
    id: string;
    orderNumber: string;
    busyInvoiceNumber: string;
    retailerId: string;
    retailerName: string;
    village: string;
    beatName: string;
    totalAmount: number;
    status: string;
    createdAt: string;
  };
  steps: TimelineStep[];
  rawAuditEvents: Array<{ status: string; timestamp: string; updatedBy?: string; note?: string }>;
}

function getStepBadge(status: TimelineStep['status']): { cls: string; icon: React.ReactNode; label: string } {
  switch (status) {
    case 'COMPLETED':
      return {
        cls: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
        icon: <CheckCircle2 className="w-4 h-4 text-emerald-600" />,
        label: 'Completed',
      };
    case 'IN_PROGRESS':
      return {
        cls: 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800',
        icon: <Clock className="w-4 h-4 text-sky-600" />,
        label: 'In Progress',
      };
    case 'PARTIAL':
      return {
        cls: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
        icon: <AlertTriangle className="w-4 h-4 text-amber-600" />,
        label: 'Partially Delivered',
      };
    case 'FAILED':
    case 'CANCELLED':
      return {
        cls: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
        icon: <XCircle className="w-4 h-4 text-rose-600" />,
        label: status === 'FAILED' ? 'Failed' : 'Cancelled',
      };
    case 'NO_CORRECTION':
      return {
        cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
        icon: <CheckCircle2 className="w-4 h-4 text-slate-500" />,
        label: 'No Correction Required',
      };
    case 'PENDING':
      return {
        cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800',
        icon: <Clock className="w-4 h-4 text-amber-500" />,
        label: 'Pending',
      };
    default:
      return {
        cls: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/70 dark:text-slate-400 dark:border-slate-700',
        icon: <Clock className="w-4 h-4 text-slate-400" />,
        label: 'Not Started',
      };
  }
}

function exportTimelinePdf(data: OrderTimelinePayload): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  let y = 40;
  doc.setFontSize(14);
  doc.text(`Monika Industries — 12-Step Order Audit Timeline`, 40, y);
  y += 18;
  doc.setFontSize(10);
  doc.text(
    `Order: ${data.order.orderNumber}  |  Shop: ${data.order.retailerName} (${data.order.village})  |  Status: ${data.order.status}`,
    40,
    y
  );
  y += 14;
  doc.text(
    `Bill: ${data.order.busyInvoiceNumber || 'Not Billed'}  |  Beat: ${data.order.beatName}  |  Total: Rs.${Number(data.order.totalAmount || 0).toLocaleString('en-IN')}`,
    40,
    y
  );
  y += 22;

  for (const step of data.steps) {
    if (y > 760) {
      doc.addPage();
      y = 40;
    }
    doc.setFontSize(10);
    const timeStr = step.timestamp
      ? new Date(step.timestamp).toLocaleString('en-IN')
      : step.availabilityNote || 'Pending / Not Recorded';
    doc.text(
      `Step ${step.stepNumber}: ${step.title} [${step.status}]`,
      40,
      y
    );
    y += 13;
    doc.setFontSize(8.5);
    doc.text(
      `Actor: ${step.employeeName}${step.employeeId ? ` (${step.employeeId})` : ''} | Time: ${timeStr}`,
      50,
      y
    );
    y += 12;
    doc.text(`Action: ${step.actionDescription} (${step.oldStatus} -> ${step.newStatus})`, 50, y);
    y += 12;
    if (step.remarks) {
      const lines = doc.splitTextToSize(`Remarks: ${step.remarks}`, 495);
      doc.text(lines, 50, y);
      y += lines.length * 11;
    }
    y += 8;
  }
  doc.save(`Order-Timeline-${data.order.orderNumber}.pdf`);
}

export const OrderTimelineBody: React.FC<{
  orderId: string;
}> = ({ orderId }) => {
  const [data, setData] = useState<OrderTimelinePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedSteps, setExpandedSteps] = useState<Record<number, boolean>>({ 1: true, 5: true, 7: true, 10: true, 11: true, 12: true });

  const loadTimeline = useCallback(async () => {
    if (!orderId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await erpApiFetch<OrderTimelinePayload>(
        `/api/admin/orders/${encodeURIComponent(orderId)}/timeline`
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load order timeline.');
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void loadTimeline();
  }, [loadTimeline]);

  const toggleStep = (stepNum: number) => {
    setExpandedSteps((prev) => ({ ...prev, [stepNum]: !prev[stepNum] }));
  };

  const expandAll = (val: boolean) => {
    const next: Record<number, boolean> = {};
    for (let i = 1; i <= 12; i++) next[i] = val;
    setExpandedSteps(next);
  };

  if (loading && !data) {
    return (
      <div className="p-8 text-center text-[var(--erp-muted)] flex items-center justify-center gap-2 text-xs">
        <RefreshCw className="w-4 h-4 animate-spin text-[#13A89E]" />
        <span>Loading 12-Step Chronological Order Timeline...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-xs font-semibold">
        {error}
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-4 text-xs">
      {/* Order Summary Header */}
      <div className="p-4 rounded-2xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-black font-mono text-[var(--erp-text)]">{data.order.orderNumber}</span>
            <span className="px-2 py-0.5 rounded-lg bg-[#13A89E]/15 text-[#13A89E] font-bold text-[10px]">
              {data.order.status.replace(/_/g, ' ')}
            </span>
            {data.order.busyInvoiceNumber && (
              <span className="px-2 py-0.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] font-mono text-[10px] font-bold">
                Bill: {data.order.busyInvoiceNumber}
              </span>
            )}
          </div>
          <div className="text-[11px] text-[var(--erp-muted)]">
            Shop: <strong className="text-[var(--erp-text)]">{data.order.retailerName}</strong> · Village:{' '}
            <strong>{data.order.village}</strong> · Beat: <strong>{data.order.beatName}</strong> · Amount:{' '}
            <strong className="font-mono text-[var(--erp-text)]">
              ₹{Number(data.order.totalAmount || 0).toLocaleString('en-IN')}
            </strong>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => expandAll(true)}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] font-bold text-[10px] cursor-pointer"
          >
            Expand All
          </button>
          <button
            type="button"
            onClick={() => expandAll(false)}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] font-bold text-[10px] cursor-pointer"
          >
            Collapse All
          </button>
          <button
            type="button"
            onClick={() => exportTimelinePdf(data)}
            className="px-3 py-1.5 rounded-lg bg-[#142B3B] hover:bg-[#13A89E] text-white font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={() => void loadTimeline()}
            className="p-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] cursor-pointer"
            title="Refresh Timeline"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Vertical 12-Step Chronological Timeline */}
      <div className="relative pl-6 space-y-3 before:content-[''] before:absolute before:left-[11px] before:top-3 before:bottom-3 before:w-[2px] before:bg-[var(--erp-border)]">
        {data.steps.map((step) => {
          const badge = getStepBadge(step.status);
          const isOpen = Boolean(expandedSteps[step.stepNumber]);
          return (
            <div key={step.key} className="relative">
              {/* Timeline Node Marker */}
              <div className="absolute -left-6 top-3 w-6 h-6 rounded-full bg-[var(--erp-surface)] border-2 border-[var(--erp-border)] flex items-center justify-center z-10">
                {badge.icon}
              </div>

              <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleStep(step.stepNumber)}
                  className="w-full p-3.5 text-left flex flex-wrap items-center justify-between gap-2 hover:bg-[var(--erp-surface-2)]/60 transition cursor-pointer"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-[#0B1F3A] text-white font-mono text-[10px] font-bold">
                        STEP {step.stepNumber}
                      </span>
                      <span className="font-black text-[var(--erp-text)] text-xs">{step.title}</span>
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--erp-muted)]">
                      {step.actionDescription}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-right">
                    <div>
                      <div className="text-[11px] font-bold text-[var(--erp-text)] flex items-center justify-end gap-1">
                        <User className="w-3 h-3 text-[#13A89E]" />
                        <span>
                          {step.employeeName}
                          {step.employeeId ? ` (${step.employeeId})` : ''}
                        </span>
                      </div>
                      <div className="font-mono text-[10px] text-[var(--erp-muted)]">
                        {step.timestamp
                          ? new Date(step.timestamp).toLocaleString('en-IN')
                          : step.availabilityNote || 'Pending / Not Started'}
                      </div>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-[var(--erp-muted)] shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[var(--erp-muted)] shrink-0" />
                    )}
                  </div>
                </button>

                {isOpen && (
                  <div className="px-4 pb-4 pt-2 border-t border-[var(--erp-border)] bg-[var(--erp-surface-2)]/50 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2 text-[10px]">
                      <span className="px-2 py-0.5 rounded bg-[var(--erp-surface)] border border-[var(--erp-border)] font-mono">
                        Transition: <strong>{step.oldStatus}</strong> → <strong>{step.newStatus}</strong>
                      </span>
                      {step.availabilityNote && (
                        <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 font-semibold">
                          {step.availabilityNote}
                        </span>
                      )}
                    </div>

                    {step.remarks && (
                      <div className="p-2.5 rounded-lg bg-[var(--erp-surface)] border border-[var(--erp-border)] text-[11px]">
                        <span className="font-bold text-[var(--erp-muted)] uppercase text-[10px] mr-1.5">Remarks:</span>
                        <span className="text-[var(--erp-text)]">{step.remarks}</span>
                      </div>
                    )}

                    {/* Structured Step Details */}
                    {step.details && Object.keys(step.details).length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {Object.entries(step.details).map(([k, v]) => {
                          if (Array.isArray(v)) {
                            if (v.length === 0) return null;
                            return (
                              <div
                                key={k}
                                className="sm:col-span-2 lg:col-span-3 p-2.5 rounded-lg bg-[var(--erp-surface)] border border-[var(--erp-border)] space-y-1.5"
                              >
                                <div className="text-[10px] font-bold uppercase text-[var(--erp-muted)]">
                                  {k.replace(/([A-Z])/g, ' $1').trim()} ({v.length})
                                </div>
                                <div className="overflow-x-auto">
                                  <table className="w-full text-[11px] border-collapse">
                                    <thead>
                                      <tr className="text-left text-[10px] uppercase text-[var(--erp-muted)] border-b border-[var(--erp-border)]">
                                        {Object.keys(v[0] as Record<string, unknown>).map((col) => (
                                          <th key={col} className="py-1 pr-3 font-bold">
                                            {col.replace(/([A-Z])/g, ' $1')}
                                          </th>
                                        ))}
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {v.map((row, idx) => (
                                        <tr key={idx} className="border-b border-[var(--erp-border)]/50">
                                          {Object.values(row as Record<string, unknown>).map((cell, ci) => (
                                            <td key={ci} className="py-1 pr-3 font-mono text-[10px]">
                                              {cell === null || cell === undefined || cell === ''
                                                ? '—'
                                                : String(cell)}
                                            </td>
                                          ))}
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            );
                          }
                          return (
                            <div
                              key={k}
                              className="p-2 rounded-lg bg-[var(--erp-surface)] border border-[var(--erp-border)]"
                            >
                              <div className="text-[9px] font-bold uppercase text-[var(--erp-muted)]">
                                {k.replace(/([A-Z])/g, ' $1').trim()}
                              </div>
                              <div className="font-semibold text-[11px] text-[var(--erp-text)] font-mono mt-0.5 break-words">
                                {v === null || v === undefined || v === '' ? 'Not recorded' : String(v)}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Step Attachments */}
                    {step.attachments && step.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {step.attachments.map((att, idx) => (
                          <a
                            key={idx}
                            href={att.url}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1.5 rounded-lg border border-[#13A89E]/40 bg-[#13A89E]/10 text-[#0F766E] dark:text-[#2DD4BF] font-bold text-[10px] inline-flex items-center gap-1"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>{att.label}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const AdminOrderTimelineModal: React.FC<{
  orderId: string | null;
  onClose: () => void;
}> = ({ orderId, onClose }) => {
  if (!orderId) return null;
  return (
    <div className="fixed inset-0 z-[105] flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-5xl max-h-[92vh] rounded-2xl border border-[var(--erp-border)] bg-[var(--erp-surface)] flex flex-col overflow-hidden shadow-2xl">
        <div className="p-4 border-b border-[var(--erp-border)] flex items-center justify-between">
          <h3 className="text-sm font-black text-[var(--erp-text)] flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#13A89E]" />
            <span>Complete 12-Step Order Audit Timeline</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg border border-[var(--erp-border)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 overflow-y-auto flex-1">
          <OrderTimelineBody orderId={orderId} />
        </div>
      </div>
    </div>
  );
};

export const AdminOrderTimelinePanel: React.FC<{ initialOrderId?: string }> = ({ initialOrderId }) => {
  const { orders } = useApp();
  const [search, setSearch] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<string>(initialOrderId || orders[0]?.id || '');

  useEffect(() => {
    if (initialOrderId) setSelectedOrderId(initialOrderId);
  }, [initialOrderId]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders
      .filter((o) => {
        if (!q) return true;
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          o.retailerName.toLowerCase().includes(q) ||
          (o.busyInvoiceNumber || '').toLowerCase().includes(q) ||
          (o.village || '').toLowerCase().includes(q) ||
          (o.salesmanName || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 60);
  }, [orders, search]);

  useEffect(() => {
    if (!selectedOrderId && filteredOrders[0]?.id) {
      setSelectedOrderId(filteredOrders[0].id);
    }
  }, [filteredOrders, selectedOrderId]);

  return (
    <div className="space-y-4 text-xs">
      <div className="mi-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-[var(--erp-text)] flex items-center gap-2">
            <Clock className="w-5 h-5 text-[#13A89E]" />
            <span>Complete 12-Step Order Lifecycle Timeline &amp; Audit</span>
          </h2>
          <p className="text-[11px] text-[var(--erp-muted)] mt-0.5">
            Track every order chronologically from Creation → Packing → Corrections → BUSY Billing → Delivery → Payments → Final Status with exact recorded actors and timestamps.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--erp-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order #, bill #, shop, salesman..."
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 mi-card p-3 space-y-1.5 max-h-[780px] overflow-y-auto">
          <div className="px-1 py-1 font-bold text-[10px] uppercase text-[var(--erp-muted)]">
            Orders ({filteredOrders.length})
          </div>
          {filteredOrders.map((o) => {
            const active = selectedOrderId === o.id;
            return (
              <button
                key={o.id}
                type="button"
                onClick={() => setSelectedOrderId(o.id)}
                className={`w-full text-left p-3 rounded-xl border transition cursor-pointer space-y-1 ${
                  active
                    ? 'border-[#13A89E] bg-[#13A89E]/10'
                    : 'border-[var(--erp-border)] bg-[var(--erp-surface-2)] hover:border-[#13A89E]/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-black text-[var(--erp-text)]">{o.orderNumber}</span>
                  <span className="px-1.5 py-0.5 rounded bg-[var(--erp-surface)] border border-[var(--erp-border)] text-[9px] font-bold">
                    {o.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <div className="font-semibold text-[11px] text-[var(--erp-text)] truncate">{o.retailerName}</div>
                <div className="flex items-center justify-between text-[10px] text-[var(--erp-muted)]">
                  <span>{o.village}</span>
                  <span className="font-mono font-bold">₹{Number(o.totalAmount || 0).toLocaleString('en-IN')}</span>
                </div>
              </button>
            );
          })}
          {filteredOrders.length === 0 && (
            <div className="p-6 text-center text-[var(--erp-muted)]">No matching orders found.</div>
          )}
        </div>

        <div className="lg:col-span-8 mi-card p-5">
          {selectedOrderId ? (
            <OrderTimelineBody orderId={selectedOrderId} />
          ) : (
            <div className="p-10 text-center text-[var(--erp-muted)]">
              Select an order from the list to inspect its complete 12-step chronological timeline.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import {
  X,
  Package,
  FileText,
  Truck,
  IndianRupee,
  Clock,
  CheckCircle2,
  AlertTriangle,
  User,
  MapPin,
  Phone,
  Camera,
  ShieldCheck,
  History,
  UserPlus,
  Loader2,
  XCircle,
} from 'lucide-react';
import type { Order } from '../../types';
import { erpApiFetch, formatDateTime, formatInr } from '../../utils/erpApi';

export interface MonitorOrderDetailPayload {
  orderRow: {
    id: string;
    orderNumber: string;
    createdAt: string;
    createdDate: string;
    orderSource: string;
    orderSourceLabel: string;
    createdByRole: string;
    createdByName: string;
    retailerId: string;
    retailerName: string;
    retailerPhone: string;
    village: string;
    beatId: string;
    beatName: string;
    salesmanId: string;
    salesmanName: string;
    canonicalStage: string;
    stageLabel: string;
    rawStatus: string;
    isPendingActive: boolean;
    isOverdue: boolean;
    pendingSinceIso: string | null;
    pendingMinutes: number;
    assignedPackerId: string;
    assignedPackerName: string;
    deliveryBoyId: string;
    deliveryBoyName: string;
    busyInvoiceNumber: string;
    orderAmount: number;
    itemCount: number;
    orderMode: string;
    photoPageCount: number;
    exceptionReason: string;
    rawOrder: Order;
  };
  retailer: {
    id: string;
    shopName: string;
    ownerName?: string;
    phone?: string;
    village?: string;
    address?: string;
    currentDue?: number;
  } | null;
  packingInfo: {
    assignedPackerName: string;
    packingStartedAt: string | null;
    packingCompletedAt: string | null;
    totalNagCount: number;
    cartons: number;
    boxes: number;
    packets: number;
    thailas: number;
    kattas: number;
    activities: Array<{
      id: string;
      actionType?: string;
      actorName?: string;
      note?: string;
      timestamp?: string;
    }>;
  };
  billingInfo: {
    busyInvoiceNumber: string | null;
    busyInvoiceAmount: number;
    billerName: string | null;
    billingInProgressAt: string | null;
    billingCompletedAt: string | null;
  };
  deliveryInfo: {
    deliveryBoyName: string | null;
    assignedAt: string | null;
    outForDeliveryAt: string | null;
    deliveredAt: string | null;
    receiverName: string | null;
    deliveryRemarks: string | null;
    proofs: Array<{
      id: string;
      receiverName?: string;
      deliveredAt?: string;
      remarks?: string;
      otpVerified?: boolean;
    }>;
    statusHistory: Array<{
      id: string;
      status: string;
      actorName?: string;
      note?: string;
      timestamp: string;
    }>;
  };
  corrections: Array<{
    id: string;
    type: string;
    timestamp: string;
    actorName: string;
    note: string;
  }>;
  paymentHistory: Array<{
    id: string;
    source: string;
    reference: string;
    amount: number;
    mode: string;
    collectedBy: string;
    timestamp: string;
    status: string;
  }>;
  timeline: Array<{
    id: string;
    timestamp: string;
    step: string;
    label: string;
    actorName: string;
  }>;
  activePackers: Array<{ id: string; name: string; employeeId: string }>;
}

interface BillerMonitorOrderDetailModalProps {
  orderId: string | null;
  onClose: () => void;
  onOpenBillingModal?: (order: Order) => void;
  onOpenAssignDeliveryModal?: (order: Order) => void;
  onViewInvoice?: (order: Order) => void;
  onViewPhoto?: (order: Order) => void;
  onViewProof?: (order: Order) => void;
  onOrderMutated?: () => void;
  onNotify?: (msg: string, type?: 'ok' | 'err') => void;
}

type ModalTab = 'OVERVIEW' | 'PACKING' | 'BILLING_DELIVERY' | 'PAYMENTS' | 'TIMELINE';

function getStageBadgeClass(stage: string): string {
  switch (stage) {
    case 'DELIVERED':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800';
    case 'CANCELLED':
    case 'RETURNED':
    case 'DELIVERY_FAILED_PARTIAL':
    case 'PACKING_OVERDUE':
      return 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800';
    case 'READY_TO_BILL':
    case 'BILLING_IN_PROGRESS':
    case 'DELIVERY_ASSIGNMENT_PENDING':
      return 'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800';
    case 'PACKING_IN_PROGRESS':
    case 'OUT_FOR_DELIVERY':
      return 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800';
    default:
      return 'bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700';
  }
}

export const BillerMonitorOrderDetailModal: React.FC<BillerMonitorOrderDetailModalProps> = ({
  orderId,
  onClose,
  onOpenBillingModal,
  onOpenAssignDeliveryModal,
  onViewInvoice,
  onViewPhoto,
  onViewProof,
  onOrderMutated,
  onNotify,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<MonitorOrderDetailPayload | null>(null);
  const [activeTab, setActiveTab] = useState<ModalTab>('OVERVIEW');

  // Assign Packer inline controls
  const [showAssignPacker, setShowAssignPacker] = useState(false);
  const [selectedPackerId, setSelectedPackerId] = useState('');
  const [assignReason, setAssignReason] = useState('');
  const [assignBusy, setAssignBusy] = useState(false);

  useEffect(() => {
    if (!orderId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setActiveTab('OVERVIEW');
    setShowAssignPacker(false);

    erpApiFetch<MonitorOrderDetailPayload>(`/api/biller/monitoring/orders/${encodeURIComponent(orderId)}/details`)
      .then((res) => {
        if (cancelled) return;
        setDetail(res);
        setSelectedPackerId(res.orderRow.assignedPackerId || res.activePackers[0]?.id || '');
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to load order details.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onEsc);
    };
  }, [orderId, onClose]);

  if (!orderId) return null;

  const handleAssignPacker = async () => {
    if (!detail || !selectedPackerId) return;
    setAssignBusy(true);
    try {
      await erpApiFetch(`/api/biller/monitoring/orders/${encodeURIComponent(detail.orderRow.id)}/assign-packer`, {
        method: 'POST',
        body: JSON.stringify({
          packerId: selectedPackerId,
          reason: assignReason.trim() || 'Assigned from Order Monitoring details',
        }),
      });
      onNotify?.(`Packer assigned to ${detail.orderRow.orderNumber}.`, 'ok');
      setShowAssignPacker(false);
      setAssignReason('');
      // Refresh details
      const refreshed = await erpApiFetch<MonitorOrderDetailPayload>(
        `/api/biller/monitoring/orders/${encodeURIComponent(detail.orderRow.id)}/details`
      );
      setDetail(refreshed);
      onOrderMutated?.();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Failed to assign packer.', 'err');
    } finally {
      setAssignBusy(false);
    }
  };

  const row = detail?.orderRow;
  const rawOrder = row?.rawOrder;
  const canAssignPacker =
    row &&
    ['PENDING_PACKING', 'PACKING_IN_PROGRESS', 'PACKING_OVERDUE'].includes(row.canonicalStage);
  const canOpenBilling =
    row && ['READY_TO_BILL', 'BILLING_IN_PROGRESS'].includes(row.canonicalStage);
  const canAssignDelivery =
    row &&
    ['DELIVERY_ASSIGNMENT_PENDING', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED_PARTIAL'].includes(
      row.canonicalStage
    );

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] rounded-2xl border border-[var(--erp-border)] bg-[var(--erp-surface)] shadow-xl flex flex-col overflow-hidden text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[var(--erp-border)] bg-[var(--erp-surface-2)]/60 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-mono font-bold text-sm text-[var(--erp-text)]">
                {row ? row.orderNumber : 'Order Details & Complete History'}
              </h3>
              {row && (
                <>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold ${getStageBadgeClass(
                      row.canonicalStage
                    )}`}
                  >
                    {row.stageLabel}
                  </span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded bg-[var(--erp-surface)] border border-[var(--erp-border)] text-[11px] font-semibold text-[var(--erp-muted)]">
                    {row.orderSourceLabel}
                  </span>
                </>
              )}
            </div>
            {row && (
              <p className="text-[11px] text-[var(--erp-muted)] mt-0.5 truncate">
                {row.retailerName} · {row.village || '—'}
                {row.beatName ? ` · ${row.beatName}` : ''} · Created {formatDateTime(row.createdAt)}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] hover:bg-[var(--erp-surface-2)] text-[var(--erp-muted)] cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Loading / Error */}
        {loading && (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-[var(--erp-muted)]">
            <Loader2 className="w-5 h-5 animate-spin text-[#315FEA]" />
            <span>Loading complete order lifecycle &amp; payment history...</span>
          </div>
        )}

        {!loading && error && (
          <div className="p-6 text-center space-y-2">
            <XCircle className="w-7 h-7 text-rose-500 mx-auto" />
            <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">{error}</p>
          </div>
        )}

        {!loading && !error && detail && row && rawOrder && (
          <>
            {/* Quick Action Strip */}
            <div className="px-5 py-2.5 border-b border-[var(--erp-border)] bg-[var(--erp-surface)] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'OVERVIEW', label: 'Overview & Items' },
                    { id: 'PACKING', label: `Packing & Corrections (${detail.corrections.length})` },
                    { id: 'BILLING_DELIVERY', label: 'Billing & Delivery' },
                    { id: 'PAYMENTS', label: `Payments (${detail.paymentHistory.length})` },
                    { id: 'TIMELINE', label: `Timeline (${detail.timeline.length})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition ${
                      activeTab === tab.id
                        ? 'bg-[#315FEA] text-white'
                        : 'text-[var(--erp-muted)] hover:text-[var(--erp-text)] hover:bg-[var(--erp-surface-2)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {canAssignPacker && detail.activePackers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAssignPacker((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] hover:bg-[var(--erp-surface-2)] text-xs font-semibold text-[var(--erp-text)] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-[#315FEA]" />
                    Assign Packer
                  </button>
                )}
                {canOpenBilling && onOpenBillingModal && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenBillingModal(rawOrder);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#315FEA] hover:bg-[#244FD4] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Open Billing
                  </button>
                )}
                {canAssignDelivery && onOpenAssignDeliveryModal && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAssignDeliveryModal(rawOrder);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#315FEA] hover:bg-[#244FD4] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    {row.deliveryBoyId ? 'Reassign Delivery' : 'Assign Delivery Boy'}
                  </button>
                )}
                {row.busyInvoiceNumber && onViewInvoice && (
                  <button
                    type="button"
                    onClick={() => onViewInvoice(rawOrder)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] hover:bg-[var(--erp-surface-2)] text-xs font-semibold text-[var(--erp-text)] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Invoice / Slip
                  </button>
                )}
                {row.photoPageCount > 0 && onViewPhoto && (
                  <button
                    type="button"
                    onClick={() => onViewPhoto(rawOrder)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] hover:bg-[var(--erp-surface-2)] text-xs font-semibold text-[var(--erp-text)] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Photo ({row.photoPageCount})
                  </button>
                )}
                {row.canonicalStage === 'DELIVERED' && onViewProof && (
                  <button
                    type="button"
                    onClick={() => onViewProof(rawOrder)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Delivery Proof
                  </button>
                )}
              </div>
            </div>

            {/* Inline Assign Packer Drawer */}
            {showAssignPacker && (
              <div className="px-5 py-3 border-b border-[var(--erp-border)] bg-blue-50/60 dark:bg-blue-950/20 flex flex-wrap items-end gap-2.5">
                <div className="min-w-[180px] flex-1">
                  <label className="block text-[11px] font-semibold text-[var(--erp-muted)] mb-1">
                    Select Active Packer
                  </label>
                  <select
                    value={selectedPackerId}
                    onChange={(e) => setSelectedPackerId(e.target.value)}
                    className="mi-input w-full"
                  >
                    {detail.activePackers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} {p.employeeId ? `(${p.employeeId})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-[200px] flex-1">
                  <label className="block text-[11px] font-semibold text-[var(--erp-muted)] mb-1">
                    Assignment Note (optional)
                  </label>
                  <input
                    type="text"
                    value={assignReason}
                    onChange={(e) => setAssignReason(e.target.value)}
                    placeholder="e.g. Priority dispatch today"
                    className="mi-input w-full"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={assignBusy || !selectedPackerId}
                    onClick={handleAssignPacker}
                    className="px-3 py-1.5 rounded-lg bg-[#315FEA] hover:bg-[#244FD4] text-white font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    {assignBusy ? 'Assigning...' : 'Confirm Assign'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAssignPacker(false)}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] text-[var(--erp-muted)] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Scrollable Body */}
            <div className="p-5 overflow-y-auto flex-1 space-y-4">
              {activeTab === 'OVERVIEW' && (
                <>
                  {/* Exception Banner if any */}
                  {row.exceptionReason && (
                    <div className="p-3 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50/80 dark:bg-rose-950/30 flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold text-rose-900 dark:text-rose-200">Exception / Hold Note</div>
                        <p className="text-rose-800 dark:text-rose-300 mt-0.5">{row.exceptionReason}</p>
                      </div>
                    </div>
                  )}

                  {/* Core Metadata Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    <div className="rounded-xl border border-[var(--erp-border)] p-3.5 space-y-2.5">
                      <div className="font-bold text-xs text-[var(--erp-text)] flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-[#315FEA]" />
                        Order Origin &amp; Ownership
                      </div>
                      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
                        <div>
                          <dt className="text-[var(--erp-muted)]">Created By</dt>
                          <dd className="font-semibold text-[var(--erp-text)] mt-0.5">
                            {row.createdByName} ({row.createdByRole})
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[var(--erp-muted)]">Order Source</dt>
                          <dd className="font-semibold text-[var(--erp-text)] mt-0.5">{row.orderSourceLabel}</dd>
                        </div>
                        <div>
                          <dt className="text-[var(--erp-muted)]">Creation Date &amp; Time</dt>
                          <dd className="font-mono tabular-nums font-semibold text-[var(--erp-text)] mt-0.5">
                            {formatDateTime(row.createdAt)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[var(--erp-muted)]">Salesman</dt>
                          <dd className="font-semibold text-[var(--erp-text)] mt-0.5">{row.salesmanName || '—'}</dd>
                        </div>
                        <div>
                          <dt className="text-[var(--erp-muted)]">Current Lifecycle Status</dt>
                          <dd className="font-semibold text-[var(--erp-text)] mt-0.5">{row.stageLabel}</dd>
                        </div>
                        <div>
                          <dt className="text-[var(--erp-muted)]">Order Value</dt>
                          <dd className="font-mono tabular-nums font-bold text-[var(--erp-text)] mt-0.5">
                            {formatInr(row.orderAmount)}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="rounded-xl border border-[var(--erp-border)] p-3.5 space-y-2.5">
                      <div className="font-bold text-xs text-[var(--erp-text)] flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#315FEA]" />
                        Shopkeeper &amp; Territory
                      </div>
                      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
                        <div className="col-span-2">
                          <dt className="text-[var(--erp-muted)]">Shopkeeper</dt>
                          <dd className="font-semibold text-[var(--erp-text)] mt-0.5">
                            {row.retailerName}
                            {detail.retailer?.ownerName ? ` (${detail.retailer.ownerName})` : ''}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[var(--erp-muted)]">Mobile</dt>
                          <dd className="font-mono tabular-nums font-semibold text-[var(--erp-text)] mt-0.5 inline-flex items-center gap-1">
                            <Phone className="w-3 h-3 text-[var(--erp-muted)]" />
                            {row.retailerPhone || '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[var(--erp-muted)]">Village</dt>
                          <dd className="font-semibold text-[var(--erp-text)] mt-0.5">{row.village || '—'}</dd>
                        </div>
                        <div>
                          <dt className="text-[var(--erp-muted)]">Beat</dt>
                          <dd className="font-semibold text-[var(--erp-text)] mt-0.5">{row.beatName || '—'}</dd>
                        </div>
                        <div>
                          <dt className="text-[var(--erp-muted)]">Shop Current Due</dt>
                          <dd className="font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-300 mt-0.5">
                            {formatInr(detail.retailer?.currentDue || 0)}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </div>

                  {/* Lifecycle Milestone Summary Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]/40 p-3">
                      <div className="text-[10px] font-semibold uppercase text-[var(--erp-muted)]">Packing</div>
                      <div className="font-semibold text-xs text-[var(--erp-text)] mt-1 truncate">
                        {detail.packingInfo.assignedPackerName}
                      </div>
                      <div className="text-[10px] font-mono tabular-nums text-[var(--erp-muted)] mt-0.5">
                        {detail.packingInfo.packingCompletedAt
                          ? `Done ${formatDateTime(detail.packingInfo.packingCompletedAt)}`
                          : detail.packingInfo.packingStartedAt
                          ? `Started ${formatDateTime(detail.packingInfo.packingStartedAt)}`
                          : 'Waiting'}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]/40 p-3">
                      <div className="text-[10px] font-semibold uppercase text-[var(--erp-muted)]">BUSY Billing</div>
                      <div className="font-mono font-bold text-xs text-[var(--erp-text)] mt-1 truncate">
                        {detail.billingInfo.busyInvoiceNumber || 'Not Billed Yet'}
                      </div>
                      <div className="text-[10px] font-mono tabular-nums text-[var(--erp-muted)] mt-0.5">
                        {detail.billingInfo.billingCompletedAt
                          ? formatDateTime(detail.billingInfo.billingCompletedAt)
                          : detail.billingInfo.billerName || 'Pending'}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]/40 p-3">
                      <div className="text-[10px] font-semibold uppercase text-[var(--erp-muted)]">Delivery</div>
                      <div className="font-semibold text-xs text-[var(--erp-text)] mt-1 truncate">
                        {detail.deliveryInfo.deliveryBoyName || 'Not Assigned'}
                      </div>
                      <div className="text-[10px] font-mono tabular-nums text-[var(--erp-muted)] mt-0.5">
                        {detail.deliveryInfo.deliveredAt
                          ? `Delivered ${formatDateTime(detail.deliveryInfo.deliveredAt)}`
                          : detail.deliveryInfo.outForDeliveryAt
                          ? `Out ${formatDateTime(detail.deliveryInfo.outForDeliveryAt)}`
                          : 'Pending'}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]/40 p-3">
                      <div className="text-[10px] font-semibold uppercase text-[var(--erp-muted)]">Payments Logged</div>
                      <div className="font-mono font-bold text-xs text-emerald-700 dark:text-emerald-300 mt-1 tabular-nums">
                        {formatInr(detail.paymentHistory.reduce((s, p) => s + p.amount, 0))}
                      </div>
                      <div className="text-[10px] text-[var(--erp-muted)] mt-0.5">
                        {detail.paymentHistory.length} payment record{detail.paymentHistory.length === 1 ? '' : 's'}
                      </div>
                    </div>
                  </div>

                  {/* Ordered Items Table */}
                  <div className="rounded-xl border border-[var(--erp-border)] overflow-hidden">
                    <div className="px-3.5 py-2.5 border-b border-[var(--erp-border)] bg-[var(--erp-surface-2)]/50 font-bold text-xs text-[var(--erp-text)]">
                      Order Items ({rawOrder.items?.length || 0})
                    </div>
                    {rawOrder.items && rawOrder.items.length > 0 ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-[11px]">
                          <thead className="bg-[var(--erp-surface-2)]/30 border-b border-[var(--erp-border)] text-[var(--erp-muted)]">
                            <tr>
                              <th className="px-3 py-2">Product</th>
                              <th className="px-3 py-2 text-right">Ordered</th>
                              <th className="px-3 py-2 text-right">Packed</th>
                              <th className="px-3 py-2">Unit</th>
                              <th className="px-3 py-2 text-right">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--erp-border)]">
                            {rawOrder.items.map((it, idx) => (
                              <tr key={`${it.productId}-${idx}`}>
                                <td className="px-3 py-2 font-medium text-[var(--erp-text)]">{it.productName}</td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums">{it.quantity}</td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">
                                  {it.packedQuantity !== undefined ? it.packedQuantity : '—'}
                                </td>
                                <td className="px-3 py-2 text-[var(--erp-muted)]">{it.unit || 'PCS'}</td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums">
                                  {formatInr(it.total ?? Number(it.quantity || 0) * Number(it.rate || 0))}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="p-4 text-[var(--erp-muted)]">
                        {row.photoPageCount > 0
                          ? `Handwritten photo order with ${row.photoPageCount} attached page(s).`
                          : 'No SKU line items recorded on this order.'}
                      </div>
                    )}
                  </div>
                </>
              )}

              {activeTab === 'PACKING' && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-[var(--erp-border)] p-4">
                    <div className="font-bold text-xs text-[var(--erp-text)] flex items-center gap-1.5 mb-3">
                      <Package className="w-4 h-4 text-[#315FEA]" />
                      Packing Assignment &amp; Timestamps
                    </div>
                    <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-[11px]">
                      <div>
                        <dt className="text-[var(--erp-muted)]">Assigned Packer</dt>
                        <dd className="font-semibold text-[var(--erp-text)] mt-0.5">
                          {detail.packingInfo.assignedPackerName}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--erp-muted)]">Packing Started</dt>
                        <dd className="font-mono tabular-nums text-[var(--erp-text)] mt-0.5">
                          {formatDateTime(detail.packingInfo.packingStartedAt || undefined)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--erp-muted)]">Packing Completed</dt>
                        <dd className="font-mono tabular-nums text-[var(--erp-text)] mt-0.5">
                          {formatDateTime(detail.packingInfo.packingCompletedAt || undefined)}
                        </dd>
                      </div>
                      <div className="col-span-2 sm:col-span-3">
                        <dt className="text-[var(--erp-muted)]">Nag / Package Breakdown</dt>
                        <dd className="font-mono tabular-nums text-[var(--erp-text)] mt-0.5">
                          Total Nag: <strong>{detail.packingInfo.totalNagCount}</strong> · Cartons: {detail.packingInfo.cartons} · Boxes: {detail.packingInfo.boxes} · Packets: {detail.packingInfo.packets} · Thaila: {detail.packingInfo.thailas} · Katta: {detail.packingInfo.kattas}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  {/* Corrections */}
                  <div className="rounded-xl border border-[var(--erp-border)] p-4">
                    <div className="font-bold text-xs text-[var(--erp-text)] mb-2.5">
                      Corrections &amp; Packed Quantity Edits ({detail.corrections.length})
                    </div>
                    {detail.corrections.length === 0 ? (
                      <p className="text-[var(--erp-muted)]">No packing corrections or returns recorded on this order.</p>
                    ) : (
                      <div className="divide-y divide-[var(--erp-border)]">
                        {detail.corrections.map((c) => (
                          <div key={c.id} className="py-2.5 flex items-start justify-between gap-3">
                            <div>
                              <div className="font-semibold text-[var(--erp-text)]">
                                {c.type.replace(/_/g, ' ')} · {c.actorName}
                              </div>
                              <p className="text-[var(--erp-muted)] mt-0.5">{c.note || '—'}</p>
                            </div>
                            <span className="font-mono text-[10px] text-[var(--erp-muted)] whitespace-nowrap">
                              {formatDateTime(c.timestamp)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Packing Activity Log */}
                  <div className="rounded-xl border border-[var(--erp-border)] p-4">
                    <div className="font-bold text-xs text-[var(--erp-text)] mb-2.5">
                      Packing Activity History ({detail.packingInfo.activities.length})
                    </div>
                    {detail.packingInfo.activities.length === 0 ? (
                      <p className="text-[var(--erp-muted)]">No granular packing activity events recorded yet.</p>
                    ) : (
                      <div className="divide-y divide-[var(--erp-border)]">
                        {detail.packingInfo.activities.map((a) => (
                          <div key={a.id} className="py-2 flex items-start justify-between gap-3">
                            <div>
                              <div className="font-semibold text-[var(--erp-text)]">
                                {(a.actionType || 'PACKING_EVENT').replace(/_/g, ' ')} · {a.actorName || 'Staff'}
                              </div>
                              {a.note && <p className="text-[var(--erp-muted)] mt-0.5">{a.note}</p>}
                            </div>
                            <span className="font-mono text-[10px] text-[var(--erp-muted)] whitespace-nowrap">
                              {formatDateTime(a.timestamp)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'BILLING_DELIVERY' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Billing */}
                  <div className="rounded-xl border border-[var(--erp-border)] p-4 space-y-2.5">
                    <div className="font-bold text-xs text-[var(--erp-text)] flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-[#315FEA]" />
                      Billing &amp; BUSY Reference
                    </div>
                    <dl className="space-y-2 text-[11px]">
                      <div>
                        <dt className="text-[var(--erp-muted)]">BUSY Bill / Reference Number</dt>
                        <dd className="font-mono font-bold text-sm text-[var(--erp-text)] mt-0.5">
                          {detail.billingInfo.busyInvoiceNumber || 'Not Generated'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--erp-muted)]">Biller Name</dt>
                        <dd className="font-semibold text-[var(--erp-text)] mt-0.5">
                          {detail.billingInfo.billerName || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--erp-muted)]">Billing Started</dt>
                        <dd className="font-mono tabular-nums text-[var(--erp-text)] mt-0.5">
                          {formatDateTime(detail.billingInfo.billingInProgressAt || undefined)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--erp-muted)]">Bill Created Date &amp; Time</dt>
                        <dd className="font-mono tabular-nums text-[var(--erp-text)] mt-0.5">
                          {formatDateTime(detail.billingInfo.billingCompletedAt || undefined)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--erp-muted)]">Billed / Order Amount</dt>
                        <dd className="font-mono tabular-nums font-bold text-[var(--erp-text)] mt-0.5">
                          {formatInr(detail.billingInfo.busyInvoiceAmount)}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  {/* Delivery */}
                  <div className="rounded-xl border border-[var(--erp-border)] p-4 space-y-2.5">
                    <div className="font-bold text-xs text-[var(--erp-text)] flex items-center gap-1.5">
                      <Truck className="w-4 h-4 text-[#315FEA]" />
                      Delivery Assignment &amp; POD Proof
                    </div>
                    <dl className="space-y-2 text-[11px]">
                      <div>
                        <dt className="text-[var(--erp-muted)]">Delivery Boy</dt>
                        <dd className="font-semibold text-[var(--erp-text)] mt-0.5">
                          {detail.deliveryInfo.deliveryBoyName || 'Not Assigned'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--erp-muted)]">Assigned At</dt>
                        <dd className="font-mono tabular-nums text-[var(--erp-text)] mt-0.5">
                          {formatDateTime(detail.deliveryInfo.assignedAt || undefined)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--erp-muted)]">Out for Delivery Time</dt>
                        <dd className="font-mono tabular-nums text-[var(--erp-text)] mt-0.5">
                          {formatDateTime(detail.deliveryInfo.outForDeliveryAt || undefined)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--erp-muted)]">Delivered Date &amp; Time</dt>
                        <dd className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-300 mt-0.5">
                          {formatDateTime(detail.deliveryInfo.deliveredAt || undefined)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--erp-muted)]">Receiver &amp; Proof</dt>
                        <dd className="font-semibold text-[var(--erp-text)] mt-0.5">
                          {detail.deliveryInfo.receiverName || '—'}
                          {detail.deliveryInfo.proofs.length > 0
                            ? ` · ${detail.deliveryInfo.proofs.length} POD proof record(s)`
                            : ''}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--erp-muted)]">Delivery Remarks</dt>
                        <dd className="text-[var(--erp-text)] mt-0.5">
                          {detail.deliveryInfo.deliveryRemarks || '—'}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>
              )}

              {activeTab === 'PAYMENTS' && (
                <div className="rounded-xl border border-[var(--erp-border)] overflow-hidden">
                  <div className="px-4 py-3 border-b border-[var(--erp-border)] bg-[var(--erp-surface-2)]/50 flex items-center justify-between">
                    <div className="font-bold text-xs text-[var(--erp-text)] flex items-center gap-1.5">
                      <IndianRupee className="w-4 h-4 text-emerald-600" />
                      Order Payment History ({detail.paymentHistory.length})
                    </div>
                    <div className="font-mono font-bold text-xs text-emerald-700 dark:text-emerald-300 tabular-nums">
                      Total: {formatInr(detail.paymentHistory.reduce((s, p) => s + p.amount, 0))}
                    </div>
                  </div>
                  {detail.paymentHistory.length === 0 ? (
                    <div className="p-6 text-center text-[var(--erp-muted)]">
                      No payments linked directly to this order or invoice yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-[var(--erp-surface-2)]/30 border-b border-[var(--erp-border)] text-[var(--erp-muted)]">
                          <tr>
                            <th className="px-3.5 py-2">Date &amp; Time</th>
                            <th className="px-3.5 py-2">Source &amp; Reference</th>
                            <th className="px-3.5 py-2">Mode</th>
                            <th className="px-3.5 py-2">Collected By</th>
                            <th className="px-3.5 py-2 text-right">Amount</th>
                            <th className="px-3.5 py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--erp-border)]">
                          {detail.paymentHistory.map((p) => (
                            <tr key={p.id}>
                              <td className="px-3.5 py-2 font-mono tabular-nums whitespace-nowrap">
                                {formatDateTime(p.timestamp)}
                              </td>
                              <td className="px-3.5 py-2">
                                <div className="font-semibold text-[var(--erp-text)]">{p.source}</div>
                                <div className="font-mono text-[10px] text-[var(--erp-muted)]">{p.reference}</div>
                              </td>
                              <td className="px-3.5 py-2 font-semibold">{p.mode}</td>
                              <td className="px-3.5 py-2">{p.collectedBy}</td>
                              <td className="px-3.5 py-2 text-right font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                                {formatInr(p.amount)}
                              </td>
                              <td className="px-3.5 py-2">
                                <span className="px-2 py-0.5 rounded bg-[var(--erp-surface-2)] border border-[var(--erp-border)] text-[10px] font-semibold">
                                  {p.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'TIMELINE' && (
                <div className="rounded-xl border border-[var(--erp-border)] p-4">
                  <div className="font-bold text-xs text-[var(--erp-text)] flex items-center gap-1.5 mb-3">
                    <History className="w-4 h-4 text-[#315FEA]" />
                    Complete Order Lifecycle Timeline ({detail.timeline.length})
                  </div>
                  {detail.timeline.length === 0 ? (
                    <p className="text-[var(--erp-muted)]">No timeline entries recorded yet.</p>
                  ) : (
                    <ol className="space-y-3 border-l border-[var(--erp-border)] ml-2 pl-4">
                      {detail.timeline.map((ev) => (
                        <li key={ev.id} className="relative">
                          <span className="w-2 h-2 rounded-full bg-[#315FEA] absolute -left-[21px] top-1.5" />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[var(--erp-text)]">{ev.label}</span>
                            <span className="font-mono text-[10px] text-[var(--erp-muted)] tabular-nums">
                              {formatDateTime(ev.timestamp)}
                            </span>
                          </div>
                          <div className="text-[11px] text-[var(--erp-muted)]">
                            {ev.step}
                            {ev.actorName ? ` · By ${ev.actorName}` : ''}
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

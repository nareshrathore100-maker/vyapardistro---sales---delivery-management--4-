import React, { useEffect, useState } from 'react';
import {
  X,
  Package,
  FileText,
  Truck,
  MessageSquare,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Camera,
  User,
  MapPin,
  Phone,
  Calendar,
  ExternalLink,
  ShieldCheck,
  PauseCircle,
  XCircle,
} from 'lucide-react';
import type { Order } from '../../types';

interface BillerOrderDetailModalProps {
  order: Order | null;
  isOpen: boolean;
  onClose: () => void;
  onViewInvoice?: (order: Order) => void;
  onOpenBillingModal?: (order: Order) => void;
  onOpenAssignDelivery?: (order: Order) => void;
  onViewProof?: (order: Order) => void;
  onViewPhoto?: (order: Order) => void;
  onOpenDiscuss?: (order: Order) => void;
}

type DetailTab = 'ALL' | 'PACKING' | 'BILLING' | 'DELIVERY' | 'DISCUSSION';

function fmtDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function getOrderSemanticStatus(order: Order): {
  label: string;
  className: string;
  icon: React.ComponentType<{ className?: string }>;
} {
  if (order.correctionRequired || order.status === 'PACKING_CORRECTION_PENDING') {
    return { label: 'Correction Required', className: 'mi-status-correction', icon: AlertTriangle };
  }
  if (order.isHoldOrder || order.packingLockStatus === 'ON_HOLD' || order.issueHoldState?.isBlocked) {
    return { label: 'On Hold', className: 'mi-status-hold', icon: PauseCircle };
  }
  if (order.status === 'CANCELLED' || order.status === 'FAILED_DELIVERY') {
    return {
      label: order.status === 'FAILED_DELIVERY' ? 'Delivery Failed' : 'Cancelled',
      className: 'mi-status-failed',
      icon: XCircle,
    };
  }
  if (order.status === 'DELIVERED' || order.status === 'PARTIALLY_DELIVERED') {
    return {
      label: order.status === 'PARTIALLY_DELIVERED' ? 'Partially Delivered' : 'Delivered',
      className: 'mi-status-completed',
      icon: CheckCircle2,
    };
  }
  if (
    order.status === 'PACKING_IN_PROGRESS' ||
    order.status === 'OUT_FOR_DELIVERY' ||
    order.status === 'DELIVERY_SCHEDULED' ||
    order.status === 'BILLED_DISPATCHED'
  ) {
    const labelMap: Record<string, string> = {
      PACKING_IN_PROGRESS: 'Packing In Progress',
      BILLED_DISPATCHED: 'Billed · Ready for Delivery',
      DELIVERY_SCHEDULED: 'Delivery Assigned',
      OUT_FOR_DELIVERY: 'Out for Delivery',
    };
    return {
      label: labelMap[order.status] || 'In Progress',
      className: 'mi-status-progress',
      icon: Clock,
    };
  }
  if (order.status === 'PACKED' || order.status === 'PENDING_BILLING') {
    return { label: 'Packed · Bill Pending', className: 'mi-status-pending', icon: Clock };
  }
  return { label: 'Pending Packing', className: 'mi-status-pending', icon: Clock };
}

export const BillerOrderDetailModal: React.FC<BillerOrderDetailModalProps> = ({
  order,
  isOpen,
  onClose,
  onViewInvoice,
  onOpenBillingModal,
  onOpenAssignDelivery,
  onViewProof,
  onViewPhoto,
  onOpenDiscuss,
}) => {
  const [sectionTab, setSectionTab] = useState<DetailTab>('ALL');

  useEffect(() => {
    if (!isOpen) return;
    setSectionTab('ALL');
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isOpen, order?.id, onClose]);

  if (!isOpen || !order) return null;

  const statusMeta = getOrderSemanticStatus(order);
  const StatusIcon = statusMeta.icon;

  const cartons = order.cartonPackageCount ?? order.packedBoxesCount ?? 0;
  const boxes = order.packedBoxesPackageCount ?? 0;
  const packets = order.packedPacketsPackageCount ?? 0;
  const thailas = order.thailaPackageCount ?? order.packedTheliCount ?? 0;
  const kattas = order.kattaPackageCount ?? order.packedKattaCount ?? 0;
  const loose = order.loosePackageCount ?? order.otherPackageCount ?? 0;
  const totalNag = order.totalNagCount || cartons + boxes + packets + thailas + kattas + loose;

  const isPacked = Boolean(order.packingCompletedAt || order.packedAt || order.status === 'PACKED' || order.busyInvoiceNumber);
  const isPackingActive = order.status === 'PACKING_IN_PROGRESS' || Boolean(order.packingStartedAt);
  const isBilled = Boolean(order.busyInvoiceNumber);
  const isDeliveryAssigned = Boolean(order.deliveryBoyId || order.assignedAt || order.status === 'OUT_FOR_DELIVERY' || order.status === 'DELIVERED');
  const isDelivered = order.status === 'DELIVERED' || order.status === 'PARTIALLY_DELIVERED';
  const isFailed = order.status === 'FAILED_DELIVERY' || order.status === 'CANCELLED';

  const creatorLabel =
    order.placedByRole === 'RETAILER'
      ? `${order.retailerName} (Shopkeeper)`
      : order.placedByRole === 'BILLER'
      ? order.salesmanName || 'Biller Desk'
      : order.salesmanName || 'Salesman';

  const timelineSteps: Array<{
    key: string;
    title: string;
    employee: string;
    time: string;
    state: 'done' | 'active' | 'pending' | 'failed';
  }> = [
    {
      key: 'CREATED',
      title: 'Order Created',
      employee: creatorLabel,
      time: fmtDateTime(order.createdAt),
      state: 'done',
    },
    {
      key: 'PACKING',
      title: 'Packing',
      employee: order.selfPackingByName
        ? `${order.selfPackingByName} (Self)`
        : order.packerName || 'Unassigned',
      time: fmtDateTime(order.packingCompletedAt || order.packedAt || order.packingStartedAt || order.packingClaimedAt),
      state: isPacked ? 'done' : isPackingActive ? 'active' : 'pending',
    },
    {
      key: 'BILLING',
      title: 'Billing',
      employee: order.billerName || (isBilled ? 'Biller Desk' : 'Pending Biller'),
      time: isBilled
        ? order.busyInvoiceDate || fmtDateTime(order.busyBilledDate)
        : 'Awaiting BUSY Bill',
      state: isBilled ? 'done' : isPacked ? 'active' : 'pending',
    },
    {
      key: 'DELIVERY',
      title: 'Delivery',
      employee: order.deliveryBoyName || 'Not Assigned',
      time: order.assignedAt
        ? fmtDateTime(order.assignedAt)
        : order.expectedDeliveryDate || 'Scheduled',
      state: isDelivered
        ? 'done'
        : isFailed
        ? 'failed'
        : isDeliveryAssigned
        ? 'active'
        : 'pending',
    },
    {
      key: 'DELIVERED',
      title: 'Delivered',
      employee: isDelivered ? order.deliveryBoyName || 'Completed' : isFailed ? statusMeta.label : 'Pending POD',
      time: isDelivered ? fmtDateTime(order.deliveredAt) : '—',
      state: isDelivered ? 'done' : isFailed ? 'failed' : 'pending',
    },
  ];

  const showPacking = sectionTab === 'ALL' || sectionTab === 'PACKING';
  const showBilling = sectionTab === 'ALL' || sectionTab === 'BILLING';
  const showDelivery = sectionTab === 'ALL' || sectionTab === 'DELIVERY';
  const showDiscussion = sectionTab === 'ALL' || sectionTab === 'DISCUSSION';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1326]/70 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Order Details ${order.orderNumber}`}
    >
      <div className="w-full max-w-5xl max-h-[92vh] rounded-2xl bg-[var(--erp-surface)] border border-[var(--erp-border)] shadow-2xl flex flex-col overflow-hidden mi-animate-in">
        {/* Top Enterprise Header */}
        <div className="px-5 py-4 bg-[#111C35] text-white flex flex-wrap items-start justify-between gap-3 shrink-0">
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-bold text-base tracking-tight tabular-nums text-white">
                {order.orderNumber}
              </span>
              {order.busyInvoiceNumber && (
                <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-[#0F9D91]/25 text-[#5EEAD4] border border-[#0F9D91]/40 font-semibold">
                  BUSY: {order.busyInvoiceNumber}
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-semibold ${statusMeta.className}`}
              >
                <StatusIcon className="w-3 h-3 shrink-0" />
                <span>{statusMeta.label}</span>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
              <span className="font-semibold text-white">{order.retailerName}</span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3 h-3 text-slate-400" />
                {order.village}
              </span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <Phone className="w-3 h-3 text-slate-400" />
                {order.retailerPhone}
              </span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <Calendar className="w-3 h-3 text-slate-400" />
                Created: {fmtDateTime(order.createdAt)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onViewInvoice && (
              <button
                type="button"
                onClick={() => onViewInvoice(order)}
                className="px-3 py-1.5 rounded-lg bg-[#315FEA] hover:bg-[#244FD4] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>BUSY Invoice / PDF</span>
              </button>
            )}
            {onOpenDiscuss && (
              <button
                type="button"
                onClick={() => onOpenDiscuss(order)}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/16 text-white border border-white/15 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Discuss</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer transition"
              aria-label="Close order details"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Workspace Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5 bg-[var(--erp-bg)] text-xs">
          {/* 5-Stage Lifecycle Timeline */}
          <section className="rounded-xl bg-[var(--erp-surface)] border border-[var(--erp-border)] p-4">
            <div className="flex items-center justify-between gap-2 mb-3.5">
              <h2 className="text-xs font-bold text-[var(--erp-text)] tracking-tight">
                Order Lifecycle Timeline
              </h2>
              <span className="text-[11px] text-[var(--erp-muted)] font-mono tabular-nums">
                Last updated: {fmtDateTime(order.updatedAt || order.createdAt)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
              {timelineSteps.map((step, index) => {
                const isDone = step.state === 'done';
                const isActive = step.state === 'active';
                const isStepFailed = step.state === 'failed';
                return (
                  <div
                    key={step.key}
                    className={`relative rounded-xl border p-3 transition ${
                      isDone
                        ? 'border-emerald-500/30 bg-emerald-500/[0.04]'
                        : isActive
                        ? 'border-[#315FEA]/40 bg-[#315FEA]/[0.05]'
                        : isStepFailed
                        ? 'border-rose-500/35 bg-rose-500/[0.05]'
                        : 'border-[var(--erp-border)] bg-[var(--erp-surface-2)]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5 mb-1.5">
                      <span className="text-[11px] font-bold text-[var(--erp-text)] truncate">
                        {index + 1}. {step.title}
                      </span>
                      {isDone ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : isActive ? (
                        <Clock className="w-4 h-4 text-[#315FEA] dark:text-[#60A5FA] shrink-0" />
                      ) : isStepFailed ? (
                        <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                      ) : (
                        <span className="w-3.5 h-3.5 rounded-full border-2 border-[var(--erp-border)] shrink-0" />
                      )}
                    </div>
                    <div className="flex items-center gap-1 text-[11px] font-semibold text-[var(--erp-text)] truncate">
                      <User className="w-3 h-3 text-[var(--erp-muted)] shrink-0" />
                      <span className="truncate" title={step.employee}>
                        {step.employee}
                      </span>
                    </div>
                    <div className="mt-1 text-[10px] font-mono tabular-nums text-[var(--erp-muted)] truncate">
                      {step.time}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Clean Section Switcher */}
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--erp-surface)] border border-[var(--erp-border)] w-fit">
            {(
              [
                { id: 'ALL', label: 'All Sections' },
                { id: 'PACKING', label: 'Packing Details' },
                { id: 'BILLING', label: 'Billing Details' },
                { id: 'DELIVERY', label: 'Delivery Details' },
                { id: 'DISCUSSION', label: 'Discussion & Notes' },
              ] as Array<{ id: DetailTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSectionTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  sectionTab === tab.id
                    ? 'bg-[#315FEA] text-white shadow-xs'
                    : 'text-[var(--erp-muted)] hover:text-[var(--erp-text)] hover:bg-[var(--erp-surface-2)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* 1. PACKING DETAILS */}
          {showPacking && (
            <section className="rounded-xl bg-[var(--erp-surface)] border border-[var(--erp-border)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--erp-border)] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Package className="w-4 h-4 text-[#315FEA]" />
                  <h3 className="text-sm font-bold text-[var(--erp-text)]">Packing Details</h3>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums text-[var(--erp-muted)]">
                  <span>
                    Packer: <strong className="text-[var(--erp-text)] font-sans">{order.selfPackingByName ? `${order.selfPackingByName} (Self)` : order.packerName || 'Unassigned'}</strong>
                  </span>
                  <span>·</span>
                  <span>
                    Total Nag: <strong className="text-[#0F9D91]">{totalNag}</strong>
                  </span>
                  {order.orderMode === 'PHOTO' && onViewPhoto && (
                    <button
                      type="button"
                      onClick={() => onViewPhoto(order)}
                      className="px-2.5 py-1 rounded-lg bg-[#315FEA] text-white font-sans font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Camera className="w-3 h-3" /> View Photo ({order.photoPages?.length || 0})
                    </button>
                  )}
                </div>
              </div>

              <div className="p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-mono tabular-nums text-[var(--erp-muted)] pb-2.5 border-b border-[var(--erp-border)]">
                  <span>Cartons: <strong className="text-[var(--erp-text)]">{cartons}</strong></span>
                  <span>Boxes: <strong className="text-[var(--erp-text)]">{boxes}</strong></span>
                  <span>Packets: <strong className="text-[var(--erp-text)]">{packets}</strong></span>
                  <span>Thaila: <strong className="text-[var(--erp-text)]">{thailas}</strong></span>
                  <span>Katta: <strong className="text-[var(--erp-text)]">{kattas}</strong></span>
                  <span>Loose: <strong className="text-[var(--erp-text)]">{loose}</strong></span>
                  {order.packingStartedAt && <span>Started: <strong className="text-[var(--erp-text)]">{fmtDateTime(order.packingStartedAt)}</strong></span>}
                  {(order.packingCompletedAt || order.packedAt) && (
                    <span>Completed: <strong className="text-emerald-700 dark:text-emerald-300">{fmtDateTime(order.packingCompletedAt || order.packedAt)}</strong></span>
                  )}
                </div>

                {order.items.length > 0 ? (
                  <div className="erp-table-wrap rounded-lg border border-[var(--erp-border)]">
                    <table className="mi-table text-xs">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Product</th>
                          <th className="text-right">Ordered Qty</th>
                          <th className="text-right">Packed Qty</th>
                          <th>Status</th>
                          <th>Remarks / Reason</th>
                        </tr>
                      </thead>
                      <tbody>
                        {order.items.map((it, idx) => {
                          const orig = it.addedDuringPacking ? 0 : it.originalQuantity ?? it.quantity;
                          const packed = it.removedDuringPacking ? 0 : it.packedQuantity ?? it.quantity;
                          const delta = packed - orig;
                          const isRemoved = Boolean(it.removedDuringPacking) || (packed === 0 && orig > 0);
                          const isAdded = Boolean(it.addedDuringPacking);
                          const reason =
                            it.removedReason ||
                            it.addedReason ||
                            it.quantityChangeReason ||
                            it.cannotPackReason ||
                            it.packerNotes ||
                            it.packingNote ||
                            '—';
                          return (
                            <tr key={`${it.productId}-${idx}`}>
                              <td className="font-mono text-[var(--erp-muted)] tabular-nums">{idx + 1}</td>
                              <td className="font-semibold text-[var(--erp-text)]">{it.productName}</td>
                              <td className="text-right font-mono tabular-nums">
                                {orig} {it.unit}
                              </td>
                              <td className="text-right font-mono font-bold tabular-nums">
                                {packed} {it.packingUnit || it.unit}
                              </td>
                              <td className="whitespace-nowrap">
                                {isRemoved ? (
                                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold mi-status-failed">
                                    Removed
                                  </span>
                                ) : isAdded ? (
                                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold mi-status-correction">
                                    Added (+{packed})
                                  </span>
                                ) : delta !== 0 ? (
                                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold mi-status-pending">
                                    {delta > 0 ? `+${delta} Increased` : `${delta} Decreased`}
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold mi-status-completed">
                                    Exact Match
                                  </span>
                                )}
                              </td>
                              <td className="text-[var(--erp-muted)]">{reason}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-[var(--erp-muted)] py-2">Handwritten photo order — view attached pages for item list.</p>
                )}

                {order.packingNotes && (
                  <div className="pt-1 text-[11px] text-[var(--erp-muted)]">
                    <strong className="text-[var(--erp-text)]">Packing Notes:</strong> {order.packingNotes}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* 2. BILLING DETAILS + 3. DELIVERY DETAILS */}
          <div className={`grid grid-cols-1 ${showBilling && showDelivery ? 'lg:grid-cols-2' : ''} gap-4`}>
            {showBilling && (
              <section className="rounded-xl bg-[var(--erp-surface)] border border-[var(--erp-border)] overflow-hidden flex flex-col">
                <div className="px-4 py-3 border-b border-[var(--erp-border)] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#0F9D91]" />
                    <h3 className="text-sm font-bold text-[var(--erp-text)]">Billing Details (BUSY 21)</h3>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                      isBilled ? 'mi-status-completed' : 'mi-status-pending'
                    }`}
                  >
                    {isBilled ? 'Billed' : 'Bill Pending'}
                  </span>
                </div>
                <div className="p-4 space-y-2.5 flex-1">
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                    <div>
                      <dt className="text-[11px] text-[var(--erp-muted)]">BUSY Invoice No.</dt>
                      <dd className="font-mono font-bold text-[var(--erp-text)] mt-0.5">
                        {order.busyInvoiceNumber || 'Not Generated Yet'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[var(--erp-muted)]">Invoice Date</dt>
                      <dd className="font-mono tabular-nums font-semibold text-[var(--erp-text)] mt-0.5">
                        {order.busyInvoiceDate || order.busyBilledDate || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[var(--erp-muted)]">BUSY Ref Amount</dt>
                      <dd className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
                        {order.busyInvoiceAmount && order.busyInvoiceAmount > 0
                          ? `₹${order.busyInvoiceAmount.toLocaleString('en-IN')}`
                          : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[var(--erp-muted)]">Payment Terms</dt>
                      <dd className="font-semibold text-[var(--erp-text)] mt-0.5">
                        {order.paymentTerms || 'Standard'}
                      </dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-[11px] text-[var(--erp-muted)]">Billing Remarks</dt>
                      <dd className="text-[var(--erp-text)] mt-0.5">
                        {order.busyBillingRemarks || order.billRemarks || '—'}
                      </dd>
                    </div>
                  </dl>
                  <div className="pt-2.5 border-t border-[var(--erp-border)] flex flex-wrap items-center gap-2">
                    {onViewInvoice && (
                      <button
                        type="button"
                        onClick={() => onViewInvoice(order)}
                        className="mi-btn-outline px-3 py-1.5 text-xs"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>View / Download BUSY PDF</span>
                      </button>
                    )}
                    {!isBilled && isPacked && onOpenBillingModal && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenBillingModal(order);
                        }}
                        className="mi-btn-primary px-3 py-1.5 text-xs"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Generate / Link BUSY Bill</span>
                      </button>
                    )}
                  </div>
                </div>
              </section>
            )}

            {showDelivery && (
              <section className="rounded-xl bg-[var(--erp-surface)] border border-[var(--erp-border)] overflow-hidden flex flex-col">
                <div className="px-4 py-3 border-b border-[var(--erp-border)] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Truck className="w-4 h-4 text-[#315FEA]" />
                    <h3 className="text-sm font-bold text-[var(--erp-text)]">Delivery Details</h3>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                      isDelivered
                        ? 'mi-status-completed'
                        : isFailed
                        ? 'mi-status-failed'
                        : isDeliveryAssigned
                        ? 'mi-status-progress'
                        : 'mi-status-pending'
                    }`}
                  >
                    {isDelivered
                      ? 'Delivered'
                      : isFailed
                      ? 'Exception'
                      : order.status === 'OUT_FOR_DELIVERY'
                      ? 'Out for Delivery'
                      : isDeliveryAssigned
                      ? 'Assigned'
                      : 'Unassigned'}
                  </span>
                </div>
                <div className="p-4 space-y-2.5 flex-1">
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                    <div>
                      <dt className="text-[11px] text-[var(--erp-muted)]">Delivery Boy</dt>
                      <dd className="font-semibold text-[var(--erp-text)] mt-0.5">
                        {order.deliveryBoyName || 'Pending Assignment'}
                        {order.deliverySequence ? ` (Stop #${order.deliverySequence})` : ''}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[var(--erp-muted)]">Expected Delivery</dt>
                      <dd className="font-mono tabular-nums font-semibold text-[var(--erp-text)] mt-0.5">
                        {order.expectedDeliveryDate || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[var(--erp-muted)]">Collection Instruction</dt>
                      <dd className="font-semibold text-[var(--erp-text)] mt-0.5">
                        {order.collectionInstruction ? order.collectionInstruction.replace(/_/g, ' ') : 'Standard'}
                        {order.collectionTargetAmount ? ` (₹${order.collectionTargetAmount.toLocaleString('en-IN')})` : ''}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[var(--erp-muted)]">Delivered At</dt>
                      <dd className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-300 mt-0.5">
                        {fmtDateTime(order.deliveredAt)}
                      </dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-[11px] text-[var(--erp-muted)]">Delivery Remarks</dt>
                      <dd className="text-[var(--erp-text)] mt-0.5">
                        {order.deliveryRemarks || order.deliveryNotes || '—'}
                      </dd>
                    </div>
                  </dl>
                  <div className="pt-2.5 border-t border-[var(--erp-border)] flex flex-wrap items-center gap-2">
                    {isDelivered && onViewProof && (
                      <button
                        type="button"
                        onClick={() => onViewProof(order)}
                        className="mi-btn-success px-3 py-1.5 text-xs"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>View POD Proof</span>
                      </button>
                    )}
                    {isBilled && !isDelivered && !isFailed && onOpenAssignDelivery && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenAssignDelivery(order);
                        }}
                        className="mi-btn-primary px-3 py-1.5 text-xs"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>{order.deliveryBoyId ? 'Reassign Delivery Boy' : 'Assign Delivery Boy'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </section>
            )}
          </div>

          {/* 4. DISCUSSION & CORRECTION HISTORY */}
          {showDiscussion && (
            <section className="rounded-xl bg-[var(--erp-surface)] border border-[var(--erp-border)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--erp-border)] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-[#315FEA]" />
                  <h3 className="text-sm font-bold text-[var(--erp-text)]">Discussion &amp; Audit Notes</h3>
                </div>
                {onOpenDiscuss && (
                  <button
                    type="button"
                    onClick={() => onOpenDiscuss(order)}
                    className="mi-btn-primary px-3 py-1.5 text-xs"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Open Order Discussion Thread</span>
                  </button>
                )}
              </div>
              <div className="p-4 space-y-3">
                {order.correctionQueryHistory && order.correctionQueryHistory.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold text-[var(--erp-muted)]">
                      Correction Query History ({order.correctionQueryHistory.length})
                    </p>
                    <div className="divide-y divide-[var(--erp-border)] rounded-lg border border-[var(--erp-border)]">
                      {order.correctionQueryHistory.map((q, idx) => (
                        <div key={q.id || idx} className="p-3 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[var(--erp-text)]">
                              {q.raisedByName || 'Biller'} · {q.queryType ? q.queryType.replace(/_/g, ' ') : 'Correction Query'}
                            </span>
                            <span className="font-mono text-[10px] text-[var(--erp-muted)] tabular-nums">
                              {fmtDateTime(q.raisedAt)}
                            </span>
                          </div>
                          <p className="text-[var(--erp-muted)]">{q.message || q.reason || '—'}</p>
                          {q.packerResponseNote && (
                            <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                              Packer Response: {q.packerResponseNote}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-[var(--erp-muted)]">
                    No correction queries raised on this order. Use <strong>Open Order Discussion Thread</strong> to coordinate directly with the Packer, Salesman, or Admin.
                  </p>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  GitMerge,
  Layers,
  Minus,
  Plus,
  Search,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Order } from '../../types';

interface BillerMergeOrdersModalProps {
  onClose: () => void;
  onMerged: (masterOrder: Order) => void;
}

interface PreviewResponse {
  retailerId: string;
  retailerName: string;
  village: string;
  comparisonOrders: Array<{
    id: string;
    orderNumber: string;
    createdAt: string;
    orderSource: string;
    orderSourceLabel: string;
    createdByName: string;
    status: string;
    packingStatus: string;
    totalAmount: number;
    photoPagesCount: number;
    items: Array<{
      productId: string;
      productName: string;
      orderedQty: number;
      modifiedQty: number;
      rate: number;
      total: number;
    }>;
  }>;
  consolidatedItems: Array<{
    productId: string;
    productName: string;
    company?: string;
    unit: string;
    rate: number;
    totalOrderedQty: number;
    consolidatedQty: number;
    duplicateAcrossOrders: boolean;
    sourceBreakdown: Array<{ orderId: string; orderNumber: string; qty: number; originalQty: number }>;
  }>;
  duplicateProductCount: number;
  linkedPayments: Array<{
    id: string;
    receiptNumber?: string;
    orderId?: string;
    amount: number;
    mode: string;
    status: string;
  }>;
}

interface EditableConsolidatedRow {
  productId: string;
  productName: string;
  company?: string;
  unit: string;
  quantity: number;
  duplicateAcrossOrders: boolean;
  sourceBreakdown: Array<{ orderNumber: string; qty: number }>;
}

function getAuthHeaders(): Record<string, string> {
  const token = localStorage.getItem('vyapar_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function getMergeIneligibilityReason(order: Order): string | null {
  if (order.isMergedChild) return `Already merged into ${order.mergedIntoOrderNumber || 'another order'}`;
  if (order.busyInvoiceNumber || order.status === 'BILLED_DISPATCHED') return 'Bill already generated';
  if (['DELIVERED', 'PARTIALLY_DELIVERED', 'OUT_FOR_DELIVERY'].includes(order.status)) {
    return `Already ${order.status.replace(/_/g, ' ')}`;
  }
  if (order.status === 'CANCELLED') return 'Order is cancelled';
  if (
    order.status === 'PACKING_IN_PROGRESS' ||
    order.packingLockStatus === 'LOCKED' ||
    order.packingLockStatus === 'ON_HOLD' ||
    Boolean(order.packingStartedAt && !order.packingCompletedAt)
  ) {
    return `Locked by Packer (${order.packerName || 'Active'})`;
  }
  if (order.orderMode === 'PHOTO' && (!order.items || order.items.length === 0)) {
    return 'Photo order not yet converted to items';
  }
  return null;
}

export const BillerMergeOrdersModal: React.FC<BillerMergeOrdersModalProps> = ({
  onClose,
  onMerged,
}) => {
  const { orders, retailers, refreshBootstrap } = useApp();
  const [step, setStep] = useState<'SELECT' | 'PREVIEW'>('SELECT');
  const [selectedRetailerId, setSelectedRetailerId] = useState('');
  const [shopSearch, setShopSearch] = useState('');
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [previewData, setPreviewData] = useState<PreviewResponse | null>(null);
  const [editableItems, setEditableItems] = useState<EditableConsolidatedRow[]>([]);
  const [mergeNotes, setMergeNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [idempotencyKey] = useState(
    () => `merge_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  );

  const retailerSummaries = useMemo(() => {
    const map = new globalThis.Map<
      string,
      { id: string; name: string; village: string; eligibleCount: number; totalCount: number }
    >();
    for (const o of orders) {
      const r = retailers.find((ret) => ret.id === o.retailerId);
      const entry = map.get(o.retailerId) || {
        id: o.retailerId,
        name: r?.shopName || o.retailerName,
        village: r?.village || o.village,
        eligibleCount: 0,
        totalCount: 0,
      };
      entry.totalCount += 1;
      if (!getMergeIneligibilityReason(o)) entry.eligibleCount += 1;
      map.set(o.retailerId, entry);
    }
    const q = shopSearch.trim().toLowerCase();
    return Array.from(map.values())
      .filter((s) => !q || s.name.toLowerCase().includes(q) || s.village.toLowerCase().includes(q))
      .sort((a, b) => b.eligibleCount - a.eligibleCount || a.name.localeCompare(b.name));
  }, [orders, retailers, shopSearch]);

  const shopOrders = useMemo(() => {
    if (!selectedRetailerId) return [];
    return orders
      .filter((o) => o.retailerId === selectedRetailerId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [orders, selectedRetailerId]);

  const toggleOrder = (orderId: string) => {
    setSelectedOrderIds((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId]
    );
  };

  const handleFetchPreview = async () => {
    if (selectedOrderIds.length < 2) {
      setError('Please select at least 2 eligible orders for the same Shopkeeper.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/orders/merge-preview', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ orderIds: selectedOrderIds }),
      });
      const data = (await resp.json().catch(() => ({}))) as PreviewResponse & { error?: string };
      if (!resp.ok) {
        throw new Error(data.error || 'Could not generate merge preview');
      }
      setPreviewData(data);
      setEditableItems(
        (data.consolidatedItems || []).map((ci) => ({
          productId: ci.productId,
          productName: ci.productName,
          company: ci.company,
          unit: ci.unit || 'Box',
          quantity: ci.consolidatedQty,
          duplicateAcrossOrders: Boolean(ci.duplicateAcrossOrders),
          sourceBreakdown: (ci.sourceBreakdown || []).map((sb) => ({
            orderNumber: sb.orderNumber,
            qty: sb.qty,
          })),
        }))
      );
      setStep('PREVIEW');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Preview failed');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmMerge = async () => {
    if (!previewData || editableItems.length === 0) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/orders/merge', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          orderIds: selectedOrderIds,
          consolidatedItems: editableItems.map((it) => ({
            productId: it.productId,
            quantity: it.quantity,
          })),
          notes: mergeNotes.trim() || undefined,
          idempotencyKey,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data.error || 'Order merge failed');
      }
      await refreshBootstrap();
      onMerged(data.mergedOrder);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order merge failed');
    } finally {
      setLoading(false);
    }
  };

  const updateConsolidatedQty = (productId: string, nextQty: number) => {
    if (nextQty <= 0) {
      setEditableItems((prev) => prev.filter((it) => it.productId !== productId));
      return;
    }
    setEditableItems((prev) =>
      prev.map((it) => (it.productId === productId ? { ...it, quantity: Math.floor(nextQty) } : it))
    );
  };

  const linkedPayTotal = (previewData?.linkedPayments || []).reduce((s, p) => s + Number(p.amount || 0), 0);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-[var(--erp-surface)] border border-[var(--erp-border)] rounded-2xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-[var(--erp-border)] bg-[var(--erp-surface-2)] flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[var(--erp-text)] flex items-center gap-2">
              <GitMerge className="w-4 h-4 text-[#0F9D91]" />
              <span>Merge Multiple Sales Orders (Same Shopkeeper)</span>
            </h3>
            <p className="text-[11px] text-[var(--erp-muted)] mt-0.5">
              Non-destructive merge: original orders remain permanently linked as "Merged into Order No. ..." with zero duplicate billing or stock deduction.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg border border-[var(--erp-border)] text-[var(--erp-muted)] hover:text-[var(--erp-text)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 text-xs space-y-4">
          {error && (
            <div className="px-3 py-2 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {step === 'SELECT' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Left: Choose Shopkeeper */}
              <div className="lg:col-span-4 border border-[var(--erp-border)] rounded-xl overflow-hidden flex flex-col">
                <div className="p-2.5 bg-[var(--erp-surface-2)] border-b border-[var(--erp-border)] space-y-2">
                  <div className="font-bold text-[var(--erp-text)] flex items-center gap-1.5">
                    <Store className="w-3.5 h-3.5 text-[#0F9D91]" />
                    <span>1. Select Shopkeeper</span>
                  </div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[var(--erp-muted)] absolute left-2.5 top-2.5" />
                    <input
                      type="text"
                      value={shopSearch}
                      onChange={(e) => setShopSearch(e.target.value)}
                      placeholder="Search shop or village..."
                      className="mi-input w-full pl-8 !py-1.5 text-xs"
                    />
                  </div>
                </div>
                <div className="max-h-[420px] overflow-y-auto divide-y divide-[var(--erp-border)]">
                  {retailerSummaries.map((shop) => (
                    <button
                      key={shop.id}
                      type="button"
                      onClick={() => {
                        setSelectedRetailerId(shop.id);
                        setSelectedOrderIds([]);
                        setError(null);
                      }}
                      className={`w-full text-left px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition ${
                        selectedRetailerId === shop.id
                          ? 'bg-[#0F9D91]/15 border-l-3 border-l-[#0F9D91]'
                          : 'hover:bg-[var(--erp-surface-2)]/70'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[var(--erp-text)] truncate">{shop.name}</div>
                        <div className="text-[11px] text-[var(--erp-muted)] truncate">{shop.village}</div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold shrink-0 ${
                          shop.eligibleCount >= 2
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-[var(--erp-surface-2)] text-[var(--erp-muted)]'
                        }`}
                      >
                        {shop.eligibleCount} eligible
                      </span>
                    </button>
                  ))}
                  {retailerSummaries.length === 0 && (
                    <div className="p-6 text-center text-[var(--erp-muted)]">No shops with orders found.</div>
                  )}
                </div>
              </div>

              {/* Right: Select >= 2 eligible orders */}
              <div className="lg:col-span-8 border border-[var(--erp-border)] rounded-xl overflow-hidden flex flex-col">
                <div className="px-3 py-2.5 bg-[var(--erp-surface-2)] border-b border-[var(--erp-border)] flex items-center justify-between">
                  <span className="font-bold text-[var(--erp-text)]">
                    2. Select 2 or more Eligible Orders ({selectedOrderIds.length} selected)
                  </span>
                  <span className="text-[11px] text-[var(--erp-muted)]">
                    Billed, delivered, cancelled, merged &amp; active packing orders are blocked
                  </span>
                </div>
                {!selectedRetailerId ? (
                  <div className="p-10 text-center text-[var(--erp-muted)]">
                    Select a Shopkeeper on the left to view their eligible orders.
                  </div>
                ) : (
                  <div className="max-h-[450px] overflow-y-auto divide-y divide-[var(--erp-border)]">
                    {shopOrders.map((o) => {
                      const blockReason = getMergeIneligibilityReason(o);
                      const checked = selectedOrderIds.includes(o.id);
                      const srcLabel =
                        o.placedByRole === 'RETAILER'
                          ? 'Shopkeeper'
                          : o.placedByRole === 'BILLER'
                          ? 'Biller'
                          : `Salesman (${o.salesmanName})`;
                      return (
                        <label
                          key={o.id}
                          className={`px-3 py-2.5 flex items-start gap-3 transition ${
                            blockReason
                              ? 'opacity-55 bg-[var(--erp-surface-2)]/40 cursor-not-allowed'
                              : checked
                              ? 'bg-[#0F9D91]/10 cursor-pointer'
                              : 'hover:bg-[var(--erp-surface-2)]/60 cursor-pointer'
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={Boolean(blockReason)}
                            checked={checked}
                            onChange={() => !blockReason && toggleOrder(o.id)}
                            className="mt-1 accent-[#0F9D91]"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono font-bold text-[var(--erp-text)]">{o.orderNumber}</span>
                                <span className="px-1.5 py-0.5 rounded bg-[var(--erp-surface-2)] border border-[var(--erp-border)] text-[10px] font-semibold">
                                  {srcLabel}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-700 dark:text-blue-300 text-[10px] font-bold">
                                  {o.status.replace(/_/g, ' ')}
                                </span>
                              </div>
                              <span className="font-mono text-[11px] font-bold text-[var(--erp-text)]">
                                {o.items.length} SKUs · {o.items.reduce((s, i) => s + i.quantity, 0)} qty
                              </span>
                            </div>
                            <div className="text-[11px] text-[var(--erp-muted)] mt-0.5">
                              {new Date(o.createdAt).toLocaleString('en-IN')} ·{' '}
                              {o.items
                                .slice(0, 4)
                                .map((i) => `${i.productName} (${i.quantity})`)
                                .join(', ')}
                              {o.items.length > 4 ? ` +${o.items.length - 4} more` : ''}
                            </div>
                            {blockReason && (
                              <div className="mt-1 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                                Blocked: {blockReason}
                              </div>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            previewData && (
              <div className="space-y-4">
                {/* Side-by-side comparison */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-bold text-[var(--erp-text)] flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-[#0F9D91]" />
                      <span>
                        Side-by-Side Comparison ({previewData.comparisonOrders.length} Orders · {previewData.retailerName})
                      </span>
                    </h4>
                    <div className="text-[11px] font-mono text-[var(--erp-muted)]">
                      Linked Payments Traceable: {previewData.linkedPayments.length} (₹
                      {linkedPayTotal.toLocaleString('en-IN')})
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {previewData.comparisonOrders.map((so) => (
                      <div
                        key={so.id}
                        className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2 border-b border-[var(--erp-border)] pb-2">
                          <div>
                            <div className="font-mono font-bold text-[var(--erp-text)]">{so.orderNumber}</div>
                            <div className="text-[10px] text-[var(--erp-muted)]">
                              {new Date(so.createdAt).toLocaleString('en-IN')}
                            </div>
                          </div>
                          <span className="px-1.5 py-0.5 rounded bg-[var(--erp-surface)] border border-[var(--erp-border)] text-[10px] font-bold">
                            {so.orderSourceLabel}
                          </span>
                        </div>
                        <div className="text-[11px] text-[var(--erp-muted)]">
                          By: <strong className="text-[var(--erp-text)]">{so.createdByName}</strong> · Packing:{' '}
                          <strong className="text-[var(--erp-text)]">{so.packingStatus}</strong>
                        </div>
                        <div className="max-h-36 overflow-y-auto space-y-1">
                          {so.items.map((it) => (
                            <div
                              key={it.productId}
                              className="flex justify-between gap-2 text-[11px] bg-[var(--erp-surface)] rounded px-2 py-1"
                            >
                              <span className="truncate text-[var(--erp-text)]">{it.productName}</span>
                              <span className="font-mono font-bold shrink-0">{it.modifiedQty}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Consolidated SKU Table */}
                <div className="border border-[var(--erp-border)] rounded-xl overflow-hidden">
                  <div className="px-3 py-2 bg-[var(--erp-surface-2)] border-b border-[var(--erp-border)] flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[var(--erp-text)]">
                      Consolidated Final Product List ({editableItems.length} Unique SKUs — Duplicate SKUs Summed by Product ID)
                    </span>
                    <span className="font-mono font-bold text-[#0F9D91]">
                      Total Qty: {editableItems.reduce((s, i) => s + i.quantity, 0)}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="mi-table w-full text-left text-xs">
                      <thead>
                        <tr className="text-[11px]">
                          <th>Product Master SKU</th>
                          <th>Source Order Breakdown</th>
                          <th className="text-center">Final Consolidated Qty (Editable)</th>
                          <th className="text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {editableItems.map((item) => {
                          const isCombined = item.duplicateAcrossOrders || item.sourceBreakdown.length > 1;
                          return (
                            <tr key={item.productId} className={isCombined ? 'bg-emerald-500/6' : undefined}>
                              <td>
                                <div className="font-bold text-[var(--erp-text)]">{item.productName}</div>
                                <div className="text-[10px] text-[var(--erp-muted)]">
                                  {item.company || 'Monika'} · {item.unit}
                                  {isCombined && (
                                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
                                      Duplicate SKU Combined
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="font-mono text-[11px] text-[var(--erp-muted)]">
                                {item.sourceBreakdown.map((sb) => `${sb.orderNumber}: ${sb.qty}`).join(' + ')}
                              </td>
                              <td>
                                <div className="flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => updateConsolidatedQty(item.productId, item.quantity - 1)}
                                    className="w-7 h-7 rounded-lg border border-[var(--erp-border)] flex items-center justify-center cursor-pointer"
                                  >
                                    <Minus className="w-3 h-3" />
                                  </button>
                                  <input
                                    type="number"
                                    min={1}
                                    value={item.quantity}
                                    onChange={(e) =>
                                      updateConsolidatedQty(item.productId, Math.max(1, Number(e.target.value) || 1))
                                    }
                                    className="w-16 text-center mi-input !py-1 font-mono font-bold"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => updateConsolidatedQty(item.productId, item.quantity + 1)}
                                    className="w-7 h-7 rounded-lg border border-[var(--erp-border)] flex items-center justify-center cursor-pointer"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                </div>
                              </td>
                              <td className="text-right">
                                <button
                                  type="button"
                                  onClick={() => updateConsolidatedQty(item.productId, 0)}
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                                  title="Remove SKU from merged order"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-[var(--erp-text)] mb-1">Merge Audit Note (Optional)</label>
                  <input
                    type="text"
                    value={mergeNotes}
                    onChange={(e) => setMergeNotes(e.target.value)}
                    placeholder="e.g., Combined shopkeeper self order with salesman beat order for single dispatch"
                    className="mi-input w-full"
                  />
                </div>
              </div>
            )
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-[var(--erp-border)] bg-[var(--erp-surface-2)] flex items-center justify-between gap-2 text-xs">
          <div>
            {step === 'PREVIEW' && (
              <button
                type="button"
                onClick={() => setStep('SELECT')}
                disabled={loading}
                className="mi-btn-outline px-3 py-2"
              >
                ← Back to Selection
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} disabled={loading} className="mi-btn-outline px-3.5 py-2">
              Cancel
            </button>
            {step === 'SELECT' ? (
              <button
                type="button"
                disabled={loading || selectedOrderIds.length < 2}
                onClick={() => void handleFetchPreview()}
                className="mi-btn-primary px-4 py-2 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Layers className="w-4 h-4" />
                <span>{loading ? 'Loading Preview...' : `Preview Merge (${selectedOrderIds.length} Orders)`}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={loading || editableItems.length === 0}
                onClick={() => void handleConfirmMerge()}
                className="mi-btn-primary px-4 py-2 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{loading ? 'Merging...' : 'Confirm & Create Merged Sales Order'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { AlertTriangle, RotateCcw, Send, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { BillerCorrectionQueryType, Order } from '../../types';

interface BillerCorrectionQueryModalProps {
  order: Order;
  mode: 'RAISE' | 'REOPEN';
  onClose: () => void;
  onSuccess: (message: string) => void;
}

const QUERY_TYPES: Array<{ value: BillerCorrectionQueryType; label: string }> = [
  { value: 'WRONG_QTY', label: 'Wrong Quantity Packed (गलत मात्रा)' },
  { value: 'MISSING_PRODUCT', label: 'Missing Product / Short Item (कम / छूटा आइटम)' },
  { value: 'EXTRA_PRODUCT', label: 'Extra / Unordered Product (अतिरिक्त आइटम)' },
  { value: 'PACKING_MATERIAL', label: 'Wrong Carton / Box / Packet / Nag Count' },
  { value: 'ITEM_REPLACEMENT', label: 'Item Replacement / Brand Mismatch' },
  { value: 'OTHER', label: 'Other Packing Correction' },
];

function getAuthHeaders(): Record<string, string> {
  const token = localStorage.getItem('vyapar_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export const BillerCorrectionQueryModal: React.FC<BillerCorrectionQueryModalProps> = ({
  order,
  mode,
  onClose,
  onSuccess,
}) => {
  const { refreshBootstrap } = useApp();
  const [queryType, setQueryType] = useState<BillerCorrectionQueryType>(
    order.activeCorrectionQuery?.queryType || 'WRONG_QTY'
  );
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('');
  const [flaggedItems, setFlaggedItems] = useState<
    Record<string, { selected: boolean; expectedQty: number; remarks: string }>
  >(() => {
    const init: Record<string, { selected: boolean; expectedQty: number; remarks: string }> = {};
    for (const it of order.items || []) {
      init[it.productId] = {
        selected: false,
        expectedQty: it.originalQuantity ?? it.quantity,
        remarks: '',
      };
    }
    return init;
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 3) {
      setError('कृपया सुधार का स्पष्ट कारण दर्ज करें (Minimum 3 characters).');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const selectedItems = (order.items || [])
        .filter((it) => flaggedItems[it.productId]?.selected)
        .map((it) => ({
          productId: it.productId,
          productName: it.productName,
          previousPackedQty: it.packedQuantity ?? it.quantity,
          expectedQty: Math.max(0, Number(flaggedItems[it.productId]?.expectedQty ?? it.quantity)),
          reason: reason.trim(),
          remarks: flaggedItems[it.productId]?.remarks?.trim() || undefined,
        }));

      const endpoint =
        mode === 'REOPEN'
          ? `/api/orders/${encodeURIComponent(order.id)}/reopen-correction-query`
          : `/api/orders/${encodeURIComponent(order.id)}/biller-correction-query`;
      const resp = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          queryType,
          reason: reason.trim(),
          message: message.trim() || reason.trim(),
          items: selectedItems.length > 0 ? selectedItems : undefined,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to send packing correction query');
      }
      await refreshBootstrap();
      onSuccess(
        mode === 'REOPEN'
          ? `Correction query reopened and pinned to top of ${order.packerName || 'Packer'}'s screen.`
          : `Order ${order.orderNumber} sent back for Correction — pinned at top of ${order.packerName || 'Packer'}'s screen.`
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3">
      <div className="bg-[var(--erp-surface)] border border-[var(--erp-border)] rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--erp-border)] bg-rose-600 text-white flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-1.5">
              {mode === 'REOPEN' ? <RotateCcw className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
              <span>
                {mode === 'REOPEN' ? 'Reopen Packing Correction' : 'Send Back for Packing Correction'} — {order.orderNumber}
              </span>
            </h3>
            <p className="text-[11px] text-rose-100 mt-0.5">
              {order.retailerName} · Packer: <strong>{order.packerName || 'Assigned Packer'}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
          {error && (
            <div className="px-3 py-2 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 font-semibold">
              {error}
            </div>
          )}

          {(order.correctionQueryHistory?.length || 0) > 0 && (
            <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] p-2.5 space-y-1.5 max-h-28 overflow-y-auto">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--erp-muted)]">
                Previous Correction History
              </div>
              {order.correctionQueryHistory!.map((q) => (
                <div key={q.id} className="text-[11px] border-t border-[var(--erp-border)] pt-1 first:border-t-0 first:pt-0">
                  <div className="font-semibold text-[var(--erp-text)]">
                    [{q.queryType}] {q.reason} — <span className="text-[10px] text-[var(--erp-muted)]">{q.raisedByName}</span>
                  </div>
                  {q.packerResponseNote && (
                    <div className="text-[10px] text-emerald-700 dark:text-emerald-400">
                      Packer ({q.correctedByName || 'Packer'}): {q.packerResponseNote}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block font-bold text-[var(--erp-text)] mb-1">Issue / Correction Type</label>
              <select
                value={queryType}
                onChange={(e) => setQueryType(e.target.value as BillerCorrectionQueryType)}
                className="mi-input w-full font-semibold"
              >
                {QUERY_TYPES.map((qt) => (
                  <option key={qt.value} value={qt.value}>
                    {qt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-[var(--erp-text)] mb-1">
                Mandatory Correction Reason <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g., 2 cartons short in Parle-G, recheck count"
                className="mi-input w-full"
              />
            </div>
          </div>

          {/* Product-wise mistake selector */}
          {mode === 'RAISE' && (order.items || []).length > 0 && (
            <div className="border border-[var(--erp-border)] rounded-xl overflow-hidden">
              <div className="px-3 py-2 bg-[var(--erp-surface-2)] border-b border-[var(--erp-border)] font-bold text-[var(--erp-text)]">
                Select Product(s) with Mistake &amp; Expected Correct Qty (Optional)
              </div>
              <div className="divide-y divide-[var(--erp-border)] max-h-48 overflow-y-auto">
                {order.items.map((it) => {
                  const row = flaggedItems[it.productId] || {
                    selected: false,
                    expectedQty: it.originalQuantity ?? it.quantity,
                    remarks: '',
                  };
                  return (
                    <div key={it.productId} className="px-3 py-2 flex flex-wrap items-center gap-2">
                      <label className="flex items-center gap-2 flex-1 min-w-[180px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={(e) =>
                            setFlaggedItems((prev) => ({
                              ...prev,
                              [it.productId]: { ...row, selected: e.target.checked },
                            }))
                          }
                          className="w-4 h-4 accent-rose-600"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-[var(--erp-text)] truncate">{it.productName}</div>
                          <div className="text-[10px] text-[var(--erp-muted)] font-mono">
                            Ordered: {it.originalQuantity ?? it.quantity} · Packed: {it.packedQuantity ?? it.quantity} {it.unit}
                          </div>
                        </div>
                      </label>
                      {row.selected && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-bold text-[var(--erp-muted)]">Expected:</span>
                          <input
                            type="number"
                            min={0}
                            value={row.expectedQty}
                            onChange={(e) =>
                              setFlaggedItems((prev) => ({
                                ...prev,
                                [it.productId]: { ...row, expectedQty: Math.max(0, Number(e.target.value) || 0) },
                              }))
                            }
                            className="mi-input w-20 text-center font-mono font-bold !py-1"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="block font-bold text-[var(--erp-text)] mb-1">
              Detailed Instructions / Remarks for Packer
            </label>
            <textarea
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Specify exact SKU / quantity / carton count to re-verify..."
              className="mi-input w-full"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--erp-border)]">
            <button type="button" onClick={onClose} disabled={submitting} className="mi-btn-outline px-3.5 py-2">
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || reason.trim().length < 3}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submitting ? 'Sending...' : mode === 'REOPEN' ? 'Reopen & Pin to Packer' : 'Send Back for Correction'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

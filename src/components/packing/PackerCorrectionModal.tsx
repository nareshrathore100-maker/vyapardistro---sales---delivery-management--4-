import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Minus, Plus, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Order } from '../../types';

interface PackerCorrectionModalProps {
  order: Order;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

function getAuthHeaders(): Record<string, string> {
  const token = localStorage.getItem('vyapar_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export const PackerCorrectionModal: React.FC<PackerCorrectionModalProps> = ({
  order,
  onClose,
  onSuccess,
}) => {
  const { refreshBootstrap } = useApp();
  const activeQ = order.activeCorrectionQuery;
  const flaggedMap = new Map((activeQ?.items || []).map((ci) => [ci.productId, ci]));

  const [items, setItems] = useState(() =>
    order.items.map((it) => {
      const flagged = flaggedMap.get(it.productId);
      return {
        productId: it.productId,
        productName: it.productName,
        unit: it.packingUnit || it.unit,
        orderedQty: it.originalQuantity ?? it.quantity,
        previousPackedQty: it.packedQuantity ?? it.quantity,
        expectedQty: flagged?.expectedQty,
        flaggedReason: flagged?.reason || flagged?.remarks,
        packedQuantity: flagged?.expectedQty ?? it.packedQuantity ?? it.quantity,
        packerNotes: it.packerNotes || '',
      };
    })
  );
  const [cartonsCount, setCartonsCount] = useState(order.cartonPackageCount ?? order.packedBoxesCount ?? 0);
  const [boxesPkgCount, setBoxesPkgCount] = useState(order.packedBoxesPackageCount ?? 0);
  const [packetsPkgCount, setPacketsPkgCount] = useState(order.packedPacketsPackageCount ?? 0);
  const [theliCount, setTheliCount] = useState(order.thailaPackageCount ?? order.packedTheliCount ?? 0);
  const [kattaCount, setKattaCount] = useState(order.kattaPackageCount ?? order.packedKattaCount ?? 0);
  const [otherCount, setOtherCount] = useState(order.loosePackageCount ?? order.otherPackageCount ?? 0);
  const [piecesPkgCount, setPiecesPkgCount] = useState(order.packedPiecesPackageCount ?? 0);
  const [responseNote, setResponseNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateItemQty = (productId: string, nextQty: number) => {
    setItems((prev) =>
      prev.map((it) => (it.productId === productId ? { ...it, packedQuantity: Math.max(0, Math.floor(nextQty)) } : it))
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (responseNote.trim().length < 3) {
      setError('कृपया सुधार का स्पष्ट विवरण (Mandatory Correction Note) दर्ज करें।');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const resp = await fetch(`/api/orders/${encodeURIComponent(order.id)}/submit-packing-correction`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          responseNote: responseNote.trim(),
          items: items.map((it) => ({
            productId: it.productId,
            packedQuantity: it.packedQuantity,
            packingNote: it.packerNotes || undefined,
          })),
          boxesCount: cartonsCount,
          boxesPackageCount: boxesPkgCount,
          packetsPackageCount: packetsPkgCount,
          piecesPackageCount: piecesPkgCount,
          theliCount,
          kattaCount,
          otherCount,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to submit packing correction');
      }
      await refreshBootstrap();
      onSuccess(
        `Order ${order.orderNumber} का सुधार सफलतापूर्वक सबमिट हो गया और Biller के Pending Billing में वापस भेज दिया गया।`
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-[var(--erp-surface)] border-2 border-rose-500/60 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-4 py-3.5 border-b border-rose-500/30 bg-rose-600 text-white flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>CORRECTION REQUIRED — {order.orderNumber}</span>
            </h3>
            <p className="text-[11px] text-rose-100 mt-0.5">
              {order.retailerName} ({order.village}) · Controlled Correction Mode — सुधार कर Biller को पुनः भेजें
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

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {error && (
            <div className="px-3 py-2 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 font-semibold">
              {error}
            </div>
          )}

          {/* Biller's active correction details */}
          {activeQ && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold text-[10px]">
                  {activeQ.queryType.replace(/_/g, ' ')}
                </span>
                <span className="font-mono text-[10px] text-[var(--erp-muted)]">
                  Biller: {activeQ.raisedByName} · {new Date(activeQ.raisedAt).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="font-bold text-[var(--erp-text)] text-xs">कारण (Reason): {activeQ.reason}</div>
              {activeQ.message && activeQ.message !== activeQ.reason && (
                <div className="text-[var(--erp-text)]">{activeQ.message}</div>
              )}
              {activeQ.items && activeQ.items.length > 0 && (
                <div className="mt-2 rounded-lg border border-rose-500/30 bg-[var(--erp-surface)] p-2 space-y-1">
                  <div className="text-[10px] font-bold uppercase text-rose-600 dark:text-rose-400">
                    Biller Flagged Product Mistakes
                  </div>
                  {activeQ.items.map((fi) => (
                    <div key={fi.productId} className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-[var(--erp-text)]">{fi.productName}</span>
                      <span className="font-mono">
                        पहले: <strong className="text-rose-600">{fi.previousPackedQty}</strong> → सही मात्रा:{' '}
                        <strong className="text-emerald-600">{fi.expectedQty}</strong>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Editable Packed Quantities */}
          <div className="border border-[var(--erp-border)] rounded-xl overflow-hidden">
            <div className="px-3 py-2 bg-[var(--erp-surface-2)] border-b border-[var(--erp-border)] font-bold text-[var(--erp-text)]">
              Correct Packed Quantities ({items.length} Items)
            </div>
            <div className="divide-y divide-[var(--erp-border)] max-h-64 overflow-y-auto">
              {items.map((it) => {
                const isFlagged = it.expectedQty !== undefined;
                return (
                  <div
                    key={it.productId}
                    className={`px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 ${
                      isFlagged ? 'bg-amber-500/10' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-[var(--erp-text)] flex items-center gap-1.5">
                        <span>{it.productName}</span>
                        {isFlagged && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-bold">
                            FIX REQUIRED
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-[var(--erp-muted)] font-mono">
                        Ordered: {it.orderedQty} {it.unit} · Prev Packed: {it.previousPackedQty}
                        {isFlagged ? ` · Biller Expected: ${it.expectedQty}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateItemQty(it.productId, it.packedQuantity - 1)}
                        className="w-8 h-8 rounded-lg border border-[var(--erp-border)] flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        value={it.packedQuantity}
                        onChange={(e) => updateItemQty(it.productId, Number(e.target.value) || 0)}
                        className="w-16 text-center mi-input !py-1.5 font-mono font-bold"
                      />
                      <button
                        type="button"
                        onClick={() => updateItemQty(it.productId, it.packedQuantity + 1)}
                        className="w-8 h-8 rounded-lg border border-[var(--erp-border)] flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Packing Unit Counts */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { label: 'Cartons', value: cartonsCount, setter: setCartonsCount },
              { label: 'Boxes', value: boxesPkgCount, setter: setBoxesPkgCount },
              { label: 'Packets', value: packetsPkgCount, setter: setPacketsPkgCount },
              { label: 'Pieces', value: piecesPkgCount, setter: setPiecesPkgCount },
              { label: 'Thaila', value: theliCount, setter: setTheliCount },
              { label: 'Katta', value: kattaCount, setter: setKattaCount },
              { label: 'Loose / Other', value: otherCount, setter: setOtherCount },
            ].map((field) => (
              <div key={field.label} className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] p-2">
                <label className="block text-[10px] font-bold text-[var(--erp-muted)] mb-1">{field.label}</label>
                <input
                  type="number"
                  min={0}
                  value={field.value}
                  onChange={(e) => field.setter(Math.max(0, Number(e.target.value) || 0))}
                  className="mi-input w-full text-center font-mono font-bold !py-1"
                />
              </div>
            ))}
          </div>

          {/* Mandatory Packer Response Note */}
          <div>
            <label className="block font-bold text-[var(--erp-text)] mb-1">
              Mandatory Correction Response Note <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows={2}
              required
              value={responseNote}
              onChange={(e) => setResponseNote(e.target.value)}
              placeholder="उदा. मात्रा दोबारा गिनकर 2 कार्टन जोड़े गए; कुल नग अपडेट कर दिए गए हैं।"
              className="mi-input w-full"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--erp-border)]">
            <button type="button" onClick={onClose} disabled={submitting} className="mi-btn-outline px-3.5 py-2">
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || responseNote.trim().length < 3}
              className="px-4 py-2 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{submitting ? 'Submitting...' : 'Submit Correction & Return to Biller'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

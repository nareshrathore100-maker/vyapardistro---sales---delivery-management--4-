import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, AlertTriangle, Building2, UserCheck, Users, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Order, PackingSessionItemDraft } from '../../types';

interface PackerForwardModalProps {
  order: Order;
  onClose: () => void;
  onSuccess: (message: string) => void;
  liveDraft?: {
    itemsDraft?: PackingSessionItemDraft[];
    boxesCount?: number;
    boxesPackageCount?: number;
    packetsPackageCount?: number;
    piecesPackageCount?: number;
    theliCount?: number;
    kattaCount?: number;
    otherCount?: number;
    packingNotes?: string;
  };
}

function getAuthHeaders(): Record<string, string> {
  const token = localStorage.getItem('vyapar_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

const PACKER_FORWARD_REASONS = [
  'Shift Change / Duty Over (शिफ्ट समाप्त)',
  'Handling Another Urgent Order (अन्य अर्जेंट ऑर्डर)',
  'Godown Section / Floor Handover (गोदाम सेक्शन बदलाव)',
  'Heavy Workload Balancing (कार्य भार संतुलन)',
  'अन्य कारण',
];

const BILLER_FORWARD_REASONS = [
  'Stock / Product Not Available (सामान उपलब्ध नहीं है)',
  'Rate / Quantity / Item Confusion (मात्रा / आइटम की जानकारी चाहिए)',
  'Shopkeeper / Salesman Confirmation Required (दुकानदार / सेल्समैन कन्फर्मेशन)',
  'Handwritten Photo Unclear (फोटो ऑर्डर स्पष्ट नहीं है)',
  'अन्य कारण (Biller Attention Needed)',
];

export const PackerForwardModal: React.FC<PackerForwardModalProps> = ({
  order,
  onClose,
  onSuccess,
  liveDraft,
}) => {
  const { users, currentUser, refreshBootstrap } = useApp();
  const [targetType, setTargetType] = useState<'PACKER' | 'BILLER'>('PACKER');
  const [targetPackerId, setTargetPackerId] = useState('');
  const [selectedPresetReason, setSelectedPresetReason] = useState('');
  const [customReason, setCustomReason] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const eligiblePackers = useMemo(
    () =>
      users
        .filter(
          (u) =>
            u.role === 'PACKER' &&
            !u.isDisabled &&
            !u.isBlocked &&
            u.id !== (order.packerId || currentUser.id)
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [users, order.packerId, currentUser.id]
  );

  const draftItems = liveDraft?.itemsDraft || order.packingProgressDraft?.itemsDraft || [];
  const packedItemsCount =
    draftItems.length > 0
      ? draftItems.filter((d) => d.packedChecked || d.completed || d.packedQuantity > 0).length
      : order.items.filter((i) => i.packedChecked || (i.packedQuantity ?? 0) > 0).length;

  const finalReason = (customReason.trim() || selectedPresetReason).trim();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (targetType === 'PACKER' && !targetPackerId) {
      setError('कृपया अगला Packer चुनें (Select target Packer).');
      return;
    }
    if (finalReason.length < 3) {
      setError('कृपया फॉरवर्ड करने का कारण चुनें या लिखें (Minimum 3 characters).');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const resp = await fetch(`/api/orders/${encodeURIComponent(order.id)}/packing-forward`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          targetType,
          targetPackerId: targetType === 'PACKER' ? targetPackerId : undefined,
          reason: finalReason,
          notes: notes.trim() || undefined,
          ...(liveDraft || {}),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to forward packing order');
      }
      await refreshBootstrap();
      if (targetType === 'BILLER') {
        onSuccess(
          `Order ${order.orderNumber} Biller Attention के लिए फॉरवर्ड किया गया। आपकी पैकिंग प्रगति सुरक्षित है।`
        );
      } else {
        const targetName = eligiblePackers.find((p) => p.id === targetPackerId)?.name || 'Target Packer';
        onSuccess(
          `Order ${order.orderNumber} ${targetName} को फॉरवर्ड किया गया (Pending Acceptance)। सभी पैक आइटम व नोट्स सुरक्षित हैं।`
        );
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Forward failed');
    } finally {
      setSubmitting(false);
    }
  };

  const presetReasons = targetType === 'BILLER' ? BILLER_FORWARD_REASONS : PACKER_FORWARD_REASONS;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3">
      <div className="bg-[var(--erp-surface)] border border-[var(--erp-border)] rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="px-4 py-3.5 border-b border-[var(--erp-border)] bg-[#0B1F3A] text-white flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-[#2DD4BF]" />
              <span>Forward Order — {order.orderNumber}</span>
            </h3>
            <p className="text-[11px] text-slate-300 mt-0.5">
              {order.retailerName} ({order.village}) · सभी पैक आइटम, मात्रा व नोट्स पूरी तरह सुरक्षित रहेंगे।
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3.5 text-xs">
          {error && (
            <div className="px-3 py-2 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 font-semibold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Destination Toggle: Another Packer vs Biller */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setTargetType('PACKER');
                setSelectedPresetReason('');
              }}
              className={`px-3 py-2.5 rounded-xl border font-bold flex items-center justify-center gap-2 cursor-pointer transition ${
                targetType === 'PACKER'
                  ? 'border-[#1D4ED8] bg-[#1D4ED8]/10 text-[#1D4ED8] dark:text-blue-300'
                  : 'border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-muted)]'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>Another Packer</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTargetType('BILLER');
                setSelectedPresetReason('');
              }}
              className={`px-3 py-2.5 rounded-xl border font-bold flex items-center justify-center gap-2 cursor-pointer transition ${
                targetType === 'BILLER'
                  ? 'border-amber-600 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                  : 'border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-muted)]'
              }`}
            >
              <Building2 className="w-4 h-4" />
              <span>Forward to Biller</span>
            </button>
          </div>

          {/* Preserved progress summary */}
          <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] p-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--erp-muted)]">
                Progress Preserved on Forward
              </div>
              <div className="font-bold text-[var(--erp-text)] mt-0.5">
                {packedItemsCount} / {order.items.length} Items Progress Saved
              </div>
            </div>
            <div className="font-mono text-[11px] text-[#0D9488] font-bold">
              C:{liveDraft?.boxesCount ?? order.packingProgressDraft?.boxesCount ?? order.cartonPackageCount ?? 0} · B:
              {liveDraft?.boxesPackageCount ?? order.packedBoxesPackageCount ?? 0} · P:
              {liveDraft?.packetsPackageCount ?? order.packedPacketsPackageCount ?? 0} · L:
              {liveDraft?.otherCount ?? order.packingProgressDraft?.otherCount ?? order.loosePackageCount ?? 0}
            </div>
          </div>

          {targetType === 'PACKER' && (
            <div>
              <label className="block font-bold text-[var(--erp-text)] mb-1">
                Target Packer चुनें (Select Active Packer) <span className="text-rose-500">*</span>
              </label>
              {eligiblePackers.length === 0 ? (
                <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300">
                  कोई अन्य सक्रिय Packer नहीं मिला। कृपया Admin से दूसरा Packer अकाउंट बनाने को कहें।
                </div>
              ) : (
                <select
                  required
                  value={targetPackerId}
                  onChange={(e) => setTargetPackerId(e.target.value)}
                  className="mi-input w-full font-semibold"
                >
                  <option value="">— Packer चुनें —</option>
                  {eligiblePackers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.phone || p.username || 'Active Packer'})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div>
            <label className="block font-bold text-[var(--erp-text)] mb-1">
              Forward Reason (कारण चुनें / लिखें) <span className="text-rose-500">*</span>
            </label>
            <select
              value={selectedPresetReason}
              onChange={(e) => setSelectedPresetReason(e.target.value)}
              className="mi-input w-full mb-2"
            >
              <option value="">— Quick Reason चुनें (या नीचे लिखें) —</option>
              {presetReasons.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={customReason}
              onChange={(e) => setCustomReason(e.target.value)}
              placeholder="स्पष्ट कारण लिखें (यदि ऊपर नहीं चुना या अतिरिक्त विवरण)..."
              className="mi-input w-full"
            />
          </div>

          <div>
            <label className="block font-bold text-[var(--erp-text)] mb-1">
              Handover Remarks / Note (वैकल्पिक)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="उदा. 4 कार्टन पहले ही बे-2 पर सील हो चुके हैं, बाकी लूज़ आइटम पैक करने हैं।"
              className="mi-input w-full"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--erp-border)]">
            <button type="button" onClick={onClose} disabled={submitting} className="mi-btn-outline px-3.5 py-2">
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || (targetType === 'PACKER' && !targetPackerId) || finalReason.length < 3}
              className="px-4 py-2 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {submitting ? (
                <span>Forwarding...</span>
              ) : (
                <>
                  <UserCheck className="w-4 h-4" />
                  <span>{targetType === 'BILLER' ? 'Send to Biller Review' : 'Forward to Packer'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

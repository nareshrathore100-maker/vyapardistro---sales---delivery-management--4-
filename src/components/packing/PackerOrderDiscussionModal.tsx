import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Clock,
  Lock,
  MessageSquare,
  Package,
  RefreshCw,
  Send,
  UserCheck,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Order, OrderDiscussionRecipientRole, OrderDiscussionThread } from '../../types';

interface PackerOrderDiscussionModalProps {
  order: Order;
  onClose: () => void;
  onSuccess?: (msg: string) => void;
}

const DISCUSSION_REASONS = [
  'Quantity / Stock Clarification',
  'Product / Variant Verification',
  'Handwritten Photo Order Clarification',
  'Damaged / Expired Stock Report',
  'Packing Unit / Dispatch Query',
  'Other',
];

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

export const PackerOrderDiscussionModal: React.FC<PackerOrderDiscussionModalProps> = ({
  order,
  onClose,
  onSuccess,
}) => {
  const { users, currentUser, fetchOrderDiscussions, createOrderDiscussion, replyOrderDiscussion } = useApp();
  const [threads, setThreads] = useState<OrderDiscussionThread[]>(order.orderDiscussions || []);
  const [isDelivered, setIsDelivered] = useState<boolean>(order.status === 'DELIVERED' || Boolean(order.deliveredAt));
  const [isBilled, setIsBilled] = useState<boolean>(
    Boolean(order.busyInvoiceNumber) ||
      ['BILLED_DISPATCHED', 'DELIVERY_SCHEDULED', 'OUT_FOR_DELIVERY', 'PARTIALLY_DELIVERED'].includes(order.status)
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // New discussion form state
  const [recipientRole, setRecipientRole] = useState<OrderDiscussionRecipientRole>(
    currentUser.role === 'BILLER' ? 'PACKER' : 'BILLER'
  );
  const [recipientUserId, setRecipientUserId] = useState<string>('');
  const [productId, setProductId] = useState<string>('');
  const [reason, setReason] = useState<string>(DISCUSSION_REASONS[0]);
  const [quantity, setQuantity] = useState<string>('');
  const [message, setMessage] = useState<string>('');
  const [remarks, setRemarks] = useState<string>('');
  const [photoUrl, setPhotoUrl] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Reply state per thread
  const [replyTextMap, setReplyTextMap] = useState<Record<string, string>>({});
  const [replyPhotoMap, setReplyPhotoMap] = useState<Record<string, string>>({});
  const [replyBusyId, setReplyBusyId] = useState<string | null>(null);

  const canCreateNewDiscussion = !isBilled && !isDelivered;

  const loadDiscussions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchOrderDiscussions(order.id);
      setThreads(data.discussions || []);
      setIsDelivered(Boolean(data.isDelivered || data.discussionsLocked));
      if (data.isBilled !== undefined) setIsBilled(Boolean(data.isBilled));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load order discussions');
    } finally {
      setLoading(false);
    }
  }, [fetchOrderDiscussions, order.id]);

  useEffect(() => {
    void loadDiscussions();
  }, [loadDiscussions]);

  const roleRecipients = useMemo(() => {
    return users.filter((u) => {
      if (u.isDisabled || u.isBlocked) return false;
      if (recipientRole === 'ADMIN') return u.role === 'ADMIN';
      return u.role === recipientRole;
    });
  }, [users, recipientRole]);

  useEffect(() => {
    if (recipientRole === 'SALESMAN' && order.salesmanId) {
      setRecipientUserId(order.salesmanId);
    } else if (recipientRole === 'PACKER' && (order.packerId || order.assignedPackerId)) {
      setRecipientUserId(order.packerId || order.assignedPackerId || '');
    } else {
      setRecipientUserId('');
    }
  }, [recipientRole, order.salesmanId, order.packerId, order.assignedPackerId]);

  const readImageFile = (file: File | undefined, onLoaded: (dataUrl: string) => void) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) {
      setError('कृपया केवल PNG, JPG या WEBP फोटो अपलोड करें।');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('फोटो का आकार 5MB से कम होना चाहिए।');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') onLoaded(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleCreateDiscussion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreateNewDiscussion) return;
    if (message.trim().length < 2) {
      setError('कृपया संदेश लिखें (न्यूनतम 2 अक्षर)।');
      return;
    }
    setSubmitting(true);
    setError(null);
    const matchedItem = order.items.find((i) => i.productId === productId);
    const res = await createOrderDiscussion(order.id, {
      recipientRole,
      recipientUserId: recipientUserId || undefined,
      productId: productId || undefined,
      productName: matchedItem?.productName,
      quantity: quantity !== '' ? Math.max(0, Number(quantity)) : undefined,
      reason: reason.trim() || undefined,
      message: message.trim(),
      photoUrl: photoUrl || undefined,
      remarks: remarks.trim() || undefined,
    });
    setSubmitting(false);
    if (!res.success) {
      setError(res.error || 'Discussion create failed');
      return;
    }
    setMessage('');
    setRemarks('');
    setQuantity('');
    setPhotoUrl('');
    onSuccess?.(`Order ${order.orderNumber} चर्चा सफलतापूर्वक भेजी गई।`);
    await loadDiscussions();
  };

  const handleSendReply = async (threadId: string) => {
    const text = (replyTextMap[threadId] || '').trim();
    if (!text || isDelivered) return;
    setReplyBusyId(threadId);
    setError(null);
    const res = await replyOrderDiscussion(order.id, threadId, {
      message: text,
      photoUrl: replyPhotoMap[threadId] || undefined,
    });
    setReplyBusyId(null);
    if (!res.success) {
      setError(res.error || 'Reply failed');
      return;
    }
    setReplyTextMap((prev) => ({ ...prev, [threadId]: '' }));
    setReplyPhotoMap((prev) => ({ ...prev, [threadId]: '' }));
    await loadDiscussions();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-[var(--erp-surface)] border border-[var(--erp-border)] rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Auto-Linked Order Number & Shop Name Header */}
        <div className="px-4 py-3.5 border-b border-[var(--erp-border)] bg-[#0B1F3A] text-white flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#2DD4BF] shrink-0" />
              <span className="truncate font-mono">{order.orderNumber}</span>
              <span className="text-slate-400">·</span>
              <span className="truncate">{order.retailerName}</span>
            </h3>
            <p className="text-[11px] text-slate-300 mt-0.5 truncate">
              Shop: {order.retailerName} ({order.village}) · हर संदेश इस Order ID से सुरक्षित रूप से जुड़ा है
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void loadDiscussions()}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {error && (
            <div className="px-3 py-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {isDelivered ? (
            <div className="px-3.5 py-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 font-semibold flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                यह Order डिलीवर (Delivered Complete) हो चुका है। सभी Active Discussions स्वतः बंद (Auto-Closed) हो गई हैं — पुरानी History सुरक्षित है (Read-Only)।
              </span>
            </div>
          ) : isBilled ? (
            <div className="px-3.5 py-3 rounded-xl border border-blue-500/40 bg-blue-500/10 text-blue-800 dark:text-blue-200 font-semibold flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                Billing Complete (Bill #{order.busyInvoiceNumber || 'Generated'}) — इस ऑर्डर पर नई चर्चा शुरू करना बंद है। पुरानी Discussion History सुरक्षित है।
              </span>
            </div>
          ) : null}

          {/* New Discussion Composer (Disabled on Billing Complete & Delivery Complete) */}
          {canCreateNewDiscussion && (
            <form
              onSubmit={handleCreateDiscussion}
              className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] p-3.5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--erp-border)]">
                <span className="font-bold text-[var(--erp-text)] flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-[#0D9488]" />
                  <span>नई चर्चा शुरू करें (Start Order Discussion)</span>
                </span>
                <span className="text-[11px] text-[var(--erp-muted)] font-mono">
                  {order.orderNumber} · {order.retailerName}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-[var(--erp-text)] mb-1">
                    किसे भेजें (Recipient Role) *
                  </label>
                  <select
                    value={recipientRole}
                    onChange={(e) => setRecipientRole(e.target.value as OrderDiscussionRecipientRole)}
                    className="mi-input w-full font-semibold"
                  >
                    <option value="PACKER">Packer (पैकर)</option>
                    <option value="BILLER">Biller (बिलर)</option>
                    <option value="SALESMAN">Salesman (सेल्समैन)</option>
                    <option value="ADMIN">Admin (एडमिन)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[var(--erp-text)] mb-1">
                    व्यक्ति चुनें (Person)
                  </label>
                  <select
                    value={recipientUserId}
                    onChange={(e) => setRecipientUserId(e.target.value)}
                    className="mi-input w-full"
                  >
                    <option value="">
                      {recipientRole === 'SALESMAN' && order.salesmanName
                        ? `${order.salesmanName} (Order Salesman)`
                        : recipientRole === 'PACKER' && (order.packerName || order.assignedPackerName)
                        ? `${order.packerName || order.assignedPackerName} (Assigned Packer)`
                        : `All Active ${recipientRole}s`}
                    </option>
                    {roleRecipients.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.role})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[var(--erp-text)] mb-1">
                    Discussion Reason *
                  </label>
                  <select
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="mi-input w-full"
                  >
                    {DISCUSSION_REASONS.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-[var(--erp-text)] mb-1">
                    संबंधित Product (वैकल्पिक)
                  </label>
                  <select
                    value={productId}
                    onChange={(e) => setProductId(e.target.value)}
                    className="mi-input w-full"
                  >
                    <option value="">— General Order Discussion —</option>
                    {order.items.map((it) => (
                      <option key={it.productId} value={it.productId}>
                        {it.productName} (Ord: {it.originalQuantity ?? it.quantity} {it.unit})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[var(--erp-text)] mb-1">
                    Quantity (यदि लागू हो)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="e.g., 5"
                    className="mi-input w-full font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[var(--erp-text)] mb-1">
                    Remarks (वैकल्पिक)
                  </label>
                  <input
                    type="text"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="अतिरिक्त नोट..."
                    className="mi-input w-full"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[var(--erp-text)] mb-1">
                  संदेश (Message) *
                </label>
                <textarea
                  rows={2}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="अपना प्रश्न या जानकारी विस्तार से लिखें..."
                  className="mi-input w-full"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] text-[var(--erp-text)] font-semibold cursor-pointer hover:border-[#0D9488]">
                  <Camera className="w-4 h-4 text-[#0D9488]" />
                  <span>{photoUrl ? 'Photo Attached (Change)' : 'Attach Photo (Optional)'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => readImageFile(e.target.files?.[0], setPhotoUrl)}
                    className="hidden"
                  />
                </label>
                {photoUrl && (
                  <button
                    type="button"
                    onClick={() => setPhotoUrl('')}
                    className="text-rose-600 font-semibold underline cursor-pointer"
                  >
                    Remove Photo
                  </button>
                )}
                <button
                  type="submit"
                  disabled={submitting || message.trim().length < 2}
                  className="ml-auto px-4 py-2.5 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Sending...' : 'Send Discussion'}</span>
                </button>
              </div>
              {photoUrl && (
                <img
                  src={photoUrl}
                  alt="Attachment preview"
                  className="h-24 w-auto rounded-lg border border-[var(--erp-border)] object-cover"
                />
              )}
            </form>
          )}

          {/* Order-Linked Discussion List */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-[var(--erp-text)]">
                Linked Order Discussions ({threads.length})
              </h4>
              <span className="text-[11px] font-mono text-[var(--erp-muted)]">
                Order #{order.orderNumber}
              </span>
            </div>

            {loading ? (
              <div className="py-8 text-center text-[var(--erp-muted)]">Loading discussions...</div>
            ) : threads.length === 0 ? (
              <div className="py-8 text-center rounded-xl border border-dashed border-[var(--erp-border)] text-[var(--erp-muted)]">
                इस ऑर्डर ({order.orderNumber}) के लिए अभी कोई चर्चा दर्ज नहीं है।
              </div>
            ) : (
              threads.map((thread) => {
                const closed = thread.status === 'CLOSED' || isDelivered;
                const lastMsg = thread.lastMessage || thread.messages?.[thread.messages.length - 1]?.message || '';
                const lastTime = thread.lastMessageAt || thread.updatedAt || thread.createdAt;
                return (
                  <div
                    key={thread.id}
                    className={`rounded-xl border p-3.5 space-y-2.5 ${
                      closed
                        ? 'border-[var(--erp-border)] bg-[var(--erp-surface-2)]/70'
                        : 'border-[#0D9488]/35 bg-[var(--erp-surface)]'
                    }`}
                  >
                    {/* Structured Discussion Metadata Row */}
                    <div className="pb-2.5 border-b border-[var(--erp-border)] space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-mono font-bold text-[#0D9488]">{thread.orderNumber || order.orderNumber}</span>
                          <span className="text-[var(--erp-muted)]">·</span>
                          <span className="font-bold text-[var(--erp-text)]">{thread.shopName || order.retailerName}</span>
                          {thread.reason && (
                            <>
                              <span className="text-[var(--erp-muted)]">·</span>
                              <span className="text-[var(--erp-muted)]">{thread.reason}</span>
                            </>
                          )}
                        </div>
                        <span
                          className={`text-[11px] font-bold ${
                            closed
                              ? 'text-slate-600 dark:text-slate-300'
                              : 'text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {closed ? 'CLOSED (Auto-Closed)' : 'ACTIVE'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[var(--erp-muted)]">
                        <span>Started By: <strong className="text-[var(--erp-text)]">{thread.createdByName}</strong></span>
                        <span>·</span>
                        <span>With: <strong className="text-[var(--erp-text)]">{thread.recipientUserName || thread.recipientRole} ({thread.recipientRole})</strong></span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Clock className="w-3 h-3" />
                          {fmtDateTime(thread.createdAt)}
                        </span>
                      </div>
                      {thread.productName && (
                        <div className="text-[11px] text-blue-700 dark:text-blue-300 font-semibold flex items-center gap-1.5">
                          <Package className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {thread.productName}
                            {thread.quantity !== undefined ? ` · Qty ${thread.quantity}${thread.unit ? ` ${thread.unit}` : ''}` : ''}
                          </span>
                        </div>
                      )}
                      {lastMsg && (
                        <div className="text-[11px] text-[var(--erp-muted)] truncate">
                          Last Message ({fmtDateTime(lastTime)}): <span className="text-[var(--erp-text)]">{lastMsg}</span>
                        </div>
                      )}
                    </div>

                    {/* Message Thread */}
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {(thread.messages || []).map((msg) => {
                        const isMine = msg.senderId === currentUser.id;
                        return (
                          <div
                            key={msg.id}
                            className={`rounded-xl p-2.5 border ${
                              isMine
                                ? 'bg-[#0D9488]/10 border-[#0D9488]/30 ml-6'
                                : 'bg-[var(--erp-surface-2)] border-[var(--erp-border)] mr-6'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--erp-muted)] mb-1">
                              <span className="font-bold text-[var(--erp-text)]">
                                {msg.senderName} ({msg.senderRole})
                              </span>
                              <span className="font-mono tabular-nums">{fmtDateTime(msg.createdAt)}</span>
                            </div>
                            <div className="text-[var(--erp-text)] whitespace-pre-wrap">{msg.message}</div>
                            {msg.remarks && (
                              <div className="text-[11px] text-[var(--erp-muted)] mt-1">Remarks: {msg.remarks}</div>
                            )}
                            {msg.photoUrl && (
                              <a href={msg.photoUrl} target="_blank" rel="noreferrer" className="block mt-2">
                                <img
                                  src={msg.photoUrl}
                                  alt="Discussion attachment"
                                  className="max-h-36 rounded-lg border border-[var(--erp-border)] object-contain"
                                />
                              </a>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Reply Composer (supports Photo Attachment on reply too) */}
                    {!closed ? (
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center gap-2">
                          <label
                            className="p-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] hover:border-[#0D9488] cursor-pointer shrink-0"
                            title="Attach photo to reply"
                          >
                            <Camera className={`w-4 h-4 ${replyPhotoMap[thread.id] ? 'text-[#0D9488]' : 'text-[var(--erp-muted)]'}`} />
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={(e) =>
                                readImageFile(e.target.files?.[0], (url) =>
                                  setReplyPhotoMap((prev) => ({ ...prev, [thread.id]: url }))
                                )
                              }
                              className="hidden"
                            />
                          </label>
                          <input
                            type="text"
                            value={replyTextMap[thread.id] || ''}
                            onChange={(e) => setReplyTextMap((prev) => ({ ...prev, [thread.id]: e.target.value }))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                void handleSendReply(thread.id);
                              }
                            }}
                            placeholder="उत्तर लिखें (Write reply)..."
                            className="mi-input flex-1"
                          />
                          <button
                            type="button"
                            disabled={replyBusyId === thread.id || !(replyTextMap[thread.id] || '').trim()}
                            onClick={() => void handleSendReply(thread.id)}
                            className="px-3.5 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Reply</span>
                          </button>
                        </div>
                        {replyPhotoMap[thread.id] && (
                          <div className="flex items-center gap-2">
                            <img
                              src={replyPhotoMap[thread.id]}
                              alt="Reply attachment"
                              className="h-14 w-auto rounded-lg border border-[var(--erp-border)] object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => setReplyPhotoMap((prev) => ({ ...prev, [thread.id]: '' }))}
                              className="text-rose-600 text-[11px] font-semibold underline cursor-pointer"
                            >
                              Remove Photo
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="text-[10px] text-[var(--erp-muted)] font-semibold">
                        Closed at {fmtDateTime(thread.closedAt)} · {thread.closedReason || 'AUTO_CLOSED_ON_DELIVERY'}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

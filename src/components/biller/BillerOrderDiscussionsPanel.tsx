import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Lock,
  MessageSquare,
  Package,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Order, OrderDiscussionThread } from '../../types';
import { PackerOrderDiscussionModal } from '../packing/PackerOrderDiscussionModal';

interface AggregatedOrderDiscussionRow {
  thread: OrderDiscussionThread;
  orderId: string;
  orderNumber: string;
  shopName: string;
  village: string;
  orderStatus: string;
  packerName: string;
  salesmanName: string;
  busyInvoiceNumber?: string;
  isBilled: boolean;
  isDelivered: boolean;
  canCreateNewDiscussion: boolean;
}

interface BillerOrderDiscussionsPanelProps {
  onNotify?: (msg: string, type?: 'ok' | 'err') => void;
}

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

export const BillerOrderDiscussionsPanel: React.FC<BillerOrderDiscussionsPanelProps> = ({ onNotify }) => {
  const { orders, fetchAllOrderDiscussions } = useApp();
  const [rows, setRows] = useState<AggregatedOrderDiscussionRow[]>([]);
  const [summary, setSummary] = useState({ totalCount: 0, activeCount: 0, closedCount: 0 });
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'CLOSED'>('ALL');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'PACKER' | 'BILLER' | 'SALESMAN' | 'ADMIN'>('ALL');
  const [selectedOrderForModal, setSelectedOrderForModal] = useState<Order | null>(null);
  const [startOrderPickerId, setStartOrderPickerId] = useState('');

  const loadDiscussions = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAllOrderDiscussions({
        search: search.trim() || undefined,
        status: statusFilter,
        role: roleFilter,
      });
      setRows(data.discussions || []);
      setSummary(data.summary || { totalCount: 0, activeCount: 0, closedCount: 0 });
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Failed to load order discussions', 'err');
    } finally {
      setLoading(false);
    }
  }, [fetchAllOrderDiscussions, search, statusFilter, roleFilter, onNotify]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadDiscussions();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadDiscussions]);

  const discussableOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status !== 'CANCELLED' &&
          o.status !== 'DELIVERED' &&
          !o.busyInvoiceNumber &&
          !o.isMergedChild
      ),
    [orders]
  );

  const openModalByOrderId = (orderId: string) => {
    const found = orders.find((o) => o.id === orderId);
    if (found) {
      setSelectedOrderForModal(found);
    } else {
      onNotify?.('Order record not loaded in current view — please refresh.', 'err');
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Header + Start New Discussion on Unbilled Order */}
      <div className="mi-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[var(--erp-text)] flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#0F9D91]" />
              <span>Order Discussions Hub (Packer · Salesman · Biller · Admin)</span>
            </h3>
            <p className="text-[11px] text-[var(--erp-muted)]">
              Order Number से जुड़ी सभी चर्चाएं · Billing Complete पर नई चर्चा लॉक और Delivered Complete पर स्वतः बंद (History सुरक्षित)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-mono font-bold">
              Active: {summary.activeCount}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[var(--erp-surface-2)] text-[var(--erp-muted)] font-mono font-bold">
              Closed / History: {summary.closedCount}
            </span>
            <button
              type="button"
              onClick={() => void loadDiscussions()}
              className="mi-btn-outline px-2.5 py-1.5 inline-flex items-center gap-1"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Start New Order Discussion Bar */}
        <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[var(--erp-border)]">
          <select
            value={startOrderPickerId}
            onChange={(e) => setStartOrderPickerId(e.target.value)}
            className="mi-input flex-1 !py-2"
          >
            <option value="">— नया Order Discussion शुरू करने के लिए Unbilled Order चुनें ({discussableOrders.length}) —</option>
            {discussableOrders.map((o) => (
              <option key={o.id} value={o.id}>
                {o.orderNumber} · {o.retailerName} ({o.village}) · {o.status.replace(/_/g, ' ')}
                {o.packerName ? ` · Packer: ${o.packerName}` : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!startOrderPickerId}
            onClick={() => {
              if (!startOrderPickerId) return;
              openModalByOrderId(startOrderPickerId);
            }}
            className="px-4 py-2 rounded-xl bg-[#111C35] hover:bg-[#16345C] text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-45 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Start Order Discussion</span>
          </button>
        </div>

        {/* Search & Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <div className="sm:col-span-2 relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--erp-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Order Number, Shop Name, Village या Message खोजें..."
              className="mi-input w-full !py-1.5 !pl-8"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'CLOSED')}
            className="mi-input w-full !py-1.5"
          >
            <option value="ALL">All Status ({summary.totalCount})</option>
            <option value="ACTIVE">Active Discussions</option>
            <option value="CLOSED">Closed / Delivered History</option>
          </select>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'ALL' | 'PACKER' | 'BILLER' | 'SALESMAN' | 'ADMIN')}
            className="mi-input w-full !py-1.5"
          >
            <option value="ALL">All Roles</option>
            <option value="PACKER">Packer</option>
            <option value="BILLER">Biller</option>
            <option value="SALESMAN">Salesman</option>
            <option value="ADMIN">Admin</option>
          </select>
        </div>
      </div>

      {/* Discussion Threads List */}
      <div className="space-y-2.5">
        {rows.length === 0 ? (
          <div className="mi-card py-10 px-4 text-center text-[var(--erp-muted)]">
            <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-40" />
            <p className="font-semibold text-[var(--erp-text)]">
              {loading ? 'Order Discussions लोड हो रही हैं...' : 'चयनित फ़िल्टर के लिए कोई Order Discussion नहीं मिली।'}
            </p>
            <p className="text-[11px] mt-1">
              ऊपर से कोई Unbilled Order चुनकर Packer / Salesman / Admin के साथ चर्चा शुरू करें।
            </p>
          </div>
        ) : (
          rows.map((row) => {
            const { thread } = row;
            const msgCount = thread.messages?.length || 0;
            return (
              <div
                key={`${row.orderId}-${thread.id}`}
                className="mi-card p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:border-[#0F9D91]/50 transition"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-bold text-xs text-[var(--erp-text)]">
                      {row.orderNumber}
                    </span>
                    <span className="font-bold text-[var(--erp-text)]">· {row.shopName}</span>
                    {row.village && <span className="text-[var(--erp-muted)]">({row.village})</span>}
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                        thread.status === 'ACTIVE'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {thread.status === 'ACTIVE' ? 'Active' : row.isDelivered ? 'Auto-Closed (Delivered)' : 'Closed'}
                    </span>
                    {row.isBilled && !row.isDelivered && (
                      <span className="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-700 dark:text-blue-300 text-[10px] font-bold inline-flex items-center gap-1">
                        <Lock className="w-2.5 h-2.5" /> Billed ({row.busyInvoiceNumber || 'Locked'})
                      </span>
                    )}
                    {thread.reason && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/12 text-amber-800 dark:text-amber-300 text-[10px] font-semibold">
                        {thread.reason}
                      </span>
                    )}
                  </div>

                  <div className="text-xs text-[var(--erp-text)] bg-[var(--erp-surface-2)] rounded-lg px-3 py-2 border border-[var(--erp-border)]">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--erp-muted)] mb-1">
                      <span className="inline-flex items-center gap-1">
                        <UserCheck className="w-3 h-3 text-[#0F9D91]" />
                        <strong className="text-[var(--erp-text)]">{thread.createdByName}</strong> ({thread.createdByRole}) →{' '}
                        <strong className="text-[var(--erp-text)]">{thread.recipientUserName || thread.recipientRole}</strong>
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Clock className="w-3 h-3" /> {fmtDateTime(thread.lastMessageAt || thread.createdAt)}
                      </span>
                    </div>
                    <p className="text-[var(--erp-text)] font-medium leading-relaxed">
                      {thread.lastMessage || '—'}
                    </p>
                    {thread.productName && (
                      <div className="mt-1 inline-flex items-center gap-1 text-[10px] text-[#0F9D91] dark:text-[#2DD4BF] font-semibold">
                        <Package className="w-3 h-3" />
                        <span>
                          Product: {thread.productName}
                          {thread.quantity !== undefined ? ` · Qty: ${thread.quantity} ${thread.unit || ''}` : ''}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[10px] text-[var(--erp-muted)]">
                    <span>Packer: <strong className="text-[var(--erp-text)]">{row.packerName}</strong></span>
                    <span>·</span>
                    <span>Salesman: <strong className="text-[var(--erp-text)]">{row.salesmanName}</strong></span>
                    <span>·</span>
                    <span className="font-mono">{msgCount} message{msgCount === 1 ? '' : 's'}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openModalByOrderId(row.orderId)}
                    className={`px-3.5 py-2 rounded-xl font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer transition ${
                      thread.status === 'ACTIVE'
                        ? 'bg-[#0F9D91] hover:bg-[#0F766E] text-white'
                        : 'mi-btn-outline'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>{thread.status === 'ACTIVE' ? 'Reply / Open Thread' : 'View History'}</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {selectedOrderForModal && (
        <PackerOrderDiscussionModal
          order={selectedOrderForModal}
          onClose={() => {
            setSelectedOrderForModal(null);
            void loadDiscussions();
          }}
          onSuccess={(msg) => {
            onNotify?.(msg);
            void loadDiscussions();
          }}
        />
      )}
    </div>
  );
};

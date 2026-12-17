import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Smartphone,
  Users,
  Wallet,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { erpApiFetch } from '../../utils/erpApi';
import { AdminNotificationsControlTab } from './AdminNotificationsControlTab';

interface ProviderStatus {
  configured: boolean;
  mode?: string;
  statusLabel: string;
}

interface OverdueShopItem {
  id: string;
  shopName: string;
  ownerName: string;
  phone: string;
  village: string;
  currentDue: number;
}

interface CommLogRow {
  id: string;
  channel: string;
  category: string;
  audience_type: string;
  target_summary: string;
  recipient_count: number;
  title: string;
  message: string;
  delivery_status: string;
  provider_name: string;
  provider_response: string;
  created_by: string;
  created_by_name: string;
  created_at: string;
}

interface CommOverviewResponse {
  providers: {
    inApp: ProviderStatus;
    whatsapp: ProviderStatus;
    sms: ProviderStatus;
  };
  overdueShops: OverdueShopItem[];
  logs: CommLogRow[];
}

type CommTab = 'COMPOSER' | 'PAYMENT_REMINDERS' | 'HISTORY' | 'LEGACY_CONTROL';

const CATEGORIES = [
  {
    id: 'SHOPKEEPER_ANNOUNCEMENT',
    label: 'Shopkeeper Announcement',
    defaultAudience: 'ALL_SHOPKEEPERS',
    sampleTitle: 'Important Dispatch & Order Update',
    sampleMessage:
      'Dear Shopkeeper Partner, kindly submit your weekly orders before 4:00 PM for next-day beat dispatch from Monika Industries.',
  },
  {
    id: 'PAYMENT_DUE_REMINDER',
    label: 'Payment Due Reminder',
    defaultAudience: 'OVERDUE_SHOPS',
    sampleTitle: 'Payment Due Reminder — Monika Industries',
    sampleMessage:
      'Dear Partner, this is a polite reminder to clear your pending bill balance with Monika Industries via UPI, Bank Transfer, or Cash against official receipt.',
  },
  {
    id: 'NEW_PRODUCT_ANNOUNCEMENT',
    label: 'New Product Announcement',
    defaultAudience: 'ALL_SHOPKEEPERS',
    sampleTitle: 'New Product Launch Available for Ordering',
    sampleMessage:
      'New fast-moving SKU stock has arrived at Monika Industries. Check the latest rate card in your Shopkeeper Portal or ask your beat salesman.',
  },
  {
    id: 'SCHEME_NOTIFICATION',
    label: 'Scheme Notification',
    defaultAudience: 'ALL_SHOPKEEPERS',
    sampleTitle: 'Active Trade & Quantity Scheme Alert',
    sampleMessage:
      'Special slab and quantity scheme benefits are now active on select brands. Book your cases before scheme validity ends.',
  },
  {
    id: 'EMPLOYEE_NOTIFICATION',
    label: 'Employee Notification',
    defaultAudience: 'ALL_EMPLOYEES',
    sampleTitle: 'Staff Operations & Attendance Notice',
    sampleMessage:
      'All field and warehouse staff are requested to mark daily attendance on time and complete evening closing reports before 7:30 PM.',
  },
  {
    id: 'DELIVERY_NOTIFICATION',
    label: 'Delivery Notification',
    defaultAudience: 'DELIVERY_BOYS',
    sampleTitle: 'Delivery Route Dispatch & OTP Verification Reminder',
    sampleMessage:
      'Delivery team: please ensure OTP / photo delivery confirmation and payment receipt entry for every completed shop drop.',
  },
];

const AUDIENCES = [
  { id: 'ALL_SHOPKEEPERS', label: 'All Shopkeepers' },
  { id: 'OVERDUE_SHOPS', label: 'Overdue Shops (With Balance Due)' },
  { id: 'SELECTED_SHOPS', label: 'Specific Selected Shop(s)' },
  { id: 'ALL_EMPLOYEES', label: 'All Employees (Staff)' },
  { id: 'DELIVERY_BOYS', label: 'Delivery Boys Only' },
];

const PAGE_SIZE = 15;

export const AdminCommunicationCentrePanel: React.FC = () => {
  const { retailers } = useApp();
  const [activeTab, setActiveTab] = useState<CommTab>('COMPOSER');
  const [data, setData] = useState<CommOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; msg: string } | null>(null);

  // Composer form
  const [channel, setChannel] = useState<'IN_APP' | 'WHATSAPP' | 'SMS'>('IN_APP');
  const [category, setCategory] = useState<string>('SHOPKEEPER_ANNOUNCEMENT');
  const [audienceType, setAudienceType] = useState<string>('ALL_SHOPKEEPERS');
  const [selectedShopIds, setSelectedShopIds] = useState<string[]>([]);
  const [shopPickerQuery, setShopPickerQuery] = useState('');
  const [title, setTitle] = useState(CATEGORIES[0].sampleTitle);
  const [message, setMessage] = useState(CATEGORIES[0].sampleMessage);
  const [sending, setSending] = useState(false);

  // History filters & pagination
  const [historySearch, setHistorySearch] = useState('');
  const [historyChannel, setHistoryChannel] = useState<'ALL' | 'IN_APP' | 'WHATSAPP' | 'SMS'>('ALL');
  const [historyStatus, setHistoryStatus] = useState<'ALL' | 'IN_APP_DELIVERED' | 'QUEUED_PROVIDER_NOT_CONFIGURED'>('ALL');
  const [historyPage, setHistoryPage] = useState(1);

  // Overdue reminder search
  const [overdueSearch, setOverdueSearch] = useState('');

  const notify = (msg: string, ok = true) => {
    setToast({ ok, msg });
    window.setTimeout(() => setToast(null), 4500);
  };

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await erpApiFetch<CommOverviewResponse>('/api/communications/overview');
      setData(res);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load Communication Centre');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  const applyTemplate = (catId: string) => {
    setCategory(catId);
    const tpl = CATEGORIES.find((c) => c.id === catId);
    if (tpl) {
      setAudienceType(tpl.defaultAudience);
      setTitle(tpl.sampleTitle);
      setMessage(tpl.sampleMessage);
    }
  };

  const prepareOverdueReminder = (shop: OverdueShopItem, preferredChannel: 'IN_APP' | 'WHATSAPP' | 'SMS' = 'IN_APP') => {
    setChannel(preferredChannel);
    setCategory('PAYMENT_DUE_REMINDER');
    setAudienceType('SELECTED_SHOPS');
    setSelectedShopIds([shop.id]);
    setTitle(`Payment Due Reminder — ${shop.shopName}`);
    setMessage(
      `Dear ${shop.ownerName || shop.shopName}, your current outstanding balance with Monika Industries is ₹${Number(
        shop.currentDue || 0
      ).toLocaleString('en-IN')}. Kindly arrange payment at the earliest and share UTR / receipt details.`
    );
    setActiveTab('COMPOSER');
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      notify('Please enter both a title and a message.', false);
      return;
    }
    if (audienceType === 'SELECTED_SHOPS' && selectedShopIds.length === 0) {
      notify('Please select at least one shopkeeper recipient.', false);
      return;
    }
    setSending(true);
    try {
      const res = await erpApiFetch<{
        success: boolean;
        id: string;
        deliveryStatus: string;
        providerName: string;
        providerResponse: string;
      }>('/api/communications/send', {
        method: 'POST',
        body: JSON.stringify({
          channel,
          category,
          audienceType,
          targetIds: audienceType === 'SELECTED_SHOPS' ? selectedShopIds : [],
          title: title.trim(),
          message: message.trim(),
        }),
      });
      if (res.deliveryStatus === 'IN_APP_DELIVERED') {
        notify(`Delivered in-app successfully (${res.providerName}).`, true);
      } else {
        notify(
          `Logged as "${res.deliveryStatus}" — NOT marked as sent because ${res.providerResponse}`,
          true
        );
      }
      await fetchOverview();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to log notification', false);
    } finally {
      setSending(false);
    }
  };

  const filteredShopsForPicker = useMemo(() => {
    const q = shopPickerQuery.trim().toLowerCase();
    return retailers
      .filter(
        (r) =>
          !q ||
          r.shopName.toLowerCase().includes(q) ||
          (r.village || '').toLowerCase().includes(q) ||
          (r.phone || '').includes(q)
      )
      .slice(0, 60);
  }, [retailers, shopPickerQuery]);

  const filteredOverdue = useMemo(() => {
    const q = overdueSearch.trim().toLowerCase();
    return (data?.overdueShops || []).filter(
      (s) =>
        !q ||
        s.shopName.toLowerCase().includes(q) ||
        (s.village || '').toLowerCase().includes(q) ||
        (s.phone || '').includes(q)
    );
  }, [data?.overdueShops, overdueSearch]);

  const filteredLogs = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return (data?.logs || []).filter((l) => {
      if (historyChannel !== 'ALL' && l.channel !== historyChannel) return false;
      if (historyStatus !== 'ALL' && l.delivery_status !== historyStatus) return false;
      if (
        q &&
        !l.title.toLowerCase().includes(q) &&
        !l.message.toLowerCase().includes(q) &&
        !l.target_summary.toLowerCase().includes(q) &&
        !l.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data?.logs, historySearch, historyChannel, historyStatus]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / PAGE_SIZE));
  const pagedLogs = filteredLogs.slice((historyPage - 1) * PAGE_SIZE, historyPage * PAGE_SIZE);

  const exportHistoryCsv = () => {
    const headers = [
      'DateTime',
      'Channel',
      'Category',
      'Audience',
      'Recipients',
      'Title',
      'DeliveryStatus',
      'Provider',
      'ProviderResponse',
      'CreatedBy',
    ];
    const rows = filteredLogs.map((l) => [
      l.created_at,
      l.channel,
      l.category,
      l.target_summary,
      String(l.recipient_count),
      l.title,
      l.delivery_status,
      l.provider_name,
      l.provider_response,
      l.created_by_name,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `monika-communication-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderStatusBadge = (status: string) => {
    if (status === 'IN_APP_DELIVERED') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
          <CheckCircle2 className="w-3 h-3" /> In-App Delivered
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
        <Clock className="w-3 h-3" /> {status === 'QUEUED_PROVIDER_NOT_CONFIGURED' ? 'Queued — Provider Not Configured (Not Sent)' : status}
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            Communication Centre
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            In-App Notifications, Payment Due Reminders, Scheme &amp; Product Broadcasts, Delivery &amp; Employee Notices — with truthful provider delivery status.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void fetchOverview()}
          className="px-3.5 py-2 rounded-lg text-xs font-bold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      {toast && (
        <div
          className={`px-4 py-3 rounded-xl text-xs font-bold border ${
            toast.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {error && (
        <div className="px-4 py-3 rounded-xl text-xs font-bold bg-rose-50 border border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Provider Truthfulness Cards */}
      {data && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/60 rounded-xl p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                In-App Notification Bus
              </span>
              <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                CONNECTED
              </span>
            </div>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 mt-2">
              {data.providers.inApp.statusLabel}
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/60 rounded-xl p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                WhatsApp Gateway
              </span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                  data.providers.whatsapp.configured
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                {data.providers.whatsapp.configured ? 'API READY' : 'NOT CONNECTED'}
              </span>
            </div>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 mt-2">
              {data.providers.whatsapp.statusLabel}
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/60 rounded-xl p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                SMS Gateway
              </span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                  data.providers.sms.configured
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                {data.providers.sms.configured ? 'API READY' : 'NOT CONNECTED'}
              </span>
            </div>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 mt-2">
              {data.providers.sms.statusLabel}
            </p>
          </div>
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-bold">
        {[
          { id: 'COMPOSER', label: 'Send Notification / Broadcast', icon: Send },
          {
            id: 'PAYMENT_REMINDERS',
            label: `Payment Due Reminders (${data?.overdueShops.length ?? 0})`,
            icon: Wallet,
          },
          {
            id: 'HISTORY',
            label: `Notification History & Status (${data?.logs.length ?? 0})`,
            icon: Bell,
          },
          {
            id: 'LEGACY_CONTROL',
            label: 'Shopkeeper Notices, Rights & Terms',
            icon: Users,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as CommTab)}
              className={`px-3.5 py-2 rounded-lg flex items-center gap-1.5 cursor-pointer transition ${
                active
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: COMPOSER */}
      {activeTab === 'COMPOSER' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form
            onSubmit={handleSend}
            className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Compose Broadcast / Notification</h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">All entries are logged with audit trail</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                  Delivery Channel
                </label>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as 'IN_APP' | 'WHATSAPP' | 'SMS')}
                  className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="IN_APP">In-App Notification (Live)</option>
                  <option value="WHATSAPP">
                    WhatsApp ({data?.providers.whatsapp.configured ? 'API Ready' : 'Not Connected — Draft/Queue Only'})
                  </option>
                  <option value="SMS">
                    SMS ({data?.providers.sms.configured ? 'API Ready' : 'Not Connected — Draft/Queue Only'})
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                  Notification Category
                </label>
                <select
                  value={category}
                  onChange={(e) => applyTemplate(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                  Target Audience
                </label>
                <select
                  value={audienceType}
                  onChange={(e) => setAudienceType(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  {AUDIENCES.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {(channel === 'WHATSAPP' || channel === 'SMS') && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <strong>Truthful Delivery Policy:</strong> Because external {channel} provider confirmation is not active,
                  submitting this message will record it as <strong>Queued — Provider Not Configured (Not Sent)</strong> in
                  Notification History. Configure your gateway in <em>System &amp; Security → BUSY &amp; Integrations</em> before expecting automated dispatch.
                </div>
              </div>
            )}

            {audienceType === 'SELECTED_SHOPS' && (
              <div className="border border-slate-200 dark:border-slate-700 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Select Shopkeepers ({selectedShopIds.length} selected)
                  </span>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                    <input
                      type="text"
                      value={shopPickerQuery}
                      onChange={(e) => setShopPickerQuery(e.target.value)}
                      placeholder="Filter shop / village..."
                      className="pl-8 pr-2.5 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
                <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {filteredShopsForPicker.map((r) => {
                    const checked = selectedShopIds.includes(r.id);
                    return (
                      <label
                        key={r.id}
                        className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer ${
                          checked
                            ? 'bg-indigo-50 border-indigo-300 dark:bg-indigo-950/40 dark:border-indigo-700'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedShopIds((prev) =>
                              prev.includes(r.id) ? prev.filter((id) => id !== r.id) : [...prev, r.id]
                            )
                          }
                        />
                        <span className="truncate font-semibold text-slate-800 dark:text-slate-200">
                          {r.shopName} <span className="text-slate-400 font-normal">({r.village})</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                Subject / Title *
              </label>
              <input
                type="text"
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                Message Body *
              </label>
              <textarea
                rows={4}
                maxLength={1000}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
              <div className="text-[11px] text-slate-400 text-right mt-1">{message.length}/1000 chars</div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={sending}
                className="px-5 py-2.5 rounded-lg text-xs font-extrabold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {sending
                  ? 'Processing...'
                  : channel === 'IN_APP'
                  ? 'Send In-App Notification Now'
                  : `Log ${channel} Queue Entry (Honest Status)`}
              </button>
            </div>
          </form>

          {/* Quick Category Presets */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Quick Notification Templates</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select a template to populate title, audience, and message copy.
            </p>
            <div className="space-y-2">
              {CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => applyTemplate(c.id)}
                  className={`w-full text-left p-3 rounded-lg border transition cursor-pointer ${
                    category === c.id
                      ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40 dark:border-indigo-600'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white">{c.label}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                    {c.sampleMessage}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PAYMENT DUE REMINDERS */}
      {activeTab === 'PAYMENT_REMINDERS' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Overdue Shops — Quick Payment Due Reminders
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Real outstanding shop balances sorted highest first. Send In-App reminder or launch manual WhatsApp deep-link.
              </p>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={overdueSearch}
                onChange={(e) => setOverdueSearch(e.target.value)}
                placeholder="Search shop, village, phone..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Shop &amp; Owner</th>
                  <th className="px-4 py-3">Village</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3 text-right">Current Due</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredOverdue.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      No overdue shops match your filter.
                    </td>
                  </tr>
                ) : (
                  filteredOverdue.map((shop) => {
                    const cleanPhone = String(shop.phone || '').replace(/\D/g, '');
                    const waText = encodeURIComponent(
                      `Namaste ${shop.ownerName || shop.shopName}, your current outstanding balance with Monika Industries is Rs.${Number(
                        shop.currentDue || 0
                      ).toLocaleString('en-IN')}. Kindly arrange payment at the earliest.`
                    );
                    return (
                      <tr key={shop.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900 dark:text-white">{shop.shopName}</div>
                          <div className="text-[11px] text-slate-500">{shop.ownerName}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{shop.village || '—'}</td>
                        <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300">{shop.phone || '—'}</td>
                        <td className="px-4 py-3 text-right font-extrabold text-rose-600 dark:text-rose-400">
                          ₹{Number(shop.currentDue || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => prepareOverdueReminder(shop, 'IN_APP')}
                              className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] cursor-pointer"
                            >
                              In-App Reminder
                            </button>
                            {cleanPhone.length >= 10 && (
                              <a
                                href={`https://wa.me/${cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone}?text=${waText}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 font-bold text-[11px] inline-flex items-center gap-1"
                                title="Opens WhatsApp manually on your device (does not mark as auto-sent)"
                              >
                                <Smartphone className="w-3 h-3" /> Manual WhatsApp <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: HISTORY & DELIVERY STATUS */}
      {activeTab === 'HISTORY' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => {
                    setHistorySearch(e.target.value);
                    setHistoryPage(1);
                  }}
                  placeholder="Search title, category, audience..."
                  className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <select
                value={historyChannel}
                onChange={(e) => {
                  setHistoryChannel(e.target.value as 'ALL' | 'IN_APP' | 'WHATSAPP' | 'SMS');
                  setHistoryPage(1);
                }}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="ALL">All Channels</option>
                <option value="IN_APP">In-App</option>
                <option value="WHATSAPP">WhatsApp</option>
                <option value="SMS">SMS</option>
              </select>
              <select
                value={historyStatus}
                onChange={(e) => {
                  setHistoryStatus(e.target.value as 'ALL' | 'IN_APP_DELIVERED' | 'QUEUED_PROVIDER_NOT_CONFIGURED');
                  setHistoryPage(1);
                }}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="ALL">All Statuses</option>
                <option value="IN_APP_DELIVERED">In-App Delivered</option>
                <option value="QUEUED_PROVIDER_NOT_CONFIGURED">Queued (Provider Not Configured)</option>
              </select>
            </div>
            <button
              type="button"
              onClick={exportHistoryCsv}
              className="px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Date &amp; Sender</th>
                  <th className="px-4 py-3">Channel &amp; Category</th>
                  <th className="px-4 py-3">Audience</th>
                  <th className="px-4 py-3">Message</th>
                  <th className="px-4 py-3">Delivery Status &amp; Provider Response</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      No communication logs recorded yet.
                    </td>
                  </tr>
                ) : (
                  pagedLogs.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {new Date(row.created_at).toLocaleString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                        <div className="text-[11px] text-slate-500">By {row.created_by_name}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-bold text-[10px]">
                          {row.channel}
                        </span>
                        <div className="text-[11px] text-slate-500 mt-1">{row.category.replace(/_/g, ' ')}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">{row.target_summary}</div>
                        <div className="text-[11px] text-slate-500">{row.recipient_count} recipient(s)</div>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <div className="font-bold text-slate-900 dark:text-white">{row.title}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">{row.message}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div>{renderStatusBadge(row.delivery_status)}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                          {row.provider_name}: {row.provider_response}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-500">
                Page {historyPage} of {totalPages} ({filteredLogs.length} entries)
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={historyPage <= 1}
                  onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={historyPage >= totalPages}
                  onClick={() => setHistoryPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: EXISTING SMART NOTIFICATIONS & SHOPKEEPER RIGHTS CONTROL */}
      {activeTab === 'LEGACY_CONTROL' && <AdminNotificationsControlTab />}
    </div>
  );
};

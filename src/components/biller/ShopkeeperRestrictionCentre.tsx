import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldAlert,
  Lock,
  Unlock,
  Plus,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  History,
  X,
  Bell,
  Clock,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { erpApiFetch, formatDateTime, formatInr } from '../../utils/erpApi';

export type GranularRestrictionType =
  | 'PAYMENT_DUE_CREDIT_LOCK'
  | 'FULL_NEW_ORDER_LOCK'
  | 'TEMP_ACCOUNT_LOGIN_LOCK'
  | 'KYC_PENDING_LOCK'
  | 'CREDIT_LIMIT_LOCK'
  | 'CHEQUE_BOUNCE_DISPUTE_LOCK'
  | 'ADMIN_REVIEW_COMPLAINT_LOCK'
  | 'TEMP_CLOSED_SHOP'
  | 'CUSTOM_FEATURE_LOCK';

export interface ShopkeeperRestrictionRecord {
  id: string;
  restrictionNumber: string;
  retailerId: string;
  shopName: string;
  village: string;
  salesmanName?: string;
  restrictionType: GranularRestrictionType;
  reasonCategory: string;
  reasonDetails: string;
  outstandingAmount: number;
  relatedRefNumber?: string;
  startDateTime: string;
  expiryDateTime?: string;
  isIndefinite: boolean;
  unlockCondition: string;
  autoUnlockEnabled: boolean;
  autoUnlockMaxDue: number;
  allowPrepaidOrders: boolean;
  customFeatures: string[];
  internalNotes?: string;
  notificationMessage: string;
  notificationDeliveryStatus: string;
  popupAcknowledgedAt?: string;
  adminOnlyUnlock: boolean;
  status: 'ACTIVE' | 'EXPIRED' | 'UNLOCKED' | 'AUTO_UNLOCKED';
  appliedByName: string;
  appliedByRole: string;
  appliedAt: string;
  unlockedByName?: string;
  unlockedAt?: string;
  unlockReason?: string;
  history: Array<{ action: string; actorName: string; actorRole: string; remarks?: string; timestamp: string }>;
}

const RESTRICTION_TYPE_META: Record<GranularRestrictionType, { label: string; desc: string; adminOnly?: boolean }> = {
  PAYMENT_DUE_CREDIT_LOCK: {
    label: '1. Payment Due / Credit Order Lock',
    desc: 'Blocks new credit orders. Shopkeeper CAN still log in, view invoices & pay online (prepaid optional).',
  },
  FULL_NEW_ORDER_LOCK: {
    label: '2. Full New Order Lock',
    desc: 'Blocks all new orders (credit & prepaid). Login, old bills & payment access remain open.',
  },
  TEMP_ACCOUNT_LOGIN_LOCK: {
    label: '3. Temporary Account Login Lock',
    desc: 'Blocks portal login until unlocked or expiry passes. Shows clear office contact message.',
    adminOnly: true,
  },
  KYC_PENDING_LOCK: {
    label: '4. KYC Pending Lock',
    desc: 'Blocks new orders until KYC is submitted & verified. KYC upload & payment remain accessible.',
  },
  CREDIT_LIMIT_LOCK: {
    label: '5. Credit Limit Exceeded Lock',
    desc: 'Blocks credit orders exceeding limit. Auto-unlocks when verified payment brings due within limit.',
  },
  CHEQUE_BOUNCE_DISPUTE_LOCK: {
    label: '6. Cheque Bounce / Payment Dispute Lock',
    desc: 'Blocks credit orders due to bounced cheque or payment dispute. Prepaid optional.',
  },
  ADMIN_REVIEW_COMPLAINT_LOCK: {
    label: '7. Admin Review / Serious Complaint Lock',
    desc: 'Admin-only governance lock. Biller cannot unlock without Admin approval.',
    adminOnly: true,
  },
  TEMP_CLOSED_SHOP: {
    label: '8. Temporarily Closed Shop',
    desc: 'Marks shop temporarily closed (blocks new orders until reopened).',
  },
  CUSTOM_FEATURE_LOCK: {
    label: '9. Custom Feature Lock (Admin)',
    desc: 'Fine-grained feature lock (New Orders, Credit Orders, Repeat Orders, Catalogue, Profile Edit).',
    adminOnly: true,
  },
};

const REASON_CATEGORIES = [
  'PAYMENT_OVERDUE',
  'CREDIT_LIMIT_EXCEEDED',
  'CHEQUE_BOUNCE',
  'PAYMENT_VERIFICATION_PENDING',
  'KYC_INCOMPLETE',
  'INCORRECT_SHOP_INFO',
  'SHOP_TEMPORARILY_CLOSED',
  'CUSTOMER_REQUEST',
  'SERIOUS_COMPLAINT',
  'ADMIN_REVIEW',
  'OTHER',
];

const CUSTOM_FEATURE_OPTIONS = [
  { key: 'NEW_ORDERS', label: 'New Orders' },
  { key: 'CREDIT_ORDERS', label: 'Credit Orders' },
  { key: 'REPEAT_ORDERS', label: 'Repeat Orders' },
  { key: 'PRODUCT_CATALOGUE', label: 'Product Catalogue' },
  { key: 'PROFILE_EDIT', label: 'Profile Edit' },
];

interface DashboardData {
  restrictions: ShopkeeperRestrictionRecord[];
  summary?: {
    activeTotal: number;
    paymentDueLocks: number;
    creditLimitLocks: number;
    kycLocks: number;
    tempLoginLocks: number;
    adminReviewLocks: number;
    expiringSoon: number;
    recentlyUnlocked: number;
  };
}

export const ShopkeeperRestrictionCentre: React.FC<{ onNotify?: (msg: string, type?: 'ok' | 'err') => void }> = ({
  onNotify,
}) => {
  const { retailers, currentUser, refreshBootstrap } = useApp();
  const isAdmin = currentUser.role === 'ADMIN';

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('ACTIVE');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [villageFilter, setVillageFilter] = useState<string>('');
  const [search, setSearch] = useState<string>('');

  // Apply Lock Modal
  const [showApplyModal, setShowApplyModal] = useState(false);
  const [selectedRetailerId, setSelectedRetailerId] = useState('');
  const [restrictionType, setRestrictionType] = useState<GranularRestrictionType>('PAYMENT_DUE_CREDIT_LOCK');
  const [reasonCategory, setReasonCategory] = useState('PAYMENT_OVERDUE');
  const [reasonDetails, setReasonDetails] = useState('');
  const [relatedRefNumber, setRelatedRefNumber] = useState('');
  const [isIndefinite, setIsIndefinite] = useState(true);
  const [expiryDateTime, setExpiryDateTime] = useState('');
  const [unlockCondition, setUnlockCondition] = useState('Clear overdue balance with verified payment');
  const [autoUnlockEnabled, setAutoUnlockEnabled] = useState(true);
  const [autoUnlockMaxDue, setAutoUnlockMaxDue] = useState('0');
  const [allowPrepaidOrders, setAllowPrepaidOrders] = useState(true);
  const [customFeatures, setCustomFeatures] = useState<string[]>(['CREDIT_ORDERS']);
  const [internalNotes, setInternalNotes] = useState('');
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Unlock & History Modals
  const [unlockTarget, setUnlockTarget] = useState<ShopkeeperRestrictionRecord | null>(null);
  const [unlockReason, setUnlockReason] = useState('');
  const [historyTarget, setHistoryTarget] = useState<ShopkeeperRestrictionRecord | null>(null);

  const villages = Array.from(new Set(retailers.map((r) => r.village))).filter(Boolean).sort();
  const selectedRetailer = retailers.find((r) => r.id === selectedRetailerId);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter && statusFilter !== 'ALL') qs.set('status', statusFilter);
      if (typeFilter && typeFilter !== 'ALL') qs.set('restrictionType', typeFilter);
      if (villageFilter) qs.set('village', villageFilter);
      if (search.trim()) qs.set('q', search.trim());
      const res = await erpApiFetch<DashboardData>(`/api/biller/restrictions?${qs.toString()}`);
      setData(res);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Unable to load restriction dashboard', 'err');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter, villageFilter, search, onNotify]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const livePreviewMsg = selectedRetailer
    ? `Dear ${selectedRetailer.shopName}, ${RESTRICTION_TYPE_META[restrictionType].label.replace(/^\d+\.\s*/, '')} has been applied (${reasonDetails || reasonCategory.replace(/_/g, ' ')}). ${
        restrictionType === 'TEMP_ACCOUNT_LOGIN_LOCK'
          ? 'Please contact Monika Industries office for reactivation.'
          : allowPrepaidOrders && ['PAYMENT_DUE_CREDIT_LOCK', 'CREDIT_LIMIT_LOCK', 'CHEQUE_BOUNCE_DISPUTE_LOCK'].includes(restrictionType)
          ? 'Prepaid orders, invoice viewing, and payments remain enabled.'
          : 'You can still log in, view invoices, and make payments.'
      } Unlock condition: ${unlockCondition || 'Contact Billing Desk'}.`
    : 'Select a shopkeeper to preview the notification message.';

  const handleApplyLock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRetailerId || !reasonDetails.trim() || !confirmChecked) return;
    setSubmitting(true);
    try {
      await erpApiFetch('/api/biller/restrictions', {
        method: 'POST',
        body: JSON.stringify({
          retailerId: selectedRetailerId,
          restrictionType,
          reasonCategory,
          reasonDetails: reasonDetails.trim(),
          relatedRefNumber: relatedRefNumber.trim() || undefined,
          isIndefinite,
          expiryDateTime: !isIndefinite && expiryDateTime ? new Date(expiryDateTime).toISOString() : undefined,
          unlockCondition: unlockCondition.trim(),
          autoUnlockEnabled,
          autoUnlockMaxDue: Number(autoUnlockMaxDue || 0),
          allowPrepaidOrders,
          customFeatures,
          internalNotes: internalNotes.trim() || undefined,
          notificationMessage: livePreviewMsg,
        }),
      });
      onNotify?.('Shopkeeper restriction applied & notification sent.', 'ok');
      setShowApplyModal(false);
      setReasonDetails('');
      setRelatedRefNumber('');
      setInternalNotes('');
      setConfirmChecked(false);
      await loadData();
      await refreshBootstrap();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Failed to apply restriction', 'err');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockTarget || !unlockReason.trim()) return;
    setSubmitting(true);
    try {
      await erpApiFetch(`/api/biller/restrictions/${encodeURIComponent(unlockTarget.id)}/unlock`, {
        method: 'POST',
        body: JSON.stringify({ unlockReason: unlockReason.trim() }),
      });
      onNotify?.(`Unlocked ${unlockTarget.shopName} (${unlockTarget.restrictionNumber}).`, 'ok');
      setUnlockTarget(null);
      setUnlockReason('');
      await loadData();
      await refreshBootstrap();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Unable to unlock restriction', 'err');
    } finally {
      setSubmitting(false);
    }
  };

  const kpiCards = [
    { label: 'Active Locks', value: data?.summary?.activeTotal ?? 0, tone: 'text-rose-700 bg-rose-50 border-rose-200', onClick: () => { setStatusFilter('ACTIVE'); setTypeFilter('ALL'); } },
    { label: 'Payment Due', value: data?.summary?.paymentDueLocks ?? 0, tone: 'text-amber-800 bg-amber-50 border-amber-200', onClick: () => { setStatusFilter('ACTIVE'); setTypeFilter('PAYMENT_DUE_CREDIT_LOCK'); } },
    { label: 'Credit Limit', value: data?.summary?.creditLimitLocks ?? 0, tone: 'text-orange-800 bg-orange-50 border-orange-200', onClick: () => { setStatusFilter('ACTIVE'); setTypeFilter('CREDIT_LIMIT_LOCK'); } },
    { label: 'KYC Pending', value: data?.summary?.kycLocks ?? 0, tone: 'text-blue-800 bg-blue-50 border-blue-200', onClick: () => { setStatusFilter('ACTIVE'); setTypeFilter('KYC_PENDING_LOCK'); } },
    { label: 'Temp Login Lock', value: data?.summary?.tempLoginLocks ?? 0, tone: 'text-red-800 bg-red-50 border-red-200', onClick: () => { setStatusFilter('ACTIVE'); setTypeFilter('TEMP_ACCOUNT_LOGIN_LOCK'); } },
    { label: 'Admin Review', value: data?.summary?.adminReviewLocks ?? 0, tone: 'text-purple-800 bg-purple-50 border-purple-200', onClick: () => { setStatusFilter('ACTIVE'); setTypeFilter('ADMIN_REVIEW_COMPLAINT_LOCK'); } },
    { label: 'Expiring Soon', value: data?.summary?.expiringSoon ?? 0, tone: 'text-teal-800 bg-teal-50 border-teal-200', onClick: () => { setStatusFilter('ACTIVE'); setTypeFilter('ALL'); } },
    { label: 'Recently Unlocked', value: data?.summary?.recentlyUnlocked ?? 0, tone: 'text-emerald-800 bg-emerald-50 border-emerald-200', onClick: () => { setStatusFilter('UNLOCKED'); setTypeFilter('ALL'); } },
  ];

  return (
    <div className="space-y-3 text-xs">
      {/* Header */}
      <div className="bg-white rounded-xl border border-[#E5EAF1] p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#18243A] flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-600" />
            <span>Shopkeeper Access & Restriction Centre</span>
          </h3>
          <p className="text-[11px] text-[#718096] mt-0.5">
            Granular 9-type shop controls with live Shopkeeper popup notice, payment-access protection, and verified-payment auto-unlock.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowApplyModal(true)}
            className="px-3 py-1.5 rounded-lg bg-[#315FEA] hover:bg-blue-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Apply Shop Restriction
          </button>
        </div>
      </div>

      {/* 8 KPI Tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
        {kpiCards.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={c.onClick}
            className={`p-2.5 rounded-lg border text-left transition-transform hover:scale-[1.01] cursor-pointer ${c.tone}`}
          >
            <div className="text-[10px] font-semibold opacity-80 truncate">{c.label}</div>
            <div className="text-base font-bold font-mono mt-0.5">{c.value}</div>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-[#E5EAF1] p-3 grid grid-cols-1 sm:grid-cols-4 gap-2">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search shop name, restriction #, reason..."
          className="px-2.5 py-1.5 rounded-lg border border-slate-200"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
        >
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active Only</option>
          <option value="UNLOCKED">Manually Unlocked</option>
          <option value="AUTO_UNLOCKED">Auto-Unlocked</option>
          <option value="EXPIRED">Expired</option>
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
        >
          <option value="ALL">All 9 Restriction Types</option>
          {(Object.keys(RESTRICTION_TYPE_META) as GranularRestrictionType[]).map((k) => (
            <option key={k} value={k}>
              {RESTRICTION_TYPE_META[k].label}
            </option>
          ))}
        </select>
        <select
          value={villageFilter}
          onChange={(e) => setVillageFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
        >
          <option value="">All Villages</option>
          {villages.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      </div>

      {/* Restriction Table */}
      <div className="bg-white rounded-xl border border-[#E5EAF1] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 uppercase">
              <tr>
                <th className="px-3 py-2.5">Ref # / Shop</th>
                <th className="px-3 py-2.5">Restriction Type</th>
                <th className="px-3 py-2.5">Reason & Unlock Rule</th>
                <th className="px-3 py-2.5 text-right">Due</th>
                <th className="px-3 py-2.5">Applied By / Expiry</th>
                <th className="px-3 py-2.5">Notice Status</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(!data || data.restrictions.length === 0) && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    No shopkeeper restrictions found for current filters.
                  </td>
                </tr>
              )}
              {data?.restrictions.map((r) => {
                const blockedForBiller = r.adminOnlyUnlock && !isAdmin;
                return (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2">
                      <div className="font-mono text-[10px] text-slate-500">{r.restrictionNumber}</div>
                      <div className="font-bold text-[#18243A]">{r.shopName}</div>
                      <div className="text-[11px] text-slate-500">{r.village}</div>
                    </td>
                    <td className="px-3 py-2">
                      <span className="font-semibold text-slate-900 block">
                        {r.restrictionType.replace(/_/g, ' ')}
                      </span>
                      <div className="flex flex-wrap gap-1 mt-0.5">
                        {r.allowPrepaidOrders && (
                          <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 text-[10px] font-semibold">
                            Prepaid OK
                          </span>
                        )}
                        {r.autoUnlockEnabled && (
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-semibold">
                            Auto-Unlock ≤ {formatInr(r.autoUnlockMaxDue)}
                          </span>
                        )}
                        {r.adminOnlyUnlock && (
                          <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px] font-bold">
                            Admin-Only Unlock
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2 max-w-xs">
                      <div className="font-medium text-slate-800 truncate">{r.reasonDetails}</div>
                      <div className="text-[11px] text-slate-500 truncate">Unlock: {r.unlockCondition}</div>
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-rose-700 whitespace-nowrap">
                      {formatInr(r.outstandingAmount)}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-[11px]">
                      <div className="font-medium text-slate-800">{r.appliedByName} ({r.appliedByRole})</div>
                      <div className="text-slate-500">{formatDateTime(r.appliedAt)}</div>
                      <div className="text-[10px] text-slate-500">
                        {r.isIndefinite ? 'Indefinite' : r.expiryDateTime ? `Expires: ${formatDateTime(r.expiryDateTime)}` : '-'}
                      </div>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-[11px]">
                      {r.popupAcknowledgedAt ? (
                        <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> Acknowledged
                        </span>
                      ) : (
                        <span className="text-amber-700 font-semibold inline-flex items-center gap-1">
                          <Bell className="w-3 h-3" /> In-App Sent
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          r.status === 'ACTIVE'
                            ? 'bg-rose-100 text-rose-800'
                            : r.status === 'AUTO_UNLOCKED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setHistoryTarget(r)}
                          className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <History className="w-3 h-3" /> History
                        </button>
                        {r.status === 'ACTIVE' && (
                          <button
                            type="button"
                            disabled={blockedForBiller}
                            title={blockedForBiller ? 'Only Admin can remove an Admin-only lock' : 'Unlock shopkeeper'}
                            onClick={() => setUnlockTarget(r)}
                            className={`px-2 py-1 rounded font-semibold inline-flex items-center gap-1 ${
                              blockedForBiller
                                ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                : 'bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer'
                            }`}
                          >
                            <Unlock className="w-3 h-3" /> Unlock
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Guided Apply Restriction Modal */}
      {showApplyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4">
          <form
            onSubmit={handleApplyLock}
            className="w-full max-w-2xl bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
          >
            <div className="px-4 py-3 bg-[#111C35] text-white flex items-center justify-between">
              <div className="font-bold text-sm flex items-center gap-2">
                <Lock className="w-4 h-4 text-rose-400" />
                <span>Apply Granular Shopkeeper Restriction</span>
              </div>
              <button type="button" onClick={() => setShowApplyModal(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Shopkeeper *</label>
                  <select
                    required
                    value={selectedRetailerId}
                    onChange={(e) => setSelectedRetailerId(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="">-- Select Shopkeeper --</option>
                    {retailers.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.shopName} ({r.village}) — Due: {formatInr(r.currentDue || 0)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Restriction Type (9 Controls) *</label>
                  <select
                    value={restrictionType}
                    onChange={(e) => setRestrictionType(e.target.value as GranularRestrictionType)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                  >
                    {(Object.keys(RESTRICTION_TYPE_META) as GranularRestrictionType[]).map((k) => (
                      <option key={k} value={k} disabled={Boolean(RESTRICTION_TYPE_META[k].adminOnly && !isAdmin)}>
                        {RESTRICTION_TYPE_META[k].label}
                        {RESTRICTION_TYPE_META[k].adminOnly && !isAdmin ? ' (Admin Only)' : ''}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-500 mt-1">{RESTRICTION_TYPE_META[restrictionType].desc}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Reason Category *</label>
                  <select
                    value={reasonCategory}
                    onChange={(e) => setReasonCategory(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                  >
                    {REASON_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Related Bill / Cheque / Dispute Ref #</label>
                  <input
                    type="text"
                    value={relatedRefNumber}
                    onChange={(e) => setRelatedRefNumber(e.target.value)}
                    placeholder="e.g. INV-2026-102 or CHQ-88421"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Detailed Reason (Shown to Shopkeeper & Audit Log) *</label>
                <textarea
                  required
                  rows={2}
                  value={reasonDetails}
                  onChange={(e) => setReasonDetails(e.target.value)}
                  placeholder="Enter exact reason, overdue days, or cheque details..."
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Unlock Condition *</label>
                  <input
                    type="text"
                    required
                    value={unlockCondition}
                    onChange={(e) => setUnlockCondition(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Duration</label>
                  <div className="flex items-center gap-3 mt-1">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" checked={isIndefinite} onChange={(e) => setIsIndefinite(e.target.checked)} />
                      <span>Indefinite (until unlocked)</span>
                    </label>
                  </div>
                  {!isIndefinite && (
                    <input
                      type="datetime-local"
                      value={expiryDateTime}
                      onChange={(e) => setExpiryDateTime(e.target.value)}
                      className="w-full mt-1.5 px-2.5 py-1 rounded-lg border border-slate-300"
                    />
                  )}
                </div>
              </div>

              {/* Granular Options */}
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      checked={allowPrepaidOrders}
                      onChange={(e) => setAllowPrepaidOrders(e.target.checked)}
                    />
                    <span>Allow Prepaid / Cash Orders during Credit Lock</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      checked={autoUnlockEnabled}
                      onChange={(e) => setAutoUnlockEnabled(e.target.checked)}
                    />
                    <span>Auto-Unlock on Verified Payment</span>
                  </label>
                </div>
                {autoUnlockEnabled && (
                  <div className="flex items-center gap-2">
                    <span className="text-slate-600">Auto-unlock when remaining due ≤ ₹</span>
                    <input
                      type="number"
                      min={0}
                      value={autoUnlockMaxDue}
                      onChange={(e) => setAutoUnlockMaxDue(e.target.value)}
                      className="w-28 px-2 py-1 rounded border border-slate-300 font-mono"
                    />
                  </div>
                )}
                {restrictionType === 'CUSTOM_FEATURE_LOCK' && (
                  <div className="pt-2 border-t border-slate-200">
                    <div className="font-semibold text-slate-700 mb-1">Select Restricted Features (Payment access stays open):</div>
                    <div className="flex flex-wrap gap-3">
                      {CUSTOM_FEATURE_OPTIONS.map((opt) => (
                        <label key={opt.key} className="inline-flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={customFeatures.includes(opt.key)}
                            onChange={(e) =>
                              setCustomFeatures((prev) =>
                                e.target.checked ? [...prev, opt.key] : prev.filter((k) => k !== opt.key)
                              )
                            }
                          />
                          <span>{opt.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Internal Office Notes (Hidden from Shopkeeper)</label>
                <input
                  type="text"
                  value={internalNotes}
                  onChange={(e) => setInternalNotes(e.target.value)}
                  placeholder="Optional internal audit note..."
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                />
              </div>

              {/* Live Shopkeeper Notification Preview */}
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200">
                <div className="font-bold text-amber-900 flex items-center gap-1.5 mb-1">
                  <Bell className="w-3.5 h-3.5" /> Live Shopkeeper Notification & Popup Preview
                </div>
                <p className="text-amber-950 leading-relaxed">{livePreviewMsg}</p>
              </div>

              <label className="flex items-start gap-2 cursor-pointer p-2 rounded bg-rose-50/70 border border-rose-200 text-rose-900">
                <input
                  type="checkbox"
                  required
                  checked={confirmChecked}
                  onChange={(e) => setConfirmChecked(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  I confirm this restriction is accurate, logged permanently, and will immediately notify the Shopkeeper.
                </span>
              </label>
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowApplyModal(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !confirmChecked}
                className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Applying...' : 'Confirm & Apply Lock'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Unlock Modal */}
      {unlockTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4">
          <form onSubmit={handleUnlock} className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-4 py-3 bg-emerald-700 text-white flex items-center justify-between">
              <span className="font-bold text-sm flex items-center gap-1.5">
                <Unlock className="w-4 h-4" /> Unlock Shopkeeper Restriction
              </span>
              <button type="button" onClick={() => setUnlockTarget(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <div className="font-bold text-slate-900">{unlockTarget.shopName}</div>
                <div className="text-[11px] text-slate-600">
                  {unlockTarget.restrictionNumber} · {unlockTarget.restrictionType.replace(/_/g, ' ')}
                </div>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Mandatory Unlock Reason *</label>
                <textarea
                  required
                  rows={3}
                  value={unlockReason}
                  onChange={(e) => setUnlockReason(e.target.value)}
                  placeholder="e.g. Verified payment received / Admin approval granted..."
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                />
              </div>
            </div>
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUnlockTarget(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !unlockReason.trim()}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                Confirm Unlock
              </button>
            </div>
          </form>
        </div>
      )}

      {/* History Modal */}
      {historyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4">
          <div className="w-full max-w-lg bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-4 py-3 bg-[#111C35] text-white flex items-center justify-between">
              <span className="font-bold text-sm">
                Restriction History — {historyTarget.shopName} ({historyTarget.restrictionNumber})
              </span>
              <button type="button" onClick={() => setHistoryTarget(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-2 max-h-96 overflow-y-auto">
              {historyTarget.history.map((h, i) => (
                <div key={i} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="flex justify-between gap-2">
                    <span className="font-bold text-slate-900">{h.action.replace(/_/g, ' ')}</span>
                    <span className="font-mono text-[10px] text-slate-500 inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {formatDateTime(h.timestamp)}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    By {h.actorName} ({h.actorRole}){h.remarks ? ` · ${h.remarks}` : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// SHOPKEEPER PORTAL LOGIN POPUP & PERSISTENT NOTICE BANNER
// ============================================================================
export const ShopkeeperRestrictionLoginNotice: React.FC<{ onGoToPayments?: () => void }> = ({
  onGoToPayments,
}) => {
  const [restrictions, setRestrictions] = useState<ShopkeeperRestrictionRecord[]>([]);
  const [showPopup, setShowPopup] = useState(false);

  const loadMine = useCallback(async () => {
    try {
      const res = await erpApiFetch<{
        activeRestrictions?: ShopkeeperRestrictionRecord[];
        unacknowledgedPopups?: ShopkeeperRestrictionRecord[];
      }>('/api/retailer/my-restrictions');
      const active = Array.isArray(res.activeRestrictions) ? res.activeRestrictions : [];
      const unack = Array.isArray(res.unacknowledgedPopups)
        ? res.unacknowledgedPopups
        : active.filter((r) => !r.popupAcknowledgedAt);
      setRestrictions(active);
      if (unack.length > 0) {
        setShowPopup(true);
      }
    } catch {
      // ignore if not retailer
    }
  }, []);

  useEffect(() => {
    void loadMine();
  }, [loadMine]);

  if (restrictions.length === 0) return null;

  const handleAcknowledgeAll = async () => {
    for (const r of restrictions) {
      if (!r.popupAcknowledgedAt) {
        try {
          await erpApiFetch(`/api/retailer/my-restrictions/${encodeURIComponent(r.id)}/acknowledge`, {
            method: 'POST',
          });
        } catch {
          // ignore
        }
      }
    }
    setShowPopup(false);
    void loadMine();
  };

  const primary = restrictions[0];

  return (
    <>
      {/* Persistent Top Dashboard Notice */}
      <div className="mb-3 p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-amber-950">
              Account Restriction Notice: {primary.restrictionType.replace(/_/g, ' ')}
            </div>
            <p className="text-amber-900 mt-0.5">{primary.notificationMessage}</p>
            <p className="text-[11px] text-amber-800 mt-0.5">
              Unlock condition: <strong>{primary.unlockCondition}</strong> · Invoice viewing & payment submission remain open.
            </p>
          </div>
        </div>
        {onGoToPayments && (
          <button
            type="button"
            onClick={onGoToPayments}
            className="px-3 py-1.5 rounded-lg bg-[#315FEA] text-white font-bold hover:bg-blue-700 cursor-pointer shrink-0"
          >
            Make Payment / View Bills
          </button>
        )}
      </div>

      {/* Login Popup until acknowledged */}
      {showPopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4">
          <div className="w-full max-w-md bg-white rounded-xl border border-amber-300 shadow-2xl overflow-hidden text-xs">
            <div className="px-4 py-3 bg-amber-600 text-white flex items-center justify-between">
              <span className="font-bold text-sm flex items-center gap-2">
                <ShieldAlert className="w-4 h-4" /> Important Account Notice
              </span>
            </div>
            <div className="p-4 space-y-3">
              {restrictions.map((r) => (
                <div key={r.id} className="p-3 rounded-lg bg-amber-50 border border-amber-200 space-y-1">
                  <div className="font-bold text-amber-950">{r.restrictionType.replace(/_/g, ' ')}</div>
                  <p className="text-amber-900">{r.notificationMessage}</p>
                  <div className="text-[11px] text-amber-800 pt-1">
                    <strong>Unlock Condition:</strong> {r.unlockCondition}
                  </div>
                </div>
              ))}
              <p className="text-[11px] text-slate-600">
                You can continue to view old invoices, check your ledger, and submit payments. Once your payment is verified, eligible locks unlock automatically.
              </p>
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              {onGoToPayments && (
                <button
                  type="button"
                  onClick={() => {
                    void handleAcknowledgeAll();
                    onGoToPayments();
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-[#315FEA] text-white font-bold cursor-pointer"
                >
                  Go to Payments
                </button>
              )}
              <button
                type="button"
                onClick={handleAcknowledgeAll}
                className="px-4 py-1.5 rounded-lg bg-[#111C35] text-white font-bold cursor-pointer"
              >
                I Understand
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

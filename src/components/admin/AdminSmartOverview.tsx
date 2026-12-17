import React, { useMemo, useState } from 'react';
import {
  ShoppingCart,
  Package,
  ReceiptText,
  Truck,
  CheckCircle2,
  IndianRupee,
  WalletCards,
  AlertTriangle,
  Clock,
  MessageSquareWarning,
  ShieldCheck,
  FileCheck2,
  Plus,
  ArrowRight,
  Users,
  Store,
  Activity,
  BarChart3,
  Database,
  History,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { OrderTrendSvgChart, OrderStatusDonutChart } from '../common/ErpCharts';
import { loadRecentAdminRecords, type RecentRecordEntry } from './AdminGlobalSearchBar';

export type AdminModuleKey =
  | 'SEC_DASHBOARD'
  | 'SEC_ORDERS'
  | 'SEC_SHOPS'
  | 'SEC_EMPLOYEES'
  | 'SEC_SALESMAN_BEAT'
  | 'SEC_DELIVERY'
  | 'SEC_PRODUCTS'
  | 'SEC_ACCOUNTS'
  | 'SEC_COMPLAINTS'
  | 'SEC_REPORTS'
  | 'SEC_WEBSITE'
  | 'SEC_SYSTEM';

type DatePreset = 'TODAY' | 'YESTERDAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'CUSTOM' | 'ALL';

interface AdminSmartOverviewProps {
  onNavigate: (
    section: AdminModuleKey,
    subTab?: string,
    opts?: { orderStatus?: string; approvalTab?: 'CENTRAL_QUEUE' | 'RETAILERS' | 'PAYMENTS' | 'RETURNS' | 'CLOSINGS' }
  ) => void;
  onOpenCreateOrder: () => void;
}

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export const AdminSmartOverview: React.FC<AdminSmartOverviewProps> = ({
  onNavigate,
  onOpenCreateOrder,
}) => {
  const {
    orders,
    payments,
    retailers,
    users,
    products,
    complaints,
    staffExpenses,
    dayClosings,
    employeeCollectionClosings,
    cashHandoverRecords,
    returns,
    packingRequests,
    genericApprovalRequests,
    attendance,
    leaveRequests,
    auditLogs,
  } = useApp();

  const todayIso = toIsoDate(new Date());
  const yesterdayIso = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return toIsoDate(d);
  }, []);

  const [datePreset, setDatePreset] = useState<DatePreset>('THIS_MONTH');
  const [customFrom, setCustomFrom] = useState<string>(todayIso);
  const [customTo, setCustomTo] = useState<string>(todayIso);
  const [trendDays, setTrendDays] = useState<7 | 14 | 30>(14);
  const recentRecords: RecentRecordEntry[] = useMemo(() => loadRecentAdminRecords(), []);

  const inSelectedRange = (rawIso?: string): boolean => {
    if (datePreset === 'ALL') return true;
    const d = (rawIso || '').slice(0, 10);
    if (!d) return false;
    if (datePreset === 'TODAY') return d === todayIso;
    if (datePreset === 'YESTERDAY') return d === yesterdayIso;
    if (datePreset === 'THIS_WEEK') {
      const cut = new Date();
      cut.setDate(cut.getDate() - 6);
      return d >= toIsoDate(cut);
    }
    if (datePreset === 'THIS_MONTH') {
      return d.slice(0, 7) === todayIso.slice(0, 7);
    }
    if (datePreset === 'CUSTOM') {
      if (customFrom && d < customFrom) return false;
      if (customTo && d > customTo) return false;
      return true;
    }
    return true;
  };

  // Filtered datasets for date-scoped KPIs
  const scopedOrders = useMemo(
    () => orders.filter((o) => o.status !== 'CANCELLED' && inSelectedRange(o.createdAt)),
    [orders, datePreset, customFrom, customTo, todayIso, yesterdayIso]
  );
  const validPayments = useMemo(
    () => payments.filter((p) => p.status !== 'REJECTED' && p.status !== 'REVERSED'),
    [payments]
  );
  const scopedPayments = useMemo(
    () => validPayments.filter((p) => inSelectedRange(p.paymentDate || p.timestamp)),
    [validPayments, datePreset, customFrom, customTo, todayIso, yesterdayIso]
  );

  // 13 Exact Live KPIs
  const todaysOrdersCount = orders.filter(
    (o) => o.status !== 'CANCELLED' && (o.createdAt || '').slice(0, 10) === todayIso
  ).length;
  const scopedOrdersCount = scopedOrders.length;

  const pendingPackingCount = orders.filter(
    (o) =>
      o.status === 'PENDING_PACKING' ||
      o.status === 'PACKING_IN_PROGRESS' ||
      o.status === 'PACKING_CORRECTION_PENDING'
  ).length;

  const readyToBillCount = orders.filter(
    (o) =>
      o.status === 'PENDING_BILLING' ||
      o.status === 'PACKED' ||
      (o.status === 'BILLED_DISPATCHED' && !o.busyInvoiceNumber)
  ).length;

  const pendingDeliveryCount = orders.filter(
    (o) =>
      o.status === 'BILLED_DISPATCHED' ||
      o.status === 'DELIVERY_SCHEDULED' ||
      o.status === 'OUT_FOR_DELIVERY'
  ).length;

  const completedDeliveriesCount = scopedOrders.filter(
    (o) => o.status === 'DELIVERED' || o.status === 'PARTIALLY_DELIVERED'
  ).length;

  const failedDeliveriesCount = orders.filter(
    (o) => o.status === 'FAILED_DELIVERY' || o.status === 'CANCELLED'
  ).length;

  const scopedSalesAmount = scopedOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
  const scopedCollectionAmount = scopedPayments.reduce((sum, p) => sum + (p.amount || 0), 0);
  const totalOutstanding = retailers.reduce((sum, r) => sum + Math.max(0, r.currentDue || 0), 0);

  const pendingPaymentVerifyCount = payments.filter((p) => {
    const st = p.verificationStatus || p.status;
    return st === 'PENDING_APPROVAL' || st === 'UNDER_VERIFICATION' || st === 'INFO_REQUESTED';
  }).length;

  const pendingClosingCount =
    cashHandoverRecords.filter((h) => h.status === 'SUBMITTED').length +
    employeeCollectionClosings.filter(
      (c) => c.status === 'SUBMITTED_BY_SALESMAN' || c.status === 'PENDING_BILLER_VERIFICATION'
    ).length +
    dayClosings.filter((c) => c.status !== 'VERIFIED_BY_ADMIN').length;

  const pendingComplaintsCount = complaints.filter(
    (c) => c.status !== 'RESOLVED' && c.status !== 'REJECTED' && c.status !== 'CLOSED'
  ).length;

  const pendingKycCount = retailers.filter(
    (r) =>
      r.status === 'PENDING_APPROVAL' ||
      r.kycStatus === 'PENDING_KYC' ||
      r.kycStatus === 'UNDER_VERIFICATION' ||
      r.kycStatus === 'INCOMPLETE_DOCUMENTS'
  ).length;

  const pendingExpensesCount = staffExpenses.filter((e) => e.status === 'PENDING').length;

  // Additional Operations Metrics
  const lowStockCount = products.filter((p) => (p.stockCases ?? 0) <= (p.minStockCases ?? 10)).length;
  const overdueCreditShopsCount = retailers.filter(
    (r) => (r.creditLimit || 0) > 0 && (r.currentDue || 0) > (r.creditLimit || 0)
  ).length;
  const activeStaff = users.filter((u) => u.role !== 'RETAILER' && u.status === 'ACTIVE' && !u.isBlocked && !u.isDisabled);
  const presentTodayCount = attendance.filter((a) => a.date === todayIso && a.status === 'PRESENT').length;
  const pendingLeavesCount = leaveRequests.filter((l) => l.status === 'PENDING').length;

  const pendingApprovalsSummary = [
    {
      label: 'Shop KYC & Registrations',
      count: pendingKycCount,
      onClick: () => onNavigate('SEC_SHOPS', 'KYC_VERIFICATION'),
    },
    {
      label: 'Payment & UTR Verification',
      count: pendingPaymentVerifyCount,
      onClick: () => onNavigate('SEC_ACCOUNTS', 'PAYMENT_VERIFICATION'),
    },
    {
      label: 'Employee Expense Claims',
      count: pendingExpensesCount,
      onClick: () => onNavigate('SEC_ACCOUNTS', 'EXPENSES'),
    },
    {
      label: 'Employee Daily Closings',
      count: pendingClosingCount,
      onClick: () => onNavigate('SEC_ACCOUNTS', 'CASH_HANDOVER_CLOSING'),
    },
    {
      label: 'Packing / Return / General Requests',
      count:
        packingRequests.filter((p) => p.status === 'PENDING').length +
        returns.filter((r) => r.status === 'PENDING_APPROVAL').length +
        genericApprovalRequests.filter((g) => g.status === 'PENDING' || g.status === 'UNDER_REVIEW').length,
      onClick: () => onNavigate('SEC_DASHBOARD', 'PENDING_WORK', { approvalTab: 'CENTRAL_QUEUE' }),
    },
    {
      label: 'Staff Leave Requests',
      count: pendingLeavesCount,
      onClick: () => onNavigate('SEC_EMPLOYEES', 'LEAVES'),
    },
  ];

  // Critical Alerts (real DB state only)
  const criticalAlerts = [
    pendingPackingCount > 0 && {
      level: 'WARN' as const,
      title: `${pendingPackingCount} order(s) waiting in Packing queue`,
      detail: 'Assign or monitor packers to prevent dispatch bottleneck.',
      action: 'Open Packing',
      onClick: () => onNavigate('SEC_ORDERS', 'PACKER_CONTROL'),
    },
    failedDeliveriesCount > 0 && {
      level: 'CRIT' as const,
      title: `${failedDeliveriesCount} failed / returned delivery order(s)`,
      detail: 'Review delivery remarks, reschedule, or reconcile returns.',
      action: 'Review Delivery',
      onClick: () => onNavigate('SEC_DELIVERY', 'DELIVERY_CONTROL'),
    },
    overdueCreditShopsCount > 0 && {
      level: 'CRIT' as const,
      title: `${overdueCreditShopsCount} shop(s) above internal credit limit`,
      detail: 'Follow up on overdue balances or apply credit hold.',
      action: 'Outstanding',
      onClick: () => onNavigate('SEC_ACCOUNTS', 'OUTSTANDING'),
    },
    pendingClosingCount > 0 && {
      level: 'WARN' as const,
      title: `${pendingClosingCount} pending cash handover / daily closing(s)`,
      detail: 'Verify collected cash denominations against receipts.',
      action: 'Verify Closing',
      onClick: () => onNavigate('SEC_ACCOUNTS', 'CASH_HANDOVER_CLOSING'),
    },
    lowStockCount > 0 && {
      level: 'WARN' as const,
      title: `${lowStockCount} SKU(s) at or below minimum stock`,
      detail: 'Review stock levels and inward purchase replenishment.',
      action: 'Stock Overview',
      onClick: () => onNavigate('SEC_PRODUCTS', 'INVENTORY'),
    },
  ].filter(Boolean) as Array<{
    level: 'CRIT' | 'WARN';
    title: string;
    detail: string;
    action: string;
    onClick: () => void;
  }>;

  const periodLabel =
    datePreset === 'TODAY'
      ? "Today's"
      : datePreset === 'YESTERDAY'
      ? "Yesterday's"
      : datePreset === 'THIS_WEEK'
      ? 'This Week'
      : datePreset === 'THIS_MONTH'
      ? 'This Month'
      : datePreset === 'CUSTOM'
      ? `${customFrom} to ${customTo}`
      : 'All-Time';

  const kpiCards: Array<{
    label: string;
    value: string;
    sub: string;
    tone: 'blue' | 'teal' | 'amber' | 'rose' | 'slate';
    icon: React.ComponentType<{ className?: string }>;
    onClick: () => void;
  }> = [
    {
      label: datePreset === 'TODAY' ? "Today's Orders" : `${periodLabel} Orders`,
      value: String(datePreset === 'TODAY' ? todaysOrdersCount : scopedOrdersCount),
      sub: `${todaysOrdersCount} booked today`,
      tone: 'blue',
      icon: ShoppingCart,
      onClick: () => onNavigate('SEC_ORDERS', 'ALL_ORDERS'),
    },
    {
      label: 'Pending Packing',
      value: String(pendingPackingCount),
      sub: 'In warehouse queue',
      tone: pendingPackingCount > 0 ? 'amber' : 'slate',
      icon: Package,
      onClick: () => onNavigate('SEC_ORDERS', 'ALL_ORDERS', { orderStatus: 'PENDING_PACKING' }),
    },
    {
      label: 'Ready to Bill',
      value: String(readyToBillCount),
      sub: 'Awaiting BUSY invoice',
      tone: readyToBillCount > 0 ? 'amber' : 'slate',
      icon: ReceiptText,
      onClick: () => onNavigate('SEC_ORDERS', 'BILLING_SYNC'),
    },
    {
      label: 'Pending Delivery',
      value: String(pendingDeliveryCount),
      sub: 'Dispatched / Out for delivery',
      tone: 'blue',
      icon: Truck,
      onClick: () => onNavigate('SEC_DELIVERY', 'DELIVERY_CONTROL'),
    },
    {
      label: 'Completed Deliveries',
      value: String(completedDeliveriesCount),
      sub: `${periodLabel} delivered`,
      tone: 'teal',
      icon: CheckCircle2,
      onClick: () => onNavigate('SEC_ORDERS', 'ALL_ORDERS', { orderStatus: 'DELIVERED' }),
    },
    {
      label: `${periodLabel} Sales`,
      value: `₹${scopedSalesAmount.toLocaleString('en-IN')}`,
      sub: `${scopedOrdersCount} active orders`,
      tone: 'blue',
      icon: BarChart3,
      onClick: () => onNavigate('SEC_REPORTS', 'MASTER_REPORTS'),
    },
    {
      label: `${periodLabel} Collection`,
      value: `₹${scopedCollectionAmount.toLocaleString('en-IN')}`,
      sub: `${scopedPayments.length} verified/recorded receipts`,
      tone: 'teal',
      icon: IndianRupee,
      onClick: () => onNavigate('SEC_ACCOUNTS', 'PAYMENTS_LEDGER'),
    },
    {
      label: 'Total Outstanding',
      value: `₹${totalOutstanding.toLocaleString('en-IN')}`,
      sub: `${overdueCreditShopsCount} shops over limit`,
      tone: overdueCreditShopsCount > 0 ? 'rose' : 'slate',
      icon: WalletCards,
      onClick: () => onNavigate('SEC_ACCOUNTS', 'OUTSTANDING'),
    },
    {
      label: 'Pending Payment Verify',
      value: String(pendingPaymentVerifyCount),
      sub: 'Cash / UTR / Cheque queue',
      tone: pendingPaymentVerifyCount > 0 ? 'amber' : 'slate',
      icon: ShieldCheck,
      onClick: () => onNavigate('SEC_ACCOUNTS', 'PAYMENT_VERIFICATION'),
    },
    {
      label: 'Pending Emp. Closing',
      value: String(pendingClosingCount),
      sub: 'Cash handover verification',
      tone: pendingClosingCount > 0 ? 'amber' : 'slate',
      icon: Clock,
      onClick: () => onNavigate('SEC_ACCOUNTS', 'CASH_HANDOVER_CLOSING'),
    },
    {
      label: 'Pending Complaints',
      value: String(pendingComplaintsCount),
      sub: 'Open shopkeeper tickets',
      tone: pendingComplaintsCount > 0 ? 'rose' : 'slate',
      icon: MessageSquareWarning,
      onClick: () => onNavigate('SEC_COMPLAINTS', 'ALL_COMPLAINTS'),
    },
    {
      label: 'Pending KYC',
      value: String(pendingKycCount),
      sub: 'Shop approvals & Re-KYC',
      tone: pendingKycCount > 0 ? 'amber' : 'slate',
      icon: FileCheck2,
      onClick: () => onNavigate('SEC_SHOPS', 'KYC_VERIFICATION'),
    },
    {
      label: 'Pending Expenses',
      value: String(pendingExpensesCount),
      sub: 'Staff claims for approval',
      tone: pendingExpensesCount > 0 ? 'amber' : 'slate',
      icon: ReceiptText,
      onClick: () => onNavigate('SEC_ACCOUNTS', 'EXPENSES'),
    },
  ];

  const toneIconClass: Record<string, string> = {
    blue: 'text-blue-600 dark:text-blue-400',
    teal: 'text-teal-600 dark:text-teal-400',
    amber: 'text-amber-600 dark:text-amber-400',
    rose: 'text-rose-600 dark:text-rose-400',
    slate: 'text-slate-500 dark:text-slate-400',
  };

  // Order Workflow Funnel Stages
  const pipelineStages = [
    {
      label: 'New / Pending Approval',
      count: orders.filter((o) => o.status === 'PENDING_APPROVAL' || o.status === 'APPROVED').length,
      onClick: () => onNavigate('SEC_ORDERS', 'ALL_ORDERS', { orderStatus: 'PENDING_APPROVAL' }),
    },
    {
      label: 'Packing Queue',
      count: pendingPackingCount,
      onClick: () => onNavigate('SEC_ORDERS', 'PACKER_CONTROL'),
    },
    {
      label: 'Packed / Ready to Bill',
      count: readyToBillCount,
      onClick: () => onNavigate('SEC_ORDERS', 'BILLING_SYNC'),
    },
    {
      label: 'Out for Delivery',
      count: pendingDeliveryCount,
      onClick: () => onNavigate('SEC_DELIVERY', 'DELIVERY_CONTROL'),
    },
    {
      label: 'Delivered',
      count: orders.filter((o) => o.status === 'DELIVERED' || o.status === 'PARTIALLY_DELIVERED').length,
      onClick: () => onNavigate('SEC_ORDERS', 'ALL_ORDERS', { orderStatus: 'DELIVERED' }),
    },
    {
      label: 'Failed / Returned',
      count: failedDeliveriesCount,
      onClick: () => onNavigate('SEC_DELIVERY', 'DELIVERY_CONTROL'),
    },
  ];

  const totalDeliveredAll = orders.filter((o) => o.status === 'DELIVERED' || o.status === 'PARTIALLY_DELIVERED').length;
  const deliveryRatePct =
    totalDeliveredAll + failedDeliveriesCount > 0
      ? Math.round((totalDeliveredAll / (totalDeliveredAll + failedDeliveriesCount)) * 100)
      : 100;

  return (
    <div className="space-y-5 text-xs">
      {/* Date Filter Bar & Quick Actions */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">Period:</span>
          {(
            [
              { id: 'TODAY', label: 'Today' },
              { id: 'YESTERDAY', label: 'Yesterday' },
              { id: 'THIS_WEEK', label: 'This Week' },
              { id: 'THIS_MONTH', label: 'This Month' },
              { id: 'ALL', label: 'All Time' },
              { id: 'CUSTOM', label: 'Custom' },
            ] as const
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setDatePreset(p.id)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                datePreset === p.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {p.label}
            </button>
          ))}
          {datePreset === 'CUSTOM' && (
            <div className="flex items-center gap-1.5 ml-1">
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-[11px]"
              />
              <span className="text-slate-400">to</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-[11px]"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenCreateOrder}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Order</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('SEC_ACCOUNTS', 'PAYMENT_CONTROL')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 font-semibold cursor-pointer whitespace-nowrap"
          >
            Payment In
          </button>
          <button
            type="button"
            onClick={() => onNavigate('SEC_SHOPS', 'ALL_SHOPS')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 font-semibold cursor-pointer whitespace-nowrap"
          >
            Shops ({retailers.length})
          </button>
          <button
            type="button"
            onClick={() => onNavigate('SEC_SYSTEM', 'SYSTEM_HEALTH')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Database className="w-3.5 h-3.5 text-teal-600" />
            <span>System Health</span>
          </button>
        </div>
      </div>

      {/* 1. Business KPI Cards (13 Real Clickable Operations KPIs) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className="group text-left bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-500/60 p-3.5 transition cursor-pointer flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                  {card.label}
                </span>
                <Icon className={`w-4 h-4 shrink-0 ${toneIconClass[card.tone]}`} />
              </div>
              <div className="mt-2 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 truncate">
                {card.value}
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span className="truncate">{card.sub}</span>
                <ArrowRight className="w-3 h-3 opacity-0 group-hover:opacity-100 text-blue-600 transition shrink-0" />
              </div>
            </button>
          );
        })}
      </div>

      {/* 2. Order Workflow Pipeline Strip */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Order-to-Delivery Workflow Overview</h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Click any operational stage to inspect filtered orders · Delivery success rate:{' '}
              <strong className="font-mono tabular-nums text-teal-700 dark:text-teal-400">{deliveryRatePct}%</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('SEC_ORDERS', 'LIVE_OPS')}
            className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Open Live Operations</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {pipelineStages.map((st, idx) => (
            <button
              key={st.label}
              type="button"
              onClick={st.onClick}
              className="text-left px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-blue-500/60 transition cursor-pointer"
            >
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {idx + 1}. {st.label}
              </div>
              <div className="mt-1 text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {st.count}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* 3. Sales & Collection Trend + Order Status Distribution */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Sales &amp; Collection Trend</h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Daily order booking value vs verified payment collections
              </p>
            </div>
            <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 gap-0.5">
              {([7, 14, 30] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setTrendDays(d)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                    trendDays === d
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {d}D
                </button>
              ))}
            </div>
          </div>
          <OrderTrendSvgChart orders={orders} days={trendDays} onChangeDays={setTrendDays} />
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Order Status Mix</h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Active distribution across workflow stages
            </p>
          </div>
          <OrderStatusDonutChart orders={orders} />
        </div>
      </div>

      {/* 4. Pending Work & Approvals + Critical Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Pending Approvals &amp; Action Queue</h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">One central queue for items waiting on Admin review</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('SEC_DASHBOARD', 'PENDING_WORK', { approvalTab: 'CENTRAL_QUEUE' })}
              className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Open Approval Centre
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {pendingApprovalsSummary.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                className="w-full py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/60 px-2 rounded-lg transition cursor-pointer text-left"
              >
                <span className="font-medium text-slate-700 dark:text-slate-200">{item.label}</span>
                <span className="flex items-center gap-2">
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      item.count > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400'
                    }`}
                  >
                    {item.count}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Critical Operational Alerts</h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Real exceptions requiring Admin attention</p>
            </div>
            <span className="font-mono text-[11px] font-semibold text-slate-500">
              Staff On Duty: {presentTodayCount}/{activeStaff.length}
            </span>
          </div>
          {criticalAlerts.length === 0 ? (
            <div className="py-8 text-center text-teal-700 dark:text-teal-400 font-medium">
              All operations nominal — no critical exceptions right now.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {criticalAlerts.map((al) => (
                <div key={al.title} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        al.level === 'CRIT' ? 'text-rose-600' : 'text-amber-600'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{al.title}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{al.detail}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={al.onClick}
                    className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-blue-600 hover:text-white text-[11px] font-semibold transition cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    {al.action}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 5. Recent Transactions + Employee Activity + Recent Records */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Recent Payments */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Recent Transactions</h3>
            <button
              type="button"
              onClick={() => onNavigate('SEC_ACCOUNTS', 'PAYMENTS_LEDGER')}
              className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              View All
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {payments.slice(0, 6).map((p) => (
              <div key={p.id} className="py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{p.retailerName}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {p.receiptNumber} · {p.mode} · {p.status}
                  </div>
                </div>
                <span className="font-mono font-bold tabular-nums text-teal-700 dark:text-teal-400 shrink-0">
                  ₹{(p.amount || 0).toLocaleString('en-IN')}
                </span>
              </div>
            ))}
            {payments.length === 0 && <p className="py-4 text-center text-slate-500">No payments recorded yet.</p>}
          </div>
        </div>

        {/* Live Employee Activity */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-blue-600" />
              <span>Global Activity Timeline</span>
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('SEC_SYSTEM', 'AUDIT_TIMELINE')}
              className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Audit Logs
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {auditLogs.slice(0, 6).map((log) => (
              <div key={log.id} className="py-2">
                <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {log.targetTitle || 'System Activity'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {(log.actorName || 'System').split('(')[0].trim()} · {log.actorRole || 'ADMIN'} · {log.timestamp}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Recently Opened Records & Staff Snapshot */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-slate-500" />
              <span>Recent Records</span>
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('SEC_EMPLOYEES', 'LIVE_ACTIVITY')}
              className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Live Staff
            </button>
          </div>
          {recentRecords.length === 0 ? (
            <div className="py-4 space-y-2 text-[11px] text-slate-500 dark:text-slate-400">
              <p>Records you open from Global Search appear here for 1-click return.</p>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                <button
                  type="button"
                  onClick={() => onNavigate('SEC_EMPLOYEES', 'DIRECTORY')}
                  className="w-full py-1.5 px-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                    <Users className="w-3.5 h-3.5 text-blue-600" /> Active Workforce
                  </span>
                  <span className="font-mono font-bold">{activeStaff.length}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('SEC_SHOPS', 'ALL_SHOPS')}
                  className="w-full py-1.5 px-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                    <Store className="w-3.5 h-3.5 text-teal-600" /> Registered Shops
                  </span>
                  <span className="font-mono font-bold">{retailers.length}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentRecords.slice(0, 6).map((rec) => (
                <button
                  key={`${rec.type}-${rec.recordId}`}
                  type="button"
                  onClick={() => onNavigate(rec.targetSection as AdminModuleKey, rec.targetSubTab)}
                  className="w-full py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 px-1.5 rounded-lg transition cursor-pointer"
                >
                  <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{rec.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {rec.type} · {rec.subtitle}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BellRing,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  IndianRupee,
  MessageSquareWarning,
  Package,
  PackageCheck,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Store,
  Truck,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { erpApiFetch, formatDateTime, formatInr } from '../../utils/erpApi';
import { BillerExceptionAlertsPanel } from './BillerExceptionAlertsPanel';
import { WorkflowSectionId } from './BillerOrderWorkflowBoard';

interface BillerExecutiveDashboardProps {
  onNavigateMenu: (menuKey: string, subKey: string) => void;
  onOpenWorkflowSection: (menuKey: string, subKey: string, section: WorkflowSectionId) => void;
  onOpenCreateOrder: () => void;
  onOpenPaymentIn: () => void;
  onOpenOrderTimeline: (orderId: string) => void;
  onOpenShopSubTab: (subTab: 'WORKSPACE' | 'MASTER' | 'LOGINS' | 'RESTRICTIONS' | 'RECOVERY_CREDIT') => void;
  onOpenLiveActivitySubTab: (subTab: 'ACTIVITY_CONTROL' | 'LIVE_MAP' | 'PERF_DOCS_BACKUP') => void;
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
}

interface ActivityItem {
  id: string;
  timestamp: string;
  employeeName: string;
  employeeRole: string;
  actionPerformed: string;
  orderId?: string;
  orderNumber?: string;
  shopName?: string;
  previousStatus?: string;
  newStatus?: string;
  reasonOrRemarks?: string;
  category?: string;
}

interface RecoveryTotals {
  totalOutstanding: number;
  totalOverdue: number;
  notDue: number;
  d0_7: number;
  d8_15: number;
  d16_30: number;
  d31_60: number;
  d60Plus: number;
}

interface EmpPerfData {
  salesmanPerf: Array<{ employeeId: string; name: string; totalOrders: number; totalOrderValue: number; totalCollection: number }>;
  packerPerf: Array<{ employeeId: string; name: string; packedOrders: number; avgPackingMinutes: number; accuracyRate: number }>;
  deliveryPerf: Array<{ employeeId: string; name: string; deliveredOrders: number; assignedOrders: number; failedOrders: number; successRate: number }>;
}

const FORTY_EIGHT_HOURS_MS = 48 * 60 * 60 * 1000;

function isPackingOver48Hours(o: {
  status: string;
  isMergedChild?: boolean;
  packingHoldInfo?: { heldAt?: string; resumedAt?: string };
  packingStartedAt?: string;
  packingClaimedAt?: string;
  createdAt?: string;
  packingLockStatus?: string;
}): boolean {
  if (o.isMergedChild) return false;
  if (!['PENDING_PACKING', 'PACKING_IN_PROGRESS', 'PACKING_CORRECTION_PENDING', 'APPROVED', 'PENDING_APPROVAL'].includes(o.status)) {
    return false;
  }
  const refIso =
    (o.packingHoldInfo && !o.packingHoldInfo.resumedAt ? o.packingHoldInfo.heldAt : undefined) ||
    o.packingStartedAt ||
    o.packingClaimedAt ||
    o.createdAt;
  if (!refIso) return false;
  const ts = new Date(refIso).getTime();
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts >= FORTY_EIGHT_HOURS_MS;
}

function getLastNDays(days: number): Array<{ iso: string; label: string }> {
  const out: Array<{ iso: string; label: string }> = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400000);
    const iso = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
    out.push({ iso, label });
  }
  return out;
}

function getLast6Months(): Array<{ ym: string; label: string }> {
  const out: Array<{ ym: string; label: string }> = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
    out.push({ ym, label });
  }
  return out;
}

export const BillerExecutiveDashboard: React.FC<BillerExecutiveDashboardProps> = ({
  onNavigateMenu,
  onOpenWorkflowSection,
  onOpenCreateOrder,
  onOpenPaymentIn,
  onOpenOrderTimeline,
  onOpenShopSubTab,
  onOpenLiveActivitySubTab,
  onNotify,
}) => {
  const {
    orders,
    payments,
    complaints,
    staffExpenses,
    deliveryDayClosings,
    salesmanCollectionEntries,
    deliveryCollectionEntries,
    cashHandoverRecords,
    users,
    refreshBootstrap,
  } = useApp();

  const [chartDays, setChartDays] = useState<7 | 14 | 30>(14);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [recoveryTotals, setRecoveryTotals] = useState<RecoveryTotals | null>(null);
  const [empPerf, setEmpPerf] = useState<EmpPerfData | null>(null);
  const [perfRoleTab, setPerfRoleTab] = useState<'SALESMAN' | 'PACKER' | 'DELIVERY'>('SALESMAN');
  const [showAlertsDrawer, setShowAlertsDrawer] = useState<boolean>(false);
  const [loadingLive, setLoadingLive] = useState<boolean>(false);
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);
  const [hoveredColIdx, setHoveredColIdx] = useState<number | null>(null);

  const loadLiveFeeds = useCallback(async () => {
    setLoadingLive(true);
    try {
      const [actRes, recRes, perfRes] = await Promise.allSettled([
        erpApiFetch<{ activities: ActivityItem[] }>('/api/biller/activity-centre?view=ALL&limit=25'),
        erpApiFetch<{ totals: RecoveryTotals }>('/api/biller/outstanding-recovery'),
        erpApiFetch<EmpPerfData>('/api/biller/employee-performance'),
      ]);
      if (actRes.status === 'fulfilled') setActivities(actRes.value.activities || []);
      if (recRes.status === 'fulfilled') setRecoveryTotals(recRes.value.totals || null);
      if (perfRes.status === 'fulfilled') setEmpPerf(perfRes.value || null);
    } finally {
      setLoadingLive(false);
    }
  }, []);

  useEffect(() => {
    void loadLiveFeeds();
  }, [loadLiveFeeds]);

  const activeOrders = useMemo(() => orders.filter((o) => !o.isMergedChild), [orders]);

  // 12 REAL KPI COUNTS COMPUTED FROM LIVE DATABASE STATE
  const kpis = useMemo(() => {
    const pendingSalesOrders = activeOrders.filter(
      (o) => ['PENDING_APPROVAL', 'APPROVED', 'PENDING_PACKING'].includes(o.status) && !o.packerId && !o.assignedPackerId
    ).length;

    const packingInProgress = activeOrders.filter(
      (o) =>
        o.status === 'PACKING_IN_PROGRESS' ||
        o.status === 'PACKING_CORRECTION_PENDING' ||
        (o.status === 'PENDING_PACKING' && Boolean(o.packerId || o.assignedPackerId))
    ).length;

    const packingOver48h = activeOrders.filter((o) => isPackingOver48Hours(o)).length;

    const readyToBill = activeOrders.filter(
      (o) => o.status === 'PACKED' && !o.busyInvoiceNumber
    ).length;

    const billsPending = activeOrders.filter(
      (o) => o.status === 'BILLING_IN_PROGRESS' || (o.status === 'PACKED' && !o.busyInvoiceNumber)
    ).length;

    const deliveryAssignPending = activeOrders.filter(
      (o) =>
        (o.status === 'BILLED_DISPATCHED' || (Boolean(o.busyInvoiceNumber) && o.status === 'PACKED')) &&
        !o.deliveryBoyId
    ).length;

    const outForDelivery = activeOrders.filter((o) => o.status === 'OUT_FOR_DELIVERY').length;

    const deliveryFailed = activeOrders.filter(
      (o) => o.status === 'FAILED_DELIVERY' || o.status === 'PARTIALLY_DELIVERED'
    ).length;

    const completedOrders = activeOrders.filter((o) => o.status === 'DELIVERED').length;

    const pendingPayments =
      payments.filter(
        (p) =>
          p.status === 'PENDING_APPROVAL' ||
          p.verificationStatus === 'PENDING_APPROVAL' ||
          p.verificationStatus === 'PENDING_VERIFICATION' ||
          p.verificationStatus === 'UNDER_VERIFICATION'
      ).length +
      salesmanCollectionEntries.filter((c) => c.verificationStatus === 'PENDING_VERIFICATION').length +
      deliveryCollectionEntries.filter((c) => c.verificationStatus === 'PENDING_VERIFICATION').length +
      cashHandoverRecords.filter((h) => h.status !== 'VERIFIED').length;

    const todayIso = new Date().toISOString().slice(0, 10);
    const activeFieldStaff = users.filter((u) => (u.role === 'SALESMAN' || u.role === 'DELIVERY_BOY') && u.status === 'ACTIVE');
    const verifiedClosingStaffToday = new Set(
      deliveryDayClosings
        .filter((dc) => dc.date === todayIso && dc.status === 'VERIFIED_BY_ADMIN')
        .map((dc) => dc.deliveryBoyId)
    );
    const unverifiedClosings = deliveryDayClosings.filter(
      (dc) => dc.status !== 'VERIFIED_BY_ADMIN'
    ).length;
    const employeeClosingPending = Math.max(
      unverifiedClosings,
      activeFieldStaff.filter((u) => !verifiedClosingStaffToday.has(u.id)).length
    );

    const pendingComplaints = complaints.filter(
      (c) => !['RESOLVED', 'CLOSED', 'REJECTED'].includes(c.status)
    ).length;

    return {
      pendingSalesOrders,
      packingInProgress,
      packingOver48h,
      readyToBill,
      billsPending,
      deliveryAssignPending,
      outForDelivery,
      deliveryFailed,
      completedOrders,
      pendingPayments,
      employeeClosingPending,
      pendingComplaints,
    };
  }, [
    activeOrders,
    payments,
    salesmanCollectionEntries,
    deliveryCollectionEntries,
    cashHandoverRecords,
    users,
    deliveryDayClosings,
    complaints,
  ]);

  // CHART DATA 1, 2, 4: DAILY ORDERS, PACKING VS BILLING, DAILY COLLECTION
  const daysAxis = useMemo(() => getLastNDays(chartDays), [chartDays]);

  const dailyMetrics = useMemo(() => {
    const orderByDay = new Map<string, number>();
    const packedByDay = new Map<string, number>();
    const billedByDay = new Map<string, number>();
    const colByDay = new Map<string, number>();

    for (const o of activeOrders) {
      if (o.status === 'CANCELLED') continue;
      const cDay = (o.createdAt || '').slice(0, 10);
      if (cDay) orderByDay.set(cDay, (orderByDay.get(cDay) || 0) + 1);
      const pDay = (o.packingCompletedAt || o.packedAt || '').slice(0, 10);
      if (pDay) packedByDay.set(pDay, (packedByDay.get(pDay) || 0) + 1);
      const bDay = (o.busyInvoiceDate || o.updatedAt || '').slice(0, 10);
      if (bDay && o.busyInvoiceNumber) billedByDay.set(bDay, (billedByDay.get(bDay) || 0) + 1);
    }

    for (const p of payments) {
      if (p.status === 'REJECTED' || p.status === 'FAILED' || p.status === 'REVERSED') continue;
      const d = (p.paymentDate || p.timestamp || '').slice(0, 10);
      if (d) colByDay.set(d, (colByDay.get(d) || 0) + Number(p.amount || 0));
    }

    return daysAxis.map((d) => ({
      ...d,
      orders: orderByDay.get(d.iso) || 0,
      packed: packedByDay.get(d.iso) || 0,
      billed: billedByDay.get(d.iso) || 0,
      collection: Math.round(colByDay.get(d.iso) || 0),
    }));
  }, [activeOrders, payments, daysAxis]);

  // CHART DATA 3: DELIVERY PERFORMANCE
  const deliveryStats = useMemo(() => {
    const delivered = activeOrders.filter((o) => o.status === 'DELIVERED').length;
    const out = activeOrders.filter((o) => o.status === 'OUT_FOR_DELIVERY').length;
    const scheduled = activeOrders.filter((o) => o.status === 'DELIVERY_SCHEDULED').length;
    const ready = activeOrders.filter((o) => o.status === 'BILLED_DISPATCHED' && !o.deliveryBoyId).length;
    const failed = activeOrders.filter((o) => o.status === 'FAILED_DELIVERY' || o.status === 'PARTIALLY_DELIVERED').length;
    const total = Math.max(1, delivered + out + scheduled + ready + failed);
    const successRate = delivered + failed > 0 ? Math.round((delivered / (delivered + failed)) * 100) : 100;
    return {
      total,
      successRate,
      rows: [
        { label: 'Delivered Completed', value: delivered, color: '#0F9D91' },
        { label: 'Out for Delivery', value: out, color: '#315FEA' },
        { label: 'Delivery Assigned', value: scheduled, color: '#0284C7' },
        { label: 'Awaiting Assignment', value: ready, color: '#D97706' },
        { label: 'Delivery Failed / Partial', value: failed, color: '#DC2626' },
      ],
    };
  }, [activeOrders]);

  // CHART DATA 5: CASH VS ONLINE PAYMENTS
  const paymentMix = useMemo(() => {
    let cash = 0;
    let upi = 0;
    let bank = 0;
    let cheque = 0;
    for (const p of payments) {
      if (p.status === 'REJECTED' || p.status === 'FAILED' || p.status === 'REVERSED') continue;
      const amt = Number(p.amount || 0);
      if (p.mode === 'CASH') cash += amt;
      else if (p.mode === 'CHEQUE') cheque += amt;
      else if (p.mode === 'BANK_TRANSFER' || p.mode === 'NETBANKING') bank += amt;
      else upi += amt;
    }
    const total = Math.max(1, cash + upi + bank + cheque);
    const online = upi + bank;
    return {
      cash: Math.round(cash),
      upi: Math.round(upi),
      bank: Math.round(bank),
      cheque: Math.round(cheque),
      online: Math.round(online),
      total: Math.round(cash + upi + bank + cheque),
      segments: [
        { label: 'Cash', amount: Math.round(cash), pct: Math.round((cash / total) * 100), color: '#0F9D91' },
        { label: 'UPI / QR', amount: Math.round(upi), pct: Math.round((upi / total) * 100), color: '#315FEA' },
        { label: 'Bank / NEFT', amount: Math.round(bank), pct: Math.round((bank / total) * 100), color: '#6366F1' },
        { label: 'Cheque', amount: Math.round(cheque), pct: Math.round((cheque / total) * 100), color: '#D97706' },
      ],
    };
  }, [payments]);

  // CHART DATA 7: OUTSTANDING AGEING BUCKETS
  const ageingChart = useMemo(() => {
    const t = recoveryTotals || {
      totalOutstanding: 0,
      totalOverdue: 0,
      notDue: 0,
      d0_7: 0,
      d8_15: 0,
      d16_30: 0,
      d31_60: 0,
      d60Plus: 0,
    };
    const items = [
      { label: 'Not Due', value: t.notDue, color: '#0F9D91' },
      { label: '0–7d', value: t.d0_7, color: '#315FEA' },
      { label: '8–15d', value: t.d8_15, color: '#6366F1' },
      { label: '16–30d', value: t.d16_30, color: '#D97706' },
      { label: '31–60d', value: t.d31_60, color: '#EA580C' },
      { label: '60+d', value: t.d60Plus, color: '#DC2626' },
    ];
    const maxVal = Math.max(1, ...items.map((i) => i.value));
    return { totals: t, items, maxVal };
  }, [recoveryTotals]);

  // CHART DATA 8: MONTHLY EXPENSES (6 MONTHS)
  const monthlyExpenses = useMemo(() => {
    const months = getLast6Months();
    const map = new Map<string, { approved: number; pending: number }>();
    months.forEach((m) => map.set(m.ym, { approved: 0, pending: 0 }));

    for (const ex of staffExpenses) {
      if (ex.status === 'REJECTED') continue;
      const ym = (ex.date || ex.createdAt || '').slice(0, 7);
      const slot = map.get(ym);
      if (!slot) continue;
      const amt = Number(ex.approvedAmount ?? ex.amount ?? 0);
      if (['APPROVED', 'REIMBURSED', 'SETTLED'].includes(ex.status)) {
        slot.approved += amt;
      } else {
        slot.pending += Number(ex.amount || 0);
      }
    }
    const rows = months.map((m) => {
      const slot = map.get(m.ym) || { approved: 0, pending: 0 };
      return { ...m, approved: Math.round(slot.approved), pending: Math.round(slot.pending), total: Math.round(slot.approved + slot.pending) };
    });
    const maxVal = Math.max(1, ...rows.map((r) => r.total));
    const totalAll = rows.reduce((s, r) => s + r.total, 0);
    return { rows, maxVal, totalAll };
  }, [staffExpenses]);

  const kpiCards: Array<{
    key: string;
    label: string;
    value: number;
    hint: string;
    tone: 'navy' | 'blue' | 'amber' | 'teal' | 'emerald' | 'red' | 'purple';
    icon: React.ReactNode;
    onClick: () => void;
  }> = [
    {
      key: 'pending_sales',
      label: 'Pending Sales Orders',
      value: kpis.pendingSalesOrders,
      hint: 'Unclaimed new orders',
      tone: 'amber',
      icon: <ClipboardList className="w-4 h-4" />,
      onClick: () => onOpenWorkflowSection('BL_ORDERS', 'BL_ORD_ALL', 'NEW_PENDING'),
    },
    {
      key: 'packing_progress',
      label: 'Packing In Progress',
      value: kpis.packingInProgress,
      hint: 'Active packer queues',
      tone: 'blue',
      icon: <Package className="w-4 h-4" />,
      onClick: () => onOpenWorkflowSection('BL_PACKING', 'BL_PACK_COORD', 'PACKING_IN_PROGRESS'),
    },
    {
      key: 'packing_48h',
      label: 'Packing Over 48 Hours',
      value: kpis.packingOver48h,
      hint: kpis.packingOver48h > 0 ? 'Immediate escalation' : 'All within SLA',
      tone: kpis.packingOver48h > 0 ? 'red' : 'emerald',
      icon: <AlertTriangle className="w-4 h-4" />,
      onClick: () => onOpenWorkflowSection('BL_PACKING', 'BL_PACK_OVERDUE', 'PACKING_IN_PROGRESS'),
    },
    {
      key: 'ready_to_bill',
      label: 'Ready to Bill',
      value: kpis.readyToBill,
      hint: 'Packed & awaiting bill',
      tone: 'teal',
      icon: <PackageCheck className="w-4 h-4" />,
      onClick: () => onOpenWorkflowSection('BL_BILLING', 'BL_BILL_READY', 'PACKED_BILL_PENDING'),
    },
    {
      key: 'bills_pending',
      label: 'Bills Pending',
      value: kpis.billsPending,
      hint: 'Invoice pending',
      tone: 'amber',
      icon: <FileText className="w-4 h-4" />,
      onClick: () => onOpenWorkflowSection('BL_BILLING', 'BL_BILL_READY', 'BILLING_IN_PROGRESS'),
    },
    {
      key: 'delivery_assign',
      label: 'Delivery Assignment Pending',
      value: kpis.deliveryAssignPending,
      hint: 'Billed, unassigned',
      tone: 'purple',
      icon: <Truck className="w-4 h-4" />,
      onClick: () => onOpenWorkflowSection('BL_DELIVERY', 'BL_DEL_ASSIGN', 'READY_FOR_DELIVERY'),
    },
    {
      key: 'out_for_delivery',
      label: 'Out for Delivery',
      value: kpis.outForDelivery,
      hint: 'Live on road',
      tone: 'blue',
      icon: <Truck className="w-4 h-4" />,
      onClick: () => onOpenWorkflowSection('BL_DELIVERY', 'BL_DEL_TRACK', 'OUT_FOR_DELIVERY'),
    },
    {
      key: 'delivery_failed',
      label: 'Delivery Failed',
      value: kpis.deliveryFailed,
      hint: 'Needs retry / return',
      tone: kpis.deliveryFailed > 0 ? 'red' : 'navy',
      icon: <XCircle className="w-4 h-4" />,
      onClick: () => onOpenWorkflowSection('BL_DELIVERY', 'BL_DEL_FAILED', 'ISSUES_HOLD'),
    },
    {
      key: 'completed',
      label: 'Completed Orders',
      value: kpis.completedOrders,
      hint: 'Delivered & closed',
      tone: 'emerald',
      icon: <CheckCircle2 className="w-4 h-4" />,
      onClick: () => onOpenWorkflowSection('BL_DELIVERY', 'BL_DEL_DONE', 'DELIVERED_COMPLETED'),
    },
    {
      key: 'pay_verify',
      label: 'Payment Verification Pending',
      value: kpis.pendingPayments,
      hint: 'Cash / UPI / Cheque',
      tone: kpis.pendingPayments > 0 ? 'amber' : 'emerald',
      icon: <IndianRupee className="w-4 h-4" />,
      onClick: () => onNavigateMenu('BL_COLLECTION', 'BL_COL_STAFF'),
    },
    {
      key: 'emp_closing',
      label: 'Employee Closing Pending',
      value: kpis.employeeClosingPending,
      hint: 'Salesman & Delivery',
      tone: kpis.employeeClosingPending > 0 ? 'amber' : 'emerald',
      icon: <Wallet className="w-4 h-4" />,
      onClick: () => onNavigateMenu('BL_DAILY_CLOSING', 'BL_DC_VERIFY'),
    },
    {
      key: 'complaints',
      label: 'Pending Complaints',
      value: kpis.pendingComplaints,
      hint: 'Open shop tickets',
      tone: kpis.pendingComplaints > 0 ? 'red' : 'navy',
      icon: <MessageSquareWarning className="w-4 h-4" />,
      onClick: () => onNavigateMenu('BL_SUPPORT', 'BL_SUP_COMPLAINTS'),
    },
  ];

  const toneIconStyle: Record<string, string> = {
    navy: 'bg-[#111C35]/8 text-[#111C35]',
    blue: 'bg-[#315FEA]/10 text-[#315FEA]',
    amber: 'bg-amber-50 text-amber-700',
    teal: 'bg-[#0F9D91]/10 text-[#0F9D91]',
    emerald: 'bg-emerald-50 text-emerald-700',
    red: 'bg-rose-50 text-rose-700',
    purple: 'bg-purple-50 text-purple-700',
  };

  const maxDailyOrders = Math.max(1, ...dailyMetrics.map((d) => d.orders));
  const maxPackBill = Math.max(1, ...dailyMetrics.map((d) => Math.max(d.packed, d.billed)));
  const maxDailyCol = Math.max(1, ...dailyMetrics.map((d) => d.collection));

  return (
    <div className="space-y-5 text-xs">
      {/* EXECUTIVE HEADER BAR */}
      <div className="bg-white border border-[#E5EAF1] rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-[#18243A]">
            Biller Executive Command Dashboard
          </h1>
          <p className="text-xs text-[#718096] mt-0.5">
            Live order pipeline, warehouse packing SLAs, daily collections, outstanding recovery &amp; staff activity across Monika Industries.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#E5EAF1] bg-[#F5F7FB] p-0.5">
            {([7, 14, 30] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setChartDays(d)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                  chartDays === d ? 'bg-[#111C35] text-white' : 'text-[#718096] hover:text-[#18243A]'
                }`}
              >
                {d}D
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowAlertsDrawer((v) => !v)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              showAlertsDrawer
                ? 'bg-[#111C35] text-white border-[#111C35]'
                : 'bg-white border-[#E5EAF1] text-[#18243A] hover:border-[#315FEA]'
            }`}
          >
            <BellRing className="w-3.5 h-3.5 text-rose-600" />
            <span>Exception Alerts</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              await Promise.all([refreshBootstrap(), loadLiveFeeds()]);
              onNotify('Dashboard synced with latest live database records.');
            }}
            className="px-3 py-1.5 rounded-lg border border-[#E5EAF1] bg-white hover:bg-[#F5F7FB] text-[#18243A] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingLive ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>
        </div>
      </div>

      {/* 10 QUICK ACTION SHORTCUTS */}
      <div className="bg-white border border-[#E5EAF1] rounded-xl p-3">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#718096] px-1 mb-2">
          Quick Action Shortcuts
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2">
          <button
            type="button"
            onClick={onOpenCreateOrder}
            className="px-2.5 py-2 rounded-lg bg-[#315FEA] hover:bg-[#244FD4] text-white font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors text-[11px]"
          >
            <Plus className="w-4 h-4" />
            <span className="truncate max-w-full">Create Order</span>
          </button>
          <button
            type="button"
            onClick={onOpenPaymentIn}
            className="px-2.5 py-2 rounded-lg bg-[#0F9D91] hover:bg-[#0B8278] text-white font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors text-[11px]"
          >
            <IndianRupee className="w-4 h-4" />
            <span className="truncate max-w-full">Payment In</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenWorkflowSection('BL_ORDERS', 'BL_ORD_ALL', 'NEW_PENDING')}
            className="px-2.5 py-2 rounded-lg bg-[#F5F7FB] hover:bg-[#E5EAF1]/70 border border-[#E5EAF1] text-[#18243A] font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors text-[11px]"
          >
            <ClipboardList className="w-4 h-4 text-[#315FEA]" />
            <span className="truncate max-w-full">Sales Orders</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenWorkflowSection('BL_PACKING', 'BL_PACK_COORD', 'PACKING_IN_PROGRESS')}
            className="px-2.5 py-2 rounded-lg bg-[#F5F7FB] hover:bg-[#E5EAF1]/70 border border-[#E5EAF1] text-[#18243A] font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors text-[11px]"
          >
            <Package className="w-4 h-4 text-[#315FEA]" />
            <span className="truncate max-w-full">Packing</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenWorkflowSection('BL_BILLING', 'BL_BILL_READY', 'PACKED_BILL_PENDING')}
            className="px-2.5 py-2 rounded-lg bg-[#F5F7FB] hover:bg-[#E5EAF1]/70 border border-[#E5EAF1] text-[#18243A] font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors text-[11px]"
          >
            <FileText className="w-4 h-4 text-[#0F9D91]" />
            <span className="truncate max-w-full">Ready to Bill</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenWorkflowSection('BL_DELIVERY', 'BL_DEL_ASSIGN', 'READY_FOR_DELIVERY')}
            className="px-2.5 py-2 rounded-lg bg-[#F5F7FB] hover:bg-[#E5EAF1]/70 border border-[#E5EAF1] text-[#18243A] font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors text-[11px]"
          >
            <Truck className="w-4 h-4 text-[#111C35]" />
            <span className="truncate max-w-full">Delivery Assign</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigateMenu('BL_SHOPKEEPERS', 'BL_SHOP_LIST');
              onOpenShopSubTab('RECOVERY_CREDIT');
            }}
            className="px-2.5 py-2 rounded-lg bg-[#F5F7FB] hover:bg-[#E5EAF1]/70 border border-[#E5EAF1] text-[#18243A] font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors text-[11px]"
          >
            <ShieldAlert className="w-4 h-4 text-rose-600" />
            <span className="truncate max-w-full">Outstanding</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigateMenu('BL_SHOPKEEPERS', 'BL_SHOP_LIST');
              onOpenShopSubTab('WORKSPACE');
            }}
            className="px-2.5 py-2 rounded-lg bg-[#F5F7FB] hover:bg-[#E5EAF1]/70 border border-[#E5EAF1] text-[#18243A] font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors text-[11px]"
          >
            <Search className="w-4 h-4 text-[#315FEA]" />
            <span className="truncate max-w-full">Shop Search</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateMenu('BL_COLLECTION', 'BL_COL_STAFF')}
            className="px-2.5 py-2 rounded-lg bg-[#F5F7FB] hover:bg-[#E5EAF1]/70 border border-[#E5EAF1] text-[#18243A] font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors text-[11px]"
          >
            <Wallet className="w-4 h-4 text-[#0F9D91]" />
            <span className="truncate max-w-full">Collection Verif.</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateMenu('BL_EXPENSE_APPROVALS', 'BL_EXP_APP_PENDING')}
            className="px-2.5 py-2 rounded-lg bg-[#F5F7FB] hover:bg-[#E5EAF1]/70 border border-[#E5EAF1] text-[#18243A] font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors text-[11px]"
          >
            <Store className="w-4 h-4 text-amber-700" />
            <span className="truncate max-w-full">Expenses</span>
          </button>
        </div>
      </div>

      {/* OPTIONAL EXPANDABLE EXCEPTION ALERT CENTER */}
      {showAlertsDrawer && (
        <BillerExceptionAlertsPanel
          onNavigateMenu={(mk) => onNavigateMenu(mk, '')}
          onOpenOrderTimeline={onOpenOrderTimeline}
          onNotify={onNotify}
        />
      )}

      {/* 12 CLICKABLE KPI CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
        {kpiCards.map((card) => {
          const isAlertRed = card.key === 'packing_48h' && card.value > 0;
          return (
            <button
              key={card.key}
              type="button"
              onClick={card.onClick}
              className={`text-left rounded-xl p-3.5 border transition-all cursor-pointer group ${
                isAlertRed
                  ? 'bg-rose-50/70 border-rose-300 hover:border-rose-500'
                  : 'bg-white border-[#E5EAF1] hover:border-[#315FEA]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${toneIconStyle[card.tone]}`}>
                  {card.icon}
                </div>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#718096] opacity-50 group-hover:opacity-100 group-hover:text-[#315FEA] transition-opacity" />
              </div>
              <div
                className={`mt-3 text-2xl font-bold tracking-tight tabular-nums ${
                  isAlertRed ? 'text-rose-700' : 'text-[#18243A]'
                }`}
              >
                {card.value.toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] font-semibold text-[#18243A] mt-0.5 leading-snug">
                {card.label}
              </div>
              <div className={`text-[10px] mt-0.5 ${isAlertRed ? 'text-rose-700 font-semibold' : 'text-[#718096]'}`}>
                {card.hint}
              </div>
            </button>
          );
        })}
      </div>

      {/* 8 REAL FUNCTIONAL GRAPHS (2-COLUMN RESPONSIVE GRID) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* GRAPH 1: DAILY ORDERS */}
        <div className="bg-white border border-[#E5EAF1] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#18243A]">1. Daily Orders ({chartDays} Days)</h3>
              <p className="text-[11px] text-[#718096]">
                Total: <strong className="text-[#18243A] tabular-nums">{dailyMetrics.reduce((s, d) => s + d.orders, 0)}</strong> active orders placed
              </p>
            </div>
            {hoveredDayIdx !== null && dailyMetrics[hoveredDayIdx] && (
              <span className="text-[11px] font-mono font-semibold text-[#315FEA] tabular-nums">
                {dailyMetrics[hoveredDayIdx].label}: {dailyMetrics[hoveredDayIdx].orders} orders
              </span>
            )}
          </div>
          <div className="h-44 flex items-end gap-1 pt-4 border-b border-[#E5EAF1] pb-1">
            {dailyMetrics.map((d, idx) => {
              const hPct = Math.max(4, Math.round((d.orders / maxDailyOrders) * 100));
              return (
                <div
                  key={d.iso}
                  onMouseEnter={() => setHoveredDayIdx(idx)}
                  onMouseLeave={() => setHoveredDayIdx(null)}
                  className="flex-1 flex flex-col items-center justify-end h-full group cursor-pointer"
                  title={`${d.label}: ${d.orders} orders`}
                >
                  <span className="text-[9px] font-mono text-[#718096] mb-1 tabular-nums">
                    {d.orders > 0 ? d.orders : ''}
                  </span>
                  <div
                    className={`w-full max-w-[26px] rounded-t-md transition-colors ${
                      hoveredDayIdx === idx ? 'bg-[#111C35]' : 'bg-[#315FEA]'
                    }`}
                    style={{ height: `${hPct}%` }}
                  />
                </div>
              );
            })}
          </div>
          <div className="flex justify-between text-[10px] font-mono text-[#718096]">
            <span>{dailyMetrics[0]?.label}</span>
            <span>{dailyMetrics[Math.floor(dailyMetrics.length / 2)]?.label}</span>
            <span>{dailyMetrics[dailyMetrics.length - 1]?.label}</span>
          </div>
        </div>

        {/* GRAPH 2: PACKING VS BILLING */}
        <div className="bg-white border border-[#E5EAF1] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#18243A]">2. Packing vs Billing Throughput</h3>
              <p className="text-[11px] text-[#718096]">
                Packed: <strong className="text-[#315FEA] tabular-nums">{dailyMetrics.reduce((s, d) => s + d.packed, 0)}</strong> · Billed:{' '}
                <strong className="text-[#0F9D91] tabular-nums">{dailyMetrics.reduce((s, d) => s + d.billed, 0)}</strong>
              </p>
            </div>
            <div className="flex items-center gap-3 text-[10px] font-semibold text-[#718096]">
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-xs bg-[#315FEA]" /> Packed</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-xs bg-[#0F9D91]" /> Billed</span>
            </div>
          </div>
          <div className="h-44 flex items-end gap-1 pt-4 border-b border-[#E5EAF1] pb-1">
            {dailyMetrics.map((d) => {
              const pH = Math.max(3, Math.round((d.packed / maxPackBill) * 100));
              const bH = Math.max(3, Math.round((d.billed / maxPackBill) * 100));
              return (
                <div
                  key={d.iso}
                  className="flex-1 flex items-end justify-center gap-0.5 h-full"
                  title={`${d.label} — Packed: ${d.packed}, Billed: ${d.billed}`}
                >
                  <div className="w-2.5 bg-[#315FEA] rounded-t-xs" style={{ height: `${pH}%` }} />
                  <div className="w-2.5 bg-[#0F9D91] rounded-t-xs" style={{ height: `${bH}%` }} />
                </div>
              );
            })}
          </div>
          <div className="flex justify-between text-[10px] font-mono text-[#718096]">
            <span>{dailyMetrics[0]?.label}</span>
            <span>{dailyMetrics[Math.floor(dailyMetrics.length / 2)]?.label}</span>
            <span>{dailyMetrics[dailyMetrics.length - 1]?.label}</span>
          </div>
        </div>

        {/* GRAPH 3: DELIVERY PERFORMANCE */}
        <div className="bg-white border border-[#E5EAF1] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#18243A]">3. Delivery Performance Breakdown</h3>
              <p className="text-[11px] text-[#718096]">Live dispatch, transit &amp; completion ratio</p>
            </div>
            <div className="text-right">
              <div className="text-lg font-bold text-[#0F9D91] tabular-nums">{deliveryStats.successRate}%</div>
              <div className="text-[10px] text-[#718096]">Success Rate</div>
            </div>
          </div>
          <div className="space-y-2.5 pt-1">
            {deliveryStats.rows.map((r) => {
              const pct = Math.round((r.value / deliveryStats.total) * 100);
              return (
                <div key={r.label} className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="font-semibold text-[#18243A]">{r.label}</span>
                    <span className="font-mono font-bold text-[#18243A] tabular-nums">
                      {r.value} <span className="text-[#718096] font-normal">({pct}%)</span>
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#F5F7FB] overflow-hidden">
                    <div className="h-full rounded-full transition-all" style={{ width: `${Math.max(r.value > 0 ? 3 : 0, pct)}%`, backgroundColor: r.color }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* GRAPH 4: DAILY COLLECTION */}
        <div className="bg-white border border-[#E5EAF1] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#18243A]">4. Daily Collection Trend ({chartDays} Days)</h3>
              <p className="text-[11px] text-[#718096]">
                Period Total: <strong className="text-[#0F9D91] tabular-nums">{formatInr(dailyMetrics.reduce((s, d) => s + d.collection, 0))}</strong>
              </p>
            </div>
            {hoveredColIdx !== null && dailyMetrics[hoveredColIdx] && (
              <span className="text-[11px] font-mono font-semibold text-[#0F9D91] tabular-nums">
                {dailyMetrics[hoveredColIdx].label}: {formatInr(dailyMetrics[hoveredColIdx].collection)}
              </span>
            )}
          </div>
          <div className="h-44 flex items-end gap-1 pt-4 border-b border-[#E5EAF1] pb-1">
            {dailyMetrics.map((d, idx) => {
              const hPct = Math.max(3, Math.round((d.collection / maxDailyCol) * 100));
              return (
                <div
                  key={d.iso}
                  onMouseEnter={() => setHoveredColIdx(idx)}
                  onMouseLeave={() => setHoveredColIdx(null)}
                  className="flex-1 flex flex-col items-center justify-end h-full cursor-pointer"
                  title={`${d.label}: ${formatInr(d.collection)}`}
                >
                  <div
                    className={`w-full max-w-[26px] rounded-t-md transition-colors ${
                      hoveredColIdx === idx ? 'bg-[#111C35]' : 'bg-[#0F9D91]'
                    }`}
                    style={{ height: `${hPct}%` }}
                  />
                </div>
              );
            })}
          </div>
          <div className="flex justify-between text-[10px] font-mono text-[#718096]">
            <span>{dailyMetrics[0]?.label}</span>
            <span>{dailyMetrics[Math.floor(dailyMetrics.length / 2)]?.label}</span>
            <span>{dailyMetrics[dailyMetrics.length - 1]?.label}</span>
          </div>
        </div>

        {/* GRAPH 5: CASH VS ONLINE PAYMENTS */}
        <div className="bg-white border border-[#E5EAF1] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#18243A]">5. Cash vs Online Payment Mix</h3>
              <p className="text-[11px] text-[#718096]">
                Total Recorded: <strong className="text-[#18243A] tabular-nums">{formatInr(paymentMix.total)}</strong>
              </p>
            </div>
            <div className="text-right font-mono text-[11px] tabular-nums">
              <span className="text-[#0F9D91] font-bold">Cash {Math.round((paymentMix.cash / Math.max(1, paymentMix.total)) * 100)}%</span>
              <span className="text-[#718096] mx-1.5">/</span>
              <span className="text-[#315FEA] font-bold">Online {Math.round((paymentMix.online / Math.max(1, paymentMix.total)) * 100)}%</span>
            </div>
          </div>
          {/* Stacked Horizontal Bar */}
          <div className="h-4 w-full rounded-lg bg-[#F5F7FB] overflow-hidden flex">
            {paymentMix.segments.map((seg) =>
              seg.amount > 0 ? (
                <div
                  key={seg.label}
                  style={{ width: `${Math.max(2, seg.pct)}%`, backgroundColor: seg.color }}
                  title={`${seg.label}: ${formatInr(seg.amount)} (${seg.pct}%)`}
                />
              ) : null
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            {paymentMix.segments.map((seg) => (
              <div key={seg.label} className="rounded-lg bg-[#F5F7FB] border border-[#E5EAF1] p-2.5">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[#718096]">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: seg.color }} />
                  <span>{seg.label}</span>
                </div>
                <div className="font-mono font-bold text-sm text-[#18243A] mt-1 tabular-nums">
                  {formatInr(seg.amount)}
                </div>
                <div className="text-[10px] font-mono text-[#718096] tabular-nums">{seg.pct}%</div>
              </div>
            ))}
          </div>
        </div>

        {/* GRAPH 6: EMPLOYEE PERFORMANCE */}
        <div className="bg-white border border-[#E5EAF1] rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#18243A]">6. Employee Performance</h3>
              <p className="text-[11px] text-[#718096]">Live throughput by role</p>
            </div>
            <div className="inline-flex rounded-lg border border-[#E5EAF1] bg-[#F5F7FB] p-0.5 text-[10px] font-semibold">
              {(['SALESMAN', 'PACKER', 'DELIVERY'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setPerfRoleTab(r)}
                  className={`px-2 py-1 rounded-md cursor-pointer ${
                    perfRoleTab === r ? 'bg-[#315FEA] text-white' : 'text-[#718096]'
                  }`}
                >
                  {r === 'SALESMAN' ? 'Salesmen' : r === 'PACKER' ? 'Packers' : 'Delivery'}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2.5">
            {perfRoleTab === 'SALESMAN' &&
              (empPerf?.salesmanPerf || []).slice(0, 5).map((s) => {
                const maxO = Math.max(1, ...(empPerf?.salesmanPerf || []).map((x) => x.totalOrders));
                const pct = Math.round((s.totalOrders / maxO) * 100);
                return (
                  <div key={s.employeeId} className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="font-semibold text-[#18243A] truncate">{s.name}</span>
                      <span className="font-mono tabular-nums text-[#18243A]">
                        <strong>{s.totalOrders}</strong> ord · <span className="text-[#0F9D91]">{formatInr(s.totalOrderValue)}</span>
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#F5F7FB] overflow-hidden">
                      <div className="h-full bg-[#315FEA] rounded-full" style={{ width: `${Math.max(4, pct)}%` }} />
                    </div>
                  </div>
                );
              })}
            {perfRoleTab === 'PACKER' &&
              (empPerf?.packerPerf || []).slice(0, 5).map((p) => {
                const maxP = Math.max(1, ...(empPerf?.packerPerf || []).map((x) => x.packedOrders));
                const pct = Math.round((p.packedOrders / maxP) * 100);
                return (
                  <div key={p.employeeId} className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="font-semibold text-[#18243A] truncate">{p.name}</span>
                      <span className="font-mono tabular-nums text-[#18243A]">
                        <strong>{p.packedOrders}</strong> packed · {p.avgPackingMinutes}m avg · {p.accuracyRate}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#F5F7FB] overflow-hidden">
                      <div className="h-full bg-[#0F9D91] rounded-full" style={{ width: `${Math.max(4, pct)}%` }} />
                    </div>
                  </div>
                );
              })}
            {perfRoleTab === 'DELIVERY' &&
              (empPerf?.deliveryPerf || []).slice(0, 5).map((d) => {
                const maxD = Math.max(1, ...(empPerf?.deliveryPerf || []).map((x) => x.assignedOrders));
                const pct = Math.round((d.deliveredOrders / maxD) * 100);
                return (
                  <div key={d.employeeId} className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="font-semibold text-[#18243A] truncate">{d.name}</span>
                      <span className="font-mono tabular-nums text-[#18243A]">
                        <strong>{d.deliveredOrders}</strong>/{d.assignedOrders} · {d.successRate}% success
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#F5F7FB] overflow-hidden">
                      <div className="h-full bg-[#111C35] rounded-full" style={{ width: `${Math.max(4, pct)}%` }} />
                    </div>
                  </div>
                );
              })}
            {!empPerf && (
              <div className="py-6 text-center text-[#718096]">Loading employee performance metrics...</div>
            )}
          </div>
        </div>

        {/* GRAPH 7: OUTSTANDING TREND (6-BUCKET AGEING) */}
        <div className="bg-white border border-[#E5EAF1] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#18243A]">7. Outstanding &amp; Overdue Ageing</h3>
              <p className="text-[11px] text-[#718096]">
                Total Due: <strong className="text-[#18243A] tabular-nums">{formatInr(ageingChart.totals.totalOutstanding)}</strong> · Overdue:{' '}
                <strong className="text-rose-700 tabular-nums">{formatInr(ageingChart.totals.totalOverdue)}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onNavigateMenu('BL_SHOPKEEPERS', 'BL_SHOP_LIST');
                onOpenShopSubTab('RECOVERY_CREDIT');
              }}
              className="text-[11px] font-semibold text-[#315FEA] hover:underline cursor-pointer"
            >
              Open Ageing →
            </button>
          </div>
          <div className="h-40 flex items-end gap-2.5 pt-4 border-b border-[#E5EAF1] pb-1">
            {ageingChart.items.map((b) => {
              const hPct = Math.max(b.value > 0 ? 8 : 3, Math.round((b.value / ageingChart.maxVal) * 100));
              return (
                <div key={b.label} className="flex-1 flex flex-col items-center justify-end h-full" title={`${b.label}: ${formatInr(b.value)}`}>
                  <span className="text-[9px] font-mono text-[#718096] mb-1 tabular-nums">
                    {b.value >= 1000 ? `${Math.round(b.value / 1000)}k` : b.value > 0 ? b.value : '0'}
                  </span>
                  <div className="w-full max-w-[34px] rounded-t-md" style={{ height: `${hPct}%`, backgroundColor: b.color }} />
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-6 text-center text-[10px] font-semibold text-[#718096]">
            {ageingChart.items.map((b) => (
              <span key={b.label}>{b.label}</span>
            ))}
          </div>
        </div>

        {/* GRAPH 8: MONTHLY EXPENSES */}
        <div className="bg-white border border-[#E5EAF1] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#18243A]">8. Monthly Expenses (6 Months)</h3>
              <p className="text-[11px] text-[#718096]">
                6-Month Total: <strong className="text-[#18243A] tabular-nums">{formatInr(monthlyExpenses.totalAll)}</strong>
              </p>
            </div>
            <div className="flex items-center gap-3 text-[10px] font-semibold text-[#718096]">
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-xs bg-[#111C35]" /> Approved</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-xs bg-amber-500" /> Pending</span>
            </div>
          </div>
          <div className="h-40 flex items-end gap-3 pt-4 border-b border-[#E5EAF1] pb-1">
            {monthlyExpenses.rows.map((m) => {
              const appPct = Math.round((m.approved / monthlyExpenses.maxVal) * 100);
              const penPct = Math.round((m.pending / monthlyExpenses.maxVal) * 100);
              return (
                <div
                  key={m.ym}
                  className="flex-1 flex flex-col items-center justify-end h-full"
                  title={`${m.label} — Approved: ${formatInr(m.approved)}, Pending: ${formatInr(m.pending)}`}
                >
                  <span className="text-[9px] font-mono text-[#718096] mb-1 tabular-nums">
                    {m.total > 0 ? formatInr(m.total) : '₹0'}
                  </span>
                  <div className="w-full max-w-[34px] flex flex-col justify-end rounded-t-md overflow-hidden" style={{ height: `${Math.max(4, appPct + penPct)}%` }}>
                    {m.pending > 0 && <div className="w-full bg-amber-500" style={{ height: `${Math.round((m.pending / Math.max(1, m.total)) * 100)}%` }} />}
                    {m.approved > 0 && <div className="w-full bg-[#111C35]" style={{ height: `${Math.round((m.approved / Math.max(1, m.total)) * 100)}%` }} />}
                    {m.total === 0 && <div className="w-full h-full bg-[#E5EAF1]" />}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-6 text-center text-[10px] font-mono text-[#718096]">
            {monthlyExpenses.rows.map((m) => (
              <span key={m.ym}>{m.label}</span>
            ))}
          </div>
        </div>
      </div>

      {/* REAL-TIME EMPLOYEE ACTIVITY FEED */}
      <div className="bg-white border border-[#E5EAF1] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E5EAF1] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#18243A] flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#315FEA]" />
              <span>Real-Time Employee Activity Feed</span>
            </h3>
            <p className="text-[11px] text-[#718096]">
              Live actions across Salesmen, Packers, Delivery Boys &amp; Biller Desk — click any order link for the 17-Stage Lifecycle Timeline.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onNavigateMenu('BL_LIVE_TRACKING', 'BL_TRK_MAP');
                onOpenLiveActivitySubTab('ACTIVITY_CONTROL');
              }}
              className="px-3 py-1.5 rounded-lg bg-[#111C35] hover:bg-[#1a294d] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" />
              <span>Full Activity Control Centre</span>
            </button>
          </div>
        </div>
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="w-full text-left border-collapse tabular-nums">
            <thead className="bg-[#F5F7FB] border-b border-[#E5EAF1] text-[10px] font-semibold uppercase tracking-wider text-[#718096] sticky top-0">
              <tr>
                <th className="px-4 py-2.5">Timestamp</th>
                <th className="px-4 py-2.5">Employee &amp; Role</th>
                <th className="px-4 py-2.5">Action Performed</th>
                <th className="px-4 py-2.5">Shop / Order Link</th>
                <th className="px-4 py-2.5">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAF1]/70">
              {activities.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[#718096]">
                    No live employee activity records yet.
                  </td>
                </tr>
              ) : (
                activities.slice(0, 15).map((a) => (
                  <tr key={a.id} className="hover:bg-[#F5F7FB]/80">
                    <td className="px-4 py-2.5 whitespace-nowrap font-mono text-[11px] text-[#718096]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatDateTime(a.timestamp)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <div className="font-semibold text-[#18243A]">{a.employeeName}</div>
                      <div className="text-[10px] font-mono text-[#718096]">{a.employeeRole}</div>
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-[#18243A]">{a.actionPerformed}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      {a.orderId ? (
                        <button
                          type="button"
                          onClick={() => onOpenOrderTimeline(a.orderId!)}
                          className="font-mono font-bold text-[#315FEA] hover:underline cursor-pointer"
                        >
                          {a.orderNumber || a.orderId}
                        </button>
                      ) : (
                        <span className="text-[#718096]">{a.shopName || '—'}</span>
                      )}
                      {a.orderId && a.shopName && (
                        <div className="text-[10px] text-[#718096]">{a.shopName}</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-[#718096] max-w-xs truncate">
                      {a.reasonOrRemarks || (a.newStatus ? `Status → ${a.newStatus}` : '—')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

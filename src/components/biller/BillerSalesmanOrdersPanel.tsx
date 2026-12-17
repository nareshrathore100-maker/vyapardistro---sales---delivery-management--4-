import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  Clock,
  AlertTriangle,
  Package,
  FileText,
  Truck,
  CheckCircle2,
  XCircle,
  Search,
  RefreshCw,
  Eye,
  BarChart3,
  History,
  UserPlus,
  ChevronLeft,
  ChevronRight,
  ArrowLeft,
  Briefcase,
  Store,
  Camera,
  Monitor,
  ShieldCheck,
  RotateCcw,
  Loader2,
  MapPin,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Order } from '../../types';
import { erpApiFetch, formatDateTime, formatInr, getTodayIstIsoDate } from '../../utils/erpApi';
import { BillerMonitorOrderDetailModal } from './BillerMonitorOrderDetailModal';

type PrimaryMonitorTab = 'DAILY_REPORT' | 'PENDING_WORK' | 'HISTORY' | 'SALESMAN_PERFORMANCE';

type MonitorDatePreset = 'TODAY' | 'YESTERDAY' | 'LAST_7_DAYS' | 'THIS_MONTH' | 'CUSTOM';

type MonitorOrderSourceFilter =
  | 'ALL'
  | 'SALESMAN'
  | 'SHOPKEEPER_SELF'
  | 'PHOTO_HANDWRITTEN'
  | 'BILLER_CREATED';

type PendingWorkQueueId =
  | 'PENDING_PACKING'
  | 'PACKING_IN_PROGRESS'
  | 'PACKING_OVERDUE'
  | 'READY_TO_BILL'
  | 'BILLING_IN_PROGRESS'
  | 'DELIVERY_ASSIGNMENT_PENDING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERY_FAILED_PARTIAL';

type HistorySubTabId =
  | 'DELIVERED'
  | 'PACKING_COMPLETED'
  | 'BILLING_COMPLETED'
  | 'CANCELLED'
  | 'RETURNED'
  | 'ALL_HISTORY';

interface MonitorOrderRow {
  id: string;
  orderNumber: string;
  createdAt: string;
  createdDate: string;
  orderSource: 'SALESMAN' | 'SHOPKEEPER_SELF' | 'PHOTO_HANDWRITTEN' | 'BILLER_CREATED';
  orderSourceLabel: string;
  createdByRole: string;
  createdByName: string;
  retailerId: string;
  retailerName: string;
  retailerPhone: string;
  village: string;
  beatId: string;
  beatName: string;
  salesmanId: string;
  salesmanName: string;
  isSalesmanLinked: boolean;
  canonicalStage: PendingWorkQueueId | 'DELIVERED' | 'CANCELLED' | 'RETURNED';
  stageLabel: string;
  rawStatus: string;
  isPendingActive: boolean;
  isOverdue: boolean;
  pendingSinceIso: string | null;
  pendingMinutes: number;
  assignedPackerId: string;
  assignedPackerName: string;
  deliveryBoyId: string;
  deliveryBoyName: string;
  busyInvoiceNumber: string;
  billingCompletedAt: string | null;
  packingCompletedAt: string | null;
  deliveredAt: string | null;
  orderAmount: number;
  itemCount: number;
  orderMode: string;
  photoPageCount: number;
  packingCompletedMilestone: boolean;
  billingCompletedMilestone: boolean;
  correctionRequired: boolean;
  hasReturnRecord: boolean;
  exceptionReason: string;
  rawOrder: Order;
}

interface FilterOptionsPayload {
  villages: string[];
  salesmen: Array<{ id: string; name: string; employeeId: string }>;
  packers: Array<{ id: string; name: string; employeeId: string }>;
  deliveryBoys: Array<{ id: string; name: string; employeeId: string }>;
  shopkeepers: Array<{ id: string; name: string; village: string; phone: string }>;
  beats: Array<{ id: string; name: string }>;
}

interface DailyReportResponse {
  datePreset: MonitorDatePreset;
  todayDate: string;
  dateFrom: string;
  dateTo: string;
  overdueHours: number;
  summary: {
    totalSalesmanOrders: number;
    totalShopkeeperSelfOrders: number;
    totalPhotoOrders: number;
    totalBillerCreatedOrders: number;
    totalOrders: number;
    totalOrderValue: number;
    totalCancelledOrders: number;
    totalReturnedOrders: number;
    totalCompletedOrders: number;
    totalPendingOrders: number;
  };
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  orders: MonitorOrderRow[];
  filterOptions: FilterOptionsPayload;
}

interface PendingWorkResponse {
  activeQueue: PendingWorkQueueId;
  overdueHours: number;
  totalPendingAllQueues: number;
  unfilteredTotalPending: number;
  queueCounts: Record<PendingWorkQueueId, number>;
  sourceCounts: Record<'SALESMAN' | 'SHOPKEEPER_SELF' | 'PHOTO_HANDWRITTEN' | 'BILLER_CREATED', number>;
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  orders: MonitorOrderRow[];
  filterOptions: FilterOptionsPayload;
}

interface HistoryResponse {
  subTab: HistorySubTabId;
  dateField: 'ORDER_DATE' | 'DELIVERY_DATE' | 'BILLING_DATE';
  dateFrom: string;
  dateTo: string;
  subTabCounts: Record<HistorySubTabId, number>;
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  orders: MonitorOrderRow[];
  filterOptions: FilterOptionsPayload;
}

interface SalesmanPerfRow {
  salesmanId: string;
  salesmanName: string;
  employeeId: string;
  phone: string;
  assignedBeats: string[];
  assignedVillages: string[];
  selectedDateLabel: string;
  totalShopsVisited: number;
  totalOrdersCreated: number;
  totalOrderValue: number;
  shopkeeperSelfOrdersCount: number;
  shopkeeperSelfOrdersValue: number;
  cancelledOrders: number;
  pendingOrders: number;
  deliveredOrders: number;
  collectionAmount: number;
  pendingCollection: number;
  dailyTarget: number;
  periodTarget: number;
  targetAchievementPct: number;
}

interface SalesmanPerfResponse {
  datePreset: MonitorDatePreset;
  todayDate: string;
  dateFrom: string;
  dateTo: string;
  dayCount: number;
  salesmen: SalesmanPerfRow[];
  detail: {
    salesman: SalesmanPerfRow;
    salesmanOrders: MonitorOrderRow[];
    shopkeeperSelfOrders: MonitorOrderRow[];
    visits: Array<{
      id: string;
      retailerId: string;
      retailerName: string;
      village: string;
      timestamp: string;
      type: 'SHOP_VISIT' | 'NIL_VISIT';
      remarks: string;
    }>;
    collections: Array<{
      id: string;
      receiptNumber: string;
      retailerName: string;
      village: string;
      amount: number;
      mode: string;
      collectedAt: string;
      verificationStatus: string;
    }>;
  } | null;
}

export interface BillerSalesmanOrdersPanelProps {
  onOpenBillingModal: (order: Order) => void;
  onOpenAssignDeliveryModal: (order: Order) => void;
  onViewInvoice: (order: Order) => void;
  onViewPhoto?: (order: Order) => void;
  onViewProof?: (order: Order) => void;
  onOpenSelfPackModal?: (order: Order) => void;
  onNotify?: (msg: string, type?: 'ok' | 'err') => void;
  initialView?: 'SALESMAN' | 'SHOPKEEPER_SELF';
}

const PREFS_STORAGE_KEY = 'mi_biller_order_monitor_prefs_v2';

interface SavedPrefs {
  primaryTab: PrimaryMonitorTab;
  pendingQueue: PendingWorkQueueId;
  historySubTab: HistorySubTabId;
  datePreset: MonitorDatePreset;
  customFrom: string;
  customTo: string;
}

function loadSavedPrefs(): Partial<SavedPrefs> {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<SavedPrefs>;
  } catch {
    return {};
  }
}

function savePrefs(prefs: SavedPrefs): void {
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

function formatPendingDuration(minutes: number): string {
  if (!minutes || minutes <= 0) return 'Just now';
  if (minutes < 60) return `${minutes}m`;
  const hrs = Math.floor(minutes / 60);
  const remMins = minutes % 60;
  if (hrs < 24) return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
  const days = Math.floor(hrs / 24);
  const remHrs = hrs % 24;
  return remHrs > 0 ? `${days}d ${remHrs}h` : `${days}d`;
}

function getStageBadgeClass(stage: string): string {
  switch (stage) {
    case 'DELIVERED':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800';
    case 'CANCELLED':
    case 'RETURNED':
    case 'DELIVERY_FAILED_PARTIAL':
    case 'PACKING_OVERDUE':
      return 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800';
    case 'READY_TO_BILL':
    case 'BILLING_IN_PROGRESS':
    case 'DELIVERY_ASSIGNMENT_PENDING':
      return 'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800';
    case 'PACKING_IN_PROGRESS':
    case 'OUT_FOR_DELIVERY':
      return 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800';
    case 'PENDING_PACKING':
    default:
      return 'bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700';
  }
}

function getSourceBadgeClass(source: MonitorOrderRow['orderSource']): string {
  switch (source) {
    case 'SALESMAN':
      return 'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800';
    case 'SHOPKEEPER_SELF':
      return 'bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800';
    case 'PHOTO_HANDWRITTEN':
      return 'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800';
    case 'BILLER_CREATED':
      return 'bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700';
  }
}

const PENDING_QUEUE_META: Array<{
  id: PendingWorkQueueId;
  code: string;
  label: string;
  desc: string;
  tone: 'neutral' | 'blue' | 'rose' | 'amber';
}> = [
  { id: 'PENDING_PACKING', code: 'A', label: 'Pending Packing', desc: 'Waiting for Packer to claim or start', tone: 'neutral' },
  { id: 'PACKING_IN_PROGRESS', code: 'B', label: 'Packing In Progress', desc: 'Currently being packed', tone: 'blue' },
  { id: 'PACKING_OVERDUE', code: 'C', label: 'Packing Overdue', desc: 'Pending beyond SLA time limit', tone: 'rose' },
  { id: 'READY_TO_BILL', code: 'D', label: 'Ready to Bill', desc: 'Packed — BUSY billing pending', tone: 'amber' },
  { id: 'BILLING_IN_PROGRESS', code: 'E', label: 'Billing In Progress', desc: 'Billing started — invoice not completed', tone: 'amber' },
  { id: 'DELIVERY_ASSIGNMENT_PENDING', code: 'F', label: 'Delivery Assignment Pending', desc: 'Billed — Delivery Boy not assigned', tone: 'amber' },
  { id: 'OUT_FOR_DELIVERY', code: 'G', label: 'Out for Delivery', desc: 'Assigned & dispatched — awaiting POD', tone: 'blue' },
  { id: 'DELIVERY_FAILED_PARTIAL', code: 'H', label: 'Delivery Failed / Partial', desc: 'Unsuccessful / partial delivery follow-up', tone: 'rose' },
];

const HISTORY_SUBTABS: Array<{ id: HistorySubTabId; label: string }> = [
  { id: 'DELIVERED', label: 'Delivered Orders' },
  { id: 'PACKING_COMPLETED', label: 'Packing Completed' },
  { id: 'BILLING_COMPLETED', label: 'Billing Completed' },
  { id: 'CANCELLED', label: 'Cancelled Orders' },
  { id: 'RETURNED', label: 'Returned Orders' },
  { id: 'ALL_HISTORY', label: 'All Orders History' },
];

const DATE_PRESET_OPTIONS: Array<{ id: MonitorDatePreset; label: string }> = [
  { id: 'TODAY', label: 'Today' },
  { id: 'YESTERDAY', label: 'Yesterday' },
  { id: 'LAST_7_DAYS', label: 'Last 7 Days' },
  { id: 'THIS_MONTH', label: 'This Month' },
  { id: 'CUSTOM', label: 'Custom Range' },
];

export const BillerSalesmanOrdersPanel: React.FC<BillerSalesmanOrdersPanelProps> = ({
  onOpenBillingModal,
  onOpenAssignDeliveryModal,
  onViewInvoice,
  onViewPhoto,
  onViewProof,
  onNotify,
  initialView,
}) => {
  const { currentUser, orders: liveOrdersContext } = useApp();
  const todayIso = getTodayIstIsoDate();
  const saved = loadSavedPrefs();

  // Primary navigation (persisted)
  const [primaryTab, setPrimaryTab] = useState<PrimaryMonitorTab>(saved.primaryTab || 'DAILY_REPORT');

  // Shared Date Range state (Daily Report & Salesman Performance)
  const [datePreset, setDatePreset] = useState<MonitorDatePreset>(saved.datePreset || 'TODAY');
  const [customFrom, setCustomFrom] = useState<string>(saved.customFrom || todayIso);
  const [customTo, setCustomTo] = useState<string>(saved.customTo || todayIso);

  // Pending Work state
  const [pendingQueue, setPendingQueue] = useState<PendingWorkQueueId>(
    saved.pendingQueue || 'PENDING_PACKING'
  );

  // History state
  const [historySubTab, setHistorySubTab] = useState<HistorySubTabId>(
    saved.historySubTab || 'DELIVERED'
  );
  const [historyDateField, setHistoryDateField] = useState<'ORDER_DATE' | 'DELIVERY_DATE' | 'BILLING_DATE'>(
    'ORDER_DATE'
  );
  const [historyDateFrom, setHistoryDateFrom] = useState<string>('');
  const [historyDateTo, setHistoryDateTo] = useState<string>('');

  // Unified filters (reset pagination on change)
  const [sourceFilter, setSourceFilter] = useState<MonitorOrderSourceFilter>(
    initialView === 'SHOPKEEPER_SELF' ? 'SHOPKEEPER_SELF' : 'ALL'
  );
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [salesmanFilter, setSalesmanFilter] = useState<string>('ALL');
  const [packerFilter, setPackerFilter] = useState<string>('ALL');
  const [deliveryBoyFilter, setDeliveryBoyFilter] = useState<string>('ALL');
  const [shopkeeperFilter, setShopkeeperFilter] = useState<string>('ALL');
  const [villageFilter, setVillageFilter] = useState<string>('ALL');
  const [beatFilter, setBeatFilter] = useState<string>('ALL');
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(25);

  // Salesman Performance Drilldown
  const [selectedPerfSalesmanId, setSelectedPerfSalesmanId] = useState<string | null>(null);
  const [perfDetailTab, setPerfDetailTab] = useState<'SALESMAN_ORDERS' | 'SELF_ORDERS' | 'VISITS' | 'COLLECTIONS'>(
    'SALESMAN_ORDERS'
  );

  // Detail modal & Refresh trigger
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState<number>(0);

  // Server data states
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [dailyData, setDailyData] = useState<DailyReportResponse | null>(null);
  const [pendingData, setPendingData] = useState<PendingWorkResponse | null>(null);
  const [historyData, setHistoryData] = useState<HistoryResponse | null>(null);
  const [perfData, setPerfData] = useState<SalesmanPerfResponse | null>(null);

  // Persist user's last selected tab/queue/date preference
  useEffect(() => {
    savePrefs({
      primaryTab,
      pendingQueue,
      historySubTab,
      datePreset,
      customFrom,
      customTo,
    });
  }, [primaryTab, pendingQueue, historySubTab, datePreset, customFrom, customTo]);

  // Debounce search input
  useEffect(() => {
    const id = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(id);
  }, [searchInput]);

  // Refresh whenever global orders context updates (e.g. after billing or delivery assignment modal closes)
  useEffect(() => {
    setRefreshTick((t) => t + 1);
  }, [liveOrdersContext.length]);

  const fetchActiveData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      qs.set('today', todayIso);

      if (primaryTab === 'DAILY_REPORT') {
        qs.set('datePreset', datePreset);
        if (datePreset === 'CUSTOM') {
          if (customFrom) qs.set('dateFrom', customFrom);
          if (customTo) qs.set('dateTo', customTo);
        }
        if (sourceFilter !== 'ALL') qs.set('source', sourceFilter);
        if (statusFilter !== 'ALL') qs.set('status', statusFilter);
        if (salesmanFilter !== 'ALL') qs.set('salesmanId', salesmanFilter);
        if (shopkeeperFilter !== 'ALL') qs.set('shopkeeperId', shopkeeperFilter);
        if (villageFilter !== 'ALL') qs.set('village', villageFilter);
        if (beatFilter !== 'ALL') qs.set('beatId', beatFilter);
        if (debouncedSearch) qs.set('search', debouncedSearch);
        qs.set('page', String(page));
        qs.set('pageSize', String(pageSize));
        const res = await erpApiFetch<DailyReportResponse>(`/api/biller/monitoring/daily-report?${qs.toString()}`);
        setDailyData(res);
      } else if (primaryTab === 'PENDING_WORK') {
        qs.set('queue', pendingQueue);
        if (sourceFilter !== 'ALL') qs.set('source', sourceFilter);
        if (salesmanFilter !== 'ALL') qs.set('salesmanId', salesmanFilter);
        if (villageFilter !== 'ALL') qs.set('village', villageFilter);
        if (beatFilter !== 'ALL') qs.set('beatId', beatFilter);
        if (debouncedSearch) qs.set('search', debouncedSearch);
        qs.set('page', String(page));
        qs.set('pageSize', String(pageSize));
        const res = await erpApiFetch<PendingWorkResponse>(`/api/biller/monitoring/pending-work?${qs.toString()}`);
        setPendingData(res);
      } else if (primaryTab === 'HISTORY') {
        qs.set('subTab', historySubTab);
        qs.set('dateField', historyDateField);
        if (historyDateFrom) qs.set('dateFrom', historyDateFrom);
        if (historyDateTo) qs.set('dateTo', historyDateTo);
        if (sourceFilter !== 'ALL') qs.set('source', sourceFilter);
        if (statusFilter !== 'ALL') qs.set('status', statusFilter);
        if (salesmanFilter !== 'ALL') qs.set('salesmanId', salesmanFilter);
        if (packerFilter !== 'ALL') qs.set('packerId', packerFilter);
        if (deliveryBoyFilter !== 'ALL') qs.set('deliveryBoyId', deliveryBoyFilter);
        if (shopkeeperFilter !== 'ALL') qs.set('shopkeeperId', shopkeeperFilter);
        if (villageFilter !== 'ALL') qs.set('village', villageFilter);
        if (debouncedSearch) qs.set('search', debouncedSearch);
        qs.set('page', String(page));
        qs.set('pageSize', String(pageSize));
        const res = await erpApiFetch<HistoryResponse>(`/api/biller/monitoring/history?${qs.toString()}`);
        setHistoryData(res);
      } else if (primaryTab === 'SALESMAN_PERFORMANCE') {
        qs.set('datePreset', datePreset);
        if (datePreset === 'CUSTOM') {
          if (customFrom) qs.set('dateFrom', customFrom);
          if (customTo) qs.set('dateTo', customTo);
        }
        if (selectedPerfSalesmanId) qs.set('salesmanId', selectedPerfSalesmanId);
        const res = await erpApiFetch<SalesmanPerfResponse>(
          `/api/biller/monitoring/salesman-performance?${qs.toString()}`
        );
        setPerfData(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load order monitoring report.');
    } finally {
      setLoading(false);
    }
  }, [
    todayIso,
    primaryTab,
    datePreset,
    customFrom,
    customTo,
    pendingQueue,
    historySubTab,
    historyDateField,
    historyDateFrom,
    historyDateTo,
    sourceFilter,
    statusFilter,
    salesmanFilter,
    packerFilter,
    deliveryBoyFilter,
    shopkeeperFilter,
    villageFilter,
    beatFilter,
    debouncedSearch,
    page,
    pageSize,
    selectedPerfSalesmanId,
    refreshTick,
  ]);

  useEffect(() => {
    void fetchActiveData();
  }, [fetchActiveData]);

  // Keep lightweight badge count of total active pending work even when on Daily Report
  useEffect(() => {
    if (primaryTab !== 'PENDING_WORK' && !pendingData) {
      erpApiFetch<PendingWorkResponse>(`/api/biller/monitoring/pending-work?queue=${pendingQueue}&pageSize=1`)
        .then((res) => setPendingData(res))
        .catch(() => {});
    }
  }, [primaryTab, pendingData, pendingQueue]);

  const resetFilters = () => {
    setSourceFilter('ALL');
    setStatusFilter('ALL');
    setSalesmanFilter('ALL');
    setPackerFilter('ALL');
    setDeliveryBoyFilter('ALL');
    setShopkeeperFilter('ALL');
    setVillageFilter('ALL');
    setBeatFilter('ALL');
    setSearchInput('');
    setDebouncedSearch('');
    setHistoryDateFrom('');
    setHistoryDateTo('');
    setPage(1);
  };

  const filterOptions: FilterOptionsPayload =
    (primaryTab === 'DAILY_REPORT' && dailyData?.filterOptions) ||
    (primaryTab === 'PENDING_WORK' && pendingData?.filterOptions) ||
    (primaryTab === 'HISTORY' && historyData?.filterOptions) || {
      villages: [],
      salesmen: [],
      packers: [],
      deliveryBoys: [],
      shopkeepers: [],
      beats: [],
    };

  const canBill = currentUser?.role === 'ADMIN' || currentUser?.billerPermissions?.createBusyInvoiceRef !== false;
  const canAssignDel = currentUser?.role === 'ADMIN' || currentUser?.billerPermissions?.deliveryAssignment !== false;

  const renderNextActionButton = (row: MonitorOrderRow) => {
    switch (row.canonicalStage) {
      case 'PENDING_PACKING':
      case 'PACKING_OVERDUE':
        return (
          <button
            type="button"
            onClick={() => setDetailOrderId(row.id)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#315FEA] hover:bg-[#244FD4] text-white text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserPlus className="w-3 h-3" />
            {row.assignedPackerName ? 'View / Reassign' : 'Assign Packer'}
          </button>
        );
      case 'PACKING_IN_PROGRESS':
        return (
          <button
            type="button"
            onClick={() => setDetailOrderId(row.id)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Package className="w-3 h-3" />
            View Packing
          </button>
        );
      case 'READY_TO_BILL':
      case 'BILLING_IN_PROGRESS':
        return canBill ? (
          <button
            type="button"
            onClick={() => onOpenBillingModal(row.rawOrder)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#315FEA] hover:bg-[#244FD4] text-white text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileText className="w-3 h-3" />
            {row.canonicalStage === 'BILLING_IN_PROGRESS' ? 'Complete Bill' : 'Open Billing'}
          </button>
        ) : (
          <span className="text-[11px] text-[var(--erp-muted)]">Billing Pending</span>
        );
      case 'DELIVERY_ASSIGNMENT_PENDING':
        return canAssignDel ? (
          <button
            type="button"
            onClick={() => onOpenAssignDeliveryModal(row.rawOrder)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#315FEA] hover:bg-[#244FD4] text-white text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Truck className="w-3 h-3" />
            Assign Delivery
          </button>
        ) : (
          <span className="text-[11px] text-[var(--erp-muted)]">Awaiting Assignment</span>
        );
      case 'OUT_FOR_DELIVERY':
        return (
          <button
            type="button"
            onClick={() => setDetailOrderId(row.id)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Truck className="w-3 h-3" />
            Track Delivery
          </button>
        );
      case 'DELIVERY_FAILED_PARTIAL':
        return canAssignDel ? (
          <button
            type="button"
            onClick={() => onOpenAssignDeliveryModal(row.rawOrder)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Reassign / Follow-up
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setDetailOrderId(row.id)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-300 text-rose-700 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Follow-up
          </button>
        );
      case 'DELIVERED':
        return onViewProof ? (
          <button
            type="button"
            onClick={() => onViewProof(row.rawOrder)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShieldCheck className="w-3 h-3" />
            Delivery Proof
          </button>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Delivered
          </span>
        );
      case 'CANCELLED':
      case 'RETURNED':
      default:
        return (
          <span className="text-[11px] font-semibold text-[var(--erp-muted)]">
            {row.canonicalStage === 'CANCELLED' ? 'Archived (Cancelled)' : 'Returned'}
          </span>
        );
    }
  };

  const renderOrdersTable = (
    rows: MonitorOrderRow[],
    emptyTitle: string,
    emptyDesc: string,
    pagination?: { page: number; totalPages: number; totalCount: number; pageSize: number }
  ) => (
    <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-[var(--erp-surface-2)]/70 border-b border-[var(--erp-border)] text-[11px] font-semibold text-[var(--erp-muted)] uppercase tracking-wide">
              <th className="px-3.5 py-2.5 whitespace-nowrap">Order No.</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Order Date &amp; Time</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Source</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Shop Name</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Village</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Salesman</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Current Stage</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Pending Since</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Packer / Delivery Boy</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Bill No. / BUSY</th>
              <th className="px-3 py-2.5 text-right whitespace-nowrap">Amount</th>
              <th className="px-3 py-2.5 text-center whitespace-nowrap">Next Action</th>
              <th className="px-3 py-2.5 text-center whitespace-nowrap">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--erp-border)]">
            {loading && rows.length === 0 ? (
              <tr>
                <td colSpan={13} className="py-12 text-center text-[var(--erp-muted)]">
                  <Loader2 className="w-5 h-5 animate-spin mx-auto mb-1.5 text-[#315FEA]" />
                  Loading live database orders...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={13} className="py-12 text-center">
                  <div className="font-semibold text-sm text-[var(--erp-text)]">{emptyTitle}</div>
                  <p className="text-[11px] text-[var(--erp-muted)] mt-1">{emptyDesc}</p>
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id} className="hover:bg-[var(--erp-surface-2)]/40 transition-colors">
                  <td className="px-3.5 py-2.5 whitespace-nowrap">
                    <div className="font-mono font-bold text-[#315FEA] dark:text-[#8FB0FF]">
                      {row.orderNumber}
                    </div>
                    <div className="text-[10px] text-[var(--erp-muted)] font-mono">
                      {row.photoPageCount > 0 ? `${row.photoPageCount} photo pg` : `${row.itemCount} item${row.itemCount === 1 ? '' : 's'}`}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap font-mono tabular-nums text-[11px] text-[var(--erp-text)]">
                    {formatDateTime(row.createdAt)}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-semibold ${getSourceBadgeClass(
                        row.orderSource
                      )}`}
                    >
                      {row.orderSourceLabel}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 max-w-[180px]">
                    <div className="font-semibold text-[var(--erp-text)] truncate" title={row.retailerName}>
                      {row.retailerName}
                    </div>
                    {row.retailerPhone && (
                      <div className="text-[10px] font-mono text-[var(--erp-muted)]">{row.retailerPhone}</div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 max-w-[140px]">
                    <div className="text-[var(--erp-text)] truncate" title={row.village}>
                      {row.village || '—'}
                    </div>
                    {row.beatName && (
                      <div className="text-[10px] text-[var(--erp-muted)] truncate" title={row.beatName}>
                        {row.beatName}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 max-w-[145px]">
                    <div className="text-[var(--erp-text)] truncate" title={row.salesmanName}>
                      {row.salesmanName || '—'}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold ${getStageBadgeClass(
                        row.canonicalStage
                      )}`}
                    >
                      {row.stageLabel}
                    </span>
                    {primaryTab === 'HISTORY' && historySubTab === 'PACKING_COMPLETED' && row.packingCompletedAt && (
                      <div className="text-[10px] font-mono text-[var(--erp-muted)] mt-0.5">
                        Packed: {formatDateTime(row.packingCompletedAt)}
                      </div>
                    )}
                    {primaryTab === 'HISTORY' && historySubTab === 'BILLING_COMPLETED' && row.billingCompletedAt && (
                      <div className="text-[10px] font-mono text-[var(--erp-muted)] mt-0.5">
                        Billed: {formatDateTime(row.billingCompletedAt)}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap font-mono tabular-nums text-[11px]">
                    {row.isPendingActive ? (
                      <div>
                        <span
                          className={`font-semibold ${
                            row.isOverdue
                              ? 'text-rose-700 dark:text-rose-300'
                              : row.pendingMinutes > 360
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-[var(--erp-text)]'
                          }`}
                        >
                          {formatPendingDuration(row.pendingMinutes)}
                        </span>
                        {row.pendingSinceIso && (
                          <div className="text-[10px] text-[var(--erp-muted)]">
                            {row.pendingSinceIso.slice(0, 10)}
                          </div>
                        )}
                      </div>
                    ) : row.deliveredAt ? (
                      <span className="text-emerald-700 dark:text-emerald-300 text-[10px]">
                        Del. {row.deliveredAt.slice(0, 10)}
                      </span>
                    ) : (
                      <span className="text-[var(--erp-muted)]">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 max-w-[160px] text-[11px]">
                    <div className="truncate text-[var(--erp-text)]" title={row.assignedPackerName || 'Unassigned'}>
                      <span className="text-[var(--erp-muted)]">P:</span> {row.assignedPackerName || '—'}
                    </div>
                    <div className="truncate text-[var(--erp-muted)]" title={row.deliveryBoyName || 'Unassigned'}>
                      <span>D:</span> {row.deliveryBoyName || '—'}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[11px]">
                    {row.busyInvoiceNumber ? (
                      <button
                        type="button"
                        onClick={() => onViewInvoice(row.rawOrder)}
                        className="font-semibold text-[#315FEA] dark:text-[#8FB0FF] hover:underline cursor-pointer"
                      >
                        {row.busyInvoiceNumber}
                      </button>
                    ) : (
                      <span className="text-[var(--erp-muted)]">Pending</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap font-mono font-bold tabular-nums text-[var(--erp-text)]">
                    {formatInr(row.orderAmount)}
                  </td>
                  <td className="px-3 py-2.5 text-center whitespace-nowrap">{renderNextActionButton(row)}</td>
                  <td className="px-3 py-2.5 text-center whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setDetailOrderId(row.id)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] hover:bg-[var(--erp-surface-2)] text-[11px] font-semibold text-[var(--erp-text)] cursor-pointer whitespace-nowrap"
                    >
                      <Eye className="w-3 h-3" />
                      Details
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Bar */}
      {pagination && pagination.totalCount > 0 && (
        <div className="px-4 py-2.5 border-t border-[var(--erp-border)] bg-[var(--erp-surface-2)]/40 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="text-[var(--erp-muted)] font-mono tabular-nums">
            Showing {(pagination.page - 1) * pagination.pageSize + 1}–
            {Math.min(pagination.page * pagination.pageSize, pagination.totalCount)} of {pagination.totalCount} orders
          </div>
          <div className="flex items-center gap-2">
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="mi-input py-1 text-[11px] font-mono"
            >
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
              <option value={100}>100 / page</option>
            </select>
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <span className="font-mono font-bold tabular-nums px-1.5">
              {pagination.page} / {pagination.totalPages}
            </span>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] disabled:opacity-40 cursor-pointer"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4 text-xs">
      {/* TOP HEADER + PRIMARY SECTION SWITCHER */}
      <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-4 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--erp-text)] tracking-tight">
              Order Monitoring &amp; Salesman Control
            </h2>
            <p className="text-[11px] text-[var(--erp-muted)] mt-0.5">
              Strict separation between Creation-Date Daily Reports, Actionable Pending Work Queues, Completed History, and Salesman Performance.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRefreshTick((t) => t + 1)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] hover:bg-[var(--erp-surface-2)] text-xs font-semibold text-[var(--erp-text)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {/* 4 Dedicated Primary Sections */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => {
              setPrimaryTab('DAILY_REPORT');
              setPage(1);
            }}
            className={`p-3 rounded-xl border text-left transition cursor-pointer ${
              primaryTab === 'DAILY_REPORT'
                ? 'bg-[#315FEA] text-white border-[#315FEA]'
                : 'bg-[var(--erp-surface-2)]/50 border-[var(--erp-border)] text-[var(--erp-text)] hover:border-[#315FEA]/50'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-xs">
                <Calendar className="w-3.5 h-3.5" />
                A. Daily Order Report
              </span>
              {dailyData && (
                <span className="font-mono font-bold tabular-nums text-xs">
                  {dailyData.summary.totalOrders}
                </span>
              )}
            </div>
            <div
              className={`text-[11px] mt-1 ${
                primaryTab === 'DAILY_REPORT' ? 'text-blue-100' : 'text-[var(--erp-muted)]'
              }`}
            >
              Strictly by Order Creation Date
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setPrimaryTab('PENDING_WORK');
              setPage(1);
            }}
            className={`p-3 rounded-xl border text-left transition cursor-pointer ${
              primaryTab === 'PENDING_WORK'
                ? 'bg-[#315FEA] text-white border-[#315FEA]'
                : 'bg-[var(--erp-surface-2)]/50 border-[var(--erp-border)] text-[var(--erp-text)] hover:border-[#315FEA]/50'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-xs">
                <Clock className="w-3.5 h-3.5" />
                B. Pending Work Monitoring
              </span>
              {pendingData && (
                <span className="font-mono font-bold tabular-nums text-xs">
                  {pendingData.unfilteredTotalPending}
                </span>
              )}
            </div>
            <div
              className={`text-[11px] mt-1 ${
                primaryTab === 'PENDING_WORK' ? 'text-blue-100' : 'text-[var(--erp-muted)]'
              }`}
            >
              8 Separate Actionable Queues (All Ages)
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setPrimaryTab('HISTORY');
              setPage(1);
            }}
            className={`p-3 rounded-xl border text-left transition cursor-pointer ${
              primaryTab === 'HISTORY'
                ? 'bg-[#315FEA] text-white border-[#315FEA]'
                : 'bg-[var(--erp-surface-2)]/50 border-[var(--erp-border)] text-[var(--erp-text)] hover:border-[#315FEA]/50'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-xs">
                <History className="w-3.5 h-3.5" />
                C. Completed &amp; History
              </span>
              {historyData && (
                <span className="font-mono font-bold tabular-nums text-xs">
                  {historyData.subTabCounts.ALL_HISTORY}
                </span>
              )}
            </div>
            <div
              className={`text-[11px] mt-1 ${
                primaryTab === 'HISTORY' ? 'text-blue-100' : 'text-[var(--erp-muted)]'
              }`}
            >
              Delivered, Packed, Billed, Cancelled &amp; Returns
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setPrimaryTab('SALESMAN_PERFORMANCE');
              setSelectedPerfSalesmanId(null);
            }}
            className={`p-3 rounded-xl border text-left transition cursor-pointer ${
              primaryTab === 'SALESMAN_PERFORMANCE'
                ? 'bg-[#315FEA] text-white border-[#315FEA]'
                : 'bg-[var(--erp-surface-2)]/50 border-[var(--erp-border)] text-[var(--erp-text)] hover:border-[#315FEA]/50'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-xs">
                <BarChart3 className="w-3.5 h-3.5" />
                D. Salesman Performance
              </span>
              {perfData && (
                <span className="font-mono font-bold tabular-nums text-xs">
                  {perfData.salesmen.length}
                </span>
              )}
            </div>
            <div
              className={`text-[11px] mt-1 ${
                primaryTab === 'SALESMAN_PERFORMANCE' ? 'text-blue-100' : 'text-[var(--erp-muted)]'
              }`}
            >
              Visits, Targets, Self Orders &amp; Collections
            </div>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-rose-800 dark:text-rose-200 flex items-center gap-2">
          <XCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* =====================================================================
          SECTION A: DAILY ORDER REPORT (CREATION DATE ONLY)
         ===================================================================== */}
      {primaryTab === 'DAILY_REPORT' && (
        <div className="space-y-4">
          {/* Date Selector Bar */}
          <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {DATE_PRESET_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setDatePreset(opt.id);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition ${
                    datePreset === opt.id
                      ? 'bg-[#315FEA] text-white'
                      : 'border border-[var(--erp-border)] bg-[var(--erp-surface-2)]/60 text-[var(--erp-text)] hover:bg-[var(--erp-surface-2)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
              {datePreset === 'CUSTOM' && (
                <div className="flex items-center gap-1.5 ml-1">
                  <input
                    type="date"
                    value={customFrom}
                    onChange={(e) => {
                      setCustomFrom(e.target.value);
                      setPage(1);
                    }}
                    className="mi-input font-mono text-xs"
                  />
                  <span className="text-[var(--erp-muted)]">to</span>
                  <input
                    type="date"
                    value={customTo}
                    onChange={(e) => {
                      setCustomTo(e.target.value);
                      setPage(1);
                    }}
                    className="mi-input font-mono text-xs"
                  />
                </div>
              )}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-[var(--erp-muted)]">
              Creation Date Scope:{' '}
              <strong className="text-[var(--erp-text)]">
                {dailyData
                  ? dailyData.dateFrom === dailyData.dateTo
                    ? dailyData.dateFrom
                    : `${dailyData.dateFrom} → ${dailyData.dateTo}`
                  : todayIso}
              </strong>
            </div>
          </div>

          {/* 7 Required Daily Order Report Metrics + Biller Created */}
          {dailyData && (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
              {[
                {
                  label: 'Total Orders',
                  value: dailyData.summary.totalOrders,
                  sub: formatInr(dailyData.summary.totalOrderValue),
                  onClick: () => {
                    setSourceFilter('ALL');
                    setStatusFilter('ALL');
                    setPage(1);
                  },
                  active: sourceFilter === 'ALL' && statusFilter === 'ALL',
                  tone: 'text-[var(--erp-text)]',
                },
                {
                  label: 'Salesman Orders',
                  value: dailyData.summary.totalSalesmanOrders,
                  sub: 'Field team',
                  onClick: () => {
                    setSourceFilter('SALESMAN');
                    setStatusFilter('ALL');
                    setPage(1);
                  },
                  active: sourceFilter === 'SALESMAN',
                  tone: 'text-indigo-700 dark:text-indigo-300',
                },
                {
                  label: 'Shopkeeper Self',
                  value: dailyData.summary.totalShopkeeperSelfOrders,
                  sub: 'Direct portal',
                  onClick: () => {
                    setSourceFilter('SHOPKEEPER_SELF');
                    setStatusFilter('ALL');
                    setPage(1);
                  },
                  active: sourceFilter === 'SHOPKEEPER_SELF',
                  tone: 'text-teal-700 dark:text-teal-300',
                },
                {
                  label: 'Photo Orders',
                  value: dailyData.summary.totalPhotoOrders,
                  sub: 'Handwritten',
                  onClick: () => {
                    setSourceFilter('PHOTO_HANDWRITTEN');
                    setStatusFilter('ALL');
                    setPage(1);
                  },
                  active: sourceFilter === 'PHOTO_HANDWRITTEN',
                  tone: 'text-amber-700 dark:text-amber-300',
                },
                {
                  label: 'Biller Created',
                  value: dailyData.summary.totalBillerCreatedOrders,
                  sub: 'Office desk',
                  onClick: () => {
                    setSourceFilter('BILLER_CREATED');
                    setStatusFilter('ALL');
                    setPage(1);
                  },
                  active: sourceFilter === 'BILLER_CREATED',
                  tone: 'text-slate-700 dark:text-slate-300',
                },
                {
                  label: 'Completed',
                  value: dailyData.summary.totalCompletedOrders,
                  sub: 'Delivered',
                  onClick: () => {
                    setStatusFilter('DELIVERED');
                    setPage(1);
                  },
                  active: statusFilter === 'DELIVERED',
                  tone: 'text-emerald-700 dark:text-emerald-300',
                },
                {
                  label: 'Pending',
                  value: dailyData.summary.totalPendingOrders,
                  sub: 'Still active',
                  onClick: () => {
                    setStatusFilter('ALL');
                    setPrimaryTab('PENDING_WORK');
                    setPage(1);
                  },
                  active: false,
                  tone: 'text-amber-700 dark:text-amber-300',
                },
                {
                  label: 'Cancelled',
                  value: dailyData.summary.totalCancelledOrders,
                  sub: 'Archived',
                  onClick: () => {
                    setStatusFilter('CANCELLED');
                    setPage(1);
                  },
                  active: statusFilter === 'CANCELLED',
                  tone: 'text-rose-700 dark:text-rose-300',
                },
              ].map((card) => (
                <button
                  key={card.label}
                  type="button"
                  onClick={card.onClick}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                    card.active
                      ? 'border-[#315FEA] bg-blue-50/60 dark:bg-blue-950/30'
                      : 'border-[var(--erp-border)] bg-[var(--erp-surface)] hover:border-[#315FEA]/50'
                  }`}
                >
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--erp-muted)] truncate">
                    {card.label}
                  </div>
                  <div className={`text-xl font-mono font-bold tabular-nums mt-1 ${card.tone}`}>
                    {card.value}
                  </div>
                  <div className="text-[10px] text-[var(--erp-muted)] truncate mt-0.5 font-mono">
                    {card.sub}
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Smart Filters for Daily Report */}
          <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2">
            <select
              value={sourceFilter}
              onChange={(e) => {
                setSourceFilter(e.target.value as MonitorOrderSourceFilter);
                setPage(1);
              }}
              className="mi-input"
            >
              <option value="ALL">All Sources</option>
              <option value="SALESMAN">Salesman Orders</option>
              <option value="SHOPKEEPER_SELF">Shopkeeper Self Orders</option>
              <option value="PHOTO_HANDWRITTEN">Photo / Handwritten</option>
              <option value="BILLER_CREATED">Biller Created Orders</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="mi-input"
            >
              <option value="ALL">All Stages</option>
              <option value="PENDING_PACKING">Pending Packing</option>
              <option value="PACKING_IN_PROGRESS">Packing In Progress</option>
              <option value="PACKING_OVERDUE">Packing Overdue</option>
              <option value="READY_TO_BILL">Ready to Bill</option>
              <option value="BILLING_IN_PROGRESS">Billing In Progress</option>
              <option value="DELIVERY_ASSIGNMENT_PENDING">Delivery Assignment Pending</option>
              <option value="OUT_FOR_DELIVERY">Out for Delivery</option>
              <option value="DELIVERY_FAILED_PARTIAL">Delivery Failed / Partial</option>
              <option value="DELIVERED">Delivered</option>
              <option value="CANCELLED">Cancelled</option>
              <option value="RETURNED">Returned</option>
            </select>
            <select
              value={salesmanFilter}
              onChange={(e) => {
                setSalesmanFilter(e.target.value);
                setPage(1);
              }}
              className="mi-input"
            >
              <option value="ALL">All Salesmen</option>
              {filterOptions.salesmen.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              value={shopkeeperFilter}
              onChange={(e) => {
                setShopkeeperFilter(e.target.value);
                setPage(1);
              }}
              className="mi-input"
            >
              <option value="ALL">All Shopkeepers</option>
              {filterOptions.shopkeepers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              value={villageFilter}
              onChange={(e) => {
                setVillageFilter(e.target.value);
                setPage(1);
              }}
              className="mi-input"
            >
              <option value="ALL">All Villages ({filterOptions.villages.length})</option>
              {filterOptions.villages.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
            <select
              value={beatFilter}
              onChange={(e) => {
                setBeatFilter(e.target.value);
                setPage(1);
              }}
              className="mi-input"
            >
              <option value="ALL">All Beats ({filterOptions.beats.length})</option>
              {filterOptions.beats.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <div className="relative flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 absolute left-2.5 text-[var(--erp-muted)]" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Order no, shop, mobile..."
                className="mi-input w-full pl-8"
              />
              {(sourceFilter !== 'ALL' ||
                statusFilter !== 'ALL' ||
                salesmanFilter !== 'ALL' ||
                shopkeeperFilter !== 'ALL' ||
                villageFilter !== 'ALL' ||
                beatFilter !== 'ALL' ||
                searchInput) && (
                <button
                  type="button"
                  onClick={resetFilters}
                  title="Clear filters"
                  className="p-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-muted)] hover:text-[var(--erp-text)] cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {renderOrdersTable(
            dailyData?.orders || [],
            `No orders created in selected date range (${dailyData?.dateFrom || todayIso})`,
            'Daily Order Report only includes orders created on the selected date(s). Old orders delivered today appear under Completed & History, and old uncompleted orders remain visible under Pending Work Monitoring.',
            dailyData
              ? {
                  page: dailyData.page,
                  totalPages: dailyData.totalPages,
                  totalCount: dailyData.totalCount,
                  pageSize: dailyData.pageSize,
                }
              : undefined
          )}
        </div>
      )}

      {/* =====================================================================
          SECTION B: PENDING WORK MONITORING (8 SEPARATE ACTIONABLE QUEUES)
         ===================================================================== */}
      {primaryTab === 'PENDING_WORK' && (
        <div className="space-y-4">
          {/* 8 Mutually Exclusive Pending Work Queues (A-H) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {PENDING_QUEUE_META.map((q) => {
              const count = pendingData?.queueCounts?.[q.id] ?? 0;
              const active = pendingQueue === q.id;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    setPendingQueue(q.id);
                    setPage(1);
                  }}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                    active
                      ? 'border-[#315FEA] bg-[#315FEA] text-white'
                      : 'border-[var(--erp-border)] bg-[var(--erp-surface)] hover:border-[#315FEA]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                        active
                          ? 'bg-white/20 text-white'
                          : q.tone === 'rose'
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                          : q.tone === 'amber'
                          ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300'
                          : q.tone === 'blue'
                          ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                          : 'bg-[var(--erp-surface-2)] text-[var(--erp-muted)]'
                      }`}
                    >
                      {q.code}
                    </span>
                    <span
                      className={`text-lg font-mono font-bold tabular-nums ${
                        active
                          ? 'text-white'
                          : q.tone === 'rose' && count > 0
                          ? 'text-rose-700 dark:text-rose-300'
                          : 'text-[var(--erp-text)]'
                      }`}
                    >
                      {count}
                    </span>
                  </div>
                  <div className={`font-bold text-xs mt-1.5 ${active ? 'text-white' : 'text-[var(--erp-text)]'}`}>
                    {q.label}
                  </div>
                  <div className={`text-[10px] mt-0.5 truncate ${active ? 'text-blue-100' : 'text-[var(--erp-muted)]'}`}>
                    {q.desc}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Order Source Separation Strip + Filters */}
          <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'ALL', label: 'All Sources', icon: Monitor, count: pendingData?.unfilteredTotalPending ?? 0 },
                    { id: 'SALESMAN', label: 'Salesman', icon: Briefcase, count: pendingData?.sourceCounts?.SALESMAN ?? 0 },
                    { id: 'SHOPKEEPER_SELF', label: 'Shopkeeper Self', icon: Store, count: pendingData?.sourceCounts?.SHOPKEEPER_SELF ?? 0 },
                    { id: 'PHOTO_HANDWRITTEN', label: 'Photo / Handwritten', icon: Camera, count: pendingData?.sourceCounts?.PHOTO_HANDWRITTEN ?? 0 },
                    { id: 'BILLER_CREATED', label: 'Biller Created', icon: FileText, count: pendingData?.sourceCounts?.BILLER_CREATED ?? 0 },
                  ] as const
                ).map((src) => {
                  const Icon = src.icon;
                  const active = sourceFilter === src.id;
                  return (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() => {
                        setSourceFilter(src.id);
                        setPage(1);
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer transition ${
                        active
                          ? 'bg-[#315FEA] text-white'
                          : 'border border-[var(--erp-border)] bg-[var(--erp-surface-2)]/60 text-[var(--erp-text)] hover:bg-[var(--erp-surface-2)]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{src.label}</span>
                      <span className="font-mono tabular-nums opacity-85">({src.count})</span>
                    </button>
                  );
                })}
              </div>
              <div className="text-[11px] text-[var(--erp-muted)]">
                Packing Overdue SLA: <strong className="font-mono text-[var(--erp-text)]">&gt;{pendingData?.overdueHours ?? 24}h</strong> · Delivered &amp; Cancelled excluded
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              <select
                value={salesmanFilter}
                onChange={(e) => {
                  setSalesmanFilter(e.target.value);
                  setPage(1);
                }}
                className="mi-input"
              >
                <option value="ALL">All Salesmen</option>
                {filterOptions.salesmen.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                value={villageFilter}
                onChange={(e) => {
                  setVillageFilter(e.target.value);
                  setPage(1);
                }}
                className="mi-input"
              >
                <option value="ALL">All Villages ({filterOptions.villages.length})</option>
                {filterOptions.villages.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                value={beatFilter}
                onChange={(e) => {
                  setBeatFilter(e.target.value);
                  setPage(1);
                }}
                className="mi-input"
              >
                <option value="ALL">All Beats ({filterOptions.beats.length})</option>
                {filterOptions.beats.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <div className="relative lg:col-span-2 flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5 absolute left-2.5 text-[var(--erp-muted)]" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search order number, shop name, mobile, BUSY bill..."
                  className="mi-input w-full pl-8"
                />
                {(sourceFilter !== 'ALL' ||
                  salesmanFilter !== 'ALL' ||
                  villageFilter !== 'ALL' ||
                  beatFilter !== 'ALL' ||
                  searchInput) && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[11px] font-semibold text-[var(--erp-text)] whitespace-nowrap cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          </div>

          {renderOrdersTable(
            pendingData?.orders || [],
            `No pending orders in "${PENDING_QUEUE_META.find((q) => q.id === pendingQueue)?.label}"`,
            'This queue shows only active orders requiring action at this exact stage. Delivered and Cancelled orders are automatically moved to Completed & History.',
            pendingData
              ? {
                  page: pendingData.page,
                  totalPages: pendingData.totalPages,
                  totalCount: pendingData.totalCount,
                  pageSize: pendingData.pageSize,
                }
              : undefined
          )}
        </div>
      )}

      {/* =====================================================================
          SECTION C: COMPLETED & HISTORY
         ===================================================================== */}
      {primaryTab === 'HISTORY' && (
        <div className="space-y-4">
          {/* 6 History Sub-tabs */}
          <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {HISTORY_SUBTABS.map((st) => {
                const count = historyData?.subTabCounts?.[st.id] ?? 0;
                const active = historySubTab === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setHistorySubTab(st.id);
                      setPage(1);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition inline-flex items-center gap-1.5 ${
                      active
                        ? 'bg-[#315FEA] text-white'
                        : 'border border-[var(--erp-border)] bg-[var(--erp-surface-2)]/60 text-[var(--erp-text)] hover:bg-[var(--erp-surface-2)]'
                    }`}
                  >
                    <span>{st.label}</span>
                    <span className="font-mono tabular-nums opacity-85">({count})</span>
                  </button>
                );
              })}
            </div>
            <div className="text-[11px] text-[var(--erp-muted)]">
              Note: Packing Completed &amp; Billing Completed preserve actual current order status separately.
            </div>
          </div>

          {/* Comprehensive History Filters */}
          <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-3.5 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              <select
                value={historyDateField}
                onChange={(e) => {
                  setHistoryDateField(e.target.value as 'ORDER_DATE' | 'DELIVERY_DATE' | 'BILLING_DATE');
                  setPage(1);
                }}
                className="mi-input font-semibold"
              >
                <option value="ORDER_DATE">Filter by: Order Date</option>
                <option value="DELIVERY_DATE">Filter by: Delivery Date</option>
                <option value="BILLING_DATE">Filter by: Billing Date</option>
              </select>
              <input
                type="date"
                value={historyDateFrom}
                onChange={(e) => {
                  setHistoryDateFrom(e.target.value);
                  setPage(1);
                }}
                placeholder="From Date"
                className="mi-input font-mono"
              />
              <input
                type="date"
                value={historyDateTo}
                onChange={(e) => {
                  setHistoryDateTo(e.target.value);
                  setPage(1);
                }}
                placeholder="To Date"
                className="mi-input font-mono"
              />
              <select
                value={sourceFilter}
                onChange={(e) => {
                  setSourceFilter(e.target.value as MonitorOrderSourceFilter);
                  setPage(1);
                }}
                className="mi-input"
              >
                <option value="ALL">All Sources</option>
                <option value="SALESMAN">Salesman Orders</option>
                <option value="SHOPKEEPER_SELF">Shopkeeper Self Orders</option>
                <option value="PHOTO_HANDWRITTEN">Photo / Handwritten</option>
                <option value="BILLER_CREATED">Biller Created</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="mi-input"
              >
                <option value="ALL">All Lifecycle Statuses</option>
                <option value="DELIVERED">Delivered</option>
                <option value="CANCELLED">Cancelled</option>
                <option value="RETURNED">Returned</option>
                <option value="READY_TO_BILL">Ready to Bill</option>
                <option value="DELIVERY_ASSIGNMENT_PENDING">Delivery Assignment Pending</option>
                <option value="OUT_FOR_DELIVERY">Out for Delivery</option>
                <option value="DELIVERY_FAILED_PARTIAL">Delivery Failed / Partial</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
              <select
                value={salesmanFilter}
                onChange={(e) => {
                  setSalesmanFilter(e.target.value);
                  setPage(1);
                }}
                className="mi-input"
              >
                <option value="ALL">All Salesmen</option>
                {filterOptions.salesmen.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                value={packerFilter}
                onChange={(e) => {
                  setPackerFilter(e.target.value);
                  setPage(1);
                }}
                className="mi-input"
              >
                <option value="ALL">All Packers</option>
                {filterOptions.packers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select
                value={deliveryBoyFilter}
                onChange={(e) => {
                  setDeliveryBoyFilter(e.target.value);
                  setPage(1);
                }}
                className="mi-input"
              >
                <option value="ALL">All Delivery Boys</option>
                {filterOptions.deliveryBoys.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select
                value={shopkeeperFilter}
                onChange={(e) => {
                  setShopkeeperFilter(e.target.value);
                  setPage(1);
                }}
                className="mi-input"
              >
                <option value="ALL">All Shopkeepers</option>
                {filterOptions.shopkeepers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                value={villageFilter}
                onChange={(e) => {
                  setVillageFilter(e.target.value);
                  setPage(1);
                }}
                className="mi-input"
              >
                <option value="ALL">All Villages</option>
                {filterOptions.villages.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <div className="relative flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5 absolute left-2.5 text-[var(--erp-muted)]" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Order no, shop, mobile..."
                  className="mi-input w-full pl-8"
                />
                <button
                  type="button"
                  onClick={resetFilters}
                  title="Reset history filters"
                  className="p-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-muted)] hover:text-[var(--erp-text)] cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {renderOrdersTable(
            historyData?.orders || [],
            'No history records matched your filters',
            'Try clearing the date range or selecting "All Orders History" to browse archived orders.',
            historyData
              ? {
                  page: historyData.page,
                  totalPages: historyData.totalPages,
                  totalCount: historyData.totalCount,
                  pageSize: historyData.pageSize,
                }
              : undefined
          )}
        </div>
      )}

      {/* =====================================================================
          SECTION D: SALESMAN-WISE PERFORMANCE REPORT (+ CLICKABLE DRILLDOWN)
         ===================================================================== */}
      {primaryTab === 'SALESMAN_PERFORMANCE' && (
        <div className="space-y-4">
          {/* Date Selector Bar */}
          <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {selectedPerfSalesmanId && (
                <button
                  type="button"
                  onClick={() => setSelectedPerfSalesmanId(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-xs font-semibold text-[var(--erp-text)] cursor-pointer mr-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  All Salesmen
                </button>
              )}
              {DATE_PRESET_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDatePreset(opt.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition ${
                    datePreset === opt.id
                      ? 'bg-[#315FEA] text-white'
                      : 'border border-[var(--erp-border)] bg-[var(--erp-surface-2)]/60 text-[var(--erp-text)] hover:bg-[var(--erp-surface-2)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
              {datePreset === 'CUSTOM' && (
                <div className="flex items-center gap-1.5 ml-1">
                  <input
                    type="date"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                    className="mi-input font-mono text-xs"
                  />
                  <span className="text-[var(--erp-muted)]">to</span>
                  <input
                    type="date"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                    className="mi-input font-mono text-xs"
                  />
                </div>
              )}
            </div>
            <div className="text-[11px] text-[var(--erp-muted)]">
              Shopkeeper Self Orders are tracked separately and never counted as Salesman Orders.
            </div>
          </div>

          {/* Clickable Detailed Salesman View */}
          {selectedPerfSalesmanId && perfData?.detail ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-[var(--erp-text)]">
                      {perfData.detail.salesman.salesmanName}
                    </h3>
                    <div className="text-[11px] text-[var(--erp-muted)] font-mono mt-0.5">
                      {perfData.detail.salesman.employeeId} · {perfData.detail.salesman.phone} · Period:{' '}
                      {perfData.detail.salesman.selectedDateLabel}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-[var(--erp-muted)]">Target Achievement</div>
                    <div className="text-lg font-mono font-bold tabular-nums text-[#315FEA] dark:text-[#8FB0FF]">
                      {perfData.detail.salesman.targetAchievementPct.toFixed(1)}%
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] pt-2 border-t border-[var(--erp-border)]">
                  <div>
                    <span className="text-[var(--erp-muted)] font-semibold">Assigned Beats: </span>
                    <span className="text-[var(--erp-text)]">
                      {perfData.detail.salesman.assignedBeats.length > 0
                        ? perfData.detail.salesman.assignedBeats.join(', ')
                        : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--erp-muted)] font-semibold">Assigned Villages: </span>
                    <span className="text-[var(--erp-text)]">
                      {perfData.detail.salesman.assignedVillages.length > 0
                        ? perfData.detail.salesman.assignedVillages.join(', ')
                        : '—'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 pt-2">
                  {[
                    { k: 'Shops Visited', v: String(perfData.detail.salesman.totalShopsVisited) },
                    { k: 'Salesman Orders', v: String(perfData.detail.salesman.totalOrdersCreated) },
                    { k: 'Order Value', v: formatInr(perfData.detail.salesman.totalOrderValue) },
                    { k: 'Shopkeeper Self', v: `${perfData.detail.salesman.shopkeeperSelfOrdersCount} (${formatInr(perfData.detail.salesman.shopkeeperSelfOrdersValue)})` },
                    { k: 'Pending / Del / Can', v: `${perfData.detail.salesman.pendingOrders} / ${perfData.detail.salesman.deliveredOrders} / ${perfData.detail.salesman.cancelledOrders}` },
                    { k: 'Collection', v: formatInr(perfData.detail.salesman.collectionAmount) },
                    { k: 'Pending Collection', v: formatInr(perfData.detail.salesman.pendingCollection) },
                    { k: 'Period Target', v: formatInr(perfData.detail.salesman.periodTarget) },
                  ].map((m) => (
                    <div key={m.k} className="p-2.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)]/40">
                      <div className="text-[10px] text-[var(--erp-muted)] truncate">{m.k}</div>
                      <div className="font-mono font-bold text-xs text-[var(--erp-text)] tabular-nums mt-0.5 truncate" title={m.v}>
                        {m.v}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Drilldown Sub-tabs */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'SALESMAN_ORDERS', label: `Salesman Orders (${perfData.detail.salesmanOrders.length})` },
                    { id: 'SELF_ORDERS', label: `Shopkeeper Self Orders (${perfData.detail.shopkeeperSelfOrders.length})` },
                    { id: 'VISITS', label: `Shop Visits (${perfData.detail.visits.length})` },
                    { id: 'COLLECTIONS', label: `Collections (${perfData.detail.collections.length})` },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setPerfDetailTab(t.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      perfDetailTab === t.id
                        ? 'bg-[#315FEA] text-white'
                        : 'border border-[var(--erp-border)] bg-[var(--erp-surface)] text-[var(--erp-text)]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {perfDetailTab === 'SALESMAN_ORDERS' &&
                renderOrdersTable(
                  perfData.detail.salesmanOrders,
                  'No salesman-created orders in this period',
                  'Only orders created directly by this salesman during the selected date range appear here.'
                )}

              {perfDetailTab === 'SELF_ORDERS' &&
                renderOrdersTable(
                  perfData.detail.shopkeeperSelfOrders,
                  'No shopkeeper self orders in this salesman territory for this period',
                  'Shopkeeper self-placed orders from shops in this salesman territory are tracked separately here.'
                )}

              {perfDetailTab === 'VISITS' && (
                <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--erp-surface-2)]/70 border-b border-[var(--erp-border)] text-[11px] text-[var(--erp-muted)]">
                      <tr>
                        <th className="px-3.5 py-2.5">Date &amp; Time</th>
                        <th className="px-3.5 py-2.5">Shop Name</th>
                        <th className="px-3.5 py-2.5">Village</th>
                        <th className="px-3.5 py-2.5">Visit Type</th>
                        <th className="px-3.5 py-2.5">Remarks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--erp-border)]">
                      {perfData.detail.visits.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-10 text-center text-[var(--erp-muted)]">
                            No shop visit check-ins recorded in this period.
                          </td>
                        </tr>
                      ) : (
                        perfData.detail.visits.map((v) => (
                          <tr key={v.id}>
                            <td className="px-3.5 py-2.5 font-mono tabular-nums">{formatDateTime(v.timestamp)}</td>
                            <td className="px-3.5 py-2.5 font-semibold text-[var(--erp-text)]">{v.retailerName}</td>
                            <td className="px-3.5 py-2.5">{v.village || '—'}</td>
                            <td className="px-3.5 py-2.5">
                              <span className="px-2 py-0.5 rounded border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[10px] font-semibold">
                                {v.type === 'NIL_VISIT' ? 'Nil Visit' : 'Shop Visit'}
                              </span>
                            </td>
                            <td className="px-3.5 py-2.5 text-[var(--erp-muted)]">{v.remarks}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {perfDetailTab === 'COLLECTIONS' && (
                <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--erp-surface-2)]/70 border-b border-[var(--erp-border)] text-[11px] text-[var(--erp-muted)]">
                      <tr>
                        <th className="px-3.5 py-2.5">Date &amp; Time</th>
                        <th className="px-3.5 py-2.5">Receipt</th>
                        <th className="px-3.5 py-2.5">Shop</th>
                        <th className="px-3.5 py-2.5">Mode</th>
                        <th className="px-3.5 py-2.5 text-right">Amount</th>
                        <th className="px-3.5 py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--erp-border)]">
                      {perfData.detail.collections.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-10 text-center text-[var(--erp-muted)]">
                            No salesman collections recorded in this period.
                          </td>
                        </tr>
                      ) : (
                        perfData.detail.collections.map((c) => (
                          <tr key={c.id}>
                            <td className="px-3.5 py-2.5 font-mono tabular-nums">{formatDateTime(c.collectedAt)}</td>
                            <td className="px-3.5 py-2.5 font-mono font-semibold">{c.receiptNumber}</td>
                            <td className="px-3.5 py-2.5 font-semibold text-[var(--erp-text)]">{c.retailerName}</td>
                            <td className="px-3.5 py-2.5">{c.mode}</td>
                            <td className="px-3.5 py-2.5 text-right font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                              {formatInr(c.amount)}
                            </td>
                            <td className="px-3.5 py-2.5">{c.verificationStatus}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            /* Salesman Performance Master Table */
            <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[var(--erp-surface-2)]/70 border-b border-[var(--erp-border)] text-[11px] font-semibold text-[var(--erp-muted)] uppercase tracking-wide">
                      <th className="px-3.5 py-2.5 whitespace-nowrap">Salesman</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">Assigned Beat &amp; Villages</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">Selected Date</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">Visits</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">Salesman Orders</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">Order Value</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">Shopkeeper Self</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">Pending / Del / Can</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">Collection</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">Pending Col.</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">Daily Target</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">Achievement</th>
                      <th className="px-3 py-2.5 text-center whitespace-nowrap">Report</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--erp-border)]">
                    {loading && !perfData ? (
                      <tr>
                        <td colSpan={13} className="py-12 text-center text-[var(--erp-muted)]">
                          <Loader2 className="w-5 h-5 animate-spin mx-auto mb-1.5 text-[#315FEA]" />
                          Calculating salesman performance from live DB...
                        </td>
                      </tr>
                    ) : !perfData || perfData.salesmen.length === 0 ? (
                      <tr>
                        <td colSpan={13} className="py-12 text-center text-[var(--erp-muted)]">
                          No active salesmen found.
                        </td>
                      </tr>
                    ) : (
                      perfData.salesmen.map((sm) => (
                        <tr
                          key={sm.salesmanId}
                          onClick={() => {
                            setSelectedPerfSalesmanId(sm.salesmanId);
                            setPerfDetailTab('SALESMAN_ORDERS');
                          }}
                          className="hover:bg-[var(--erp-surface-2)]/50 transition-colors cursor-pointer"
                        >
                          <td className="px-3.5 py-3 whitespace-nowrap">
                            <div className="font-bold text-[#315FEA] dark:text-[#8FB0FF]">{sm.salesmanName}</div>
                            <div className="text-[10px] font-mono text-[var(--erp-muted)]">
                              {sm.employeeId} · {sm.phone}
                            </div>
                          </td>
                          <td className="px-3 py-3 max-w-[220px]">
                            <div className="text-[11px] font-semibold text-[var(--erp-text)] truncate" title={sm.assignedBeats.join(', ')}>
                              {sm.assignedBeats.length > 0 ? sm.assignedBeats.join(', ') : 'No beat assigned'}
                            </div>
                            <div className="text-[10px] text-[var(--erp-muted)] truncate flex items-center gap-1 mt-0.5" title={sm.assignedVillages.join(', ')}>
                              <MapPin className="w-3 h-3 shrink-0" />
                              {sm.assignedVillages.length > 0 ? sm.assignedVillages.join(', ') : '—'}
                            </div>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap font-mono text-[11px] tabular-nums text-[var(--erp-muted)]">
                            {sm.selectedDateLabel}
                          </td>
                          <td className="px-3 py-3 text-right font-mono font-bold tabular-nums">
                            {sm.totalShopsVisited}
                          </td>
                          <td className="px-3 py-3 text-right font-mono font-bold tabular-nums text-[var(--erp-text)]">
                            {sm.totalOrdersCreated}
                          </td>
                          <td className="px-3 py-3 text-right font-mono font-bold tabular-nums text-[var(--erp-text)]">
                            {formatInr(sm.totalOrderValue)}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums">
                            <span className="font-semibold text-teal-700 dark:text-teal-300">
                              {sm.shopkeeperSelfOrdersCount}
                            </span>
                            <div className="text-[10px] text-[var(--erp-muted)]">
                              {formatInr(sm.shopkeeperSelfOrdersValue)}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap text-[11px]">
                            <span className="text-amber-700 dark:text-amber-300 font-semibold">{sm.pendingOrders}</span>
                            {' / '}
                            <span className="text-emerald-700 dark:text-emerald-300 font-semibold">{sm.deliveredOrders}</span>
                            {' / '}
                            <span className="text-rose-700 dark:text-rose-300 font-semibold">{sm.cancelledOrders}</span>
                          </td>
                          <td className="px-3 py-3 text-right font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                            {formatInr(sm.collectionAmount)}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-300">
                            {formatInr(sm.pendingCollection)}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums text-[var(--erp-muted)]">
                            {formatInr(sm.dailyTarget)}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap min-w-[115px]">
                            <div className="flex items-center justify-between text-[11px] font-mono font-bold tabular-nums">
                              <span>{sm.targetAchievementPct.toFixed(1)}%</span>
                            </div>
                            <div className="h-1.5 rounded-full bg-[var(--erp-surface-2)] overflow-hidden mt-1">
                              <div
                                className={`h-full rounded-full ${
                                  sm.targetAchievementPct >= 100
                                    ? 'bg-emerald-500'
                                    : sm.targetAchievementPct >= 50
                                    ? 'bg-[#315FEA]'
                                    : 'bg-amber-500'
                                }`}
                                style={{ width: `${Math.min(100, Math.max(0, sm.targetAchievementPct))}%` }}
                              />
                            </div>
                          </td>
                          <td className="px-3 py-3 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedPerfSalesmanId(sm.salesmanId);
                                setPerfDetailTab('SALESMAN_ORDERS');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] hover:bg-[var(--erp-surface-2)] text-[11px] font-semibold text-[var(--erp-text)] cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              Open
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* COMPLETE ORDER DETAILS & LIFECYCLE HISTORY MODAL */}
      <BillerMonitorOrderDetailModal
        orderId={detailOrderId}
        onClose={() => setDetailOrderId(null)}
        onOpenBillingModal={onOpenBillingModal}
        onOpenAssignDeliveryModal={onOpenAssignDeliveryModal}
        onViewInvoice={onViewInvoice}
        onViewPhoto={onViewPhoto}
        onViewProof={onViewProof}
        onOrderMutated={() => setRefreshTick((t) => t + 1)}
        onNotify={onNotify}
      />
    </div>
  );
};

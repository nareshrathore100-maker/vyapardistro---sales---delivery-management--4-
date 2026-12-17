import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  BarChart3,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  History,
  Inbox,
  LayoutDashboard,
  Lock,
  MessageSquare,
  Package,
  PackageCheck,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Store,
  Truck,
  UserCheck,
  WalletCards,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Order, WarehouseDamageIssueType, isAdminRole } from '../../types';
import { ROLE_MENU_REGISTRY } from '../../utils/menuRegistry';
import { RoleSidebarLayout, SidebarMenuNode } from '../layout/RoleSidebarLayout';
import { ExpenseWorkspace } from '../common/ExpenseWorkspace';
import { AccountCenterPanel } from '../common/AccountCenterPanel';
import { PhotoOrderViewerModal } from '../common/PhotoOrderViewerModal';
import { EmployeeKycSubmissionModal } from '../common/EmployeeKycSubmissionModal';
import { TeamChatModule } from '../chat/TeamChatModule';
import { PackerWorkspaceModal, LivePackingDraftPayload } from './PackerWorkspaceModal';
import { PackerForwardModal } from './PackerForwardModal';
import { PackerCorrectionModal } from './PackerCorrectionModal';
import { PackerOrderDiscussionModal } from './PackerOrderDiscussionModal';
import { DailyPackingReportPanel } from './DailyPackingReportPanel';

type PackerSectionId =
  | 'AVAILABLE'
  | 'ACTIVE'
  | 'ON_HOLD'
  | 'FORWARDED'
  | 'CORRECTION'
  | 'COMPLETED'
  | 'BILLING_COMPLETE'
  | 'DELIVERED_COMPLETE'
  | 'HISTORY'
  | 'REPORTS';

const DAMAGE_ISSUE_LABELS: Record<WarehouseDamageIssueType, string> = {
  DAMAGED: 'फटा / टूटा माल (Damaged)',
  EXPIRED: 'एक्सपायर्ड बैच (Expired)',
  LEAKAGE: 'लीकेज / तेल रिसाव (Leakage)',
  BROKEN: 'पैकेट/कांच टूटा (Broken)',
  WRONG_PRODUCT: 'गलत उत्पाद मिला (Wrong Product)',
  OPEN_CARTON: 'खुला कार्टन / कम पीस (Open Carton)',
};

const QUICK_HOLD_REASONS = [
  'दूसरा Urgent Order आया है',
  'सामान उपलब्ध नहीं है',
  'Item की जानकारी चाहिए',
  'Stock / Quantity में समस्या',
  'Shopkeeper / Salesman से जानकारी चाहिए',
  'Biller से जानकारी चाहिए',
  'अन्य कारण',
];

function getTodayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getOrderCreatedByLabel(order: Order): string {
  if (order.placedByRole === 'RETAILER' || order.placedByRole === 'REORDER') return 'Shopkeeper';
  if (order.placedByRole === 'BILLER') return 'Biller';
  if (order.placedByRole === 'ADMIN') return 'Admin';
  if (order.salesmanName && order.salesmanName !== 'Self Order') return `Salesman (${order.salesmanName})`;
  return 'Salesman';
}

function formatWaitingTime(isoDate: string | undefined, nowMs: number): string {
  if (!isoDate) return '—';
  const mins = Math.max(0, Math.floor((nowMs - new Date(isoDate).getTime()) / 60000));
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hrs < 24) return `${hrs}h ${rem}m`;
  return `${Math.floor(hrs / 24)}d ${hrs % 24}h`;
}

function formatShortDateTime(iso?: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function isOrderBilled(o: Order): boolean {
  return Boolean(
    o.busyInvoiceNumber ||
      o.busyInvoiceDate ||
      ['BILLED_DISPATCHED', 'DELIVERY_SCHEDULED', 'OUT_FOR_DELIVERY', 'PARTIALLY_DELIVERED'].includes(o.status)
  );
}

function isOrderDelivered(o: Order): boolean {
  return o.status === 'DELIVERED' || Boolean(o.deliveredAt);
}

function getPackingProgress(order: Order): { packedItems: number; totalItems: number; percent: number } {
  const items = order.items || [];
  const draftList = order.packingProgressDraft?.itemsDraft || [];
  const draftMap = new Map(draftList.map((d) => [d.productId, d]));
  const extraAddedDrafts = draftList.filter(
    (d) => d.addedDuringPacking && !items.some((it) => it.productId === d.productId)
  );
  const totalItems = items.length + extraAddedDrafts.length;
  if (totalItems === 0) return { packedItems: 0, totalItems: 0, percent: 0 };
  let packedItems = 0;
  for (const it of items) {
    const draft = draftMap.get(it.productId);
    const done =
      Boolean(draft?.confirmed) ||
      Boolean(draft?.completed) ||
      Boolean(draft?.removedDuringPacking) ||
      it.packingStatus === 'PACKED' ||
      it.packingStatus === 'SHORT' ||
      Boolean(it.removedDuringPacking);
    if (done) packedItems += 1;
  }
  for (const ad of extraAddedDrafts) {
    if (ad.confirmed || ad.completed || ad.packedQuantity > 0) packedItems += 1;
  }
  return { packedItems, totalItems, percent: Math.round((packedItems / totalItems) * 100) };
}

function getPackageSummary(order: Order): string {
  const parts: string[] = [];
  const c = order.cartonPackageCount ?? order.packedBoxesCount ?? 0;
  const b = order.packedBoxesPackageCount ?? 0;
  const p = order.packedPacketsPackageCount ?? 0;
  const t = order.thailaPackageCount ?? order.packedTheliCount ?? 0;
  const k = order.kattaPackageCount ?? order.packedKattaCount ?? 0;
  const l = order.loosePackageCount ?? order.otherPackageCount ?? 0;
  if (c > 0) parts.push(`${c} Carton`);
  if (b > 0) parts.push(`${b} Box`);
  if (p > 0) parts.push(`${p} Pkt`);
  if (t > 0) parts.push(`${t} Thaila`);
  if (k > 0) parts.push(`${k} Katta`);
  if (l > 0) parts.push(`${l} Loose`);
  if (parts.length === 0 && (order.totalNagCount || 0) > 0) parts.push(`${order.totalNagCount} Nag`);
  return parts.length > 0 ? parts.join(' · ') : `${order.items.length} SKU`;
}

export const PackingModule: React.FC = () => {
  const {
    currentUser,
    orders,
    products,
    retailers,
    warehouseDamageReports,
    startOrderPacking,
    holdOrderPacking,
    resumeOrderPacking,
    acceptForwardedOrder,
    reportWarehouseDamage,
    chatUnreadCount,
    refreshBootstrap,
  } = useApp();

  const [activeMenuKey, setActiveMenuKey] = useState<string>('PK_DASHBOARD');
  const [activeSubmenuKey, setActiveSubmenuKey] = useState<string>('PK_DASH_OVERVIEW');
  const [activeSection, setActiveSection] = useState<PackerSectionId>('AVAILABLE');
  const [exceptionsSubTab, setExceptionsSubTab] = useState<'CORRECTION' | 'DAMAGE'>('CORRECTION');

  // Filters & sorting
  const [searchTerm, setSearchTerm] = useState('');
  const [villageFilter, setVillageFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'SHOPKEEPER' | 'SALESMAN' | 'BILLER'>('ALL');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'NEWEST' | 'OLDEST' | 'URGENT' | 'WAITING'>('URGENT');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 25;

  // Live clock & polling
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [refreshing, setRefreshing] = useState(false);
  const [actionBusyOrderId, setActionBusyOrderId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Modals
  const [workspaceOrderId, setWorkspaceOrderId] = useState<string | null>(null);
  const [workspaceReadOnly, setWorkspaceReadOnly] = useState(false);
  const [forwardModalState, setForwardModalState] = useState<{
    order: Order;
    liveDraft?: LivePackingDraftPayload;
  } | null>(null);
  const [correctionOrder, setCorrectionOrder] = useState<Order | null>(null);
  const [discussionOrder, setDiscussionOrder] = useState<Order | null>(null);
  const [photoViewerOrder, setPhotoViewerOrder] = useState<Order | null>(null);
  const [kycModalOpen, setKycModalOpen] = useState(false);

  // Quick hold modal (for direct Hold from Active list)
  const [quickHoldOrder, setQuickHoldOrder] = useState<Order | null>(null);
  const [quickHoldReason, setQuickHoldReason] = useState(QUICK_HOLD_REASONS[0]);
  const [quickHoldCustom, setQuickHoldCustom] = useState('');
  const [quickHoldBusy, setQuickHoldBusy] = useState(false);

  // Warehouse Damage reporting form (preserved existing feature under PK_EXCEPTIONS)
  const [dmgProductId, setDmgProductId] = useState('');
  const [dmgIssueType, setDmgIssueType] = useState<WarehouseDamageIssueType>('DAMAGED');
  const [dmgQty, setDmgQty] = useState('1');
  const [dmgNotes, setDmgNotes] = useState('');
  const [dmgPhoto, setDmgPhoto] = useState('');
  const [dmgBusy, setDmgBusy] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  // Real-time background sync every 10s for 2-3 concurrent packers
  useEffect(() => {
    const t = setInterval(() => {
      void refreshBootstrap();
    }, 10000);
    return () => clearInterval(t);
  }, [refreshBootstrap]);

  useEffect(() => {
    const onGlobalNav = (ev: Event) => {
      const detail = (ev as CustomEvent<{ targetTab?: string }>).detail;
      if (!detail?.targetTab) return;
      if (detail.targetTab === 'orders' || detail.targetTab === 'packing') {
        setActiveMenuKey('PK_PACKING');
        setActiveSubmenuKey('PK_PACK_QUEUE');
        setActiveSection('AVAILABLE');
      } else if (detail.targetTab === 'expenses') {
        setActiveMenuKey('PK_EXPENSES');
        setActiveSubmenuKey('PK_EXP_MY');
      } else if (detail.targetTab === 'chat') {
        setActiveMenuKey('PK_TEAM_CHAT');
        setActiveSubmenuKey('PK_CHAT_ALL');
      }
    };
    window.addEventListener('erp:navigate', onGlobalNav);
    return () => window.removeEventListener('erp:navigate', onGlobalNav);
  }, []);

  useEffect(() => {
    setPage(1);
  }, [activeSection, searchTerm, villageFilter, sourceFilter, historyStatusFilter, sortBy]);

  if (!currentUser) return null;

  const isAdminViewer = isAdminRole(currentUser.role);
  const myId = currentUser.id;
  const todayIso = getTodayIso();

  const notify = (text: string, type: 'ok' | 'err' = 'ok') => {
    setBanner({ text, type });
  };

  const retailerCodeById = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of retailers) {
      if (r.retailerCode) map.set(r.id, r.retailerCode);
    }
    return map;
  }, [retailers]);

  // Base valid non-merged-child, non-cancelled orders
  const visibleOrders = useMemo(
    () => orders.filter((o) => !o.isMergedChild && o.status !== 'CANCELLED'),
    [orders]
  );

  const isOwnedByMe = (o: Order): boolean => {
    if (isAdminViewer) return true;
    return o.packerId === myId || o.assignedPackerId === myId;
  };

  // ==================== 10 DEDICATED SECTION BUCKETS ====================

  // 1. Available Orders: Unassigned, ready for any active packer to claim (NEVER includes On Hold, Forwarded, Billed, Delivered)
  const availableOrders = useMemo(
    () =>
      visibleOrders.filter((o) => {
        if (isOrderBilled(o) || isOrderDelivered(o)) return false;
        if (o.status === 'PACKED' || o.status === 'PACKING_IN_PROGRESS' || o.isHoldOrder) return false;
        if (o.forwardedToBiller) return false;
        if (o.packingForwardStatus === 'PENDING_ACCEPTANCE') return false;
        if (o.correctionRequired) return false;
        const hasOwner = Boolean(o.packerId || o.assignedPackerId);
        const locked = o.packingLockStatus === 'LOCKED' || o.packingLockStatus === 'ON_HOLD' || o.packingLockStatus === 'FORWARDED';
        if (hasOwner || locked) return false;
        return ['PENDING_APPROVAL', 'APPROVED', 'PENDING_PACKING'].includes(o.status);
      }),
    [visibleOrders]
  );

  // 2. My Active Packing (orders locked/claimed by logged-in packer; supports multiple orders simultaneously)
  const myActiveOrders = useMemo(
    () =>
      visibleOrders.filter((o) => {
        if (isOrderBilled(o) || isOrderDelivered(o)) return false;
        if (o.forwardedToBiller || o.correctionRequired) return false;
        if (o.packingForwardStatus === 'PENDING_ACCEPTANCE') return false;
        if (o.isHoldOrder || o.packingLockStatus === 'ON_HOLD') return false;
        if (o.status === 'PACKED') return false;
        return o.status === 'PACKING_IN_PROGRESS' && isOwnedByMe(o);
      }),
    [visibleOrders, myId, isAdminViewer]
  );

  // 3. On Hold (stays strictly in this packer's On Hold — NEVER returns to Available)
  const myHoldOrders = useMemo(
    () =>
      visibleOrders.filter((o) => {
        if (isOrderBilled(o) || isOrderDelivered(o)) return false;
        if (o.forwardedToBiller) return false;
        if (!o.isHoldOrder && o.packingLockStatus !== 'ON_HOLD') return false;
        return isOwnedByMe(o);
      }),
    [visibleOrders, myId, isAdminViewer]
  );

  // 4A. Received Forwarded Orders (awaiting my acceptance!)
  const receivedForwardOrders = useMemo(
    () =>
      visibleOrders.filter((o) => {
        if (isOrderBilled(o) || isOrderDelivered(o)) return false;
        if (o.packingForwardStatus !== 'PENDING_ACCEPTANCE') return false;
        if (isAdminViewer) return true;
        return o.packingForwardPendingToId === myId || o.forwardedToPackerId === myId;
      }),
    [visibleOrders, myId, isAdminViewer]
  );

  // 4B. Orders I Forwarded (to Another Packer or to Biller)
  const sentForwardOrders = useMemo(
    () =>
      visibleOrders.filter((o) => {
        if (isOrderDelivered(o)) return false;
        const sentToBillerByMe = o.forwardedToBiller && (isAdminViewer || o.forwardedToBillerById === myId || isOwnedByMe(o));
        const sentToPackerByMe = (o.packingForwardHistory || []).some(
          (rec) => isAdminViewer || rec.fromPackerId === myId
        );
        return sentToBillerByMe || sentToPackerByMe;
      }),
    [visibleOrders, myId, isAdminViewer]
  );

  // 5. Correction Required (sent back by Biller before billing — pinned at TOP!)
  const correctionRequiredOrders = useMemo(
    () =>
      visibleOrders.filter((o) => {
        if (isOrderBilled(o) || isOrderDelivered(o)) return false;
        if (!o.correctionRequired) return false;
        return isAdminViewer || isOwnedByMe(o) || !o.packerId;
      }),
    [visibleOrders, myId, isAdminViewer]
  );

  // 6. Completed Packing (packed & awaiting Biller billing)
  const completedPackingOrders = useMemo(
    () =>
      visibleOrders.filter((o) => {
        if (isOrderBilled(o) || isOrderDelivered(o)) return false;
        if (o.correctionRequired) return false;
        return o.status === 'PACKED' && isOwnedByMe(o);
      }),
    [visibleOrders, myId, isAdminViewer]
  );

  // 7. Billing Complete (Read-Only — bill generated, packing edits LOCKED)
  const billingCompleteOrders = useMemo(
    () =>
      visibleOrders.filter((o) => {
        if (isOrderDelivered(o)) return false;
        if (!isOrderBilled(o)) return false;
        return isOwnedByMe(o);
      }),
    [visibleOrders, myId, isAdminViewer]
  );

  // 8. Delivered Complete (Read-Only — delivered, discussions auto-closed)
  const deliveredCompleteOrders = useMemo(
    () =>
      visibleOrders.filter((o) => {
        if (!isOrderDelivered(o)) return false;
        return isOwnedByMe(o);
      }),
    [visibleOrders, myId, isAdminViewer]
  );

  // 9. Packing History (all orders touched by this packer across all stages)
  const packingHistoryOrders = useMemo(
    () =>
      visibleOrders.filter((o) => {
        if (isAdminViewer) return Boolean(o.packerId || o.assignedPackerId || o.packedAt);
        return (
          isOwnedByMe(o) ||
          (o.packingForwardHistory || []).some((r) => r.fromPackerId === myId || r.toPackerId === myId)
        );
      }),
    [visibleOrders, myId, isAdminViewer]
  );

  // Today KPI counts
  const completedTodayCount = useMemo(
    () =>
      packingHistoryOrders.filter((o) => (o.packedAt || o.packingCompletedAt || '').slice(0, 10) === todayIso).length,
    [packingHistoryOrders, todayIso]
  );
  const deliveredTodayCount = useMemo(
    () => deliveredCompleteOrders.filter((o) => (o.deliveredAt || '').slice(0, 10) === todayIso).length,
    [deliveredCompleteOrders, todayIso]
  );

  const villages = useMemo(() => {
    const set = new Set<string>();
    for (const o of visibleOrders) {
      if (o.village) set.add(o.village);
    }
    return Array.from(set).sort();
  }, [visibleOrders]);

  // Filter & Sort helper for any list
  const applyFilters = (list: Order[]): Order[] => {
    const q = searchTerm.trim().toLowerCase();
    const filtered = list.filter((o) => {
      if (villageFilter !== 'ALL' && o.village !== villageFilter) return false;
      if (sourceFilter !== 'ALL') {
        if (sourceFilter === 'SHOPKEEPER' && o.placedByRole !== 'RETAILER' && o.placedByRole !== 'REORDER') return false;
        if (sourceFilter === 'BILLER' && o.placedByRole !== 'BILLER' && o.placedByRole !== 'ADMIN') return false;
        if (sourceFilter === 'SALESMAN' && o.placedByRole !== 'SALESMAN') return false;
      }
      if (activeSection === 'HISTORY' && historyStatusFilter !== 'ALL') {
        if (historyStatusFilter === 'BILLED' && !isOrderBilled(o)) return false;
        else if (historyStatusFilter === 'DELIVERED' && !isOrderDelivered(o)) return false;
        else if (historyStatusFilter === 'CORRECTION' && !o.correctionRequired) return false;
        else if (historyStatusFilter === 'ON_HOLD' && !o.isHoldOrder && o.packingLockStatus !== 'ON_HOLD') return false;
        else if (historyStatusFilter === 'PACKED' && o.status !== 'PACKED') return false;
      }
      if (q) {
        const code = (retailerCodeById.get(o.retailerId) || '').toLowerCase();
        const hit =
          o.orderNumber.toLowerCase().includes(q) ||
          o.retailerName.toLowerCase().includes(q) ||
          (o.village || '').toLowerCase().includes(q) ||
          (o.busyInvoiceNumber || '').toLowerCase().includes(q) ||
          (o.packerName || '').toLowerCase().includes(q) ||
          code.includes(q);
        if (!hit) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'URGENT') {
        const ua = (a.correctionRequired ? 3 : 0) + (a.isEmergency || a.packingPriority === 'URGENT' ? 2 : 0);
        const ub = (b.correctionRequired ? 3 : 0) + (b.isEmergency || b.packingPriority === 'URGENT' ? 2 : 0);
        if (ub !== ua) return ub - ua;
      }
      if (sortBy === 'OLDEST' || sortBy === 'WAITING') {
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  };

  // Current list for table/card rendering
  const currentList = useMemo(() => {
    switch (activeSection) {
      case 'AVAILABLE':
        return applyFilters(availableOrders);
      case 'ACTIVE':
        return applyFilters(myActiveOrders);
      case 'ON_HOLD':
        return applyFilters(myHoldOrders);
      case 'CORRECTION':
        return applyFilters(correctionRequiredOrders);
      case 'COMPLETED':
        return applyFilters(completedPackingOrders);
      case 'BILLING_COMPLETE':
        return applyFilters(billingCompleteOrders);
      case 'DELIVERED_COMPLETE':
        return applyFilters(deliveredCompleteOrders);
      case 'HISTORY':
        return applyFilters(packingHistoryOrders);
      default:
        return [];
    }
  }, [
    activeSection,
    availableOrders,
    myActiveOrders,
    myHoldOrders,
    correctionRequiredOrders,
    completedPackingOrders,
    billingCompleteOrders,
    deliveredCompleteOrders,
    packingHistoryOrders,
    searchTerm,
    villageFilter,
    sourceFilter,
    historyStatusFilter,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(currentList.length / PAGE_SIZE));
  const pagedList = useMemo(
    () => currentList.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [currentList, page]
  );

  // Active workspace order (live from state so auto-saves / locks reflect immediately)
  const workspaceOrder = useMemo(
    () => (workspaceOrderId ? orders.find((o) => o.id === workspaceOrderId) || null : null),
    [orders, workspaceOrderId]
  );

  // ==================== ACTIONS ====================

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshBootstrap();
    } finally {
      setRefreshing(false);
    }
  };

  const handleClaimOrder = async (order: Order) => {
    if (actionBusyOrderId) return;
    setActionBusyOrderId(order.id);
    setBanner(null);
    const res = await startOrderPacking(order.id);
    setActionBusyOrderId(null);
    if (!res.success) {
      // Displays exact Hindi collision message from backend if another packer claimed first
      notify(res.error || 'यह Order पहले ही दूसरे Packer द्वारा लिया जा चुका है।', 'err');
      void refreshBootstrap();
      return;
    }
    notify(`Order ${order.orderNumber} claimed for packing. Workspace opened.`);
    setActiveSection('ACTIVE');
    setWorkspaceReadOnly(false);
    setWorkspaceOrderId(order.id);
  };

  const handleResumeHoldOrder = async (order: Order) => {
    if (actionBusyOrderId) return;
    setActionBusyOrderId(order.id);
    const res = await resumeOrderPacking(order.id);
    setActionBusyOrderId(null);
    if (!res.success) {
      notify(res.error || 'Could not resume held order', 'err');
      return;
    }
    notify(`Resumed ${order.orderNumber} with saved progress restored.`);
    setActiveSection('ACTIVE');
    setWorkspaceReadOnly(false);
    setWorkspaceOrderId(order.id);
  };

  const handleAcceptForward = async (order: Order) => {
    if (actionBusyOrderId) return;
    setActionBusyOrderId(order.id);
    const res = await acceptForwardedOrder(order.id);
    setActionBusyOrderId(null);
    if (!res.success) {
      notify(res.error || 'Could not accept forwarded order', 'err');
      return;
    }
    notify(`Forwarded order ${order.orderNumber} accepted into My Active Packing.`);
    setActiveSection('ACTIVE');
    setWorkspaceReadOnly(false);
    setWorkspaceOrderId(order.id);
  };

  const handleQuickHoldSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickHoldOrder) return;
    const reason = quickHoldReason === 'अन्य कारण' ? quickHoldCustom.trim() : quickHoldReason;
    if (reason.length < 3) {
      notify('कृपया Hold का कारण स्पष्ट रूप से लिखें।', 'err');
      return;
    }
    setQuickHoldBusy(true);
    const res = await holdOrderPacking(quickHoldOrder.id, { holdReason: reason });
    setQuickHoldBusy(false);
    if (!res.success) {
      notify(res.error || 'Could not put order on hold', 'err');
      return;
    }
    notify(`Order ${quickHoldOrder.orderNumber} moved to On Hold (your progress is safely preserved).`);
    setQuickHoldOrder(null);
    setQuickHoldCustom('');
    setActiveSection('ON_HOLD');
  };

  const handleDamagePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      notify('Photo must be under 4 MB', 'err');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setDmgPhoto(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleDamageSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const product = products.find((p) => p.id === dmgProductId);
    const qty = Math.max(1, Number(dmgQty) || 1);
    if (!product) {
      notify('Select a product first.', 'err');
      return;
    }
    setDmgBusy(true);
    const res = await reportWarehouseDamage({
      productId: product.id,
      issueType: dmgIssueType,
      casesCount: 0,
      piecesCount: qty,
      reason: DAMAGE_ISSUE_LABELS[dmgIssueType] || dmgIssueType,
      notes: dmgNotes.trim() || 'Reported from Packer Portal',
      photoUrl: dmgPhoto || undefined,
    });
    setDmgBusy(false);
    if (!res.success) {
      notify(res.error || 'Damage report failed', 'err');
      return;
    }
    notify(`Damage/Shortage report submitted for ${product.name}.`);
    setDmgProductId('');
    setDmgQty('1');
    setDmgNotes('');
    setDmgPhoto('');
  };

  // ==================== SIDEBAR MENUS ====================

  const packerSidebarMenus: SidebarMenuNode[] = useMemo(() => {
    const iconMap: Record<string, React.ReactNode> = {
      PK_DASHBOARD: <LayoutDashboard className="w-4 h-4" />,
      PK_PACKING: <Package className="w-4 h-4" />,
      PK_EXCEPTIONS: <ShieldAlert className="w-4 h-4" />,
      PK_SUMMARY: <BarChart3 className="w-4 h-4" />,
      PK_WORK: <History className="w-4 h-4" />,
      PK_TEAM_CHAT: <MessageSquare className="w-4 h-4" />,
      PK_EXPENSES: <WalletCards className="w-4 h-4" />,
      PK_ACCOUNT: <UserCheck className="w-4 h-4" />,
    };
    return ROLE_MENU_REGISTRY.PACKER.map((m) => ({
      ...m,
      icon: iconMap[m.key],
      badgeCount:
        m.key === 'PK_PACKING'
          ? availableOrders.length + myActiveOrders.length + receivedForwardOrders.length
          : m.key === 'PK_EXCEPTIONS'
          ? correctionRequiredOrders.length
          : m.key === 'PK_TEAM_CHAT'
          ? chatUnreadCount
          : undefined,
      subBadges: {
        PK_PACK_QUEUE: availableOrders.length + myActiveOrders.length + myHoldOrders.length + receivedForwardOrders.length,
        PK_PACK_HISTORY: completedPackingOrders.length + billingCompleteOrders.length + deliveredCompleteOrders.length,
        PK_EXC_CORRECTION: correctionRequiredOrders.length,
        PK_EXC_DAMAGE: warehouseDamageReports.filter((d) => d.quarantineStatus === 'QUARANTINED').length,
      },
    }));
  }, [
    availableOrders.length,
    myActiveOrders.length,
    myHoldOrders.length,
    receivedForwardOrders.length,
    correctionRequiredOrders.length,
    completedPackingOrders.length,
    billingCompleteOrders.length,
    deliveredCompleteOrders.length,
    warehouseDamageReports,
    chatUnreadCount,
  ]);

  const handleSelectMenu = (menuKey: string, subKey: string) => {
    setActiveMenuKey(menuKey);
    setActiveSubmenuKey(subKey);
    if (menuKey === 'PK_DASHBOARD') {
      setActiveSection(myActiveOrders.length > 0 ? 'ACTIVE' : 'AVAILABLE');
    } else if (menuKey === 'PK_PACKING') {
      if (subKey === 'PK_PACK_HISTORY') setActiveSection('COMPLETED');
      else setActiveSection('AVAILABLE');
    } else if (menuKey === 'PK_EXCEPTIONS') {
      if (subKey === 'PK_EXC_DAMAGE') setExceptionsSubTab('DAMAGE');
      else setExceptionsSubTab('CORRECTION');
    } else if (menuKey === 'PK_SUMMARY') {
      setActiveSection('REPORTS');
    } else if (menuKey === 'PK_WORK') {
      setActiveSection('HISTORY');
    }
  };

  const jumpToSection = (section: PackerSectionId) => {
    setActiveSection(section);
    if (section === 'REPORTS') {
      setActiveMenuKey('PK_SUMMARY');
      setActiveSubmenuKey('PK_SUM_VIEW');
    } else if (section === 'HISTORY') {
      setActiveMenuKey('PK_WORK');
      setActiveSubmenuKey('PK_WRK_TASKS');
    } else {
      setActiveMenuKey('PK_PACKING');
      setActiveSubmenuKey(
        ['COMPLETED', 'BILLING_COMPLETE', 'DELIVERED_COMPLETE'].includes(section)
          ? 'PK_PACK_HISTORY'
          : 'PK_PACK_QUEUE'
      );
    }
  };

  const SECTION_TABS: Array<{
    id: PackerSectionId;
    label: string;
    count?: number;
    urgent?: boolean;
  }> = [
    { id: 'AVAILABLE', label: 'Available Orders', count: availableOrders.length },
    { id: 'ACTIVE', label: 'My Active Packing', count: myActiveOrders.length },
    { id: 'ON_HOLD', label: 'On Hold', count: myHoldOrders.length },
    {
      id: 'FORWARDED',
      label: 'Forwarded / Received',
      count: receivedForwardOrders.length + sentForwardOrders.length,
      urgent: receivedForwardOrders.length > 0,
    },
    {
      id: 'CORRECTION',
      label: 'Correction Required',
      count: correctionRequiredOrders.length,
      urgent: correctionRequiredOrders.length > 0,
    },
    { id: 'COMPLETED', label: 'Completed Packing', count: completedPackingOrders.length },
    { id: 'BILLING_COMPLETE', label: 'Billing Complete', count: billingCompleteOrders.length },
    { id: 'DELIVERED_COMPLETE', label: 'Delivered Complete', count: deliveredCompleteOrders.length },
    { id: 'HISTORY', label: 'Packing History', count: packingHistoryOrders.length },
    { id: 'REPORTS', label: 'My Packing Reports' },
  ];

  const isMainPackingView =
    activeMenuKey === 'PK_DASHBOARD' ||
    activeMenuKey === 'PK_PACKING' ||
    activeMenuKey === 'PK_SUMMARY' ||
    activeMenuKey === 'PK_WORK';

  // ==================== ORDER ROW ACTION BUTTONS ====================

  const renderOrderActions = (order: Order, compact = false) => {
    const busy = actionBusyOrderId === order.id;
    const billed = isOrderBilled(order);
    const delivered = isOrderDelivered(order);

    const btnBase = compact
      ? 'min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition'
      : 'px-2.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-50 transition';

    return (
      <div className={`flex flex-wrap items-center gap-1.5 ${compact ? 'w-full' : 'justify-end'}`}>
        {(order.photoPages?.length || order.originalPhotoPages?.length || 0) > 0 && (
          <button
            type="button"
            onClick={() => setPhotoViewerOrder(order)}
            className={`${btnBase} border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-teal-600`}
            title="View Handwritten Order Photo"
          >
            <Camera className="w-3.5 h-3.5 text-teal-600" />
            <span>Photo</span>
          </button>
        )}

        {/* Section 1: AVAILABLE -> Take for Packing */}
        {activeSection === 'AVAILABLE' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleClaimOrder(order)}
            className={`${btnBase} bg-[#0B1F3A] hover:bg-[#1D4ED8] text-white shadow-xs`}
          >
            <PackageCheck className="w-4 h-4" />
            <span>{busy ? 'Claiming...' : 'Take for Packing'}</span>
          </button>
        )}

        {/* Section 2: MY ACTIVE PACKING */}
        {activeSection === 'ACTIVE' && (
          <>
            <button
              type="button"
              onClick={() => {
                setWorkspaceReadOnly(false);
                setWorkspaceOrderId(order.id);
              }}
              className={`${btnBase} bg-[#0D9488] hover:bg-[#0F766E] text-white`}
            >
              <PlayCircle className="w-3.5 h-3.5" />
              <span>Continue Packing</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setQuickHoldOrder(order);
                setQuickHoldReason(QUICK_HOLD_REASONS[0]);
                setQuickHoldCustom('');
              }}
              className={`${btnBase} border border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 hover:bg-amber-100`}
            >
              <PauseCircle className="w-3.5 h-3.5" />
              <span>Hold</span>
            </button>
            <button
              type="button"
              onClick={() => setForwardModalState({ order })}
              className={`${btnBase} border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-[#1D4ED8]`}
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>Forward</span>
            </button>
            <button
              type="button"
              onClick={() => setDiscussionOrder(order)}
              className={`${btnBase} border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-teal-600`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Discuss</span>
            </button>
          </>
        )}

        {/* Section 3: ON HOLD */}
        {activeSection === 'ON_HOLD' && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleResumeHoldOrder(order)}
              className={`${btnBase} bg-[#0D9488] hover:bg-[#0F766E] text-white`}
            >
              <PlayCircle className="w-3.5 h-3.5" />
              <span>{busy ? 'Resuming...' : 'Resume Packing'}</span>
            </button>
            <button
              type="button"
              onClick={() => setForwardModalState({ order })}
              className={`${btnBase} border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200`}
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>Forward</span>
            </button>
            <button
              type="button"
              onClick={() => setDiscussionOrder(order)}
              className={`${btnBase} border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Discuss</span>
            </button>
          </>
        )}

        {/* Section 5: CORRECTION REQUIRED */}
        {activeSection === 'CORRECTION' && (
          <>
            <button
              type="button"
              onClick={() => setCorrectionOrder(order)}
              className={`${btnBase} bg-rose-600 hover:bg-rose-700 text-white`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Fix & Resubmit</span>
            </button>
            <button
              type="button"
              onClick={() => setDiscussionOrder(order)}
              className={`${btnBase} border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Discuss Biller</span>
            </button>
          </>
        )}

        {/* Section 6, 7, 8, 9: COMPLETED / BILLING COMPLETE / DELIVERED COMPLETE / HISTORY */}
        {['COMPLETED', 'BILLING_COMPLETE', 'DELIVERED_COMPLETE', 'HISTORY'].includes(activeSection) && (
          <>
            <button
              type="button"
              onClick={() => {
                setWorkspaceReadOnly(true);
                setWorkspaceOrderId(order.id);
              }}
              className={`${btnBase} border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-[#0B1F3A]`}
            >
              {billed || delivered ? <Lock className="w-3.5 h-3.5 text-slate-500" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{billed || delivered ? 'View (Read-Only)' : 'View Packing'}</span>
            </button>
            {activeSection === 'HISTORY' && order.correctionRequired && !billed && !delivered && (
              <button
                type="button"
                onClick={() => setCorrectionOrder(order)}
                className={`${btnBase} bg-rose-600 hover:bg-rose-700 text-white`}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Fix Correction</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setDiscussionOrder(order)}
              className={`${btnBase} border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{delivered ? 'Closed Chat' : 'Discuss'}</span>
            </button>
          </>
        )}
      </div>
    );
  };

  return (
    <RoleSidebarLayout
      roleTitle="Warehouse Packer"
      roleTitleHi="वेयरहाउस पैकर पोर्टल"
      menus={packerSidebarMenus}
      activeMenuKey={activeMenuKey}
      activeSubmenuKey={activeSubmenuKey}
      onSelect={handleSelectMenu}
      headerActions={
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => jumpToSection('AVAILABLE')}
            className="px-2.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white font-semibold font-mono tabular-nums cursor-pointer"
          >
            Available: {availableOrders.length}
          </button>
          <button
            type="button"
            onClick={() => jumpToSection('ACTIVE')}
            className="px-2.5 py-1.5 rounded-lg bg-[#0D9488] text-white font-semibold font-mono tabular-nums cursor-pointer"
          >
            My Active: {myActiveOrders.length}
          </button>
          {correctionRequiredOrders.length > 0 && (
            <button
              type="button"
              onClick={() => jumpToSection('CORRECTION')}
              className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white font-bold font-mono tabular-nums cursor-pointer"
            >
              Correction: {correctionRequiredOrders.length}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleManualRefresh()}
            className="mi-btn-outline px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
            title="Refresh live packing queue"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setKycModalOpen(true)}
            className="mi-btn-outline px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
          >
            <UserCheck className="w-3.5 h-3.5" /> My KYC
          </button>
        </div>
      }
    >
      <div className="pb-20 lg:pb-4 space-y-4">
        {/* Global Status Toast Banner */}
        {banner && (
          <div
            className={`rounded-xl border px-4 py-3 text-sm font-medium flex items-center justify-between gap-3 ${
              banner.type === 'err'
                ? 'border-rose-300 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200'
                : 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {banner.type === 'err' ? (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              )}
              <span>{banner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* MAIN PACKING OPERATIONS & DASHBOARD */}
        {isMainPackingView && (
          <>
            {/* PINNED TOP ALERT: Biller Correction Required */}
            {correctionRequiredOrders.length > 0 && (
              <div className="rounded-xl border-2 border-rose-500 bg-rose-50 dark:bg-rose-950/40 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-extrabold tracking-wide">
                      CORRECTION REQUIRED
                    </span>
                    <span className="text-sm font-bold text-rose-900 dark:text-rose-100">
                      {correctionRequiredOrders.length} order(s) sent back by Biller before billing
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => jumpToSection('CORRECTION')}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Open Correction Queue
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {correctionRequiredOrders.slice(0, 4).map((co) => (
                    <div
                      key={co.id}
                      className="rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          <span className="font-mono text-rose-600 dark:text-rose-400">{co.orderNumber}</span> · {co.retailerName}
                        </div>
                        <div className="text-[11px] text-rose-700 dark:text-rose-300 truncate">
                          Biller ({co.activeCorrectionQuery?.raisedByName || 'Biller'}):{' '}
                          {co.activeCorrectionQuery?.reason || 'Correction requested'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCorrectionOrder(co)}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shrink-0 cursor-pointer"
                      >
                        Fix Now
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* PINNED TOP ALERT: Incoming Forwarded Orders Waiting Acceptance */}
            {receivedForwardOrders.length > 0 && (
              <div className="rounded-xl border border-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Inbox className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <div>
                    <div className="text-sm font-bold text-indigo-950 dark:text-indigo-100">
                      {receivedForwardOrders.length} Forwarded Order(s) Assigned to You — Pending Acceptance
                    </div>
                    <div className="text-xs text-indigo-800 dark:text-indigo-300">
                      Previous packing progress and notes are fully preserved. Click Accept to take over immediately.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => jumpToSection('FORWARDED')}
                  className="px-3.5 py-2 rounded-lg bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                >
                  Review & Accept ({receivedForwardOrders.length})
                </button>
              </div>
            )}

            {/* TOP SUMMARY KPI CARDS */}
            <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-2.5">
              {[
                {
                  id: 'AVAILABLE' as PackerSectionId,
                  label: 'Available Orders',
                  value: availableOrders.length,
                  accent: 'border-l-[#0B1F3A] dark:border-l-blue-400',
                  numCls: 'text-[#0B1F3A] dark:text-blue-300',
                },
                {
                  id: 'ACTIVE' as PackerSectionId,
                  label: 'My Active Packing',
                  value: myActiveOrders.length,
                  accent: 'border-l-[#0D9488]',
                  numCls: 'text-[#0D9488] dark:text-teal-300',
                },
                {
                  id: 'ON_HOLD' as PackerSectionId,
                  label: 'On Hold',
                  value: myHoldOrders.length,
                  accent: 'border-l-amber-500',
                  numCls: 'text-amber-700 dark:text-amber-300',
                },
                {
                  id: 'CORRECTION' as PackerSectionId,
                  label: 'Correction Required',
                  value: correctionRequiredOrders.length,
                  accent: 'border-l-rose-600',
                  numCls: 'text-rose-600 dark:text-rose-400',
                },
                {
                  id: 'COMPLETED' as PackerSectionId,
                  label: 'Completed Today',
                  value: completedTodayCount,
                  accent: 'border-l-emerald-600',
                  numCls: 'text-emerald-700 dark:text-emerald-300',
                },
                {
                  id: 'BILLING_COMPLETE' as PackerSectionId,
                  label: 'Billing Complete',
                  value: billingCompleteOrders.length,
                  accent: 'border-l-indigo-600',
                  numCls: 'text-indigo-700 dark:text-indigo-300',
                },
                {
                  id: 'DELIVERED_COMPLETE' as PackerSectionId,
                  label: 'Delivered Today',
                  value: deliveredTodayCount,
                  accent: 'border-l-slate-600',
                  numCls: 'text-slate-700 dark:text-slate-200',
                },
              ].map((kpi) => (
                <button
                  key={kpi.id}
                  type="button"
                  onClick={() => jumpToSection(kpi.id)}
                  className={`text-left rounded-xl border border-slate-200 dark:border-slate-700 border-l-4 ${kpi.accent} bg-white dark:bg-slate-900 p-3 hover:shadow-sm transition cursor-pointer ${
                    activeSection === kpi.id ? 'ring-2 ring-[#0D9488]/40' : ''
                  }`}
                >
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">{kpi.label}</div>
                  <div className={`text-2xl font-extrabold font-mono tabular-nums mt-0.5 ${kpi.numCls}`}>
                    {kpi.value}
                  </div>
                </button>
              ))}
            </div>

            {/* 10 DEDICATED SECTION NAVIGATION BAR */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 overflow-x-auto">
              <div className="flex items-center gap-1 min-w-max">
                {SECTION_TABS.map((tab) => {
                  const active = activeSection === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => jumpToSection(tab.id)}
                      className={`px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                        active
                          ? tab.id === 'CORRECTION'
                            ? 'bg-rose-600 text-white'
                            : 'bg-[#0B1F3A] dark:bg-[#0D9488] text-white'
                          : tab.urgent
                          ? 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span>{tab.label}</span>
                      {typeof tab.count === 'number' && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums ${
                            active
                              ? 'bg-white/20 text-white'
                              : tab.urgent
                              ? 'bg-rose-600 text-white'
                              : 'bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {tab.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* SECTION 10: MY PACKING REPORTS */}
            {activeSection === 'REPORTS' ? (
              <DailyPackingReportPanel />
            ) : activeSection === 'FORWARDED' ? (
              /* SECTION 4: FORWARDED ORDERS / RECEIVED ORDERS */
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {/* 4A: Received Forwarded Orders (Pending My Acceptance) */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="px-4 py-3 bg-[#0B1F3A] text-white flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold">Received Forwarded Orders ({receivedForwardOrders.length})</h3>
                      <p className="text-[11px] text-slate-300">
                        Orders handed over by another Packer — accept to continue packing with saved progress
                      </p>
                    </div>
                  </div>
                  {receivedForwardOrders.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">
                      No forwarded orders waiting for your acceptance.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800">
                      {receivedForwardOrders.map((o) => {
                        const lastFwd = (o.packingForwardHistory || [])[(o.packingForwardHistory || []).length - 1];
                        const prog = getPackingProgress(o);
                        return (
                          <div key={o.id} className="p-4 space-y-2.5">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-extrabold text-sm text-[#0B1F3A] dark:text-white">
                                    {o.orderNumber}
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/50 text-indigo-800 dark:text-indigo-200 text-[11px] font-bold">
                                    Pending Acceptance
                                  </span>
                                </div>
                                <div className="text-sm font-bold text-slate-800 dark:text-slate-100 mt-0.5">
                                  {o.retailerName}{' '}
                                  <span className="font-normal text-slate-500">· {o.village}</span>
                                </div>
                              </div>
                              <div className="text-right text-xs font-mono text-slate-500">
                                Progress: {prog.packedItems}/{prog.totalItems} items ({prog.percent}%)
                              </div>
                            </div>
                            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 p-2.5 text-xs space-y-1">
                              <div>
                                <span className="text-slate-500">From Packer:</span>{' '}
                                <strong className="text-slate-900 dark:text-white">
                                  {lastFwd?.fromPackerName || o.forwardedFromPackerName || 'Packer'}
                                </strong>
                                {lastFwd?.forwardedAt && (
                                  <span className="text-slate-500 ml-2">({formatShortDateTime(lastFwd.forwardedAt)})</span>
                                )}
                              </div>
                              <div>
                                <span className="text-slate-500">Reason:</span>{' '}
                                <strong className="text-amber-700 dark:text-amber-300">
                                  {lastFwd?.reason || o.forwardReason || 'Handover'}
                                </strong>
                              </div>
                              {lastFwd?.notes && (
                                <div className="text-slate-600 dark:text-slate-300">Notes: {lastFwd.notes}</div>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={actionBusyOrderId === o.id}
                                onClick={() => void handleAcceptForward(o)}
                                className="min-h-[42px] px-4 py-2 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                                <span>{actionBusyOrderId === o.id ? 'Accepting...' : 'Accept Order & Resume Packing'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setDiscussionOrder(o)}
                                className="min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <MessageSquare className="w-3.5 h-3.5" /> Discuss
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 4B: Orders I Forwarded (to Another Packer or Biller) */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="px-4 py-3 bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Orders I Forwarded ({sentForwardOrders.length})
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Handovers to another Packer or escalated to Biller Review Desk
                    </p>
                  </div>
                  {sentForwardOrders.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">
                      You have not forwarded any orders yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800">
                      {sentForwardOrders.map((o) => {
                        const lastFwd = (o.packingForwardHistory || [])[(o.packingForwardHistory || []).length - 1];
                        const isBillerEsc = Boolean(o.forwardedToBiller);
                        return (
                          <div key={o.id} className="p-4 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">
                                  {o.orderNumber}
                                </span>
                                <span className="ml-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                                  {o.retailerName}
                                </span>
                                <span className="ml-1.5 text-xs text-slate-500">· {o.village}</span>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                                  isBillerEsc
                                    ? 'bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200'
                                    : o.packingForwardStatus === 'PENDING_ACCEPTANCE'
                                    ? 'bg-indigo-100 dark:bg-indigo-900/50 text-indigo-800 dark:text-indigo-200'
                                    : 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200'
                                }`}
                              >
                                {isBillerEsc
                                  ? 'Biller Reviewing'
                                  : o.packingForwardStatus === 'PENDING_ACCEPTANCE'
                                  ? 'Pending Acceptance'
                                  : 'Accepted'}
                              </span>
                            </div>
                            <div className="text-xs text-slate-600 dark:text-slate-300">
                              To:{' '}
                              <strong>
                                {isBillerEsc
                                  ? 'Biller Review Desk'
                                  : lastFwd?.toPackerName || o.forwardedToPackerName || o.packerName || 'Packer'}
                              </strong>{' '}
                              · Reason:{' '}
                              <span className="font-semibold">
                                {isBillerEsc ? o.billerAttentionReason : lastFwd?.reason || o.forwardReason}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-[11px] text-slate-500">
                              <span>
                                {formatShortDateTime(isBillerEsc ? o.forwardedToBillerAt : lastFwd?.forwardedAt)}
                              </span>
                              <button
                                type="button"
                                onClick={() => setDiscussionOrder(o)}
                                className="text-[#0D9488] font-bold hover:underline cursor-pointer"
                              >
                                Open Discussion
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* SECTIONS 1, 2, 3, 5, 6, 7, 8, 9: UNIFIED FILTER BAR + DESKTOP TABLE + MOBILE CARDS */
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
                {/* Filter Toolbar */}
                <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-wrap items-center gap-2.5">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Search Order #, Shop Name, Shop ID, Village, Bill #..."
                      className="mi-input pl-9 py-2 w-full text-xs"
                    />
                  </div>
                  <select
                    value={villageFilter}
                    onChange={(e) => setVillageFilter(e.target.value)}
                    className="mi-input py-2 text-xs min-w-[140px]"
                  >
                    <option value="ALL">All Villages / Areas</option>
                    {villages.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <select
                    value={sourceFilter}
                    onChange={(e) => setSourceFilter(e.target.value as 'ALL' | 'SHOPKEEPER' | 'SALESMAN' | 'BILLER')}
                    className="mi-input py-2 text-xs"
                  >
                    <option value="ALL">All Sources</option>
                    <option value="SHOPKEEPER">Shopkeeper</option>
                    <option value="SALESMAN">Salesman</option>
                    <option value="BILLER">Biller</option>
                  </select>
                  {activeSection === 'HISTORY' && (
                    <select
                      value={historyStatusFilter}
                      onChange={(e) => setHistoryStatusFilter(e.target.value)}
                      className="mi-input py-2 text-xs"
                    >
                      <option value="ALL">All Statuses</option>
                      <option value="ON_HOLD">On Hold</option>
                      <option value="CORRECTION">Correction Required</option>
                      <option value="PACKED">Completed Packing</option>
                      <option value="BILLED">Billing Complete</option>
                      <option value="DELIVERED">Delivered Complete</option>
                    </select>
                  )}
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as 'NEWEST' | 'OLDEST' | 'URGENT' | 'WAITING')}
                    className="mi-input py-2 text-xs"
                  >
                    <option value="URGENT">Sort: Urgent First</option>
                    <option value="NEWEST">Sort: Newest First</option>
                    <option value="WAITING">Sort: Longest Waiting</option>
                    <option value="OLDEST">Sort: Oldest First</option>
                  </select>
                </div>

                {/* Read-Only Banner for Billing Complete & Delivered Complete */}
                {activeSection === 'BILLING_COMPLETE' && (
                  <div className="px-4 py-2.5 bg-indigo-50 dark:bg-indigo-950/40 border-b border-indigo-200 dark:border-indigo-900 text-xs text-indigo-900 dark:text-indigo-200 flex items-center gap-2">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>
                      <strong>Billing Complete (Read-Only):</strong> Bill has been generated by Biller. Packing edits are strictly locked.
                    </span>
                  </div>
                )}
                {activeSection === 'DELIVERED_COMPLETE' && (
                  <div className="px-4 py-2.5 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                    <Truck className="w-4 h-4 shrink-0" />
                    <span>
                      <strong>Delivered Complete (Read-Only):</strong> Order delivered to shop. All order discussions are automatically closed.
                    </span>
                  </div>
                )}

                {pagedList.length === 0 ? (
                  <div className="p-10 text-center space-y-1.5">
                    <Package className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                    <div className="text-sm font-bold text-slate-700 dark:text-slate-200">
                      No orders in {SECTION_TABS.find((t) => t.id === activeSection)?.label}
                    </div>
                    <div className="text-xs text-slate-500">
                      {activeSection === 'AVAILABLE'
                        ? 'New Shopkeeper, Salesman, and Biller orders appear here automatically.'
                        : 'Try clearing search or village filters.'}
                    </div>
                  </div>
                ) : (
                  <>
                    {/* DESKTOP TABLE (md+) */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            <th className="py-3 px-4">Order # & Time</th>
                            <th className="py-3 px-3">Shop & Village</th>
                            {activeSection === 'AVAILABLE' && <th className="py-3 px-3">Created By</th>}
                            <th className="py-3 px-3">Items / Qty</th>
                            {activeSection === 'AVAILABLE' && <th className="py-3 px-3">Waiting / Notes</th>}
                            {activeSection === 'ACTIVE' && <th className="py-3 px-3">Packing Progress</th>}
                            {activeSection === 'ON_HOLD' && <th className="py-3 px-3">Hold Reason & Saved Progress</th>}
                            {activeSection === 'CORRECTION' && <th className="py-3 px-3">Biller Correction Note</th>}
                            {activeSection === 'COMPLETED' && <th className="py-3 px-3">Packages & Packed At</th>}
                            {activeSection === 'BILLING_COMPLETE' && <th className="py-3 px-3">Bill Number & Date</th>}
                            {activeSection === 'DELIVERED_COMPLETE' && <th className="py-3 px-3">Delivered Info</th>}
                            {activeSection === 'HISTORY' && <th className="py-3 px-3">Status & Details</th>}
                            <th className="py-3 px-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {pagedList.map((order) => {
                            const prog = getPackingProgress(order);
                            const totalOrderedQty = order.items.reduce((s, it) => s + (it.originalQuantity ?? it.quantity), 0);
                            const shopCode = retailerCodeById.get(order.retailerId);
                            const urgent = order.isEmergency || order.packingPriority === 'URGENT';
                            return (
                              <tr
                                key={order.id}
                                className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 transition ${
                                  order.correctionRequired ? 'bg-rose-50/50 dark:bg-rose-950/20' : ''
                                }`}
                              >
                                <td className="py-3 px-4 align-top whitespace-nowrap">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-mono font-extrabold text-slate-900 dark:text-white">
                                      {order.orderNumber}
                                    </span>
                                    {urgent && (
                                      <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                                        URGENT
                                      </span>
                                    )}
                                    {order.correctionRequired && (
                                      <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                                        CORRECTION
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-500 mt-0.5">
                                    {formatShortDateTime(order.createdAt)}
                                  </div>
                                  {order.activePackingRefNumber && (
                                    <div className="font-mono text-[10px] text-[#0D9488] font-bold mt-0.5">
                                      Ref: {order.activePackingRefNumber}
                                    </div>
                                  )}
                                </td>

                                <td className="py-3 px-3 align-top">
                                  <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                                    <Store className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                    <span>{order.retailerName}</span>
                                  </div>
                                  <div className="text-[11px] text-slate-500 mt-0.5">
                                    {order.village}
                                    {shopCode ? <span className="font-mono ml-1.5">({shopCode})</span> : null}
                                  </div>
                                </td>

                                {activeSection === 'AVAILABLE' && (
                                  <td className="py-3 px-3 align-top whitespace-nowrap">
                                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                                      {getOrderCreatedByLabel(order)}
                                    </span>
                                  </td>
                                )}

                                <td className="py-3 px-3 align-top whitespace-nowrap font-mono tabular-nums">
                                  <div className="font-bold text-slate-900 dark:text-white">
                                    {order.items.length} items
                                  </div>
                                  <div className="text-[11px] text-slate-500">{totalOrderedQty} qty</div>
                                </td>

                                {activeSection === 'AVAILABLE' && (
                                  <td className="py-3 px-3 align-top max-w-[240px]">
                                    <div className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-amber-700 dark:text-amber-300">
                                      <Clock className="w-3.5 h-3.5" />
                                      <span>{formatWaitingTime(order.createdAt, nowMs)} waiting</span>
                                    </div>
                                    {order.orderRemarks && (
                                      <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate mt-0.5">
                                        {order.orderRemarks}
                                      </div>
                                    )}
                                  </td>
                                )}

                                {activeSection === 'ACTIVE' && (
                                  <td className="py-3 px-3 align-top min-w-[180px]">
                                    <div className="flex items-center justify-between text-[11px] font-mono mb-1">
                                      <span className="font-bold text-[#0D9488]">
                                        {prog.packedItems}/{prog.totalItems} packed
                                      </span>
                                      <span className="text-slate-500">{prog.percent}%</span>
                                    </div>
                                    <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                                      <div
                                        className="h-full bg-[#0D9488] transition-all"
                                        style={{ width: `${prog.percent}%` }}
                                      />
                                    </div>
                                    <div className="text-[10px] text-slate-500 mt-1">
                                      Started: {formatShortDateTime(order.packingClaimedAt || order.packingStartedAt)}
                                    </div>
                                  </td>
                                )}

                                {activeSection === 'ON_HOLD' && (
                                  <td className="py-3 px-3 align-top max-w-[260px]">
                                    <div className="font-bold text-amber-800 dark:text-amber-300">
                                      {order.holdReason || 'On Hold'}
                                    </div>
                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                      Saved: {prog.packedItems}/{prog.totalItems} items ({prog.percent}%) ·{' '}
                                      {formatShortDateTime(order.packingProgressDraft?.lastSavedAt || order.updatedAt)}
                                    </div>
                                  </td>
                                )}

                                {activeSection === 'CORRECTION' && (
                                  <td className="py-3 px-3 align-top max-w-[280px]">
                                    <div className="font-bold text-rose-700 dark:text-rose-300">
                                      {order.activeCorrectionQuery?.reason || 'Biller requested correction'}
                                    </div>
                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                      By {order.activeCorrectionQuery?.raisedByName || 'Biller'} ·{' '}
                                      {order.activeCorrectionQuery?.items?.length || 0} item(s) flagged
                                    </div>
                                  </td>
                                )}

                                {activeSection === 'COMPLETED' && (
                                  <td className="py-3 px-3 align-top">
                                    <div className="font-bold text-emerald-700 dark:text-emerald-300">
                                      {getPackageSummary(order)}
                                    </div>
                                    <div className="text-[11px] text-slate-600 dark:text-slate-300 font-mono mt-0.5">
                                      Completed: {formatShortDateTime(order.packingCompletedAt || order.packedAt)}
                                    </div>
                                    {order.billerPackingDiffApprovalStatus === 'PENDING_APPROVAL' && (
                                      <div className="text-[10px] font-bold text-indigo-600 dark:text-indigo-300 mt-0.5">
                                        Biller Diff Approval Pending
                                      </div>
                                    )}
                                    {(order.packingCompletionHistory?.length || 0) > 1 && (
                                      <div className="text-[10px] text-amber-600 dark:text-amber-300 mt-0.5">
                                        Corrected v{order.packingCompletionHistory!.length} (1st:{' '}
                                        {formatShortDateTime(order.initialPackingCompletedAt)})
                                      </div>
                                    )}
                                  </td>
                                )}

                                {activeSection === 'BILLING_COMPLETE' && (
                                  <td className="py-3 px-3 align-top">
                                    <div className="font-mono font-bold text-indigo-700 dark:text-indigo-300">
                                      Bill #{order.busyInvoiceNumber || 'Generated'}
                                    </div>
                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                      {order.busyInvoiceDate || formatShortDateTime(order.updatedAt)} · Packed:{' '}
                                      {formatShortDateTime(order.packingCompletedAt || order.packedAt)}
                                    </div>
                                  </td>
                                )}

                                {activeSection === 'DELIVERED_COMPLETE' && (
                                  <td className="py-3 px-3 align-top">
                                    <div className="font-bold text-emerald-700 dark:text-emerald-300">
                                      Delivered · {formatShortDateTime(order.deliveredAt)}
                                    </div>
                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                      By {order.deliveryBoyName || 'Delivery Team'} · Packed:{' '}
                                      {formatShortDateTime(order.packingCompletedAt || order.packedAt)}
                                    </div>
                                  </td>
                                )}

                                {activeSection === 'HISTORY' && (
                                  <td className="py-3 px-3 align-top">
                                    <div className="font-bold text-slate-800 dark:text-slate-200">
                                      {order.status.replace(/_/g, ' ')}
                                    </div>
                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                      {getPackageSummary(order)}
                                      {order.packingCompletedAt || order.packedAt
                                        ? ` · Packed ${formatShortDateTime(order.packingCompletedAt || order.packedAt)}`
                                        : ''}
                                      {order.busyInvoiceNumber ? ` · Bill #${order.busyInvoiceNumber}` : ''}
                                    </div>
                                  </td>
                                )}

                                <td className="py-3 px-4 align-top text-right">{renderOrderActions(order, false)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* MOBILE CARD LIST (<md) */}
                    <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
                      {pagedList.map((order) => {
                        const prog = getPackingProgress(order);
                        const totalOrderedQty = order.items.reduce((s, it) => s + (it.originalQuantity ?? it.quantity), 0);
                        const urgent = order.isEmergency || order.packingPriority === 'URGENT';
                        return (
                          <div
                            key={order.id}
                            className={`p-3.5 space-y-2.5 ${
                              order.correctionRequired ? 'bg-rose-50/60 dark:bg-rose-950/20' : ''
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-mono font-extrabold text-sm text-slate-900 dark:text-white">
                                    {order.orderNumber}
                                  </span>
                                  {urgent && (
                                    <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                                      URGENT
                                    </span>
                                  )}
                                  {order.correctionRequired && (
                                    <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                                      CORRECTION REQUIRED
                                    </span>
                                  )}
                                </div>
                                <div className="font-bold text-sm text-slate-800 dark:text-slate-100 mt-0.5">
                                  {order.retailerName}
                                </div>
                                <div className="text-xs text-slate-500">
                                  {order.village} · {getOrderCreatedByLabel(order)}
                                </div>
                              </div>
                              <div className="text-right font-mono text-xs shrink-0">
                                <div className="font-bold text-slate-900 dark:text-white">{order.items.length} items</div>
                                <div className="text-slate-500">{totalOrderedQty} qty</div>
                              </div>
                            </div>

                            {activeSection === 'AVAILABLE' && (
                              <div className="flex items-center justify-between text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 rounded-lg px-2.5 py-1.5">
                                <span className="inline-flex items-center gap-1 font-mono font-bold">
                                  <Clock className="w-3.5 h-3.5" /> {formatWaitingTime(order.createdAt, nowMs)} waiting
                                </span>
                                <span className="text-slate-500">{formatShortDateTime(order.createdAt)}</span>
                              </div>
                            )}

                            {activeSection === 'ACTIVE' && (
                              <div className="space-y-1">
                                <div className="flex justify-between text-xs font-mono">
                                  <span className="font-bold text-[#0D9488]">
                                    Packed {prog.packedItems}/{prog.totalItems} items
                                  </span>
                                  <span>{prog.percent}%</span>
                                </div>
                                <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                                  <div className="h-full bg-[#0D9488]" style={{ width: `${prog.percent}%` }} />
                                </div>
                              </div>
                            )}

                            {activeSection === 'ON_HOLD' && (
                              <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 px-2.5 py-1.5 text-xs text-amber-800 dark:text-amber-200">
                                <strong>Hold Reason:</strong> {order.holdReason || 'On Hold'} ({prog.packedItems}/{prog.totalItems} saved)
                              </div>
                            )}

                            {activeSection === 'CORRECTION' && (
                              <div className="rounded-lg bg-rose-100/80 dark:bg-rose-950/50 px-2.5 py-1.5 text-xs text-rose-800 dark:text-rose-200">
                                <strong>Biller:</strong> {order.activeCorrectionQuery?.reason || 'Correction required'}
                              </div>
                            )}

                            {activeSection === 'COMPLETED' && (
                              <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 px-2.5 py-1.5 text-xs text-emerald-900 dark:text-emerald-200 space-y-0.5">
                                <div className="font-bold">{getPackageSummary(order)}</div>
                                <div className="text-[11px] font-mono">
                                  Completed: {formatShortDateTime(order.packingCompletedAt || order.packedAt)}
                                </div>
                                {order.billerPackingDiffApprovalStatus === 'PENDING_APPROVAL' && (
                                  <div className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                                    Biller Diff Approval Pending
                                  </div>
                                )}
                              </div>
                            )}

                            {activeSection === 'BILLING_COMPLETE' && (
                              <div className="rounded-lg bg-indigo-50 dark:bg-indigo-950/30 px-2.5 py-1.5 text-xs text-indigo-800 dark:text-indigo-200 font-mono">
                                Bill #{order.busyInvoiceNumber || 'Generated'} · Packed:{' '}
                                {formatShortDateTime(order.packingCompletedAt || order.packedAt)}
                              </div>
                            )}

                            {activeSection === 'DELIVERED_COMPLETE' && (
                              <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 px-2.5 py-1.5 text-xs text-emerald-800 dark:text-emerald-200">
                                Delivered {formatShortDateTime(order.deliveredAt)} · Packed:{' '}
                                {formatShortDateTime(order.packingCompletedAt || order.packedAt)}
                              </div>
                            )}

                            {renderOrderActions(order, true)}
                          </div>
                        );
                      })}
                    </div>

                    {/* Pagination */}
                    {totalPages > 1 && (
                      <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                        <span className="text-slate-500">
                          Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, currentList.length)} of{' '}
                          {currentList.length}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={page <= 1}
                            onClick={() => setPage((p) => Math.max(1, p - 1))}
                            className="mi-btn-outline px-2.5 py-1 disabled:opacity-40"
                          >
                            Prev
                          </button>
                          <span className="font-mono px-2">
                            {page} / {totalPages}
                          </span>
                          <button
                            type="button"
                            disabled={page >= totalPages}
                            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                            className="mi-btn-outline px-2.5 py-1 disabled:opacity-40"
                          >
                            Next
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </>
        )}

        {/* EXCEPTIONS: CORRECTION REQUIRED + WAREHOUSE DAMAGE REPORT */}
        {activeMenuKey === 'PK_EXCEPTIONS' && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setExceptionsSubTab('CORRECTION')}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                  exceptionsSubTab === 'CORRECTION'
                    ? 'bg-rose-600 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700'
                }`}
              >
                Biller Corrections ({correctionRequiredOrders.length})
              </button>
              <button
                type="button"
                onClick={() => setExceptionsSubTab('DAMAGE')}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                  exceptionsSubTab === 'DAMAGE'
                    ? 'bg-[#0B1F3A] text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700'
                }`}
              >
                Warehouse Damage / Shortage ({warehouseDamageReports.length})
              </button>
            </div>

            {exceptionsSubTab === 'CORRECTION' ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3">
                <h3 className="text-sm font-bold text-rose-700 dark:text-rose-300">
                  Biller Correction Requests ({correctionRequiredOrders.length})
                </h3>
                {correctionRequiredOrders.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    No pending Biller corrections right now.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {correctionRequiredOrders.map((co) => (
                      <div
                        key={co.id}
                        className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/20 p-3.5 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <div className="font-bold text-sm text-slate-900 dark:text-white">
                            <span className="font-mono text-rose-600 dark:text-rose-400">{co.orderNumber}</span> ·{' '}
                            {co.retailerName} ({co.village})
                          </div>
                          <div className="text-xs text-rose-700 dark:text-rose-300 mt-0.5">
                            {co.activeCorrectionQuery?.reason || 'Correction required'} —{' '}
                            {co.activeCorrectionQuery?.raisedByName || 'Biller'}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setCorrectionOrder(co)}
                            className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                          >
                            Fix & Resubmit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDiscussionOrder(co)}
                            className="mi-btn-outline px-3 py-2 text-xs"
                          >
                            Discuss
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <form
                  onSubmit={handleDamageSubmit}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3 text-xs"
                >
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Report Warehouse Damaged / Expired Product
                  </h3>
                  <div>
                    <label className="block font-bold mb-1">Product *</label>
                    <select
                      required
                      value={dmgProductId}
                      onChange={(e) => setDmgProductId(e.target.value)}
                      className="mi-input w-full"
                    >
                      <option value="">— Select Product —</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.unit})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-bold mb-1">Issue Type</label>
                      <select
                        value={dmgIssueType}
                        onChange={(e) => setDmgIssueType(e.target.value as WarehouseDamageIssueType)}
                        className="mi-input w-full"
                      >
                        {(Object.keys(DAMAGE_ISSUE_LABELS) as WarehouseDamageIssueType[]).map((k) => (
                          <option key={k} value={k}>
                            {DAMAGE_ISSUE_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold mb-1">Quantity *</label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={dmgQty}
                        onChange={(e) => setDmgQty(e.target.value)}
                        className="mi-input w-full font-mono"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Notes</label>
                    <input
                      type="text"
                      value={dmgNotes}
                      onChange={(e) => setDmgNotes(e.target.value)}
                      placeholder="Batch / shelf details or damage remarks"
                      className="mi-input w-full"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Evidence Photo (Optional)</label>
                    <input type="file" accept="image/*" onChange={handleDamagePhotoUpload} className="mi-input w-full" />
                  </div>
                  <button
                    type="submit"
                    disabled={dmgBusy}
                    className="w-full py-2.5 rounded-lg bg-[#0B1F3A] hover:bg-[#1D4ED8] text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    {dmgBusy ? 'Submitting...' : 'Submit Damage Report'}
                  </button>
                </form>

                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2.5">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Recent Damage Reports ({warehouseDamageReports.length})
                  </h3>
                  {warehouseDamageReports.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">No warehouse damage reports yet.</div>
                  ) : (
                    <div className="space-y-2 max-h-80 overflow-y-auto">
                      {warehouseDamageReports.slice(0, 20).map((d) => (
                        <div
                          key={d.id}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 p-2.5 text-xs flex items-center justify-between gap-2"
                        >
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white">
                              {d.productName} × {d.totalUnits || d.piecesCount || d.casesCount}
                            </div>
                            <div className="text-slate-500">
                              {DAMAGE_ISSUE_LABELS[d.issueType] || d.issueType} · {d.notes || d.reason}
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-bold text-[10px]">
                            {d.quarantineStatus}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* PRESERVED AUXILIARY MODULES */}
        {activeMenuKey === 'PK_TEAM_CHAT' && <TeamChatModule />}
        {activeMenuKey === 'PK_EXPENSES' && (
          <ExpenseWorkspace initialTab="MY_EXPENSES" allowedTabs={['SUBMIT', 'MY_EXPENSES']} />
        )}
        {activeMenuKey === 'PK_ACCOUNT' && <AccountCenterPanel initialTab="PROFILE" />}
      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700 grid grid-cols-5 shadow-lg">
        {[
          { id: 'AVAILABLE' as PackerSectionId, label: 'Available', count: availableOrders.length, icon: Package },
          { id: 'ACTIVE' as PackerSectionId, label: 'Active', count: myActiveOrders.length, icon: PlayCircle },
          { id: 'ON_HOLD' as PackerSectionId, label: 'Hold', count: myHoldOrders.length, icon: PauseCircle },
          {
            id: 'CORRECTION' as PackerSectionId,
            label: 'Correction',
            count: correctionRequiredOrders.length,
            icon: AlertTriangle,
          },
          { id: 'REPORTS' as PackerSectionId, label: 'Reports', count: undefined, icon: BarChart3 },
        ].map((item) => {
          const Icon = item.icon;
          const active = isMainPackingView && activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => jumpToSection(item.id)}
              className={`min-h-[54px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold relative cursor-pointer ${
                active ? 'text-[#0D9488]' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
              {typeof item.count === 'number' && item.count > 0 && (
                <span
                  className={`absolute top-1 right-2.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-mono flex items-center justify-center text-white ${
                    item.id === 'CORRECTION' ? 'bg-rose-600' : 'bg-[#0B1F3A] dark:bg-[#0D9488]'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* QUICK HOLD MODAL */}
      {quickHoldOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 bg-[#0B1F3A] text-white flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold">Put Order On Hold — {quickHoldOrder.orderNumber}</h4>
                <p className="text-[11px] text-slate-300">
                  {quickHoldOrder.retailerName} · Saved progress stays intact & never goes back to Available Orders
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuickHoldOrder(null)}
                className="p-1 rounded hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleQuickHoldSubmit} className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1.5">Hold का कारण चुनें (Mandatory) *</label>
                <div className="space-y-1.5">
                  {QUICK_HOLD_REASONS.map((r) => (
                    <label
                      key={r}
                      className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer ${
                        quickHoldReason === r
                          ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/30 font-bold'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <input
                        type="radio"
                        name="quickHoldReason"
                        checked={quickHoldReason === r}
                        onChange={() => setQuickHoldReason(r)}
                      />
                      <span>{r}</span>
                    </label>
                  ))}
                </div>
              </div>
              {quickHoldReason === 'अन्य कारण' && (
                <input
                  type="text"
                  required
                  value={quickHoldCustom}
                  onChange={(e) => setQuickHoldCustom(e.target.value)}
                  placeholder="अन्य कारण लिखें..."
                  className="mi-input w-full"
                />
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setQuickHoldOrder(null)}
                  className="mi-btn-outline px-3 py-2"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={quickHoldBusy}
                  className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {quickHoldBusy ? 'Holding...' : 'Confirm Hold'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PACKER WORKSPACE MODAL (Active Packing & Read-Only View) */}
      {workspaceOrder && (
        <PackerWorkspaceModal
          order={workspaceOrder}
          readOnly={workspaceReadOnly || isOrderBilled(workspaceOrder) || isOrderDelivered(workspaceOrder)}
          onClose={() => setWorkspaceOrderId(null)}
          onOpenForward={(ord, liveDraft) => {
            setWorkspaceOrderId(null);
            setForwardModalState({ order: ord, liveDraft });
          }}
          onOpenDiscussion={(ord) => setDiscussionOrder(ord)}
          onOpenCorrection={(ord) => {
            setWorkspaceOrderId(null);
            setCorrectionOrder(ord);
          }}
          onSuccess={(msg) => {
            notify(msg);
            setWorkspaceOrderId(null);
          }}
        />
      )}

      {/* FORWARD ORDER MODAL (Another Packer OR Biller) */}
      {forwardModalState && (
        <PackerForwardModal
          order={forwardModalState.order}
          liveDraft={forwardModalState.liveDraft}
          onClose={() => setForwardModalState(null)}
          onSuccess={(msg) => {
            notify(msg);
            setForwardModalState(null);
            setActiveSection('FORWARDED');
          }}
        />
      )}

      {/* BILLER CORRECTION MODAL */}
      {correctionOrder && (
        <PackerCorrectionModal
          order={correctionOrder}
          onClose={() => setCorrectionOrder(null)}
          onSuccess={(msg) => {
            notify(msg);
            setCorrectionOrder(null);
            setActiveSection('COMPLETED');
          }}
        />
      )}

      {/* ORDER DISCUSSION MODAL */}
      {discussionOrder && (
        <PackerOrderDiscussionModal
          order={discussionOrder}
          onClose={() => setDiscussionOrder(null)}
          onSuccess={(msg) => notify(msg)}
        />
      )}

      {/* HANDWRITTEN ORDER PHOTO VIEWER */}
      {photoViewerOrder && (
        <PhotoOrderViewerModal order={photoViewerOrder} onClose={() => setPhotoViewerOrder(null)} />
      )}

      {/* EMPLOYEE KYC MODAL */}
      <EmployeeKycSubmissionModal isOpen={kycModalOpen} onClose={() => setKycModalOpen(false)} />
    </RoleSidebarLayout>
  );
};

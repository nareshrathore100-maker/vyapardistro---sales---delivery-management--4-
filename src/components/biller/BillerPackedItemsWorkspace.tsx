import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Edit3,
  FileText,
  FlaskConical,
  History,
  Layers,
  LayoutList,
  Lock,
  MapPin,
  Package,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Order, OrderItem, Product } from '../../types';
import {
  analyzeOrderPackingDiscrepancies,
  type AnalyzedPackedItem,
  type PackedItemDiscrepancyKind,
} from '../../utils/packingDiscrepancy';

export type PackedViewMode = 'LIST' | 'STEP';
export type PackedWorkspaceStage = 'BROWSE' | 'REVIEW';

interface BillerPackedItemsWorkspaceProps {
  order: Order;
  /** Optional list of peer ready-to-bill orders for fast switching */
  readyOrders?: Order[];
  /** Start directly on Review All Items screen (e.g. when billing was blocked by discrepancy) */
  initialStage?: PackedWorkspaceStage;
  /** Isolated Demo / Preview mode — never mutates real DB orders, stock, payments, sales, or reports */
  isDemoMode?: boolean;
  demoTag?: string;
  demoProductMap?: Record<string, Product>;
  onDemoOrderMutate?: (updatedOrder: Order) => void;
  onResetDemoOrder?: () => void;
  onSelectOrder?: (orderId: string) => void;
  onBack: () => void;
  onProceedToBilling: (order: Order) => void;
  onViewPhoto?: (order: Order) => void;
  onOrderUpdated?: () => void;
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
}

const VIEW_MODE_GLOBAL_KEY = 'mi_biller_packed_view_mode_v1';

function getStoredViewMode(userId?: string): PackedViewMode {
  try {
    if (userId) {
      const perUser = localStorage.getItem(`${VIEW_MODE_GLOBAL_KEY}_${userId}`);
      if (perUser === 'LIST' || perUser === 'STEP') return perUser;
    }
    const fallback = localStorage.getItem(VIEW_MODE_GLOBAL_KEY);
    if (fallback === 'LIST' || fallback === 'STEP') return fallback;
  } catch {
    // ignore storage errors
  }
  return 'LIST';
}

function saveStoredViewMode(mode: PackedViewMode, userId?: string): void {
  try {
    localStorage.setItem(VIEW_MODE_GLOBAL_KEY, mode);
    if (userId) localStorage.setItem(`${VIEW_MODE_GLOBAL_KEY}_${userId}`, mode);
  } catch {
    // ignore storage errors
  }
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

function fmtDateOnly(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'PR';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function getStatusClasses(kind: PackedItemDiscrepancyKind): {
  badge: string;
  rowBg: string;
  accentText: string;
} {
  switch (kind) {
    case 'OUT_OF_STOCK':
      return {
        badge: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-500/25',
        rowBg: 'bg-rose-500/[0.05]',
        accentText: 'text-rose-700 dark:text-rose-300',
      };
    case 'MISSING':
      return {
        badge: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-500/25',
        rowBg: 'bg-rose-500/[0.05]',
        accentText: 'text-rose-700 dark:text-rose-300',
      };
    case 'SHORT_PACKED':
      return {
        badge: 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border border-amber-500/25',
        rowBg: 'bg-amber-500/[0.05]',
        accentText: 'text-amber-800 dark:text-amber-300',
      };
    case 'EXTRA_PACKED':
      return {
        badge: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border border-sky-500/25',
        rowBg: 'bg-sky-500/[0.05]',
        accentText: 'text-sky-700 dark:text-sky-300',
      };
    case 'HOLD':
      return {
        badge: 'bg-orange-500/12 text-orange-800 dark:text-orange-300 border border-orange-500/25',
        rowBg: 'bg-orange-500/[0.05]',
        accentText: 'text-orange-700 dark:text-orange-300',
      };
    case 'CORRECTED':
      return {
        badge: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border border-indigo-500/25',
        rowBg: 'bg-indigo-500/[0.04]',
        accentText: 'text-indigo-700 dark:text-indigo-300',
      };
    case 'PACKED_OK':
    default:
      return {
        badge: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25',
        rowBg: '',
        accentText: 'text-emerald-700 dark:text-emerald-300',
      };
  }
}

interface ProductThumbnailProps {
  imageUrl?: string;
  productName: string;
  size: 'sm' | 'lg';
  itemCode?: string;
  brand?: string;
}

const ProductPhotoFrame: React.FC<ProductThumbnailProps> = ({
  imageUrl,
  productName,
  size,
  itemCode,
  brand,
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [imageUrl, productName]);

  const hasValidImage = Boolean(imageUrl && imageUrl.trim() && !failed);

  if (size === 'sm') {
    if (hasValidImage) {
      return (
        <img
          src={imageUrl}
          alt={productName}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-12 h-12 rounded-lg object-cover border border-[var(--erp-border)] bg-[var(--erp-surface-2)] shrink-0"
        />
      );
    }
    return (
      <div
        className="w-12 h-12 rounded-lg border border-dashed border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-muted)] flex flex-col items-center justify-center shrink-0"
        title="No product image available"
      >
        <Package className="w-4 h-4 opacity-70" />
        <span className="text-[9px] font-mono font-bold leading-none mt-0.5">{getInitials(productName)}</span>
      </div>
    );
  }

  // Large Step-by-Step image container
  if (hasValidImage) {
    return (
      <div className="w-full h-72 sm:h-96 rounded-xl border border-[var(--erp-border)] bg-[#F5F7FA] dark:bg-[var(--erp-surface-2)] flex items-center justify-center overflow-hidden p-3">
        <img
          src={imageUrl}
          alt={productName}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="max-w-full max-h-full object-contain rounded-lg"
        />
      </div>
    );
  }

  return (
    <div className="w-full h-72 sm:h-96 rounded-xl border border-dashed border-[var(--erp-border)] bg-[var(--erp-surface-2)] flex flex-col items-center justify-center p-6 text-center gap-2">
      <div className="w-14 h-14 rounded-xl bg-[var(--erp-surface)] border border-[var(--erp-border)] flex items-center justify-center text-[var(--erp-muted)]">
        <Package className="w-7 h-7 opacity-75" />
      </div>
      <div className="text-xs font-semibold text-[var(--erp-text)]">No Product Image Available</div>
      <div className="text-[11px] text-[var(--erp-muted)]">
        {brand ? `${brand}` : 'Catalogue Item'}
        {itemCode ? ` · ${itemCode}` : ''}
      </div>
    </div>
  );
};

export const BillerPackedItemsWorkspace: React.FC<BillerPackedItemsWorkspaceProps> = ({
  order,
  readyOrders = [],
  initialStage = 'BROWSE',
  isDemoMode = false,
  demoTag,
  demoProductMap,
  onDemoOrderMutate,
  onResetDemoOrder,
  onSelectOrder,
  onBack,
  onProceedToBilling,
  onViewPhoto,
  onOrderUpdated,
  onNotify,
}) => {
  const {
    products,
    currentUser,
    returnOrderForPacking,
    editBillerPackedItems,
    approveBillerPackingForBilling,
  } = useApp();

  // Persisted view switcher (List View vs Step-by-Step View)
  const [viewMode, setViewMode] = useState<PackedViewMode>(() => getStoredViewMode(currentUser?.id));
  const [stage, setStage] = useState<PackedWorkspaceStage>(initialStage);
  const [currentIndex, setCurrentIndex] = useState<number>(0);

  // List view local filter (does not alter packing data)
  const [listSearch, setListSearch] = useState('');
  const [listFilter, setListFilter] = useState<'ALL' | 'DISCREPANCY'>('ALL');

  // Review screen inline action states
  const [isEditMode, setIsEditMode] = useState(false);
  const [draftEdits, setDraftEdits] = useState<
    Record<string, { packedQuantity: string; packingStatus: OrderItem['packingStatus']; remarks: string }>
  >({});
  const [editReason, setEditReason] = useState('');
  const [savingEdits, setSavingEdits] = useState(false);

  const [showCorrectionPanel, setShowCorrectionPanel] = useState(false);
  const [correctionReason, setCorrectionReason] = useState('');
  const [sendingCorrection, setSendingCorrection] = useState(false);

  const [showOverridePanel, setShowOverridePanel] = useState(false);
  const [overrideConfirmed, setOverrideConfirmed] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [approving, setApproving] = useState(false);

  const [demoBilledPreviewMsg, setDemoBilledPreviewMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Sync stage when parent specifically opens Review mode
  useEffect(() => {
    setStage(initialStage);
  }, [initialStage, order.id]);

  // Reset per-order transient UI state ONLY when switching to a different order (never when switching views!)
  useEffect(() => {
    setCurrentIndex(0);
    setListSearch('');
    setListFilter('ALL');
    setIsEditMode(false);
    setDraftEdits({});
    setEditReason('');
    setShowCorrectionPanel(false);
    setCorrectionReason('');
    setShowOverridePanel(false);
    setOverrideConfirmed(false);
    setOverrideReason('');
    setDemoBilledPreviewMsg(null);
    setActionError(null);
  }, [order.id]);

  // Product lookup map (checks demoProductMap first in demo mode, then live products catalog)
  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) {
      map.set(p.id, p);
    }
    if (demoProductMap) {
      for (const [k, v] of Object.entries(demoProductMap)) {
        map.set(k, v);
      }
    }
    return map;
  }, [products, demoProductMap]);

  // Live single-source-of-truth analysis from actual order.items
  const analysis = useMemo(() => analyzeOrderPackingDiscrepancies(order), [order]);

  // Clamp step index safely if items length changes
  useEffect(() => {
    if (analysis.items.length > 0 && currentIndex >= analysis.items.length) {
      setCurrentIndex(analysis.items.length - 1);
    }
  }, [analysis.items.length, currentIndex]);

  // Persist view mode choice for next visit without touching packing state
  const handleChangeViewMode = (mode: PackedViewMode) => {
    setViewMode(mode);
    setStage('BROWSE');
    saveStoredViewMode(mode, currentUser?.id);
  };

  // Keyboard navigation in Step-by-Step View
  useEffect(() => {
    if (stage !== 'BROWSE' || viewMode !== 'STEP' || analysis.items.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setCurrentIndex((i) => Math.min(analysis.items.length - 1, i + 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stage, viewMode, analysis.items.length]);

  // Role & permission checks (matched 1:1 with backend enforcement)
  const isAdmin = currentUser?.role === 'ADMIN';
  const bp = currentUser?.billerPermissions;
  const hasPerm = (k: keyof NonNullable<typeof bp>, fallback = true) =>
    isAdmin ? true : bp && bp[k] !== undefined ? Boolean(bp[k]) : fallback;

  const canEditPackedQty =
    isAdmin || (currentUser?.role === 'BILLER' && hasPerm('submitPackingDetails', true));
  const canRequestCorrection = isAdmin || hasPerm('packingCorrectionRequest', true);
  const canProceedBilling = isAdmin || (hasPerm('createBusyInvoiceRef', true) && hasPerm('directBilling', true));
  const canOverrideDiscrepancy = canProceedBilling;

  // Filtered items for List View
  const filteredListItems = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    return analysis.items.filter((item) => {
      if (listFilter === 'DISCREPANCY' && !item.isDiscrepancy) return false;
      if (!q) return true;
      const prod = productMap.get(item.productId);
      const hay = `${item.productName} ${prod?.company || prod?.brand || item.company || ''} ${prod?.productCode || ''} ${prod?.barcode || ''} ${item.remarks}`.toLowerCase();
      return hay.includes(q);
    });
  }, [analysis.items, listFilter, listSearch, productMap]);

  const activeStepItem: AnalyzedPackedItem | null =
    analysis.items.length > 0 ? analysis.items[Math.min(currentIndex, analysis.items.length - 1)] : null;
  const activeStepProduct = activeStepItem ? productMap.get(activeStepItem.productId) : undefined;

  // Order summary metrics
  const packerDisplay = order.selfPackingByName
    ? `${order.selfPackingByName} (Self)`
    : order.packerName || order.assignedPackerName || 'Unassigned';

  const packingStatusDisplay = order.correctionRequired
    ? 'Correction Pending'
    : analysis.isOverriddenForCurrentVersion
    ? 'Override Approved'
    : analysis.isApprovedForCurrentVersion
    ? 'Verified Ready'
    : analysis.discrepancies.length > 0
    ? `Packed · ${analysis.discrepancies.length} Issue${analysis.discrepancies.length > 1 ? 's' : ''}`
    : 'Packed Complete';

  const cartons = order.cartonPackageCount ?? order.packedBoxesCount ?? 0;
  const boxes = order.packedBoxesPackageCount ?? 0;
  const packets = order.packedPacketsPackageCount ?? 0;
  const thailas = order.thailaPackageCount ?? order.packedTheliCount ?? 0;
  const kattas = order.kattaPackageCount ?? order.packedKattaCount ?? 0;
  const loose = order.loosePackageCount ?? order.otherPackageCount ?? 0;
  const totalNag = order.totalNagCount || cartons + boxes + packets + thailas + kattas + loose;

  // Initialize inline edit drafts cleanly from current values
  const openInlineEditMode = () => {
    const initial: Record<string, { packedQuantity: string; packingStatus: OrderItem['packingStatus']; remarks: string }> = {};
    for (const item of analysis.items) {
      initial[item.productId] = {
        packedQuantity: String(item.packedQty),
        packingStatus:
          item.rawItem.packingStatus ||
          (item.packedQty === 0 && item.orderedQty > 0
            ? 'OUT_OF_STOCK'
            : item.packedQty < item.orderedQty
            ? 'SHORT'
            : 'PACKED'),
        remarks: item.remarks,
      };
    }
    setDraftEdits(initial);
    setEditReason('');
    setActionError(null);
    setShowCorrectionPanel(false);
    setShowOverridePanel(false);
    setIsEditMode(true);
  };

  const handleSavePackedEdits = async () => {
    setActionError(null);
    if (editReason.trim().length < 3) {
      setActionError('Please enter a clear reason (at least 3 characters) for editing packed quantities.');
      return;
    }

    const payloadItems: Array<{
      productId: string;
      packedQuantity: number;
      packingStatus?: OrderItem['packingStatus'];
      remarks?: string;
    }> = [];

    for (const item of analysis.items) {
      const draft = draftEdits[item.productId];
      if (!draft) continue;
      const qtyNum = Number(draft.packedQuantity);
      if (!Number.isFinite(qtyNum) || qtyNum < 0) {
        setActionError(`Enter a valid non-negative packed quantity for ${item.productName}.`);
        return;
      }
      if (
        qtyNum !== item.packedQty ||
        draft.packingStatus !== item.rawItem.packingStatus ||
        draft.remarks.trim() !== item.remarks
      ) {
        payloadItems.push({
          productId: item.productId,
          packedQuantity: qtyNum,
          packingStatus: draft.packingStatus,
          remarks: draft.remarks.trim(),
        });
      }
    }

    if (payloadItems.length === 0) {
      setActionError('No changes made to any packed item.');
      return;
    }

    // DEMO MODE: Mutate only local demo order state (NEVER touches DB)
    if (isDemoMode && onDemoOrderMutate) {
      const now = new Date().toISOString();
      const changes: NonNullable<Order['billerPackedQtyEditHistory']>[number]['changes'] = [];
      const updatedItems = order.items.map((it) => {
        const patch = payloadItems.find((p) => p.productId === it.productId);
        if (!patch) return it;
        const orderedQty = it.addedDuringPacking ? 0 : (it.originalQuantity ?? it.quantity);
        const prevPacked = it.removedDuringPacking ? 0 : (it.packedQuantity ?? it.quantity);
        const nextStatus: OrderItem['packingStatus'] =
          patch.packingStatus ||
          (patch.packedQuantity === 0 && orderedQty > 0
            ? 'OUT_OF_STOCK'
            : patch.packedQuantity < orderedQty
            ? 'SHORT'
            : 'PACKED');
        changes.push({
          productId: it.productId,
          productName: it.productName,
          previousPackedQuantity: prevPacked,
          newPackedQuantity: patch.packedQuantity,
          orderedQuantity: orderedQty,
          previousStatus: it.packingStatus,
          newStatus: nextStatus,
        });
        return {
          ...it,
          originalQuantity: orderedQty,
          packedQuantity: patch.packedQuantity,
          removedDuringPacking: patch.packedQuantity === 0 && orderedQty > 0 && nextStatus === 'REMOVED',
          packingStatus: nextStatus,
          shortQuantity: orderedQty > patch.packedQuantity ? orderedQty - patch.packedQuantity : 0,
          extraQuantity: patch.packedQuantity > orderedQty ? patch.packedQuantity - orderedQty : 0,
          billerModifiedQty: patch.packedQuantity,
          billerModifiedAt: now,
          billerModifiedBy: currentUser?.name || 'Biller (Demo)',
          quantityChangeReason: patch.remarks || editReason.trim(),
          packerNotes: patch.remarks || it.packerNotes,
          total: Math.round(patch.packedQuantity * (it.rate || 0) * 100) / 100,
        };
      });
      const subtotal = updatedItems.reduce((s, it) => s + (it.total || 0), 0);
      const nextOrder: Order = {
        ...order,
        items: updatedItems,
        subtotal,
        totalAmount: subtotal,
        billerPackingReview: undefined,
        billerPackedQtyEditHistory: [
          ...(order.billerPackedQtyEditHistory || []),
          {
            id: `demo-edit-${Date.now()}`,
            editedAt: now,
            editedById: currentUser?.id || 'demo-biller',
            editedByName: `${currentUser?.name || 'Biller'} (Demo)`,
            reason: editReason.trim(),
            changes,
          },
        ],
      };
      onDemoOrderMutate(nextOrder);
      setIsEditMode(false);
      setEditReason('');
      onNotify(`[DEMO] Updated ${changes.length} packed item(s) locally. Real ERP database was not modified.`);
      return;
    }

    setSavingEdits(true);
    const res = await editBillerPackedItems(order.id, {
      reason: editReason.trim(),
      items: payloadItems,
    });
    setSavingEdits(false);

    if (!res.success) {
      setActionError(res.error || 'Could not save packed quantity changes.');
      return;
    }

    setIsEditMode(false);
    setEditReason('');
    onNotify(`Updated ${payloadItems.length} packed item(s) for ${order.orderNumber}. Previous packer quantities preserved in audit history.`);
    onOrderUpdated?.();
  };

  const handleSendCorrectionRequest = async () => {
    setActionError(null);
    if (correctionReason.trim().length < 3) {
      setActionError('Please enter the correction reason for the Packer.');
      return;
    }

    // DEMO MODE: Local state simulation only
    if (isDemoMode && onDemoOrderMutate) {
      const now = new Date().toISOString();
      const nextVersion = (order.currentOrderVersion || 1) + 1;
      const nextOrder: Order = {
        ...order,
        correctionRequired: true,
        currentOrderVersion: nextVersion,
        billerPackingReview: undefined,
        returnedForPackingHistory: [
          ...(order.returnedForPackingHistory || []),
          {
            id: `demo-ret-${Date.now()}`,
            returnedAt: now,
            returnedById: currentUser?.id || 'demo-biller',
            returnedByName: `${currentUser?.name || 'Biller'} (Demo)`,
            reason: correctionReason.trim(),
            previousStatus: order.status,
            packingVersion: nextVersion,
          },
        ],
      };
      onDemoOrderMutate(nextOrder);
      setShowCorrectionPanel(false);
      setCorrectionReason('');
      onNotify(`[DEMO] Sent ${order.orderNumber} back to ${packerDisplay} for correction (preview only — real ERP untouched).`);
      return;
    }

    setSendingCorrection(true);
    const res = await returnOrderForPacking(order.id, correctionReason.trim());
    setSendingCorrection(false);
    if (!res.success) {
      setActionError(res.error || 'Failed to send packing correction request.');
      return;
    }
    setShowCorrectionPanel(false);
    setCorrectionReason('');
    onNotify(`${order.orderNumber} sent back to ${packerDisplay} for packing correction. Previous packing data & history preserved.`);
    onOrderUpdated?.();
    onBack();
  };

  const handleSimulateDemoPackerResubmit = () => {
    if (!isDemoMode || !onDemoOrderMutate) return;
    const now = new Date().toISOString();
    const fixedItems = order.items.map((it) => {
      const ordQty = it.originalQuantity ?? it.quantity;
      return {
        ...it,
        packedQuantity: ordQty,
        packingStatus: 'PACKED' as const,
        removedDuringPacking: false,
        shortQuantity: 0,
        extraQuantity: 0,
        packerNotes: it.packedQuantity !== ordQty ? `Corrected & matched (${ordQty}/${ordQty}) by ${packerDisplay}` : it.packerNotes,
        quantityChangedAt: it.packedQuantity !== ordQty ? now : it.quantityChangedAt,
        total: Math.round(ordQty * (it.rate || 0) * 100) / 100,
      };
    });
    const subtotal = fixedItems.reduce((s, it) => s + (it.total || 0), 0);
    onDemoOrderMutate({
      ...order,
      items: fixedItems,
      subtotal,
      totalAmount: subtotal,
      correctionRequired: false,
      correctionResubmittedAt: now,
      packingCompletedAt: now,
      packedAt: now,
    });
    onNotify(`[DEMO] Simulated Packer correction resubmission for ${order.orderNumber}. All items now match!`);
  };

  const handleApproveAndProceed = async (useOverride: boolean) => {
    setActionError(null);
    if (useOverride) {
      if (!overrideConfirmed) {
        setActionError('Please confirm that you acknowledge the packing discrepancies before proceeding.');
        return;
      }
      if (overrideReason.trim().length < 5) {
        setActionError('Mandatory override reason (at least 5 characters) is required to bill with discrepancies.');
        return;
      }
    }

    // DEMO MODE: Preview approval & billing simulation without writing any real invoice or stock movement
    if (isDemoMode && onDemoOrderMutate) {
      const now = new Date().toISOString();
      const nextOrder: Order = {
        ...order,
        billerPackingReview: {
          reviewedAt: now,
          reviewedById: currentUser?.id || 'demo-biller',
          reviewedByName: `${currentUser?.name || 'Biller'} (Demo)`,
          approved: true,
          overrideUsed: useOverride,
          overrideReason: useOverride ? overrideReason.trim() : undefined,
          discrepancyCountAtApproval: analysis.discrepancies.length,
          packingVersion: order.currentOrderVersion || 1,
        },
        billerPackingDiffApprovalStatus: 'APPROVED',
      };
      onDemoOrderMutate(nextOrder);
      setShowOverridePanel(false);
      const msg = useOverride
        ? `Demo Override Approved (${overrideReason.trim()}) — Ready for BUSY Billing Preview. No real invoice, stock, or payment record was modified.`
        : `Demo Packing Verified & Approved (${analysis.totalProducts} items, ${analysis.totalPackedQty} packed qty) — Ready for BUSY Billing Preview. No real ERP record was modified.`;
      setDemoBilledPreviewMsg(msg);
      onNotify(`[DEMO] ${order.orderNumber} approved in preview mode.`);
      return;
    }

    setApproving(true);
    const res = await approveBillerPackingForBilling(order.id, {
      authorizedOverride: useOverride,
      overrideReason: useOverride ? overrideReason.trim() : undefined,
      note: useOverride ? undefined : `Verified ${analysis.totalProducts} packed items (${analysis.totalPackedQty} qty)`,
    });
    setApproving(false);

    if (!res.success) {
      setActionError(res.error || 'Could not approve packing for billing.');
      return;
    }

    onNotify(
      useOverride
        ? `Packing discrepancy override recorded for ${order.orderNumber}. Proceeding to BUSY billing.`
        : `Packing verified & approved for ${order.orderNumber}. Opening BUSY billing.`
    );
    onOrderUpdated?.();
    onProceedToBilling(res.order || order);
  };

  const hasHistory =
    (order.returnedForPackingHistory?.length || 0) > 0 ||
    (order.correctionQueryHistory?.length || 0) > 0 ||
    (order.billerPackedQtyEditHistory?.length || 0) > 0;

  return (
    <div className="space-y-4">
      {/* ISOLATED DEMO / PREVIEW BANNER */}
      {isDemoMode && (
        <div className="rounded-xl border border-indigo-500/35 bg-indigo-500/[0.06] px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <FlaskConical className="w-4 h-4 text-indigo-700 dark:text-indigo-300 shrink-0 mt-0.5" />
            <div className="text-xs space-y-0.5">
              <div className="font-bold text-indigo-900 dark:text-indigo-200 flex flex-wrap items-center gap-2">
                <span>DEMO / TEST DATA PREVIEW</span>
                {demoTag && (
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-800 dark:text-indigo-200">
                    {demoTag}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[var(--erp-muted)]">
                Sample order for interactive preview &amp; testing only — strictly isolated from real customer orders, stock, payments, sales, and reports.
              </p>
            </div>
          </div>
          {onResetDemoOrder && (
            <button
              type="button"
              onClick={onResetDemoOrder}
              className="px-3 py-1.5 rounded-lg border border-indigo-500/35 bg-[var(--erp-surface)] hover:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reset Demo Order</span>
            </button>
          )}
        </div>
      )}

      {/* TOP BAR: Back + Order Context + Compact Two-Option View Switcher + Review CTA */}
      <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] hover:border-[#315FEA] hover:text-[#315FEA] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Ready to Bill Queue</span>
          </button>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-bold text-sm text-[var(--erp-text)] tabular-nums truncate">
                {order.orderNumber}
              </span>
              {isDemoMode && (
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border border-indigo-500/25 whitespace-nowrap">
                  DEMO
                </span>
              )}
              {order.correctionRequired && (
                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-purple-500/12 text-purple-700 dark:text-purple-300 border border-purple-500/25 whitespace-nowrap">
                  Correction Pending
                </span>
              )}
              {analysis.isApprovedForCurrentVersion && !analysis.hasUnresolvedDiscrepancies && (
                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 whitespace-nowrap">
                  {analysis.isOverriddenForCurrentVersion ? 'Override Approved' : 'Packing Verified'}
                </span>
              )}
            </div>
            <p className="text-[11px] text-[var(--erp-muted)] truncate">
              {order.retailerName} · {order.village}
            </p>
          </div>

          {readyOrders.length > 1 && onSelectOrder && (
            <select
              aria-label="Switch Ready to Bill order"
              value={order.id}
              onChange={(e) => onSelectOrder(e.target.value)}
              className="hidden xl:block ml-2 mi-input py-1 px-2 text-xs max-w-[230px] font-mono"
            >
              {readyOrders.map((ro) => (
                <option key={ro.id} value={ro.id}>
                  {ro.orderNumber} · {ro.retailerName} ({ro.items.length} items)
                </option>
              ))}
            </select>
          )}
        </div>

        {/* COMPACT TWO-OPTION VIEW SWITCHER + REVIEW BUTTON */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="tablist"
            aria-label="Packed Items View Mode"
            className="inline-flex items-center rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={stage === 'BROWSE' && viewMode === 'LIST'}
              onClick={() => handleChangeViewMode('LIST')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                stage === 'BROWSE' && viewMode === 'LIST'
                  ? 'bg-[#315FEA] text-white shadow-xs'
                  : 'text-[var(--erp-muted)] hover:text-[var(--erp-text)]'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5" />
              <span>List View</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={stage === 'BROWSE' && viewMode === 'STEP'}
              onClick={() => handleChangeViewMode('STEP')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                stage === 'BROWSE' && viewMode === 'STEP'
                  ? 'bg-[#315FEA] text-white shadow-xs'
                  : 'text-[var(--erp-muted)] hover:text-[var(--erp-text)]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Step-by-Step View</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setStage('REVIEW')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
              stage === 'REVIEW'
                ? 'bg-[#0F9D91] text-white shadow-xs'
                : analysis.discrepancies.length > 0
                ? 'border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-500/18'
                : 'border border-[var(--erp-border)] bg-[var(--erp-surface)] text-[var(--erp-text)] hover:border-[#0F9D91] hover:text-[#0F9D91]'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Review All Items</span>
            {analysis.discrepancies.length > 0 && (
              <span className="font-mono tabular-nums px-1.5 py-0.2 rounded bg-amber-500/20 text-[10px] font-bold">
                {analysis.discrepancies.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* ORDER SUMMARY STRIP (All 11 Required Fields — Clean Unboxed Grid) */}
      <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-x-4 gap-y-3 text-xs">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-[var(--erp-muted)]">Order Number</div>
            <div className="font-mono font-bold text-[var(--erp-text)] tabular-nums mt-0.5 truncate">
              {order.orderNumber}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-[var(--erp-muted)]">Shop Name</div>
            <div className="font-semibold text-[var(--erp-text)] mt-0.5 truncate" title={order.retailerName}>
              {order.retailerName}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-[var(--erp-muted)]">Village</div>
            <div className="font-medium text-[var(--erp-text)] mt-0.5 inline-flex items-center gap-1 max-w-full">
              <MapPin className="w-3 h-3 text-[var(--erp-muted)] shrink-0" />
              <span className="truncate">{order.village || '—'}</span>
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-[var(--erp-muted)]">Salesman</div>
            <div className="font-medium text-[var(--erp-text)] mt-0.5 inline-flex items-center gap-1 max-w-full">
              <User className="w-3 h-3 text-[var(--erp-muted)] shrink-0" />
              <span className="truncate">{order.salesmanName || '—'}</span>
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-[var(--erp-muted)]">Packer</div>
            <div className="font-semibold text-[var(--erp-text)] mt-0.5 truncate" title={packerDisplay}>
              {packerDisplay}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-[var(--erp-muted)]">Order Date</div>
            <div className="font-mono text-[11px] tabular-nums text-[var(--erp-text)] mt-0.5 truncate">
              {fmtDateOnly(order.createdAt)}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-[var(--erp-muted)]">Packing Start Time</div>
            <div className="font-mono text-[11px] tabular-nums text-[var(--erp-text)] mt-0.5 truncate">
              {fmtDateTime(order.packingStartedAt || order.packingClaimedAt)}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-[var(--erp-muted)]">Packing Completion</div>
            <div className="font-mono text-[11px] tabular-nums font-semibold text-emerald-700 dark:text-emerald-300 mt-0.5 truncate">
              {fmtDateTime(order.packingCompletedAt || order.packedAt)}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-[var(--erp-muted)]">Total Items</div>
            <div className="font-mono font-bold text-sm tabular-nums text-[var(--erp-text)] mt-0.5">
              {analysis.totalProducts}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-[var(--erp-muted)]">Total Packed Qty</div>
            <div className="font-mono font-bold text-sm tabular-nums text-[#0F9D91] dark:text-[#2DD4BF] mt-0.5">
              {analysis.totalPackedQty}
              <span className="text-[10px] font-normal text-[var(--erp-muted)] ml-1">
                / {analysis.totalOrderedQty} ord
              </span>
            </div>
          </div>
          <div className="min-w-0 col-span-2">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-[var(--erp-muted)]">Packing Status</div>
            <div className="mt-0.5 flex items-center gap-2">
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                  order.correctionRequired
                    ? 'bg-purple-500/12 text-purple-700 dark:text-purple-300 border border-purple-500/25'
                    : analysis.discrepancies.length > 0 && !analysis.isOverriddenForCurrentVersion
                    ? 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border border-amber-500/25'
                    : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25'
                }`}
              >
                {packingStatusDisplay}
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[var(--erp-muted)]">
                · {totalNag} Total Nag
              </span>
            </div>
          </div>
        </div>

        {/* Compact Package Breakdown + Discrepancy Status */}
        <div className="mt-3 pt-2.5 border-t border-[var(--erp-border)] flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums text-[var(--erp-muted)]">
            <span>Cartons: <strong className="text-[var(--erp-text)]">{cartons}</strong></span>
            <span>Boxes: <strong className="text-[var(--erp-text)]">{boxes}</strong></span>
            <span>Packets: <strong className="text-[var(--erp-text)]">{packets}</strong></span>
            <span>Thaila: <strong className="text-[var(--erp-text)]">{thailas}</strong></span>
            <span>Katta: <strong className="text-[var(--erp-text)]">{kattas}</strong></span>
            <span>Loose: <strong className="text-[var(--erp-text)]">{loose}</strong></span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {analysis.discrepancies.length > 0 ? (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {analysis.discrepancies.length} Discrepanc{analysis.discrepancies.length === 1 ? 'y' : 'ies'}
                  {analysis.outOfStockCount > 0 ? ` · ${analysis.outOfStockCount} OOS` : ''}
                  {analysis.missingCount > 0 ? ` · ${analysis.missingCount} Missing` : ''}
                  {analysis.shortCount > 0 ? ` · ${analysis.shortCount} Short` : ''}
                  {analysis.extraCount > 0 ? ` · ${analysis.extraCount} Extra` : ''}
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>All items match ordered quantities</span>
              </span>
            )}
            {order.orderMode === 'PHOTO' && onViewPhoto && (
              <button
                type="button"
                onClick={() => onViewPhoto(order)}
                className="px-2.5 py-1 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] hover:border-[#315FEA] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Camera className="w-3 h-3" />
                <span>Photo Pages ({order.photoPages?.length || 0})</span>
              </button>
            )}
          </div>
        </div>

        {order.packingNotes && (
          <div className="mt-2.5 px-3 py-2 rounded-lg bg-[var(--erp-surface-2)] border border-[var(--erp-border)] text-[11px] text-[var(--erp-muted)]">
            <strong className="text-[var(--erp-text)]">Packer Notes:</strong> {order.packingNotes}
          </div>
        )}
      </div>

      {/* EMPTY ITEM STATE (Photo-Only Un-itemized Order) */}
      {analysis.items.length === 0 && (
        <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-8 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)] flex items-center justify-center text-[var(--erp-muted)]">
            <Camera className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-[var(--erp-text)]">Handwritten Photo Order (No Line Items Entered)</h3>
          <p className="text-xs text-[var(--erp-muted)] max-w-md mx-auto">
            This order was packed directly from attached handwritten photo pages ({order.photoPages?.length || 0} pages, {totalNag} Nag).
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {onViewPhoto && (
              <button
                type="button"
                onClick={() => onViewPhoto(order)}
                className="mi-btn-outline px-3 py-1.5 text-xs"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>View Photo Pages</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setStage('REVIEW')}
              className="mi-btn-primary px-3 py-1.5 text-xs"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>Proceed to Final Review</span>
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW 1: LIST VIEW – ALL PACKED ITEMS TOGETHER                         */}
      {/* ===================================================================== */}
      {stage === 'BROWSE' && viewMode === 'LIST' && analysis.items.length > 0 && (
        <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--erp-border)] flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <h3 className="text-sm font-bold text-[var(--erp-text)]">
                List View — All Packed Products ({filteredListItems.length}
                {filteredListItems.length !== analysis.totalProducts ? ` of ${analysis.totalProducts}` : ''})
              </h3>
              <p className="text-[11px] text-[var(--erp-muted)]">
                Complete packed product list. Click any row to open that product directly in Step-by-Step View.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--erp-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={listSearch}
                  onChange={(e) => setListSearch(e.target.value)}
                  placeholder="Filter product, company, code..."
                  className="mi-input pl-8 py-1.5 text-xs w-48 sm:w-56"
                />
              </div>

              <div className="inline-flex items-center rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] p-0.5">
                <button
                  type="button"
                  onClick={() => setListFilter('ALL')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition ${
                    listFilter === 'ALL'
                      ? 'bg-[#315FEA] text-white'
                      : 'text-[var(--erp-muted)] hover:text-[var(--erp-text)]'
                  }`}
                >
                  All ({analysis.totalProducts})
                </button>
                <button
                  type="button"
                  onClick={() => setListFilter('DISCREPANCY')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition ${
                    listFilter === 'DISCREPANCY'
                      ? 'bg-amber-600 text-white'
                      : 'text-[var(--erp-muted)] hover:text-[var(--erp-text)]'
                  }`}
                >
                  Issues ({analysis.discrepancies.length})
                </button>
              </div>
            </div>
          </div>

          {filteredListItems.length === 0 ? (
            <div className="py-10 px-4 text-center text-xs text-[var(--erp-muted)]">
              No items match your current filter.
            </div>
          ) : (
            <>
              {/* Desktop ERP Table */}
              <div className="hidden md:block erp-table-wrap max-h-[62vh] overflow-y-auto">
                <table className="mi-table mi-table-sticky text-xs">
                  <thead>
                    <tr>
                      <th className="w-10">#</th>
                      <th className="w-16">Product Image</th>
                      <th>Product Name</th>
                      <th>Company</th>
                      <th>Item Code</th>
                      <th className="text-right">Ordered Qty</th>
                      <th className="text-right">Packed Qty</th>
                      <th>Unit</th>
                      <th>Status</th>
                      <th>Remarks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredListItems.map((item) => {
                      const prod = productMap.get(item.productId);
                      const brand = prod?.company || prod?.brand || item.company || '—';
                      const code = prod?.productCode || prod?.barcode || '—';
                      const cls = getStatusClasses(item.kind);
                      return (
                        <tr
                          key={`${item.productId}-${item.index}`}
                          onClick={() => {
                            setCurrentIndex(item.index);
                            handleChangeViewMode('STEP');
                          }}
                          className={`${cls.rowBg} hover:bg-[var(--erp-surface-2)]/80 cursor-pointer transition`}
                          title="Click to inspect this item in Step-by-Step View"
                        >
                          <td className="font-mono text-[var(--erp-muted)] tabular-nums">{item.index + 1}</td>
                          <td>
                            <ProductPhotoFrame
                              imageUrl={prod?.imageUrl}
                              productName={item.productName}
                              size="sm"
                            />
                          </td>
                          <td>
                            <div className="font-semibold text-[var(--erp-text)]">{item.productName}</div>
                            {prod?.packingSize && (
                              <div className="text-[10px] text-[var(--erp-muted)]">{prod.packingSize}</div>
                            )}
                          </td>
                          <td className="text-[var(--erp-text)]">{brand}</td>
                          <td className="font-mono text-[11px] text-[var(--erp-muted)] tabular-nums">{code}</td>
                          <td className="text-right font-mono tabular-nums text-[var(--erp-text)]">
                            {item.orderedQty}
                          </td>
                          <td className={`text-right font-mono font-bold tabular-nums ${item.isDiscrepancy ? cls.accentText : 'text-[var(--erp-text)]'}`}>
                            {item.packedQty}
                          </td>
                          <td className="font-mono text-[11px] uppercase text-[var(--erp-muted)]">{item.unit}</td>
                          <td className="whitespace-nowrap">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ${cls.badge}`}>
                              {item.statusLabel}
                            </span>
                          </td>
                          <td className="text-[var(--erp-muted)] max-w-[220px]">
                            <span className="line-clamp-2" title={item.remarks || undefined}>
                              {item.remarks || '—'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Compact Cards */}
              <div className="md:hidden divide-y divide-[var(--erp-border)]">
                {filteredListItems.map((item) => {
                  const prod = productMap.get(item.productId);
                  const brand = prod?.company || prod?.brand || item.company || '—';
                  const code = prod?.productCode || prod?.barcode || '';
                  const cls = getStatusClasses(item.kind);
                  return (
                    <div
                      key={`${item.productId}-${item.index}`}
                      onClick={() => {
                        setCurrentIndex(item.index);
                        handleChangeViewMode('STEP');
                      }}
                      className={`p-3.5 space-y-2 ${cls.rowBg} cursor-pointer`}
                    >
                      <div className="flex items-start gap-3">
                        <ProductPhotoFrame
                          imageUrl={prod?.imageUrl}
                          productName={item.productName}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-semibold text-xs text-[var(--erp-text)] leading-snug">
                              <span className="font-mono text-[var(--erp-muted)] mr-1">#{item.index + 1}</span>
                              {item.productName}
                            </div>
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold shrink-0 ${cls.badge}`}>
                              {item.statusLabel}
                            </span>
                          </div>
                          <div className="text-[11px] text-[var(--erp-muted)] mt-0.5">
                            {brand}
                            {code ? ` · ${code}` : ''}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] font-mono tabular-nums">
                        <div className="rounded-lg bg-[var(--erp-surface-2)] px-2.5 py-1.5">
                          <div className="text-[10px] font-sans text-[var(--erp-muted)]">Ordered</div>
                          <div className="font-semibold text-[var(--erp-text)]">{item.orderedQty}</div>
                        </div>
                        <div className="rounded-lg bg-[var(--erp-surface-2)] px-2.5 py-1.5">
                          <div className="text-[10px] font-sans text-[var(--erp-muted)]">Packed</div>
                          <div className={`font-bold ${item.isDiscrepancy ? cls.accentText : 'text-[var(--erp-text)]'}`}>
                            {item.packedQty}
                          </div>
                        </div>
                        <div className="rounded-lg bg-[var(--erp-surface-2)] px-2.5 py-1.5">
                          <div className="text-[10px] font-sans text-[var(--erp-muted)]">Unit</div>
                          <div className="font-semibold text-[var(--erp-text)] uppercase">{item.unit}</div>
                        </div>
                      </div>

                      {item.remarks && (
                        <div className="text-[11px] text-[var(--erp-muted)]">
                          <strong className="text-[var(--erp-text)]">Remarks:</strong> {item.remarks}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* List View Bottom Action Strip */}
          <div className="px-4 py-3 border-t border-[var(--erp-border)] bg-[var(--erp-surface-2)]/60 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-[var(--erp-muted)] font-mono tabular-nums">
              Total: <strong className="text-[var(--erp-text)]">{analysis.totalProducts}</strong> items · Ordered:{' '}
              <strong className="text-[var(--erp-text)]">{analysis.totalOrderedQty}</strong> · Packed:{' '}
              <strong className="text-[#0F9D91] dark:text-[#2DD4BF]">{analysis.totalPackedQty}</strong>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleChangeViewMode('STEP')}
                className="mi-btn-outline px-3 py-1.5 text-xs"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Switch to Step-by-Step View</span>
              </button>
              <button
                type="button"
                onClick={() => setStage('REVIEW')}
                className="mi-btn-primary px-4 py-1.5 text-xs"
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>Review All Items &amp; Proceed</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW 2: STEP-BY-STEP VIEW – ONE PACKED ITEM AT A TIME                 */}
      {/* ===================================================================== */}
      {stage === 'BROWSE' && viewMode === 'STEP' && activeStepItem && (
        <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] overflow-hidden">
          {/* Step Progress Strip */}
          <div className="px-4 py-3 border-b border-[var(--erp-border)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="font-mono font-bold text-sm tabular-nums text-[var(--erp-text)]">
                Item {currentIndex + 1} of {analysis.totalProducts}
              </span>
              <span className="text-xs text-[var(--erp-muted)] hidden sm:inline">
                Use ← / → arrow keys or Previous / Next buttons
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="packed-step-jump" className="text-[11px] font-semibold text-[var(--erp-muted)]">
                Jump to:
              </label>
              <select
                id="packed-step-jump"
                value={currentIndex}
                onChange={(e) => setCurrentIndex(Number(e.target.value))}
                className="mi-input py-1 px-2 text-xs font-mono max-w-[240px]"
              >
                {analysis.items.map((it) => (
                  <option key={`${it.productId}-${it.index}`} value={it.index}>
                    {it.index + 1}. {it.productName.slice(0, 28)} ({it.packedQty}/{it.orderedQty} {it.unit})
                    {it.isDiscrepancy ? ' [!]' : ''}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => handleChangeViewMode('LIST')}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] hover:border-[#315FEA] hover:text-[#315FEA] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition"
              >
                <LayoutList className="w-3.5 h-3.5" />
                <span>Switch View</span>
              </button>
            </div>
          </div>

          {/* Focused Two-Column Single-Item Verification Card */}
          <div className="p-5 sm:p-6">
            {(() => {
              const cls = getStatusClasses(activeStepItem.kind);
              const brand = activeStepProduct?.company || activeStepProduct?.brand || activeStepItem.company || '—';
              const itemCode = activeStepProduct?.productCode || activeStepProduct?.barcode || '—';
              const packInfo =
                activeStepProduct?.packingSize ||
                (activeStepProduct?.casePack ? `${activeStepProduct.casePack} ${activeStepProduct.looseUnit || 'PCS'} / Case` : '—');
              const isLastItem = currentIndex === analysis.totalProducts - 1;

              return (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    {/* Large Product Image Column */}
                    <div className="lg:col-span-5 space-y-2.5">
                      <ProductPhotoFrame
                        imageUrl={activeStepProduct?.imageUrl}
                        productName={activeStepItem.productName}
                        size="lg"
                        itemCode={itemCode !== '—' ? itemCode : undefined}
                        brand={brand !== '—' ? brand : undefined}
                      />
                      {/* Clear Progress Indicator */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[var(--erp-muted)]">
                          <span>Step Progress ({currentIndex + 1} of {analysis.totalProducts})</span>
                          <span>{Math.round(((currentIndex + 1) / analysis.totalProducts) * 100)}%</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-[var(--erp-surface-2)] overflow-hidden">
                          <div
                            className="h-full bg-[#315FEA] transition-all duration-200"
                            style={{ width: `${((currentIndex + 1) / analysis.totalProducts) * 100}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Clean Product & Packing Details Column */}
                    <div className="lg:col-span-7 space-y-5">
                      {/* Status + Title */}
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold ${cls.badge}`}>
                            {activeStepItem.statusLabel}
                          </span>
                          <span className="font-mono text-xs text-[var(--erp-muted)] tabular-nums">
                            Product {currentIndex + 1} of {analysis.totalProducts}
                          </span>
                        </div>
                        <h2 className="text-xl sm:text-2xl font-bold text-[var(--erp-text)] tracking-tight leading-snug">
                          {activeStepItem.productName}
                        </h2>
                        <p className="text-sm font-medium text-[var(--erp-muted)]">
                          Company: <strong className="text-[var(--erp-text)]">{brand}</strong>
                        </p>
                      </div>

                      {/* Quantity Comparison Block (Hero Numbers) */}
                      <div className="grid grid-cols-3 gap-3">
                        <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]/70 p-3.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--erp-muted)]">
                            Ordered Qty
                          </div>
                          <div className="mt-1 font-mono font-bold text-2xl tabular-nums text-[var(--erp-text)]">
                            {activeStepItem.orderedQty}
                          </div>
                        </div>

                        <div
                          className={`rounded-xl border p-3.5 ${
                            activeStepItem.isDiscrepancy
                              ? 'border-amber-500/40 bg-amber-500/[0.06]'
                              : 'border-emerald-500/35 bg-emerald-500/[0.05]'
                          }`}
                        >
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--erp-muted)]">
                            Packed Qty
                          </div>
                          <div className={`mt-1 font-mono font-bold text-2xl tabular-nums ${cls.accentText}`}>
                            {activeStepItem.packedQty}
                          </div>
                        </div>

                        <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]/70 p-3.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--erp-muted)]">
                            Unit
                          </div>
                          <div className="mt-1 font-mono font-bold text-2xl uppercase text-[var(--erp-text)]">
                            {activeStepItem.unit}
                          </div>
                        </div>
                      </div>

                      {/* Product Metadata Details */}
                      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1 text-xs border-t border-[var(--erp-border)]">
                        <div>
                          <dt className="text-[11px] text-[var(--erp-muted)]">Item Code / SKU</dt>
                          <dd className="font-mono font-semibold text-[var(--erp-text)] mt-0.5 tabular-nums">{itemCode}</dd>
                        </div>
                        <div>
                          <dt className="text-[11px] text-[var(--erp-muted)]">Pack / Case Details</dt>
                          <dd className="font-semibold text-[var(--erp-text)] mt-0.5">{packInfo}</dd>
                        </div>
                        <div>
                          <dt className="text-[11px] text-[var(--erp-muted)]">Category</dt>
                          <dd className="font-semibold text-[var(--erp-text)] mt-0.5">
                            {activeStepProduct?.category ? activeStepProduct.category.replace(/_/g, ' ') : '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] text-[var(--erp-muted)]">Variance</dt>
                          <dd className={`font-mono font-bold tabular-nums mt-0.5 ${activeStepItem.variance !== 0 ? cls.accentText : 'text-emerald-700 dark:text-emerald-300'}`}>
                            {activeStepItem.variance > 0
                              ? `+${activeStepItem.variance} ${activeStepItem.unit}`
                              : activeStepItem.variance < 0
                              ? `${activeStepItem.variance} ${activeStepItem.unit}`
                              : 'Exact Match (0)'}
                          </dd>
                        </div>
                        {activeStepProduct?.godownLocation && (
                          <div>
                            <dt className="text-[11px] text-[var(--erp-muted)]">Godown Location</dt>
                            <dd className="font-semibold text-[var(--erp-text)] mt-0.5">{activeStepProduct.godownLocation}</dd>
                          </div>
                        )}
                        {activeStepItem.rawItem.billerModifiedBy && (
                          <div>
                            <dt className="text-[11px] text-[var(--erp-muted)]">Last Edited By</dt>
                            <dd className="font-semibold text-indigo-700 dark:text-indigo-300 mt-0.5">
                              {activeStepItem.rawItem.billerModifiedBy}
                            </dd>
                          </div>
                        )}
                      </dl>

                      {/* Packing Remarks */}
                      <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]/60 p-3.5 space-y-1">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--erp-muted)]">
                          Packing Remarks
                        </div>
                        <p className="text-xs text-[var(--erp-text)] leading-relaxed">
                          {activeStepItem.remarks || 'No remarks recorded by packer for this item.'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Final-Item Callout: Review All Items */}
                  {isLastItem && (
                    <div className="rounded-xl border border-[#0F9D91]/35 bg-[#0F9D91]/[0.06] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[var(--erp-text)]">
                        <CheckCircle2 className="w-4 h-4 text-[#0F9D91] shrink-0" />
                        <span>
                          You have reached the final item ({analysis.totalProducts} of {analysis.totalProducts}). Open <strong>Review All Items</strong> to verify totals and proceed to billing.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStage('REVIEW')}
                        className="px-4 py-2 rounded-lg bg-[#0F9D91] hover:bg-[#0B8278] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                      >
                        <ClipboardCheck className="w-4 h-4" />
                        <span>Review All Items</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Step-by-Step Bottom Navigation Bar: [Previous] [1 of N] [Next] + [Review All Items] */}
          <div className="px-4 py-3 border-t border-[var(--erp-border)] bg-[var(--erp-surface-2)]/60 flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              className="mi-btn-outline px-3.5 py-2 text-xs disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous</span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-bold text-xs tabular-nums px-3 py-1.5 rounded-lg bg-[var(--erp-surface)] border border-[var(--erp-border)] text-[var(--erp-text)]">
                {currentIndex + 1} of {analysis.totalProducts}
              </span>
              <button
                type="button"
                onClick={() => setStage('REVIEW')}
                className="px-3.5 py-2 rounded-lg border border-[#0F9D91]/40 bg-[#0F9D91]/10 hover:bg-[#0F9D91]/18 text-[#0F9D91] dark:text-[#2DD4BF] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>Review All Items</span>
              </button>
            </div>

            {currentIndex < analysis.totalProducts - 1 ? (
              <button
                type="button"
                onClick={() => setCurrentIndex((i) => Math.min(analysis.totalProducts - 1, i + 1))}
                className="mi-btn-primary px-4 py-2 text-xs"
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStage('REVIEW')}
                className="px-4 py-2 rounded-lg bg-[#0F9D91] hover:bg-[#0B8278] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
              >
                <ClipboardCheck className="w-4 h-4" />
                <span>Review All Items</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW 3: FINAL REVIEW ALL ITEMS SCREEN & BILLING ACTIONS               */}
      {/* ===================================================================== */}
      {stage === 'REVIEW' && (
        <div className="space-y-4">
          {/* Demo Billing Preview Confirmation */}
          {isDemoMode && demoBilledPreviewMsg && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-bold">Demo Billing Gate Passed!</div>
                  <p>{demoBilledPreviewMsg}</p>
                </div>
              </div>
              {onResetDemoOrder && (
                <button
                  type="button"
                  onClick={onResetDemoOrder}
                  className="px-3 py-1.5 rounded-lg bg-[var(--erp-surface)] border border-emerald-500/35 text-xs font-semibold text-emerald-800 dark:text-emerald-200 cursor-pointer"
                >
                  Reset Demo Order
                </button>
              )}
            </div>
          )}

          {/* Verification Status Banner */}
          {order.correctionRequired ? (
            <div className="rounded-xl border border-purple-500/35 bg-purple-500/[0.06] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-purple-700 dark:text-purple-300 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-purple-900 dark:text-purple-200">
                    Packing Correction In Progress — Billing Paused
                  </div>
                  <p className="text-xs text-[var(--erp-muted)]">
                    This order has been returned to <strong>{packerDisplay}</strong> for correction. Billing unlocks once corrected packing is submitted.
                  </p>
                </div>
              </div>
              {isDemoMode && (
                <button
                  type="button"
                  onClick={handleSimulateDemoPackerResubmit}
                  className="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Simulate Packer Correction Done</span>
                </button>
              )}
            </div>
          ) : analysis.discrepancies.length > 0 ? (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/[0.06] p-4 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="w-5 h-5 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
                      {analysis.discrepancies.length} Unresolved Packing Discrepanc
                      {analysis.discrepancies.length === 1 ? 'y' : 'ies'} Found — Normal Billing Blocked
                    </div>
                    <p className="text-xs text-[var(--erp-muted)]">
                      Review every highlighted item below. Send the order back to <strong>{packerDisplay}</strong> for
                      packing correction, edit packed quantities (if authorized), or proceed only via an authorized override with a mandatory reason.
                    </p>
                  </div>
                </div>

                {analysis.isOverriddenForCurrentVersion && (
                  <span className="px-2.5 py-1 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold">
                    Override Approved: {analysis.overrideReason}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-3 pt-1 text-[11px] font-mono tabular-nums">
                {analysis.outOfStockCount > 0 && (
                  <span className="font-semibold text-rose-700 dark:text-rose-300">
                    Out of Stock: {analysis.outOfStockCount}
                  </span>
                )}
                {analysis.missingCount > 0 && (
                  <span className="font-semibold text-rose-700 dark:text-rose-300">
                    Missing / Not Packed: {analysis.missingCount}
                  </span>
                )}
                {analysis.shortCount > 0 && (
                  <span className="font-semibold text-amber-800 dark:text-amber-300">
                    Short Packed: {analysis.shortCount}
                  </span>
                )}
                {analysis.extraCount > 0 && (
                  <span className="font-semibold text-sky-700 dark:text-sky-300">
                    Extra Packed: {analysis.extraCount}
                  </span>
                )}
                {analysis.holdCount > 0 && (
                  <span className="font-semibold text-orange-700 dark:text-orange-300">
                    On Hold: {analysis.holdCount}
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/[0.05] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-emerald-800 dark:text-emerald-200">
                    All Packed Quantities Verified — Ready for BUSY Billing
                  </div>
                  <p className="text-xs text-[var(--erp-muted)]">
                    All {analysis.totalProducts} products ({analysis.totalPackedQty} total packed units) match ordered quantities with zero unresolved discrepancies.
                  </p>
                </div>
              </div>
            </div>
          )}

          {actionError && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-800 dark:text-rose-200 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{actionError}</span>
              </span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                className="p-1 rounded hover:bg-rose-500/15 cursor-pointer"
                aria-label="Dismiss error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Complete Ordered vs Packed Comparison Table */}
          <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--erp-border)] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--erp-text)]">
                  Final Verification — Ordered vs Packed ({analysis.totalProducts} Products)
                </h3>
                <p className="text-[11px] text-[var(--erp-muted)]">
                  Verify every item quantity, status, and packing remark before approving for billing.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStage('BROWSE')}
                  className="mi-btn-outline px-3 py-1.5 text-xs"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to {viewMode === 'LIST' ? 'List View' : 'Step-by-Step'}</span>
                </button>
                {canEditPackedQty && !order.busyInvoiceNumber && analysis.items.length > 0 && !isEditMode && (
                  <button
                    type="button"
                    onClick={openInlineEditMode}
                    className="px-3 py-1.5 rounded-lg border border-indigo-500/35 bg-indigo-500/10 hover:bg-indigo-500/18 text-indigo-700 dark:text-indigo-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit Packed Quantities</span>
                  </button>
                )}
              </div>
            </div>

            {analysis.items.length > 0 && (
              <div className="erp-table-wrap max-h-[52vh] overflow-y-auto">
                <table className="mi-table mi-table-sticky text-xs">
                  <thead>
                    <tr>
                      <th className="w-9">#</th>
                      <th>Product &amp; Company</th>
                      <th>Code</th>
                      <th className="text-right">Ordered</th>
                      <th className="text-right">Packed</th>
                      <th className="text-right">Diff</th>
                      <th>Unit</th>
                      <th>Status</th>
                      <th>Packing Remarks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analysis.items.map((item) => {
                      const prod = productMap.get(item.productId);
                      const brand = prod?.company || prod?.brand || item.company || '—';
                      const code = prod?.productCode || prod?.barcode || '—';
                      const cls = getStatusClasses(item.kind);
                      const draft = draftEdits[item.productId];
                      const effectivePacked = isEditMode && draft ? Number(draft.packedQuantity || 0) : item.packedQty;
                      const effectiveDiff = effectivePacked - item.orderedQty;

                      return (
                        <tr key={`${item.productId}-${item.index}`} className={cls.rowBg}>
                          <td className="font-mono text-[var(--erp-muted)] tabular-nums">{item.index + 1}</td>
                          <td>
                            <div className="flex items-center gap-2.5">
                              <ProductPhotoFrame
                                imageUrl={prod?.imageUrl}
                                productName={item.productName}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="font-semibold text-[var(--erp-text)]">{item.productName}</div>
                                <div className="text-[10px] text-[var(--erp-muted)]">{brand}</div>
                              </div>
                            </div>
                          </td>
                          <td className="font-mono text-[11px] text-[var(--erp-muted)] tabular-nums">{code}</td>
                          <td className="text-right font-mono tabular-nums">{item.orderedQty}</td>
                          <td className="text-right font-mono font-bold tabular-nums">
                            {isEditMode && draft ? (
                              <input
                                type="number"
                                min={0}
                                step="1"
                                value={draft.packedQuantity}
                                onChange={(e) =>
                                  setDraftEdits((prev) => ({
                                    ...prev,
                                    [item.productId]: { ...prev[item.productId], packedQuantity: e.target.value },
                                  }))
                                }
                                className="mi-input py-1 px-2 w-20 text-right font-mono font-bold text-xs"
                                aria-label={`Packed quantity for ${item.productName}`}
                              />
                            ) : (
                              <span className={item.isDiscrepancy ? cls.accentText : 'text-[var(--erp-text)]'}>
                                {item.packedQty}
                              </span>
                            )}
                          </td>
                          <td className={`text-right font-mono font-semibold tabular-nums ${effectiveDiff !== 0 ? cls.accentText : 'text-emerald-700 dark:text-emerald-300'}`}>
                            {effectiveDiff > 0 ? `+${effectiveDiff}` : effectiveDiff}
                          </td>
                          <td className="font-mono text-[11px] uppercase text-[var(--erp-muted)]">{item.unit}</td>
                          <td className="whitespace-nowrap">
                            {isEditMode && draft ? (
                              <select
                                value={draft.packingStatus || 'PACKED'}
                                onChange={(e) =>
                                  setDraftEdits((prev) => ({
                                    ...prev,
                                    [item.productId]: {
                                      ...prev[item.productId],
                                      packingStatus: e.target.value as OrderItem['packingStatus'],
                                    },
                                  }))
                                }
                                className="mi-input py-1 px-2 text-[11px]"
                                aria-label={`Packing status for ${item.productName}`}
                              >
                                <option value="PACKED">Packed</option>
                                <option value="SHORT">Short</option>
                                <option value="OUT_OF_STOCK">Out of Stock</option>
                                <option value="REMOVED">Missing / Removed</option>
                                <option value="HOLD">Hold</option>
                              </select>
                            ) : (
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ${cls.badge}`}>
                                {item.statusLabel}
                              </span>
                            )}
                          </td>
                          <td className="text-[var(--erp-muted)] max-w-[210px]">
                            {isEditMode && draft ? (
                              <input
                                type="text"
                                value={draft.remarks}
                                onChange={(e) =>
                                  setDraftEdits((prev) => ({
                                    ...prev,
                                    [item.productId]: { ...prev[item.productId], remarks: e.target.value },
                                  }))
                                }
                                placeholder="Item remark..."
                                className="mi-input py-1 px-2 text-[11px] w-full"
                              />
                            ) : (
                              <span>{item.remarks || '—'}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Authorized Edit Save Bar */}
            {isEditMode && (
              <div className="p-4 border-t border-[var(--erp-border)] bg-indigo-500/[0.04] space-y-3">
                <div className="text-xs font-bold text-indigo-800 dark:text-indigo-200">
                  Save Authorized Packed Quantity Adjustment (Previous packer quantities are preserved in audit history)
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={editReason}
                    onChange={(e) => setEditReason(e.target.value)}
                    placeholder="Mandatory reason for adjusting packed quantities (e.g. Verified carton re-count at billing desk)..."
                    className="mi-input py-2 text-xs flex-1"
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={savingEdits}
                      onClick={() => {
                        setIsEditMode(false);
                        setActionError(null);
                      }}
                      className="mi-btn-outline px-3 py-2 text-xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={savingEdits || editReason.trim().length < 3}
                      onClick={handleSavePackedEdits}
                      className="mi-btn-primary px-4 py-2 text-xs disabled:opacity-45"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingEdits ? 'Saving...' : 'Save Changes'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Prior Correction & Quantity Edit History (Preserved Audit Trail) */}
          {hasHistory && (
            <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--erp-text)]">
                <History className="w-4 h-4 text-[#315FEA]" />
                <span>Preserved Packing Correction &amp; Edit History</span>
              </div>

              <div className="space-y-2 text-xs">
                {(order.billerPackedQtyEditHistory || []).map((eh) => (
                  <div key={eh.id} className="rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)]/60 p-3 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--erp-text)]">
                        Packed Qty Adjusted by {eh.editedByName}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--erp-muted)] tabular-nums">
                        {fmtDateTime(eh.editedAt)}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--erp-muted)]">Reason: {eh.reason}</p>
                    <div className="flex flex-wrap gap-2 pt-0.5 font-mono text-[10px] tabular-nums">
                      {eh.changes.map((c, idx) => (
                        <span
                          key={`${eh.id}-${c.productId}-${idx}`}
                          className="px-2 py-0.5 rounded bg-[var(--erp-surface)] border border-[var(--erp-border)]"
                        >
                          {c.productName}: {c.previousPackedQuantity} → {c.newPackedQuantity} (ord {c.orderedQuantity})
                        </span>
                      ))}
                    </div>
                  </div>
                ))}

                {(order.returnedForPackingHistory || []).map((rh) => (
                  <div key={rh.id} className="rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)]/60 p-3 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-purple-800 dark:text-purple-300">
                        Returned for Packing Correction (v{rh.packingVersion || 2}) by {rh.returnedByName}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--erp-muted)] tabular-nums">
                        {fmtDateTime(rh.returnedAt)}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--erp-muted)]">{rh.reason}</p>
                  </div>
                ))}

                {(order.correctionQueryHistory || []).map((cq, idx) => (
                  <div key={cq.id || idx} className="rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)]/60 p-3 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--erp-text)]">
                        Correction Query by {cq.raisedByName || 'Biller'}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--erp-muted)] tabular-nums">
                        {fmtDateTime(cq.raisedAt)}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--erp-muted)]">{cq.message || cq.reason || '—'}</p>
                    {cq.packerResponseNote && (
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                        Packer Response: {cq.packerResponseNote}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* REQUEST PACKING CORRECTION INLINE PANEL */}
          {showCorrectionPanel && (
            <div className="rounded-xl border border-purple-500/35 bg-purple-500/[0.05] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-purple-900 dark:text-purple-200">
                  Request Packing Correction — Returns Order to {packerDisplay}
                </div>
                <button
                  type="button"
                  onClick={() => setShowCorrectionPanel(false)}
                  className="p-1 rounded hover:bg-purple-500/15 cursor-pointer"
                  aria-label="Close correction panel"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-[11px] text-[var(--erp-muted)]">
                Previous packed quantities and version history will be preserved. The assigned Packer will be notified immediately.
              </p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  'Short quantity mismatch — please re-verify and pack remaining stock',
                  'Missing item not included in carton',
                  'Wrong product / brand packed — please replace',
                  'Damaged packaging found — needs repacking',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCorrectionReason(preset)}
                    className="px-2.5 py-1 rounded-md border border-[var(--erp-border)] bg-[var(--erp-surface)] hover:border-purple-500 text-[11px] text-[var(--erp-text)] cursor-pointer transition"
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                placeholder="Enter exact correction details for the Packer (mandatory)..."
                className="mi-input w-full text-xs"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={sendingCorrection}
                  onClick={() => setShowCorrectionPanel(false)}
                  className="mi-btn-outline px-3 py-1.5 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={sendingCorrection || correctionReason.trim().length < 3}
                  onClick={handleSendCorrectionRequest}
                  className="px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{sendingCorrection ? 'Sending...' : 'Send Back to Packer'}</span>
                </button>
              </div>
            </div>
          )}

          {/* AUTHORIZED OVERRIDE PANEL (ONLY WHEN DISCREPANCIES EXIST) */}
          {showOverridePanel && analysis.discrepancies.length > 0 && canOverrideDiscrepancy && (
            <div className="rounded-xl border border-amber-500/45 bg-amber-500/[0.06] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
                  <ShieldAlert className="w-4 h-4" />
                  <span>Authorized Discrepancy Override (Audit Logged)</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowOverridePanel(false)}
                  className="p-1 rounded hover:bg-amber-500/15 cursor-pointer"
                  aria-label="Close override panel"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <label className="flex items-start gap-2 text-xs text-[var(--erp-text)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={overrideConfirmed}
                  onChange={(e) => setOverrideConfirmed(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-amber-600 cursor-pointer"
                />
                <span>
                  I confirm I have reviewed all {analysis.discrepancies.length} discrepancy item(s) (short/OOS/missing/extra) and authorize billing with actual packed quantities.
                </span>
              </label>
              <textarea
                rows={2}
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="Mandatory override reason (min 5 chars, e.g. Shopkeeper approved partial dispatch over phone; OOS items dropped from bill)..."
                className="mi-input w-full text-xs"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={approving}
                  onClick={() => setShowOverridePanel(false)}
                  className="mi-btn-outline px-3 py-1.5 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={approving || !overrideConfirmed || overrideReason.trim().length < 5}
                  onClick={() => handleApproveAndProceed(true)}
                  className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 transition"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{approving ? 'Approving...' : 'Approve with Override & Proceed to Billing'}</span>
                </button>
              </div>
            </div>
          )}

          {/* PRIMARY REVIEW ACTION BAR */}
          <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {canRequestCorrection && !order.busyInvoiceNumber && !order.correctionRequired && (
                <button
                  type="button"
                  onClick={() => {
                    setShowCorrectionPanel((v) => !v);
                    setShowOverridePanel(false);
                    setIsEditMode(false);
                    setActionError(null);
                  }}
                  className="px-3.5 py-2 rounded-lg border border-purple-500/35 bg-purple-500/10 hover:bg-purple-500/18 text-purple-700 dark:text-purple-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Request Packing Correction</span>
                </button>
              )}

              {!canEditPackedQty && (
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--erp-muted)]">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Packed qty editing requires Admin authorization</span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {analysis.hasUnresolvedDiscrepancies && !order.correctionRequired ? (
                <>
                  <button
                    type="button"
                    disabled
                    className="px-4 py-2 rounded-lg bg-[var(--erp-surface-2)] border border-[var(--erp-border)] text-[var(--erp-muted)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-not-allowed whitespace-nowrap"
                    title="Resolve packing discrepancies or use an authorized override with reason"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Approve &amp; Proceed to Billing (Blocked)</span>
                  </button>

                  {canOverrideDiscrepancy && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowOverridePanel((v) => !v);
                        setShowCorrectionPanel(false);
                        setActionError(null);
                      }}
                      className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>Authorized Override &amp; Bill</span>
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  disabled={!canProceedBilling || approving || Boolean(order.correctionRequired)}
                  onClick={() => handleApproveAndProceed(false)}
                  className="px-5 py-2 rounded-lg bg-[#0F9D91] hover:bg-[#0B8278] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 transition whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>
                    {approving
                      ? 'Approving...'
                      : isDemoMode
                      ? 'Approve Demo Packing & Preview Billing'
                      : analysis.isOverriddenForCurrentVersion
                      ? 'Proceed to BUSY Billing (Override Active)'
                      : 'Approve Packing & Proceed to Billing'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

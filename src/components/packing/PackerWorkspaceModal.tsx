import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  Eye,
  History,
  Lock,
  MessageSquare,
  Minus,
  Package,
  PackageCheck,
  PackagePlus,
  PauseCircle,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Order, PackingSessionItemDraft, Product } from '../../types';

interface PackerWorkspaceModalProps {
  order: Order;
  readOnly?: boolean;
  onClose: () => void;
  onOpenForward: (order: Order, liveDraft: LivePackingDraftPayload) => void;
  onOpenDiscussion: (order: Order) => void;
  onOpenCorrection?: (order: Order) => void;
  onSuccess: (message: string) => void;
}

export interface LivePackingDraftPayload {
  itemsDraft: PackingSessionItemDraft[];
  currentItemIndex?: number;
  currentStep?: WorkspaceStep;
  boxesCount: number;
  boxesPackageCount: number;
  packetsPackageCount: number;
  piecesPackageCount: number;
  theliCount: number;
  kattaCount: number;
  otherCount: number;
  customPackingUnitCounts?: Record<string, number>;
  packingNotes?: string;
}

type WorkspaceStep = 'ITEMS' | 'REVIEW' | 'DETAILS' | 'SUMMARY';

const HOLD_REASONS = [
  'दूसरा Urgent Order आया है',
  'सामान उपलब्ध नहीं है',
  'Item की जानकारी चाहिए',
  'Stock / Quantity में समस्या',
  'Shopkeeper / Salesman से जानकारी चाहिए',
  'Biller से जानकारी चाहिए',
  'अन्य कारण',
];

const QTY_CHANGE_PRESETS = [
  'गोदाम में स्टॉक कम है',
  'सामान उपलब्ध नहीं है (Out of Stock)',
  'पैकेट / माल डैमेज है',
  'दुकानदार / सेल्समैन के अनुरोध पर बदला',
  'Biller / Admin से पुष्टि की गई',
];

const PACKING_UNITS = ['Carton', 'Box', 'Packet', 'Thaila', 'Katta', 'Loose', 'Nag', 'Piece', 'Pcs', 'Dozen', 'Kg'];

interface WorkingItem {
  productId: string;
  productName: string;
  productCode: string;
  company?: string;
  imageUrl?: string;
  unit: string;
  orderedQty: number;
  casePack: number;
  packedQty: number;
  packingUnit: string;
  remarks: string;
  productPackingNote: string;
  removedDuringPacking: boolean;
  removedReason: string;
  addedDuringPacking: boolean;
  addedReason: string;
  confirmed: boolean;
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
    second: '2-digit',
    hour12: true,
  });
}

export const PackerWorkspaceModal: React.FC<PackerWorkspaceModalProps> = ({
  order,
  readOnly: forcedReadOnly,
  onClose,
  onOpenForward,
  onOpenDiscussion,
  onOpenCorrection,
  onSuccess,
}) => {
  const {
    savePackingProgress,
    holdOrderPacking,
    completeOrderPacking,
    retailers,
    products,
    companySettings,
    currentUser,
  } = useApp();

  const isBilled =
    Boolean(order.busyInvoiceNumber) ||
    ['BILLED_DISPATCHED', 'DELIVERY_SCHEDULED', 'OUT_FOR_DELIVERY', 'PARTIALLY_DELIVERED'].includes(order.status);
  const isDelivered = order.status === 'DELIVERED' || Boolean(order.deliveredAt);
  const isCompletedPacking = ['PACKED', 'PENDING_BILLING'].includes(order.status) && !order.correctionRequired;
  const isReadOnly = Boolean(forcedReadOnly || isBilled || isDelivered || isCompletedPacking);

  const retailer = useMemo(
    () => retailers.find((r) => r.id === order.retailerId),
    [retailers, order.retailerId]
  );

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) {
      map.set(p.id, p);
    }
    return map;
  }, [products]);

  // Admin-configured extra packing units (if any configured in settings)
  const adminCustomUnits = useMemo<string[]>(() => {
    const cfg = companySettings as unknown as Record<string, unknown> | undefined;
    const raw =
      (Array.isArray(cfg?.customPackingUnits) ? cfg?.customPackingUnits : null) ||
      (Array.isArray(cfg?.packingUnits) ? cfg?.packingUnits : null) ||
      [];
    const standardLower = new Set(['carton', 'cartons', 'thaila', 'theli', 'katta', 'loose', 'box', 'boxes', 'packet', 'packets', 'pieces', 'piece', 'pcs', 'nag']);
    const out: string[] = [];
    for (const u of raw) {
      const label = typeof u === 'string' ? u.trim() : typeof u === 'object' && u && 'name' in u ? String((u as { name: unknown }).name || '').trim() : '';
      if (label && !standardLower.has(label.toLowerCase()) && !out.includes(label)) {
        out.push(label);
      }
    }
    if (order.customPackingUnitCounts) {
      for (const k of Object.keys(order.customPackingUnitCounts)) {
        if (k && !standardLower.has(k.toLowerCase()) && !out.includes(k)) out.push(k);
      }
    }
    return out;
  }, [companySettings, order.customPackingUnitCounts]);

  // Hydrate working items from order.items + saved packingProgressDraft (including removed & newly added items)
  const [items, setItems] = useState<WorkingItem[]>(() => {
    const draftList = order.packingProgressDraft?.itemsDraft || [];
    const draftMap = new Map(draftList.map((d) => [d.productId, d]));
    const baseItems: WorkingItem[] = (order.items || []).map((it) => {
      const prod = productMap.get(it.productId);
      const d = draftMap.get(it.productId);
      const origQty = it.addedDuringPacking ? 0 : (it.originalQuantity ?? it.quantity);
      const isRemoved = d ? Boolean(d.removedDuringPacking || d.packingStatus === 'REMOVED') : Boolean(it.removedDuringPacking || it.packingStatus === 'REMOVED');
      const defaultPacked = isRemoved
        ? 0
        : d
        ? d.packedQuantity
        : it.packedQuantity !== undefined
        ? it.packedQuantity
        : origQty;
      const wasConfirmed = d
        ? Boolean(d.confirmed || d.completed)
        : Boolean(isReadOnly || it.packedChecked || it.addedDuringPacking);

      return {
        productId: it.productId,
        productName: it.productName || prod?.name || it.productId,
        productCode: prod?.productCode || prod?.barcode || it.productId,
        company: it.company || prod?.company || prod?.brand,
        imageUrl: prod?.imageUrl,
        unit: it.unit || prod?.unit || 'Pcs',
        orderedQty: origQty,
        casePack: it.casePack || prod?.casePack || 1,
        packedQty: defaultPacked,
        packingUnit: d?.packingUnit || it.packingUnit || it.unit || prod?.unit || 'Carton',
        remarks: d?.packerNotes ?? d?.quantityChangeReason ?? it.packerNotes ?? it.quantityChangeReason ?? it.addedReason ?? '',
        productPackingNote: d?.productPackingNote || '',
        removedDuringPacking: isRemoved,
        removedReason: d?.removedReason || it.removedReason || '',
        addedDuringPacking: Boolean(it.addedDuringPacking || d?.addedDuringPacking),
        addedReason: d?.addedReason || it.addedReason || '',
        confirmed: wasConfirmed,
      };
    });

    // Also restore any newly added draft items that weren't committed to order.items yet
    const existingIds = new Set(baseItems.map((x) => x.productId));
    for (const d of draftList) {
      if (d.addedDuringPacking && !existingIds.has(d.productId)) {
        const prod = productMap.get(d.productId);
        baseItems.push({
          productId: d.productId,
          productName: d.productName || prod?.name || d.productId,
          productCode: d.productCode || prod?.productCode || prod?.barcode || d.productId,
          company: d.company || prod?.company || prod?.brand,
          imageUrl: prod?.imageUrl,
          unit: d.unit || prod?.unit || 'Pcs',
          orderedQty: 0,
          casePack: d.casePack || prod?.casePack || 1,
          packedQty: d.packedQuantity,
          packingUnit: d.packingUnit || d.unit || prod?.unit || 'Carton',
          remarks: d.packerNotes || d.addedReason || '',
          productPackingNote: d.productPackingNote || '',
          removedDuringPacking: false,
          removedReason: '',
          addedDuringPacking: true,
          addedReason: d.addedReason || d.packerNotes || '',
          confirmed: Boolean(d.confirmed ?? true),
        });
      }
    }
    return baseItems;
  });

  // Automatically resume from the exact first pending/unconfirmed product (or saved step if all confirmed)
  const initialIndexAndStep = useMemo<{ idx: number; step: WorkspaceStep }>(() => {
    if (isReadOnly) return { idx: 0, step: 'SUMMARY' };
    if (items.length === 0) return { idx: 0, step: 'DETAILS' };
    const firstUnconfirmed = items.findIndex((i) => !i.confirmed);
    if (firstUnconfirmed >= 0) {
      return { idx: firstUnconfirmed, step: 'ITEMS' };
    }
    const savedStep = order.packingProgressDraft?.currentStep;
    if (savedStep === 'DETAILS' || savedStep === 'SUMMARY' || savedStep === 'REVIEW') {
      return { idx: Math.min(order.packingProgressDraft?.currentItemIndex ?? 0, items.length - 1), step: savedStep };
    }
    return { idx: 0, step: 'REVIEW' };
  }, []); // intentionally computed on mount only

  const [step, setStep] = useState<WorkspaceStep>(initialIndexAndStep.step);
  const [currentIndex, setCurrentIndex] = useState<number>(initialIndexAndStep.idx);

  // Packing material counts
  const [cartons, setCartons] = useState<number>(order.packingProgressDraft?.boxesCount ?? order.cartonPackageCount ?? order.packedBoxesCount ?? 0);
  const [theli, setTheli] = useState<number>(order.packingProgressDraft?.theliCount ?? order.thailaPackageCount ?? order.packedTheliCount ?? 0);
  const [katta, setKatta] = useState<number>(order.packingProgressDraft?.kattaCount ?? order.kattaPackageCount ?? order.packedKattaCount ?? 0);
  const [loose, setLoose] = useState<number>(order.packingProgressDraft?.otherCount ?? order.loosePackageCount ?? order.otherPackageCount ?? 0);
  const [boxesPkg, setBoxesPkg] = useState<number>(order.packingProgressDraft?.boxesPackageCount ?? order.packedBoxesPackageCount ?? 0);
  const [packetsPkg, setPacketsPkg] = useState<number>(order.packingProgressDraft?.packetsPackageCount ?? order.packedPacketsPackageCount ?? 0);
  const [piecesPkg, setPiecesPkg] = useState<number>(order.packingProgressDraft?.piecesPackageCount ?? order.packedPiecesPackageCount ?? 0);
  const [customUnitCounts, setCustomUnitCounts] = useState<Record<string, number>>(
    () => ({ ...(order.packingProgressDraft?.customPackingUnitCounts || order.customPackingUnitCounts || {}) })
  );
  const [packingNotes, setPackingNotes] = useState<string>(order.packingProgressDraft?.packingNotes ?? order.packingNotes ?? '');
  const [showProductWisePacking, setShowProductWisePacking] = useState(false);

  // Add New Item drawer state
  const [showAddItemDrawer, setShowAddItemDrawer] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [selectedNewProduct, setSelectedNewProduct] = useState<Product | null>(null);
  const [newItemQty, setNewItemQty] = useState<number>(1);
  const [newItemUnit, setNewItemUnit] = useState<string>('Carton');
  const [newItemReason, setNewItemReason] = useState<string>('');

  // Image zoom / Photo order / Hold UI
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const [showHoldBox, setShowHoldBox] = useState(false);
  const [holdReasonPreset, setHoldReasonPreset] = useState(HOLD_REASONS[0]);
  const [holdCustomNote, setHoldCustomNote] = useState('');

  // Save / Submit state
  const [savingDraft, setSavingDraft] = useState(false);
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(order.packingProgressDraft?.lastSavedAt || null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const dirtyRef = useRef(false);

  // Sync product images dynamically if products finish loading after mount
  useEffect(() => {
    if (products.length === 0) return;
    setItems((prev) =>
      prev.map((it) => {
        const prod = productMap.get(it.productId);
        if (!prod) return it;
        return {
          ...it,
          imageUrl: it.imageUrl || prod.imageUrl,
          productCode: it.productCode === it.productId && (prod.productCode || prod.barcode) ? (prod.productCode || prod.barcode || it.productId) : it.productCode,
          company: it.company || prod.company || prod.brand,
        };
      })
    );
  }, [products, productMap]);

  const customUnitsTotal = useMemo(
    () => Object.values(customUnitCounts).reduce((s, v) => s + Math.max(0, Number(v) || 0), 0),
    [customUnitCounts]
  );
  const totalNag = cartons + theli + katta + loose + boxesPkg + packetsPkg + customUnitsTotal;
  const totalItems = items.length;
  const confirmedCount = items.filter((i) => i.confirmed).length;
  const firstUnconfirmedIndex = items.findIndex((i) => !i.confirmed);
  const allItemsConfirmed = totalItems === 0 || firstUnconfirmedIndex === -1;
  const progressPct = totalItems > 0 ? Math.min(100, Math.round((confirmedCount / totalItems) * 100)) : 100;

  const currentItem = items[currentIndex] || null;

  const reviewStats = useMemo(() => {
    let exact = 0;
    let increased = 0;
    let decreased = 0;
    let removed = 0;
    let added = 0;
    let unconfirmed = 0;
    for (const it of items) {
      if (!it.confirmed) unconfirmed++;
      if (it.addedDuringPacking) {
        added++;
      } else if (it.removedDuringPacking) {
        removed++;
      } else if (it.packedQty > it.orderedQty) {
        increased++;
      } else if (it.packedQty < it.orderedQty) {
        decreased++;
      } else {
        exact++;
      }
    }
    return { exact, increased, decreased, removed, added, unconfirmed };
  }, [items]);

  const buildDraftPayload = useCallback(
    (overrideItems?: WorkingItem[], overrideIdx?: number, overrideStep?: WorkspaceStep): LivePackingDraftPayload => {
      const srcItems = overrideItems || items;
      const itemsDraft: PackingSessionItemDraft[] = srcItems.map((r) => ({
        productId: r.productId,
        productName: r.productName,
        productCode: r.productCode,
        company: r.company,
        unit: r.unit,
        orderedQty: r.orderedQty,
        casePack: r.casePack,
        packedQuantity: r.removedDuringPacking ? 0 : r.packedQty,
        packedCartons: r.removedDuringPacking ? 0 : r.packingUnit === 'Carton' ? r.packedQty : Math.floor(r.packedQty / Math.max(1, r.casePack)),
        packedBoxes: r.removedDuringPacking ? 0 : r.packingUnit === 'Box' ? r.packedQty : 0,
        packedPackets: r.removedDuringPacking ? 0 : r.packingUnit === 'Packet' ? r.packedQty : 0,
        packedNag: r.removedDuringPacking ? 0 : r.packingUnit === 'Nag' ? r.packedQty : 0,
        packedPieces: r.removedDuringPacking ? 0 : r.packingUnit === 'Piece' || r.packingUnit === 'Pcs' ? r.packedQty : r.packedQty % Math.max(1, r.casePack),
        packingUnit: r.packingUnit,
        packingStatus: r.removedDuringPacking
          ? 'REMOVED'
          : r.packedQty === 0
          ? 'OUT_OF_STOCK'
          : r.packedQty < r.orderedQty
          ? 'SHORT'
          : 'PACKED',
        quantityChangeReason:
          r.removedDuringPacking
            ? r.removedReason || r.remarks || undefined
            : r.packedQty !== r.orderedQty
            ? r.remarks || undefined
            : undefined,
        packerNotes: r.remarks || undefined,
        productPackingNote: r.productPackingNote || undefined,
        removedDuringPacking: r.removedDuringPacking,
        removedReason: r.removedDuringPacking ? r.removedReason || r.remarks : undefined,
        addedDuringPacking: r.addedDuringPacking,
        addedReason: r.addedDuringPacking ? r.addedReason || r.remarks : undefined,
        packedChecked: r.confirmed,
        confirmed: r.confirmed,
        completed: r.confirmed,
      }));
      return {
        itemsDraft,
        currentItemIndex: overrideIdx ?? currentIndex,
        currentStep: overrideStep ?? step,
        boxesCount: cartons,
        boxesPackageCount: boxesPkg,
        packetsPackageCount: packetsPkg,
        piecesPackageCount: piecesPkg,
        theliCount: theli,
        kattaCount: katta,
        otherCount: loose,
        customPackingUnitCounts: customUnitCounts,
        packingNotes: packingNotes.trim() || undefined,
      };
    },
    [items, currentIndex, step, cartons, boxesPkg, packetsPkg, piecesPkg, theli, katta, loose, customUnitCounts, packingNotes]
  );

  const persistProgress = useCallback(
    async (
      silent: boolean,
      overrideItems?: WorkingItem[],
      overrideIdx?: number,
      overrideStep?: WorkspaceStep
    ): Promise<boolean> => {
      if (isReadOnly) return true;
      setSavingDraft(true);
      const payload = buildDraftPayload(overrideItems, overrideIdx, overrideStep);
      const res = await savePackingProgress(order.id, {
        currentItemIndex: payload.currentItemIndex ?? 0,
        currentStep: payload.currentStep,
        itemsDraft: payload.itemsDraft,
        boxesCount: payload.boxesCount,
        boxesPackageCount: payload.boxesPackageCount,
        packetsPackageCount: payload.packetsPackageCount,
        piecesPackageCount: payload.piecesPackageCount,
        theliCount: payload.theliCount,
        kattaCount: payload.kattaCount,
        otherCount: payload.otherCount,
        customPackingUnitCounts: payload.customPackingUnitCounts,
        packingNotes: payload.packingNotes,
      });
      setSavingDraft(false);
      if (res.success) {
        dirtyRef.current = false;
        setLastSavedTime(new Date().toISOString());
        if (!silent) onSuccess('पैकिंग प्रगति सुरक्षित (Saved) हो गई।');
        return true;
      } else {
        setError(res.error || 'Failed to save progress');
        return false;
      }
    },
    [isReadOnly, buildDraftPayload, savePackingProgress, order.id, onSuccess]
  );

  // Debounced auto-save for packing details edits
  useEffect(() => {
    if (isReadOnly || !dirtyRef.current) return;
    const timer = window.setTimeout(() => {
      void persistProgress(true);
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [cartons, theli, katta, loose, boxesPkg, packetsPkg, piecesPkg, customUnitCounts, packingNotes, isReadOnly, persistProgress]);

  const updateCurrentItem = (patch: Partial<WorkingItem>) => {
    if (isReadOnly || !currentItem) return;
    dirtyRef.current = true;
    setError(null);
    setItems((prev) =>
      prev.map((it, idx) => {
        if (idx !== currentIndex) return it;
        const next = { ...it, ...patch };
        if (patch.packedQty !== undefined) {
          next.packedQty = Math.max(0, Math.floor(patch.packedQty));
          if (next.packedQty > 0 && next.removedDuringPacking) {
            next.removedDuringPacking = false;
          }
        }
        return next;
      })
    );
  };

  const validateItemBeforeConfirm = (it: WorkingItem): string | null => {
    if (it.addedDuringPacking) {
      if (it.packedQty <= 0) {
        return `${it.productName}: नए जोड़े गए आइटम की मात्रा 0 से अधिक होनी चाहिए (या इसे हटाएँ)।`;
      }
      if (!(it.addedReason.trim() || it.remarks.trim())) {
        return `${it.productName}: नया आइटम जोड़ने का कारण (Reason) दर्ज करना अनिवार्य है।`;
      }
      return null;
    }
    if (it.removedDuringPacking) {
      if (!(it.removedReason.trim() || it.remarks.trim())) {
        return `${it.productName}: Item Remove करने का कारण (Reason) दर्ज करना अनिवार्य है।`;
      }
      return null;
    }
    if (it.packedQty < it.orderedQty && !it.remarks.trim()) {
      return `${it.productName}: मात्रा कम (${it.packedQty} / ${it.orderedQty}) करने का कारण (Reason) दर्ज करना अनिवार्य है।`;
    }
    if (it.packedQty > it.orderedQty && !it.remarks.trim()) {
      return `${it.productName}: मात्रा बढ़ाने (${it.packedQty} / ${it.orderedQty}) का कारण (Reason) दर्ज करना अनिवार्य है।`;
    }
    return null;
  };

  const handleConfirmCurrentAndNext = async () => {
    if (!currentItem) return;
    setError(null);
    const validationErr = validateItemBeforeConfirm(currentItem);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    const updatedItems = items.map((it, idx) =>
      idx === currentIndex
        ? {
            ...it,
            confirmed: true,
            removedReason: it.removedDuringPacking ? (it.removedReason.trim() || it.remarks.trim()) : '',
            addedReason: it.addedDuringPacking ? (it.addedReason.trim() || it.remarks.trim()) : '',
          }
        : it
    );
    setItems(updatedItems);

    // Determine next destination: next item if more remain, else Final Review if all confirmed
    const nextUnconfirmedAfter = updatedItems.findIndex((it, idx) => idx > currentIndex && !it.confirmed);
    const anyUnconfirmed = updatedItems.findIndex((it) => !it.confirmed);

    let nextIdx = currentIndex;
    let nextStep: WorkspaceStep = 'ITEMS';

    if (currentIndex < updatedItems.length - 1) {
      nextIdx = currentIndex + 1;
      nextStep = 'ITEMS';
    } else if (anyUnconfirmed !== -1) {
      nextIdx = nextUnconfirmedAfter !== -1 ? nextUnconfirmedAfter : anyUnconfirmed;
      nextStep = 'ITEMS';
    } else {
      nextStep = 'REVIEW';
    }

    // Immediately persist progress to server before advancing
    const ok = await persistProgress(true, updatedItems, nextIdx, nextStep);
    if (!ok) return;

    setCurrentIndex(nextIdx);
    setStep(nextStep);
  };

  const handlePrevItem = () => {
    setError(null);
    if (currentIndex > 0) {
      setCurrentIndex(currentIndex - 1);
    }
  };

  const handleJumpToItem = (targetIdx: number) => {
    setError(null);
    // Strict no-skip rule: allow jumping to already-confirmed items or the first unconfirmed item, never past an unconfirmed item
    if (!isReadOnly && firstUnconfirmedIndex !== -1 && targetIdx > firstUnconfirmedIndex) {
      setError(`कृपया पहले Item ${firstUnconfirmedIndex + 1} (${items[firstUnconfirmedIndex]?.productName}) को Confirm करें — किसी Product को Skip नहीं किया जा सकता।`);
      return;
    }
    setCurrentIndex(targetIdx);
    setStep('ITEMS');
  };

  const handleOpenStep = (targetStep: WorkspaceStep) => {
    setError(null);
    if (isReadOnly) {
      setStep(targetStep);
      return;
    }
    if (targetStep === 'ITEMS') {
      if (items.length === 0) {
        setShowAddItemDrawer(true);
        return;
      }
      setStep('ITEMS');
      return;
    }
    if (!allItemsConfirmed) {
      const pendingNum = firstUnconfirmedIndex + 1;
      setError(`अभी Item ${pendingNum} (${items[firstUnconfirmedIndex]?.productName}) Confirm नहीं हुआ है। आगे बढ़ने से पहले सभी Products Confirm करें।`);
      setCurrentIndex(firstUnconfirmedIndex);
      setStep('ITEMS');
      return;
    }
    if (targetStep === 'SUMMARY' && totalNag <= 0 && piecesPkg <= 0) {
      setError('Final Summary से पहले कृपया कम से कम 1 Carton, Thaila, Katta, Loose या अन्य Packing Unit दर्ज करें।');
      setStep('DETAILS');
      return;
    }
    setStep(targetStep);
  };

  const handleConfirmAllReviewAndContinue = async () => {
    setError(null);
    if (!allItemsConfirmed) {
      const idx = firstUnconfirmedIndex;
      setError(`चेतावनी: Item ${idx + 1} (${items[idx]?.productName}) अभी Confirm नहीं हुआ है। कृपया पहले उसे Confirm करें।`);
      return;
    }
    for (let i = 0; i < items.length; i++) {
      const vErr = validateItemBeforeConfirm(items[i]);
      if (vErr) {
        setError(vErr);
        setCurrentIndex(i);
        setStep('ITEMS');
        return;
      }
    }
    await persistProgress(true, items, currentIndex, 'DETAILS');
    setStep('DETAILS');
  };

  const handleContinueToFinalSummary = async () => {
    setError(null);
    if (totalNag <= 0 && piecesPkg <= 0) {
      setError('कृपया कम से कम 1 Carton, Thaila, Katta, Loose, Box, Packet या Piece दर्ज करें।');
      return;
    }
    await persistProgress(true, items, currentIndex, 'SUMMARY');
    setStep('SUMMARY');
  };

  // Catalogue search for + Add New Item
  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    const existingIds = new Set(items.map((it) => it.productId));
    return products
      .filter((p) => !p.isArchived && p.showToPacker !== false && !existingIds.has(p.id))
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.productCode || '').toLowerCase().includes(q) ||
          (p.company || p.brand || '').toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 30);
  }, [products, items, catalogSearch]);

  const handleAddNewProductConfirm = async () => {
    setError(null);
    if (!selectedNewProduct) {
      setError('कृपया कैटलॉग से कोई Product चुनें।');
      return;
    }
    const qty = Math.max(0, Math.floor(Number(newItemQty || 0)));
    if (qty <= 0) {
      setError('कृपया नए आइटम की सही मात्रा (1 या अधिक) दर्ज करें।');
      return;
    }
    if (newItemReason.trim().length < 3) {
      setError('नया Product जोड़ने का कारण (Reason) दर्ज करना अनिवार्य है।');
      return;
    }
    const addedItem: WorkingItem = {
      productId: selectedNewProduct.id,
      productName: selectedNewProduct.name,
      productCode: selectedNewProduct.productCode || selectedNewProduct.barcode || selectedNewProduct.id,
      company: selectedNewProduct.company || selectedNewProduct.brand,
      imageUrl: selectedNewProduct.imageUrl,
      unit: newItemUnit || selectedNewProduct.unit || 'Pcs',
      orderedQty: 0,
      casePack: selectedNewProduct.casePack || 1,
      packedQty: qty,
      packingUnit: newItemUnit || selectedNewProduct.unit || 'Carton',
      remarks: newItemReason.trim(),
      productPackingNote: '',
      removedDuringPacking: false,
      removedReason: '',
      addedDuringPacking: true,
      addedReason: newItemReason.trim(),
      confirmed: true,
    };
    const nextItems = [...items, addedItem];
    setItems(nextItems);
    setShowAddItemDrawer(false);
    setSelectedNewProduct(null);
    setCatalogSearch('');
    setNewItemQty(1);
    setNewItemReason('');
    await persistProgress(true, nextItems, currentIndex, step);
    onSuccess(`नया Product "${addedItem.productName}" जोड़ा गया (Biller Approval के लिए चिह्नित)।`);
  };

  const handleDeleteAddedItem = async (productId: string) => {
    const nextItems = items.filter((it) => !(it.productId === productId && it.addedDuringPacking));
    setItems(nextItems);
    const safeIdx = Math.min(currentIndex, Math.max(0, nextItems.length - 1));
    setCurrentIndex(safeIdx);
    await persistProgress(true, nextItems, safeIdx, step);
  };

  const handleHoldSubmit = async () => {
    const finalReason =
      holdReasonPreset === 'अन्य कारण'
        ? holdCustomNote.trim()
        : holdCustomNote.trim()
        ? `${holdReasonPreset} — ${holdCustomNote.trim()}`
        : holdReasonPreset;
    if (finalReason.length < 3) {
      setError('कृपया होल्ड करने का स्पष्ट कारण दर्ज करें।');
      return;
    }
    setSubmitting(true);
    setError(null);
    const payload = buildDraftPayload();
    const res = await holdOrderPacking(order.id, {
      holdReason: finalReason,
      currentItemIndex: payload.currentItemIndex,
      itemsDraft: payload.itemsDraft,
      boxesCount: payload.boxesCount,
      boxesPackageCount: payload.boxesPackageCount,
      packetsPackageCount: payload.packetsPackageCount,
      piecesPackageCount: payload.piecesPackageCount,
      theliCount: payload.theliCount,
      kattaCount: payload.kattaCount,
      otherCount: payload.otherCount,
      packingNotes: payload.packingNotes,
    });
    setSubmitting(false);
    if (!res.success) {
      setError(res.error || 'Hold failed');
      return;
    }
    onSuccess(`Order ${order.orderNumber} On Hold में सुरक्षित रखा गया। Resume करने पर यही से Packing खुलेगी।`);
    onClose();
  };

  const handleCompletePacking = async () => {
    setError(null);
    if (!allItemsConfirmed) {
      setError('सभी Products को एक-एक करके Confirm करना अनिवार्य है।');
      setStep('REVIEW');
      return;
    }
    for (let i = 0; i < items.length; i++) {
      const vErr = validateItemBeforeConfirm(items[i]);
      if (vErr) {
        setError(vErr);
        setCurrentIndex(i);
        setStep('ITEMS');
        return;
      }
    }
    if (totalNag <= 0 && piecesPkg <= 0) {
      setError('कृपया कम से कम 1 Carton, Thaila, Katta, Loose, Box, Packet या Piece count दर्ज करें।');
      setStep('DETAILS');
      return;
    }

    const originalItems = items.filter((it) => !it.addedDuringPacking);
    const newlyAddedItems = items.filter((it) => it.addedDuringPacking);

    setSubmitting(true);
    const res = await completeOrderPacking({
      orderId: order.id,
      packedItems: originalItems.map((r) => ({
        productId: r.productId,
        packedQuantity: r.removedDuringPacking ? 0 : r.packedQty,
        packedCartons: r.removedDuringPacking ? 0 : r.packingUnit === 'Carton' ? r.packedQty : Math.floor(r.packedQty / Math.max(1, r.casePack)),
        packedBoxes: r.removedDuringPacking ? 0 : r.packingUnit === 'Box' ? r.packedQty : 0,
        packedPackets: r.removedDuringPacking ? 0 : r.packingUnit === 'Packet' ? r.packedQty : 0,
        packedNag: r.removedDuringPacking ? 0 : r.packingUnit === 'Nag' ? r.packedQty : 0,
        packedPieces: r.removedDuringPacking ? 0 : r.packingUnit === 'Piece' || r.packingUnit === 'Pcs' ? r.packedQty : r.packedQty % Math.max(1, r.casePack),
        packingUnit: r.packingUnit,
        removedDuringPacking: r.removedDuringPacking,
        removedReason: r.removedDuringPacking ? (r.removedReason.trim() || r.remarks.trim()) : undefined,
        packingStatus: r.removedDuringPacking
          ? 'REMOVED'
          : r.packedQty === 0
          ? 'OUT_OF_STOCK'
          : r.packedQty < r.orderedQty
          ? 'SHORT'
          : 'PACKED',
        packerNotes: [r.remarks.trim(), r.productPackingNote.trim()].filter(Boolean).join(' · ') || undefined,
        quantityChangeReason:
          r.removedDuringPacking
            ? r.removedReason.trim() || r.remarks.trim()
            : r.packedQty !== r.orderedQty
            ? r.remarks.trim()
            : undefined,
        packedChecked: true,
      })),
      addedItems: newlyAddedItems.map((a) => ({
        productId: a.productId,
        quantity: a.packedQty,
        unit: a.unit,
        packingUnit: a.packingUnit,
        addedReason: a.addedReason.trim() || a.remarks.trim(),
        packerNotes: [a.addedReason.trim() || a.remarks.trim(), a.productPackingNote.trim()].filter(Boolean).join(' · '),
      })),
      customPackingUnitCounts: Object.keys(customUnitCounts).length > 0 ? customUnitCounts : undefined,
      packedBoxesCount: cartons,
      cartonPackageCount: cartons,
      packedBoxesPackageCount: boxesPkg,
      packedPacketsPackageCount: packetsPkg,
      packedPiecesPackageCount: piecesPkg,
      packedTheliCount: theli,
      thailaPackageCount: theli,
      packedKattaCount: katta,
      kattaPackageCount: katta,
      otherPackageCount: loose,
      loosePackageCount: loose,
      totalNagCount: Math.max(1, totalNag),
      packingNotes: packingNotes.trim() || undefined,
      dispatchMode: 'FULL',
    });
    setSubmitting(false);
    if (!res.success) {
      setError(res.error || 'Packing completion failed');
      return;
    }
    const stamp = res.packingCompletedAt ? ` (${fmtDateTime(res.packingCompletedAt)})` : '';
    onSuccess(`Order ${order.orderNumber} की Packing पूर्ण हो गई${stamp} और Biller Pending Billing में भेज दी गई!`);
    onClose();
  };

  const createdByLabel =
    order.placedByRole === 'RETAILER'
      ? 'Shopkeeper'
      : order.placedByRole === 'BILLER' || order.placedByRole === 'ADMIN'
      ? 'Biller'
      : 'Salesman';

  const renderProductImage = (it: { productId: string; productName: string; imageUrl?: string }, size: 'large' | 'thumb') => {
    const hasValidImg = Boolean(it.imageUrl) && !failedImages[it.productId];
    if (size === 'thumb') {
      return hasValidImg ? (
        <button
          type="button"
          onClick={() => setZoomImageUrl(it.imageUrl!)}
          className="w-14 h-14 rounded-xl border border-[var(--erp-border)] bg-white overflow-hidden shrink-0 cursor-pointer relative group"
          title="Zoom product image"
        >
          <img
            src={it.imageUrl}
            alt={it.productName}
            referrerPolicy="no-referrer"
            onError={() => setFailedImages((prev) => ({ ...prev, [it.productId]: true }))}
            className="w-full h-full object-contain p-1"
          />
        </button>
      ) : (
        <div className="w-14 h-14 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] flex flex-col items-center justify-center shrink-0 text-[var(--erp-muted)]">
          <Package className="w-5 h-5" />
        </div>
      );
    }

    return hasValidImg ? (
      <div className="relative w-full h-full min-h-[260px] sm:min-h-[340px] rounded-2xl border border-[var(--erp-border)] bg-white dark:bg-slate-900 flex items-center justify-center overflow-hidden p-4">
        <img
          src={it.imageUrl}
          alt={it.productName}
          referrerPolicy="no-referrer"
          onError={() => setFailedImages((prev) => ({ ...prev, [it.productId]: true }))}
          className="max-h-[320px] w-full object-contain transition-transform duration-200"
        />
        <button
          type="button"
          onClick={() => setZoomImageUrl(it.imageUrl!)}
          className="absolute bottom-3 right-3 px-3 py-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ZoomIn className="w-3.5 h-3.5" />
          <span>Zoom</span>
        </button>
      </div>
    ) : (
      <div className="w-full h-full min-h-[260px] sm:min-h-[340px] rounded-2xl border border-[var(--erp-border)] bg-gradient-to-br from-slate-100 to-slate-200/70 dark:from-slate-800 dark:to-slate-900 flex flex-col items-center justify-center p-6 text-center gap-3">
        <div className="w-16 h-16 rounded-2xl bg-[var(--erp-surface)] border border-[var(--erp-border)] flex items-center justify-center text-[#0D9488]">
          <Package className="w-8 h-8" />
        </div>
        <div className="max-w-xs">
          <div className="text-sm font-bold text-[var(--erp-text)]">{it.productName}</div>
          <div className="text-xs text-[var(--erp-muted)] mt-1">Catalogue Image उपलब्ध नहीं है</div>
        </div>
      </div>
    );
  };

  const renderItemStatusText = (it: WorkingItem) => {
    if (it.addedDuringPacking) {
      return <span className="font-bold text-indigo-700 dark:text-indigo-300">Added New Item (+{it.packedQty})</span>;
    }
    if (it.removedDuringPacking) {
      return <span className="font-bold text-rose-700 dark:text-rose-300">Removed Item</span>;
    }
    if (it.packedQty > it.orderedQty) {
      return <span className="font-bold text-blue-700 dark:text-blue-300">Increased (+{it.packedQty - it.orderedQty})</span>;
    }
    if (it.packedQty < it.orderedQty) {
      return <span className="font-bold text-amber-700 dark:text-amber-300">Decreased (-{it.orderedQty - it.packedQty})</span>;
    }
    return <span className="font-bold text-emerald-700 dark:text-emerald-300">Exact Match</span>;
  };

  const completionHistory = order.packingCompletionHistory || [];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-1 sm:p-3">
      <div className="bg-[var(--erp-surface)] border border-[var(--erp-border)] rounded-2xl shadow-2xl w-full max-w-6xl max-h-[96vh] flex flex-col overflow-hidden">
        {/* Top Navy Order Header */}
        <div className="px-4 py-3 bg-[#0B1F3A] text-white flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono tabular-nums text-sm font-black tracking-tight text-[#2DD4BF]">{order.orderNumber}</span>
              <span className="text-slate-400">·</span>
              <span className="text-sm font-bold truncate">{order.retailerName}</span>
              {retailer?.retailerCode && (
                <>
                  <span className="text-slate-400">·</span>
                  <span className="font-mono text-xs text-slate-300">ID: {retailer.retailerCode}</span>
                </>
              )}
              {order.isEmergency && (
                <span className="text-xs font-bold text-rose-300 uppercase">· URGENT</span>
              )}
            </div>
            <div className="text-xs text-slate-300 mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <span>गाँव: <strong className="text-white">{order.village}</strong></span>
              <span>·</span>
              <span>Salesman: <strong className="text-white">{order.salesmanName || '—'}</strong></span>
              <span>·</span>
              <span>Source: <strong className="text-white">{createdByLabel}</strong></span>
              <span>·</span>
              <span>Packer: <strong className="text-[#2DD4BF]">{order.packerName || order.assignedPackerName || currentUser?.name || '—'}</strong></span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {(order.photoPages?.length || 0) > 0 && (
              <button
                type="button"
                onClick={() => setShowPhotoModal((v) => !v)}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Photo Order ({order.photoPages!.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              title="Close Workspace"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sequential Stepper & Live Progress Strip */}
        <div className="px-4 py-2.5 bg-[var(--erp-surface-2)] border-b border-[var(--erp-border)] space-y-2">
          {!isReadOnly ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* 4-Step Segmented Flow */}
                <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--erp-surface)] border border-[var(--erp-border)]">
                  {(
                    [
                      { id: 'ITEMS', label: `1. Products (${confirmedCount}/${totalItems})` },
                      { id: 'REVIEW', label: '2. Final Review' },
                      { id: 'DETAILS', label: '3. Packing Details' },
                      { id: 'SUMMARY', label: '4. Complete' },
                    ] as { id: WorkspaceStep; label: string }[]
                  ).map((st) => {
                    const active = step === st.id;
                    const locked = st.id !== 'ITEMS' && !allItemsConfirmed;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => handleOpenStep(st.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-[#0B1F3A] text-white'
                            : locked
                            ? 'text-[var(--erp-muted)] opacity-60 hover:opacity-80'
                            : 'text-[var(--erp-text)] hover:bg-[var(--erp-surface-2)]'
                        }`}
                      >
                        {st.label}
                      </button>
                    );
                  })}
                </div>

                {/* Progress Headline + Auto-Save Status */}
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  {step === 'ITEMS' && totalItems > 0 && (
                    <span className="font-bold text-[var(--erp-text)] tabular-nums">
                      Item {currentIndex + 1} of {totalItems} – {totalItems} Products
                    </span>
                  )}
                  <span className="text-[11px] text-[var(--erp-muted)] tabular-nums">
                    {savingDraft
                      ? 'Saving progress...'
                      : lastSavedTime
                      ? `Saved ${new Date(lastSavedTime).toLocaleTimeString('en-IN')}`
                      : 'Auto-save ready'}
                  </span>
                </div>
              </div>

              {/* Clean Progress Bar */}
              <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-[#0D9488] transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
              <span className="flex items-center gap-2 text-blue-800 dark:text-blue-200">
                <Lock className="w-4 h-4 shrink-0" />
                {isDelivered
                  ? `Delivered Complete · ${fmtDateTime(order.deliveredAt)} · By ${order.deliveryBoyName || '—'} (Read-Only)`
                  : isBilled
                  ? `Billing Complete · Bill #${order.busyInvoiceNumber || 'Generated'} · Packing Permanently Locked (Read-Only)`
                  : `Packing Completed · ${fmtDateTime(order.packingCompletedAt || order.packedAt)} · Sent to Biller Pending Billing`}
              </span>
              <span className="font-mono tabular-nums text-[var(--erp-muted)]">
                Total Packages: {order.totalNagCount || totalNag}
              </span>
            </div>
          )}

          {order.correctionRequired && order.activeCorrectionQuery && (
            <div className="rounded-xl border border-rose-500/50 bg-rose-500/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-rose-700 dark:text-rose-200 font-semibold">
                <strong className="mr-1.5">CORRECTION REQUIRED</strong>
                ({order.activeCorrectionQuery.raisedByName}): {order.activeCorrectionQuery.reason}
              </div>
              {onOpenCorrection && (
                <button
                  type="button"
                  onClick={() => onOpenCorrection(order)}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer whitespace-nowrap"
                >
                  Open Correction Form
                </button>
              )}
            </div>
          )}
        </div>

        {/* Main Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {error && (
            <div className="px-4 py-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
              <button type="button" onClick={() => setError(null)} className="p-1 cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Attached Handwritten Photo Order Viewer */}
          {showPhotoModal && (order.photoPages?.length || 0) > 0 && (
            <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[var(--erp-text)]">Attached Handwritten Photo Order</span>
                <button type="button" onClick={() => setShowPhotoModal(false)} className="text-[var(--erp-muted)] underline cursor-pointer">
                  Hide
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {order.photoPages!.map((pg, idx) => (
                  <img
                    key={pg.id || idx}
                    src={pg.imageDataUrl}
                    alt={`Order photo page ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    onClick={() => setZoomImageUrl(pg.imageDataUrl)}
                    className="w-full max-h-80 object-contain rounded-lg border border-[var(--erp-border)] bg-white cursor-pointer"
                  />
                ))}
              </div>
            </div>
          )}

          {/* ==================== STEP 1: ITEM-BY-ITEM LARGE IMAGE CARD ==================== */}
          {!isReadOnly && step === 'ITEMS' && (
            <div className="space-y-4">
              {currentItem ? (
                <>
                  {/* Quick Item Index Strip (respects no-skip rule) */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
                      {items.map((it, idx) => {
                        const isCur = idx === currentIndex;
                        const isLockedAhead = firstUnconfirmedIndex !== -1 && idx > firstUnconfirmedIndex;
                        return (
                          <button
                            key={it.productId}
                            type="button"
                            onClick={() => handleJumpToItem(idx)}
                            className={`h-8 min-w-[34px] px-2 rounded-lg text-xs font-mono font-bold transition-colors shrink-0 cursor-pointer border ${
                              isCur
                                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                                : it.confirmed
                                ? it.removedDuringPacking
                                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
                                  : it.addedDuringPacking
                                  ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30'
                                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                : isLockedAhead
                                ? 'bg-[var(--erp-surface-2)] text-[var(--erp-muted)] border-[var(--erp-border)] opacity-50'
                                : 'bg-[var(--erp-surface)] text-[var(--erp-text)] border-[#0D9488]'
                            }`}
                            title={it.productName}
                          >
                            {idx + 1}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowAddItemDrawer(true)}
                      className="px-3.5 py-2 rounded-xl border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <PackagePlus className="w-4 h-4" />
                      <span>+ Add New Item</span>
                    </button>
                  </div>

                  {/* LARGE SINGLE-PRODUCT IMAGE CARD */}
                  <div className="rounded-2xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-4 sm:p-6">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                      {/* Left: Large Clear Product Image */}
                      <div className="lg:col-span-5 flex flex-col">
                        {renderProductImage(currentItem, 'large')}
                      </div>

                      {/* Right: Full Product Details + Quantity Confirmation Controls */}
                      <div className="lg:col-span-7 min-w-0 flex flex-col justify-between space-y-5">
                        <div className="space-y-4 min-w-0">
                          {/* Kicker Metadata (Clean unboxed text) */}
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--erp-muted)] pb-2.5 border-b border-[var(--erp-border)]">
                            <span className="font-bold text-[var(--erp-text)] tabular-nums">
                              Item {currentIndex + 1} of {totalItems} – {totalItems} Products
                            </span>
                            <div className="flex items-center gap-2">
                              {currentItem.addedDuringPacking ? (
                                <span className="font-bold text-indigo-700 dark:text-indigo-300">Newly Added Item (Biller Approval)</span>
                              ) : currentItem.removedDuringPacking ? (
                                <span className="font-bold text-rose-700 dark:text-rose-300">Marked Removed</span>
                              ) : currentItem.confirmed ? (
                                <span className="font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Confirmed
                                </span>
                              ) : (
                                <span className="font-semibold text-amber-700 dark:text-amber-300">Pending Confirmation</span>
                              )}
                            </div>
                          </div>

                          {/* Product Name & Code / SKU */}
                          <div>
                            <h2 className="text-xl sm:text-2xl font-extrabold text-[var(--erp-text)] leading-snug">
                              {currentItem.productName}
                            </h2>
                            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[var(--erp-muted)]">
                              <span>
                                Code / SKU: <strong className="font-mono text-[var(--erp-text)]">{currentItem.productCode}</strong>
                              </span>
                              {currentItem.company && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>Brand: <strong className="text-[var(--erp-text)]">{currentItem.company}</strong></span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span>Unit: <strong className="text-[var(--erp-text)]">{currentItem.unit}</strong></span>
                              {currentItem.casePack > 1 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums">Case Pack: <strong className="text-[var(--erp-text)]">{currentItem.casePack}</strong></span>
                                </>
                              )}
                            </div>
                          </div>

                          {/* Original Order Qty vs Packer Confirm Qty */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1 min-w-0">
                            {/* Original Ordered Quantity (Immutable) */}
                            <div className="min-w-0 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] p-4 flex flex-col justify-between">
                              <span className="text-xs font-semibold text-[var(--erp-muted)]">
                                {currentItem.addedDuringPacking ? 'Original Order Quantity (New Item)' : 'Original Order Quantity (अपरिवर्तनीय)'}
                              </span>
                              <div className="mt-2 flex items-baseline gap-2">
                                <span className="text-3xl font-black font-mono tabular-nums text-[var(--erp-text)]">
                                  {currentItem.orderedQty}
                                </span>
                                <span className="text-sm font-bold text-[var(--erp-muted)]">{currentItem.unit}</span>
                              </div>
                              <div className="mt-2 text-xs">{renderItemStatusText(currentItem)}</div>
                            </div>

                            {/* Packer Confirm Quantity Controls */}
                            <div className="min-w-0 overflow-hidden rounded-xl border border-[#0D9488]/40 bg-[var(--erp-surface-2)] p-4 space-y-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-[var(--erp-text)]">
                                  Packer Confirm Quantity
                                </span>
                                {!currentItem.addedDuringPacking && !currentItem.removedDuringPacking && currentItem.packedQty !== currentItem.orderedQty && (
                                  <button
                                    type="button"
                                    onClick={() => updateCurrentItem({ packedQty: currentItem.orderedQty, remarks: '' })}
                                    className="text-[11px] font-bold text-[#0D9488] hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>Exact ({currentItem.orderedQty})</span>
                                  </button>
                                )}
                              </div>

                              {currentItem.removedDuringPacking ? (
                                <div className="py-2 space-y-2">
                                  <div className="text-sm font-bold text-rose-700 dark:text-rose-300">
                                    यह Product हटाया (Removed) गया है · Packed Qty: 0
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateCurrentItem({
                                        removedDuringPacking: false,
                                        removedReason: '',
                                        packedQty: currentItem.orderedQty,
                                      })
                                    }
                                    className="px-3 py-2 rounded-lg bg-[var(--erp-surface)] border border-[var(--erp-border)] text-xs font-bold text-[var(--erp-text)] inline-flex items-center gap-1.5 cursor-pointer hover:border-[#0D9488]"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>Restore Item</span>
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <div className="grid grid-cols-[44px_minmax(0,1fr)_44px] sm:grid-cols-[48px_minmax(0,1fr)_48px] items-center gap-2 w-full">
                                    <button
                                      type="button"
                                      onClick={() => updateCurrentItem({ packedQty: Math.max(0, currentItem.packedQty - 1) })}
                                      className="h-12 w-full rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] hover:bg-rose-50 hover:border-rose-300 dark:hover:bg-rose-950/40 text-[var(--erp-text)] flex items-center justify-center cursor-pointer active:scale-95 transition"
                                      aria-label="Decrease quantity"
                                      title="Decrease Quantity (-1)"
                                    >
                                      <Minus className="w-5 h-5" />
                                    </button>
                                    <input
                                      type="number"
                                      inputMode="numeric"
                                      min={0}
                                      value={currentItem.packedQty}
                                      onChange={(e) => updateCurrentItem({ packedQty: Math.max(0, Number(e.target.value) || 0) })}
                                      className="mi-input min-w-0 w-full h-12 !px-2 text-center text-xl sm:text-2xl font-black font-mono tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => updateCurrentItem({ packedQty: currentItem.packedQty + 1 })}
                                      className="h-12 w-full rounded-xl border border-[#0D9488]/50 bg-[#0D9488]/10 hover:bg-[#0D9488] hover:text-white text-[#0D9488] dark:text-teal-300 flex items-center justify-center cursor-pointer active:scale-95 transition"
                                      aria-label="Increase quantity"
                                      title="Increase Quantity (+1)"
                                    >
                                      <Plus className="w-5 h-5" />
                                    </button>
                                  </div>
                                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                                    <select
                                      value={currentItem.packingUnit}
                                      onChange={(e) => updateCurrentItem({ packingUnit: e.target.value })}
                                      className="mi-input !py-1.5 text-xs font-semibold min-w-0 flex-1 max-w-[140px]"
                                    >
                                      {PACKING_UNITS.map((u) => (
                                        <option key={u} value={u}>{u}</option>
                                      ))}
                                      {!PACKING_UNITS.includes(currentItem.packingUnit) && (
                                        <option value={currentItem.packingUnit}>{currentItem.packingUnit}</option>
                                      )}
                                    </select>

                                    {currentItem.addedDuringPacking ? (
                                      <button
                                        type="button"
                                        onClick={() => void handleDeleteAddedItem(currentItem.productId)}
                                        className="px-3 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        <span>Delete Added</span>
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateCurrentItem({
                                            removedDuringPacking: true,
                                            packedQty: 0,
                                          })
                                        }
                                        className="px-3 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        <span>Remove Item</span>
                                      </button>
                                    )}
                                  </div>
                                </>
                              )}
                            </div>
                          </div>

                          {/* Mandatory Reason / Remarks Section */}
                          {(() => {
                            const needsReason =
                              currentItem.removedDuringPacking ||
                              currentItem.addedDuringPacking ||
                              currentItem.packedQty !== currentItem.orderedQty;
                            return (
                              <div className="space-y-2">
                                <label className="block text-xs font-bold text-[var(--erp-text)]">
                                  {currentItem.removedDuringPacking
                                    ? 'Item Remove करने का कारण (Mandatory Reason) *'
                                    : currentItem.addedDuringPacking
                                    ? 'New Item Add करने का कारण (Mandatory Reason) *'
                                    : currentItem.packedQty < currentItem.orderedQty
                                    ? 'Quantity कम करने का कारण (Mandatory Reason) *'
                                    : currentItem.packedQty > currentItem.orderedQty
                                    ? 'Quantity बढ़ाने का कारण (Mandatory Reason) *'
                                    : 'Remarks / Reason (वैकल्पिक)'}
                                </label>
                                {needsReason && (
                                  <div className="flex flex-wrap gap-1.5">
                                    {QTY_CHANGE_PRESETS.map((preset) => (
                                      <button
                                        key={preset}
                                        type="button"
                                        onClick={() =>
                                          updateCurrentItem(
                                            currentItem.removedDuringPacking
                                              ? { removedReason: preset, remarks: preset }
                                              : currentItem.addedDuringPacking
                                              ? { addedReason: preset, remarks: preset }
                                              : { remarks: preset }
                                          )
                                        }
                                        className="px-2.5 py-1 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] hover:border-[#0D9488] text-[11px] font-medium text-[var(--erp-text)] cursor-pointer"
                                      >
                                        {preset}
                                      </button>
                                    ))}
                                  </div>
                                )}
                                <input
                                  type="text"
                                  value={
                                    currentItem.removedDuringPacking
                                      ? currentItem.removedReason || currentItem.remarks
                                      : currentItem.addedDuringPacking
                                      ? currentItem.addedReason || currentItem.remarks
                                      : currentItem.remarks
                                  }
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    if (currentItem.removedDuringPacking) {
                                      updateCurrentItem({ removedReason: val, remarks: val });
                                    } else if (currentItem.addedDuringPacking) {
                                      updateCurrentItem({ addedReason: val, remarks: val });
                                    } else {
                                      updateCurrentItem({ remarks: val });
                                    }
                                  }}
                                  placeholder={
                                    needsReason
                                      ? 'कारण लिखें (अनिवार्य — Biller Approval के लिए सुरक्षित रहेगा)...'
                                      : 'कोई पैकिंग टिप्पणी हो तो लिखें (वैकल्पिक)...'
                                  }
                                  className={`mi-input w-full text-xs ${
                                    needsReason && !(currentItem.remarks.trim() || currentItem.removedReason.trim() || currentItem.addedReason.trim())
                                      ? 'border-amber-500 ring-1 ring-amber-500/30'
                                      : ''
                                  }`}
                                />
                              </div>
                            );
                          })()}
                        </div>

                        {/* Previous / Confirm & Next Navigation */}
                        <div className="pt-4 border-t border-[var(--erp-border)] flex flex-wrap items-center justify-between gap-3">
                          <button
                            type="button"
                            disabled={currentIndex === 0}
                            onClick={handlePrevItem}
                            className="px-4 py-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] hover:bg-[var(--erp-surface)] text-[var(--erp-text)] text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                          >
                            <ArrowLeft className="w-4 h-4" />
                            <span>Previous Item</span>
                          </button>

                          <button
                            type="button"
                            disabled={savingDraft}
                            onClick={() => void handleConfirmCurrentAndNext()}
                            className="flex-1 sm:flex-initial px-6 py-3 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>
                              {savingDraft
                                ? 'Saving...'
                                : currentIndex === totalItems - 1
                                ? 'Confirm Item & Open Final Review'
                                : 'Confirm Item & Next'}
                            </span>
                            <ArrowRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="rounded-2xl border border-dashed border-[var(--erp-border)] p-8 text-center space-y-4">
                  <Package className="w-10 h-10 mx-auto text-[var(--erp-muted)]" />
                  <div>
                    <h3 className="text-base font-bold text-[var(--erp-text)]">इस ऑर्डर में कोई डिजिटल Product सूची नहीं है (Photo Order)</h3>
                    <p className="text-xs text-[var(--erp-muted)] mt-1">
                      आप ऊपर Photo Order देखकर सीधे Packing Details भर सकते हैं या Catalogue से Product जोड़ सकते हैं।
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => setShowAddItemDrawer(true)}
                      className="px-4 py-2.5 rounded-xl border border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <PackagePlus className="w-4 h-4" />
                      <span>+ Add New Item</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep('DETAILS')}
                      className="px-5 py-2.5 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Proceed to Packing Details</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ==================== STEP 2: ALL ITEMS FINAL REVIEW ==================== */}
          {!isReadOnly && step === 'REVIEW' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[var(--erp-text)]">
                    All Items Final Review (सभी {totalItems} Products की जाँच)
                  </h3>
                  <p className="text-xs text-[var(--erp-muted)] mt-0.5">
                    Exact: <strong className="text-emerald-700 dark:text-emerald-300 tabular-nums">{reviewStats.exact}</strong>
                    {' · '}Increased: <strong className="text-blue-700 dark:text-blue-300 tabular-nums">{reviewStats.increased}</strong>
                    {' · '}Decreased: <strong className="text-amber-700 dark:text-amber-300 tabular-nums">{reviewStats.decreased}</strong>
                    {' · '}Removed: <strong className="text-rose-700 dark:text-rose-300 tabular-nums">{reviewStats.removed}</strong>
                    {' · '}Added New: <strong className="text-indigo-700 dark:text-indigo-300 tabular-nums">{reviewStats.added}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddItemDrawer(true)}
                  className="px-3.5 py-2 rounded-xl border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <PackagePlus className="w-4 h-4" />
                  <span>+ Add New Item</span>
                </button>
              </div>

              {reviewStats.unconfirmed > 0 && (
                <div className="px-4 py-3 rounded-xl border border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-200 text-xs font-semibold flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{reviewStats.unconfirmed} Product अभी Confirm होना बाकी है। आगे बढ़ने से पहले सभी Items Confirm करें।</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentIndex(firstUnconfirmedIndex);
                      setStep('ITEMS');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-bold cursor-pointer whitespace-nowrap"
                  >
                    Open Pending Item
                  </button>
                </div>
              )}

              {(reviewStats.increased > 0 || reviewStats.decreased > 0 || reviewStats.removed > 0 || reviewStats.added > 0) && (
                <div className="px-4 py-2.5 rounded-xl border border-blue-500/35 bg-blue-500/8 text-blue-800 dark:text-blue-200 text-xs font-medium">
                  Original Order Quantity सुरक्षित रहेगी। Quantity बदलाव, Removed Items और Newly Added Items Final Billing से पहले Biller को Approval के लिए स्पष्ट दिखाई देंगे।
                </div>
              )}

              <div className="border border-[var(--erp-border)] rounded-xl overflow-hidden">
                <div className="divide-y divide-[var(--erp-border)]">
                  {items.map((it, idx) => (
                    <div
                      key={it.productId}
                      className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        it.removedDuringPacking
                          ? 'bg-rose-500/6'
                          : it.addedDuringPacking
                          ? 'bg-indigo-500/6'
                          : !it.confirmed
                          ? 'bg-amber-500/8'
                          : 'bg-[var(--erp-surface)]'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        {renderProductImage(it, 'thumb')}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs text-[var(--erp-muted)]">#{idx + 1}</span>
                            <span className={`text-sm font-bold text-[var(--erp-text)] ${it.removedDuringPacking ? 'line-through opacity-75' : ''}`}>
                              {it.productName}
                            </span>
                          </div>
                          <div className="text-xs text-[var(--erp-muted)] mt-0.5 flex flex-wrap items-center gap-2">
                            <span className="font-mono">{it.productCode}</span>
                            <span>·</span>
                            <span>{it.packingUnit}</span>
                            <span>·</span>
                            {renderItemStatusText(it)}
                          </div>
                          {(it.remarks || it.removedReason || it.addedReason) && (
                            <div className="text-xs text-[var(--erp-text)] mt-1">
                              Reason: <span className="text-[var(--erp-muted)]">{it.removedReason || it.addedReason || it.remarks}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                        <div className="flex items-center gap-4 text-right font-mono tabular-nums">
                          <div>
                            <div className="text-[10px] text-[var(--erp-muted)]">Original</div>
                            <div className="text-sm font-bold text-[var(--erp-text)]">
                              {it.orderedQty} <span className="text-[10px] font-sans font-normal">{it.unit}</span>
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-[var(--erp-muted)]">Final Pack</div>
                            <div className="text-sm font-black text-[#0D9488]">
                              {it.removedDuringPacking ? 0 : it.packedQty} <span className="text-[10px] font-sans font-normal">{it.unit}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setCurrentIndex(idx);
                              setStep('ITEMS');
                            }}
                            className="px-3 py-2 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] hover:border-[#0D9488] text-xs font-bold text-[var(--erp-text)] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                          {it.addedDuringPacking && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteAddedItem(it.productId)}
                              className="p-2 rounded-lg border border-rose-500/35 text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                              title="Delete newly added item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setCurrentIndex(Math.max(0, totalItems - 1));
                    setStep('ITEMS');
                  }}
                  className="px-4 py-2.5 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to Products</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmAllReviewAndContinue()}
                  className="px-6 py-3 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Confirm All Items &amp; Continue</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* ==================== STEP 3: PACKING DETAILS ==================== */}
          {!isReadOnly && step === 'DETAILS' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-[var(--erp-text)]">
                    Packing Details (पैकिंग सामग्री और कुल नग)
                  </h3>
                  <p className="text-xs text-[var(--erp-muted)] mt-0.5">
                    Carton, Thaila, Katta, Loose तथा अन्य Packing Units की संख्या भरें।
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-[var(--erp-muted)]">Total Packages / Nag</div>
                  <div className="text-2xl font-black font-mono tabular-nums text-[#0D9488]">
                    {totalNag}
                    {piecesPkg > 0 ? <span className="text-xs font-bold text-[var(--erp-muted)]"> (+{piecesPkg} Pcs)</span> : null}
                  </div>
                </div>
              </div>

              {/* Primary Package Inputs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: 'Carton (कार्टन)', value: cartons, setter: setCartons },
                  { label: 'Thaila (थैला)', value: theli, setter: setTheli },
                  { label: 'Katta (कट्टा)', value: katta, setter: setKatta },
                  { label: 'Loose (लूज़)', value: loose, setter: setLoose },
                ].map((f) => (
                  <div key={f.label} className="min-w-0 overflow-hidden rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] p-3.5 space-y-2">
                    <label className="block text-xs font-bold text-[var(--erp-text)]">{f.label}</label>
                    <div className="grid grid-cols-[38px_minmax(0,1fr)_38px] items-center gap-1.5 w-full">
                      <button
                        type="button"
                        onClick={() => {
                          dirtyRef.current = true;
                          f.setter(Math.max(0, f.value - 1));
                        }}
                        className="h-10 w-full rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
                        aria-label={`Decrease ${f.label}`}
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={f.value}
                        onChange={(e) => {
                          dirtyRef.current = true;
                          f.setter(Math.max(0, Number(e.target.value) || 0));
                        }}
                        className="mi-input min-w-0 w-full h-10 !px-1 text-center text-lg font-black font-mono tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          dirtyRef.current = true;
                          f.setter(f.value + 1);
                        }}
                        className="h-10 w-full rounded-lg border border-[#0D9488]/40 bg-[#0D9488]/10 hover:bg-[#0D9488] hover:text-white text-[#0D9488] dark:text-teal-300 flex items-center justify-center cursor-pointer"
                        aria-label={`Increase ${f.label}`}
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Additional Existing Units + Admin Configured Units */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {[
                  { label: 'Boxes (बॉक्स)', value: boxesPkg, setter: setBoxesPkg },
                  { label: 'Packets (पैकेट)', value: packetsPkg, setter: setPacketsPkg },
                  { label: 'Pieces (पीस)', value: piecesPkg, setter: setPiecesPkg },
                ].map((f) => (
                  <div key={f.label} className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-3 space-y-1.5">
                    <label className="block text-xs font-semibold text-[var(--erp-muted)]">{f.label}</label>
                    <input
                      type="number"
                      min={0}
                      value={f.value}
                      onChange={(e) => {
                        dirtyRef.current = true;
                        f.setter(Math.max(0, Number(e.target.value) || 0));
                      }}
                      className="mi-input w-full text-center font-mono font-bold tabular-nums"
                    />
                  </div>
                ))}
                {adminCustomUnits.map((uName) => (
                  <div key={uName} className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-3 space-y-1.5">
                    <label className="block text-xs font-semibold text-[var(--erp-muted)]">{uName}</label>
                    <input
                      type="number"
                      min={0}
                      value={customUnitCounts[uName] ?? 0}
                      onChange={(e) => {
                        dirtyRef.current = true;
                        const val = Math.max(0, Number(e.target.value) || 0);
                        setCustomUnitCounts((prev) => ({ ...prev, [uName]: val }));
                      }}
                      className="mi-input w-full text-center font-mono font-bold tabular-nums"
                    />
                  </div>
                ))}
              </div>

              {/* Packing Remarks */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[var(--erp-text)]">
                  Packing Remarks (पैकिंग टिप्पणी)
                </label>
                <textarea
                  rows={2}
                  value={packingNotes}
                  onChange={(e) => {
                    dirtyRef.current = true;
                    setPackingNotes(e.target.value);
                  }}
                  placeholder="उदा. सभी कार्टन सील व लेबल कर दिए गए हैं, Bay 3 पर लोडिंग के लिए तैयार..."
                  className="mi-input w-full text-xs"
                />
              </div>

              {/* Optional Product-Wise Packing Details Accordion */}
              {items.length > 0 && (
                <div className="border border-[var(--erp-border)] rounded-xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowProductWisePacking((v) => !v)}
                    className="w-full px-4 py-3 bg-[var(--erp-surface-2)] flex items-center justify-between text-xs font-bold text-[var(--erp-text)] cursor-pointer"
                  >
                    <span>Product-wise Packing Details (वैकल्पिक — जहाँ आवश्यक हो)</span>
                    {showProductWisePacking ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                  {showProductWisePacking && (
                    <div className="divide-y divide-[var(--erp-border)]">
                      {items
                        .filter((it) => !it.removedDuringPacking)
                        .map((it) => (
                          <div key={it.productId} className="p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center text-xs">
                            <div className="sm:col-span-5 font-semibold text-[var(--erp-text)] truncate">
                              {it.productName} <span className="font-mono text-[var(--erp-muted)]">({it.packedQty} {it.unit})</span>
                            </div>
                            <div className="sm:col-span-3">
                              <select
                                value={it.packingUnit}
                                onChange={(e) => {
                                  dirtyRef.current = true;
                                  const val = e.target.value;
                                  setItems((prev) =>
                                    prev.map((x) => (x.productId === it.productId ? { ...x, packingUnit: val } : x))
                                  );
                                }}
                                className="mi-input w-full !py-1.5 text-xs"
                              >
                                {PACKING_UNITS.map((u) => (
                                  <option key={u} value={u}>{u}</option>
                                ))}
                              </select>
                            </div>
                            <div className="sm:col-span-4">
                              <input
                                type="text"
                                value={it.productPackingNote}
                                onChange={(e) => {
                                  dirtyRef.current = true;
                                  const val = e.target.value;
                                  setItems((prev) =>
                                    prev.map((x) => (x.productId === it.productId ? { ...x, productPackingNote: val } : x))
                                  );
                                }}
                                placeholder="e.g. 2 Carton + 1 Loose..."
                                className="mi-input w-full !py-1.5 text-xs"
                              />
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(items.length > 0 ? 'REVIEW' : 'ITEMS')}
                  className="px-4 py-2.5 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to Review</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleContinueToFinalSummary()}
                  className="px-6 py-3 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <span>Continue to Final Summary</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* ==================== STEP 4: FINAL PACKING SUMMARY / READ-ONLY VIEW ==================== */}
          {(isReadOnly || step === 'SUMMARY') && (
            <div className="space-y-4">
              {/* Order & Server Timestamps Summary */}
              <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div>
                  <div className="text-[11px] text-[var(--erp-muted)]">Order &amp; Shop</div>
                  <div className="font-mono font-bold text-[var(--erp-text)] mt-0.5">{order.orderNumber}</div>
                  <div className="font-semibold text-[var(--erp-text)] truncate">{order.retailerName}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--erp-muted)]">Assigned Packer</div>
                  <div className="font-bold text-[var(--erp-text)] mt-0.5">{order.packerName || currentUser?.name || '—'}</div>
                  <div className="font-mono text-[11px] text-[var(--erp-muted)]">{order.packerEmployeeId || currentUser?.employeeId || '—'}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--erp-muted)]">Packing Started Date &amp; Time</div>
                  <div className="font-mono font-semibold text-[var(--erp-text)] mt-0.5 tabular-nums">
                    {fmtDateTime(order.packingStartedAt || order.packingProgressDraft?.startedAt)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--erp-muted)]">Packing Completed Date &amp; Time</div>
                  <div className="font-mono font-bold text-[#0D9488] mt-0.5 tabular-nums">
                    {order.packingCompletedAt || order.packedAt
                      ? fmtDateTime(order.packingCompletedAt || order.packedAt)
                      : 'Will be recorded by Server on Complete'}
                  </div>
                  {order.initialPackingCompletedAt &&
                    order.packingCompletedAt &&
                    order.initialPackingCompletedAt !== order.packingCompletedAt && (
                      <div className="text-[10px] text-[var(--erp-muted)] font-mono mt-0.5">
                        Initial: {fmtDateTime(order.initialPackingCompletedAt)}
                      </div>
                    )}
                </div>
              </div>

              {/* Package Totals Grid */}
              <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[var(--erp-text)]">Packing Materials Summary</span>
                  <span className="font-mono text-sm font-black tabular-nums text-[#0D9488]">
                    Total Packages: {totalNag}
                    {piecesPkg > 0 ? ` (+${piecesPkg} Pcs)` : ''}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-[var(--erp-text)] font-mono tabular-nums pt-1">
                  <span>Carton: <strong>{cartons}</strong></span>
                  <span>Thaila: <strong>{theli}</strong></span>
                  <span>Katta: <strong>{katta}</strong></span>
                  <span>Loose: <strong>{loose}</strong></span>
                  {boxesPkg > 0 && <span>Boxes: <strong>{boxesPkg}</strong></span>}
                  {packetsPkg > 0 && <span>Packets: <strong>{packetsPkg}</strong></span>}
                  {piecesPkg > 0 && <span>Pieces: <strong>{piecesPkg}</strong></span>}
                  {Object.entries(customUnitCounts)
                    .filter(([, v]) => Number(v) > 0)
                    .map(([k, v]) => (
                      <span key={k}>{k}: <strong>{v}</strong></span>
                    ))}
                </div>
                {packingNotes && (
                  <div className="text-xs text-[var(--erp-muted)] pt-1 border-t border-[var(--erp-border)]">
                    Remarks: <span className="text-[var(--erp-text)] font-medium">{packingNotes}</span>
                  </div>
                )}
              </div>

              {/* Complete Item-wise Quantities Summary */}
              <div className="border border-[var(--erp-border)] rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-[var(--erp-surface-2)] border-b border-[var(--erp-border)] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[var(--erp-text)]">Item-Wise Final Packing Summary ({items.length} Products)</span>
                  {order.billerPackingDiffApprovalStatus === 'PENDING_APPROVAL' && (
                    <span className="font-bold text-amber-700 dark:text-amber-300">Pending Biller Approval for Changes</span>
                  )}
                  {order.billerPackingDiffApprovalStatus === 'APPROVED' && (
                    <span className="font-bold text-emerald-700 dark:text-emerald-300">
                      Changes Approved by {order.billerPackingDiffApprovedBy}
                    </span>
                  )}
                </div>
                <div className="divide-y divide-[var(--erp-border)]">
                  {items.map((it) => (
                    <div key={it.productId} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-3 min-w-0">
                        {renderProductImage(it, 'thumb')}
                        <div className="min-w-0">
                          <div className={`font-bold text-[var(--erp-text)] truncate ${it.removedDuringPacking ? 'line-through opacity-70' : ''}`}>
                            {it.productName}
                          </div>
                          <div className="text-[11px] text-[var(--erp-muted)] flex flex-wrap items-center gap-2">
                            <span className="font-mono">{it.productCode}</span>
                            <span>·</span>
                            {renderItemStatusText(it)}
                            {(it.remarks || it.removedReason || it.addedReason) && (
                              <>
                                <span>·</span>
                                <span className="truncate max-w-xs">{it.removedReason || it.addedReason || it.remarks}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="text-[11px] text-[var(--erp-muted)]">Ord: {it.orderedQty}</div>
                        <div className="text-sm font-black text-[var(--erp-text)]">
                          Pack: {it.removedDuringPacking ? 0 : it.packedQty} {it.unit}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Immutable Completion & Correction Re-Completion History */}
              {completionHistory.length > 0 && (
                <div className="rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-4 space-y-2 text-xs">
                  <div className="font-bold text-[var(--erp-text)] flex items-center gap-1.5">
                    <History className="w-4 h-4 text-[#0D9488]" />
                    <span>Packing Completion &amp; Correction Timestamp History ({completionHistory.length})</span>
                  </div>
                  <div className="divide-y divide-[var(--erp-border)]">
                    {completionHistory.map((rec) => (
                      <div key={`${rec.versionNumber}-${rec.completedAt}`} className="py-2 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-bold text-[var(--erp-text)]">
                            v{rec.versionNumber} · {rec.type === 'CORRECTION_RECOMPLETION' ? 'Correction Re-Completed' : 'Initial Packing Completed'}
                          </span>
                          <span className="text-[var(--erp-muted)] ml-2">by {rec.packerName}</span>
                          {rec.note && <div className="text-[11px] text-[var(--erp-muted)] mt-0.5">Note: {rec.note}</div>}
                        </div>
                        <div className="text-right font-mono tabular-nums text-[11px]">
                          <div className="font-bold text-[#0D9488] flex items-center gap-1 justify-end">
                            <Clock className="w-3 h-3" />
                            <span>{fmtDateTime(rec.completedAt)}</span>
                          </div>
                          <div className="text-[var(--erp-muted)]">
                            Ctn:{rec.cartonCount} · Thl:{rec.thailaCount} · Kat:{rec.kattaCount} · Lse:{rec.looseCount} · Nag:{rec.totalNagCount}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {!isReadOnly && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setStep('DETAILS')}
                    className="px-4 py-2.5 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Edit Packing Details</span>
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleCompletePacking()}
                    className="px-7 py-3.5 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-sm font-black inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <PackageCheck className="w-5 h-5" />
                    <span>{submitting ? 'Completing Packing...' : 'Complete Packing'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Inline Hold Order Reason Box */}
          {showHoldBox && !isReadOnly && (
            <div className="rounded-xl border border-amber-500/60 bg-amber-500/10 p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                  <PauseCircle className="w-4 h-4" />
                  <span>Hold Order — अनिवार्य कारण चुनें (Progress सुरक्षित रहेगी)</span>
                </h4>
                <button type="button" onClick={() => setShowHoldBox(false)} className="underline cursor-pointer">
                  Cancel
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={holdReasonPreset}
                  onChange={(e) => setHoldReasonPreset(e.target.value)}
                  className="mi-input w-full font-semibold"
                >
                  {HOLD_REASONS.map((hr) => (
                    <option key={hr} value={hr}>{hr}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={holdCustomNote}
                  onChange={(e) => setHoldCustomNote(e.target.value)}
                  placeholder="अतिरिक्त विवरण (अन्य कारण के लिए अनिवार्य)..."
                  className="mi-input w-full"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleHoldSubmit()}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'Saving Hold...' : 'Confirm Hold & Save Progress'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Persistent Bottom Utility Action Bar */}
        <div className="px-4 py-3 border-t border-[var(--erp-border)] bg-[var(--erp-surface-2)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenDiscussion(order)}
              className="px-3.5 py-2 rounded-xl border border-[#1D4ED8]/40 bg-[#1D4ED8]/10 text-[#1D4ED8] dark:text-blue-300 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#1D4ED8]/20 whitespace-nowrap"
            >
              <MessageSquare className="w-4 h-4" />
              <span>Discuss Order</span>
            </button>
            {!isReadOnly && (
              <>
                <button
                  type="button"
                  onClick={() => setShowHoldBox((v) => !v)}
                  className="px-3.5 py-2 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer hover:bg-amber-500/20 whitespace-nowrap"
                >
                  <PauseCircle className="w-4 h-4" />
                  <span>Hold Order</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenForward(order, buildDraftPayload())}
                  className="px-3.5 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface)] text-[var(--erp-text)] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer hover:border-[#0D9488] whitespace-nowrap"
                >
                  <ArrowRightLeft className="w-4 h-4 text-[#0D9488]" />
                  <span>Forward Order</span>
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            {!isReadOnly ? (
              <button
                type="button"
                disabled={savingDraft}
                onClick={() => void persistProgress(false)}
                className="mi-btn-outline px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                <span>{savingDraft ? 'Saving...' : 'Save Progress'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Close Read-Only View</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ==================== ADD NEW ITEM CATALOGUE MODAL ==================== */}
      {showAddItemDrawer && !isReadOnly && (
        <div className="fixed inset-0 z-[60] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <div className="bg-[var(--erp-surface)] border border-[var(--erp-border)] rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-[#0B1F3A] text-white flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <PackagePlus className="w-4 h-4 text-[#2DD4BF]" />
                <span>+ Add New Item from Catalogue (Biller Approval के लिए)</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowAddItemDrawer(false);
                  setSelectedNewProduct(null);
                }}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 flex-1 overflow-y-auto space-y-4 text-xs">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--erp-muted)]" />
                <input
                  type="text"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder="Product Name, SKU/Code या Brand से सर्च करें..."
                  className="mi-input w-full !pl-9"
                  autoFocus
                />
              </div>

              {selectedNewProduct ? (
                <div className="rounded-xl border border-[#0D9488]/40 bg-[var(--erp-surface-2)] p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {renderProductImage(
                        { productId: selectedNewProduct.id, productName: selectedNewProduct.name, imageUrl: selectedNewProduct.imageUrl },
                        'thumb'
                      )}
                      <div>
                        <div className="text-sm font-bold text-[var(--erp-text)]">{selectedNewProduct.name}</div>
                        <div className="text-[11px] text-[var(--erp-muted)] font-mono">
                          Code: {selectedNewProduct.productCode || selectedNewProduct.barcode || selectedNewProduct.id}
                          {selectedNewProduct.company ? ` · ${selectedNewProduct.company}` : ''}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedNewProduct(null)}
                      className="text-xs underline text-[var(--erp-muted)] cursor-pointer"
                    >
                      Change Product
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="min-w-0">
                      <label className="block font-bold text-[var(--erp-text)] mb-1">Quantity *</label>
                      <div className="grid grid-cols-[40px_minmax(0,1fr)_40px] items-center gap-1.5 w-full">
                        <button
                          type="button"
                          onClick={() => setNewItemQty((q) => Math.max(1, q - 1))}
                          className="h-10 w-full rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
                          aria-label="Decrease new item quantity"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          value={newItemQty}
                          onChange={(e) => setNewItemQty(Math.max(1, Number(e.target.value) || 1))}
                          className="mi-input min-w-0 w-full h-10 !px-1 text-center font-mono font-bold text-base tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                        <button
                          type="button"
                          onClick={() => setNewItemQty((q) => q + 1)}
                          className="h-10 w-full rounded-lg border border-[#0D9488]/40 bg-[#0D9488]/10 hover:bg-[#0D9488] hover:text-white text-[#0D9488] dark:text-teal-300 flex items-center justify-center cursor-pointer"
                          aria-label="Increase new item quantity"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block font-bold text-[var(--erp-text)] mb-1">Unit *</label>
                      <select
                        value={newItemUnit}
                        onChange={(e) => setNewItemUnit(e.target.value)}
                        className="mi-input w-full h-10 font-semibold"
                      >
                        {PACKING_UNITS.map((u) => (
                          <option key={u} value={u}>{u}</option>
                        ))}
                        {!PACKING_UNITS.includes(newItemUnit) && (
                          <option value={newItemUnit}>{newItemUnit}</option>
                        )}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-[var(--erp-text)] mb-1">
                      Add करने का कारण (Mandatory Reason) *
                    </label>
                    <input
                      type="text"
                      value={newItemReason}
                      onChange={(e) => setNewItemReason(e.target.value)}
                      placeholder="उदा. दुकानदार ने फोन पर अतिरिक्त आइटम जुड़वाया / Substitute Product..."
                      className="mi-input w-full"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setSelectedNewProduct(null)}
                      className="mi-btn-outline px-4 py-2 text-xs font-bold"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleAddNewProductConfirm()}
                      className="px-5 py-2.5 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <PackagePlus className="w-4 h-4" />
                      <span>Add Product to Order</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="divide-y divide-[var(--erp-border)] border border-[var(--erp-border)] rounded-xl max-h-[380px] overflow-y-auto">
                  {filteredCatalog.length === 0 ? (
                    <div className="p-6 text-center text-[var(--erp-muted)]">
                      कोई Product नहीं मिला (या सभी उपलब्ध Products पहले से ऑर्डर में हैं)।
                    </div>
                  ) : (
                    filteredCatalog.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setSelectedNewProduct(p);
                          setNewItemUnit(p.unit || 'Carton');
                          setNewItemQty(1);
                        }}
                        className="w-full p-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--erp-surface-2)] transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {renderProductImage({ productId: p.id, productName: p.name, imageUrl: p.imageUrl }, 'thumb')}
                          <div className="min-w-0">
                            <div className="font-bold text-[var(--erp-text)] truncate">{p.name}</div>
                            <div className="text-[11px] text-[var(--erp-muted)] font-mono">
                              {p.productCode || p.barcode || p.id} · {p.unit || 'Pcs'}
                              {p.company ? ` · ${p.company}` : ''}
                            </div>
                          </div>
                        </div>
                        <span className="px-3 py-1.5 rounded-lg bg-[#0D9488]/12 text-[#0F766E] dark:text-[#2DD4BF] font-bold whitespace-nowrap shrink-0">
                          Select
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== IMAGE ZOOM LIGHTBOX ==================== */}
      {zoomImageUrl && (
        <div
          className="fixed inset-0 z-[70] bg-slate-950/90 flex items-center justify-center p-4"
          onClick={() => setZoomImageUrl(null)}
        >
          <div className="relative max-w-4xl max-h-[90vh] w-full flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
            <img
              src={zoomImageUrl}
              alt="Enlarged product view"
              referrerPolicy="no-referrer"
              className="max-h-[85vh] max-w-full object-contain rounded-xl bg-white p-2"
            />
            <button
              type="button"
              onClick={() => setZoomImageUrl(null)}
              className="absolute top-2 right-2 p-2 rounded-full bg-slate-900/90 text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

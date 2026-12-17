import type { Order, OrderItem } from '../types/index.ts';

export type PackedItemDiscrepancyKind =
  | 'PACKED_OK'
  | 'SHORT_PACKED'
  | 'OUT_OF_STOCK'
  | 'MISSING'
  | 'EXTRA_PACKED'
  | 'HOLD'
  | 'CORRECTED';

export interface AnalyzedPackedItem {
  index: number;
  productId: string;
  productName: string;
  company?: string;
  unit: string;
  orderedQty: number;
  packedQty: number;
  variance: number;
  kind: PackedItemDiscrepancyKind;
  isDiscrepancy: boolean;
  statusLabel: string;
  remarks: string;
  rawItem: OrderItem;
}

export interface OrderPackingDiscrepancySummary {
  items: AnalyzedPackedItem[];
  discrepancies: AnalyzedPackedItem[];
  totalProducts: number;
  totalOrderedQty: number;
  totalPackedQty: number;
  shortCount: number;
  outOfStockCount: number;
  missingCount: number;
  extraCount: number;
  holdCount: number;
  correctedCount: number;
  okCount: number;
  hasDiscrepancies: boolean;
  hasUnresolvedDiscrepancies: boolean;
  isApprovedForCurrentVersion: boolean;
  isOverriddenForCurrentVersion: boolean;
  overrideReason?: string;
}

export function extractItemRemarks(item: OrderItem): string {
  const candidates = [
    item.removedReason,
    item.addedReason,
    item.quantityChangeReason,
    item.cannotPackReason,
    item.packerNotes,
    item.packingNote,
    item.replacementReason,
  ];
  for (const c of candidates) {
    if (c && String(c).trim()) return String(c).trim();
  }
  return '';
}

export function analyzeOrderPackingDiscrepancies(order: Order): OrderPackingDiscrepancySummary {
  const rawItems = Array.isArray(order.items) ? order.items : [];
  const analyzed: AnalyzedPackedItem[] = rawItems.map((it, index) => {
    const orderedQty = it.addedDuringPacking
      ? 0
      : Math.max(0, Number(it.originalQuantity ?? it.quantity ?? 0));
    const packedQty = it.removedDuringPacking
      ? 0
      : Math.max(0, Number(it.packedQuantity ?? it.quantity ?? 0));
    const variance = packedQty - orderedQty;
    const remarks = extractItemRemarks(it);
    const remarksLower = remarks.toLowerCase();
    const rawStatus = String(it.packingStatus || '').toUpperCase();

    let kind: PackedItemDiscrepancyKind = 'PACKED_OK';
    let statusLabel = 'Packed OK';
    let isDiscrepancy = false;

    if (
      rawStatus === 'OUT_OF_STOCK' ||
      (packedQty === 0 &&
        orderedQty > 0 &&
        (remarksLower.includes('out of stock') ||
          remarksLower.includes('oos') ||
          remarksLower.includes('no stock') ||
          remarksLower.includes('stock nahi')))
    ) {
      kind = 'OUT_OF_STOCK';
      statusLabel = 'Out of Stock';
      isDiscrepancy = true;
    } else if (
      it.removedDuringPacking ||
      rawStatus === 'REMOVED' ||
      (packedQty === 0 && orderedQty > 0)
    ) {
      kind = 'MISSING';
      statusLabel = 'Missing / Not Packed';
      isDiscrepancy = true;
    } else if (rawStatus === 'HOLD') {
      kind = 'HOLD';
      statusLabel = 'On Hold';
      isDiscrepancy = true;
    } else if (rawStatus === 'SHORT' || (orderedQty > 0 && packedQty < orderedQty)) {
      kind = 'SHORT_PACKED';
      statusLabel = `Short Packed (${variance})`;
      isDiscrepancy = true;
    } else if (it.addedDuringPacking || packedQty > orderedQty) {
      kind = 'EXTRA_PACKED';
      statusLabel = it.addedDuringPacking
        ? `Added Extra (+${packedQty})`
        : `Extra Packed (+${variance})`;
      isDiscrepancy = true;
    } else if (it.billerModifiedAt || it.quantityChangedAt) {
      kind = 'CORRECTED';
      statusLabel = 'Corrected & Matched';
      isDiscrepancy = false;
    }

    return {
      index,
      productId: it.productId,
      productName: it.productName,
      company: it.company,
      unit: it.packingUnit || it.unit || 'PCS',
      orderedQty,
      packedQty,
      variance,
      kind,
      isDiscrepancy,
      statusLabel,
      remarks,
      rawItem: it,
    };
  });

  const discrepancies = analyzed.filter((a) => a.isDiscrepancy);
  const shortCount = analyzed.filter((a) => a.kind === 'SHORT_PACKED').length;
  const outOfStockCount = analyzed.filter((a) => a.kind === 'OUT_OF_STOCK').length;
  const missingCount = analyzed.filter((a) => a.kind === 'MISSING').length;
  const extraCount = analyzed.filter((a) => a.kind === 'EXTRA_PACKED').length;
  const holdCount = analyzed.filter((a) => a.kind === 'HOLD').length;
  const correctedCount = analyzed.filter((a) => a.kind === 'CORRECTED').length;
  const okCount = analyzed.filter((a) => a.kind === 'PACKED_OK').length;

  const totalOrderedQty = analyzed.reduce((s, a) => s + a.orderedQty, 0);
  const totalPackedQty = analyzed.reduce((s, a) => s + a.packedQty, 0);

  const currentVersion = order.currentOrderVersion || 1;
  const review = order.billerPackingReview;
  const isApprovedForCurrentVersion = Boolean(
    review && review.approved && (review.packingVersion || 1) === currentVersion
  );
  const isOverriddenForCurrentVersion = Boolean(
    isApprovedForCurrentVersion &&
      review?.overrideUsed &&
      review?.overrideReason &&
      review.overrideReason.trim().length > 0
  );

  const hasDiscrepancies = discrepancies.length > 0 || Boolean(order.correctionRequired);
  const hasUnresolvedDiscrepancies =
    Boolean(order.correctionRequired) ||
    (discrepancies.length > 0 && !isOverriddenForCurrentVersion);

  return {
    items: analyzed,
    discrepancies,
    totalProducts: analyzed.length,
    totalOrderedQty,
    totalPackedQty,
    shortCount,
    outOfStockCount,
    missingCount,
    extraCount,
    holdCount,
    correctedCount,
    okCount,
    hasDiscrepancies,
    hasUnresolvedDiscrepancies,
    isApprovedForCurrentVersion,
    isOverriddenForCurrentVersion,
    overrideReason: isOverriddenForCurrentVersion ? review?.overrideReason : undefined,
  };
}

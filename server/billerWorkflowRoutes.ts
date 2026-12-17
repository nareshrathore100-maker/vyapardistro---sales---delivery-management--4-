import crypto from 'node:crypto';
import type { Express, Request, Response, NextFunction } from 'express';
import {
  db,
  loadState,
  saveState,
  buildBootstrapForUser,
  nextFinancialYearReceiptNumber,
  calculateShopkeeperOutstanding,
  syncRetailerOutstandingFromLedger,
  syncCompanyRow,
  syncBillRegisterForState,
  upsertBillRegisterFromOrder,
  insertStockAdjustmentRow,
  listStockAdjustments,
  insertAccountAdjustmentRow,
  updateAccountAdjustmentRow,
  listAccountAdjustments,
  transferAtomicPackingLock,
  releasePackingLock,
  type DbState,
} from './db.ts';
import { isAdminRole } from './rbac.ts';
import { recalcProductStockFields, upsertSavedReport, syncDayBookFromVerifiedSources } from './stockPnlDaybookRoutes.ts';
import { ensureOriginalOrderSnapshot } from './packingEnhancedRoutes.ts';
import { registerBillerOrderWorkflowEngineRoutes } from './billerOrderWorkflowEngine.ts';
import { buildPhase2ReportData } from './billerPhase2Routes.ts';
import type { StoredUser } from './seedData.ts';
import { analyzeOrderPackingDiscrepancies } from '../src/utils/packingDiscrepancy.ts';
import type {
  UserRole,
  AuditLogEntry,
  AppNotification,
  BillerPermissionKey,
  AccountAdjustmentRecord,
  AccountAdjustmentType,
  StockAdjustmentRecord,
  BillerReportKey,
  CreditDebitNote,
  EmployeeCollectionClosing,
  OrderItem,
} from '../src/types/index.ts';

type AuthedRequest = Request & { authUser?: StoredUser };

export interface BillerWorkflowRouteContext {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  requireRoles: (...roles: UserRole[]) => (req: AuthedRequest, res: Response, next: NextFunction) => void;
  pushAudit: (
    state: DbState,
    actor: { id?: string; employeeId?: string; name: string; role: UserRole },
    actionType: AuditLogEntry['actionType'],
    targetTitle: string,
    description: string,
    extra?: Record<string, unknown>
  ) => void;
  pushNotif: (state: DbState, notif: Omit<AppNotification, 'id' | 'timestamp' | 'isRead'>) => void;
  hasBillerWorkPerm: (user: StoredUser, key: BillerPermissionKey) => { allowed: boolean; reason?: string };
}

function round2(n: number): number {
  return Number((Number(n) || 0).toFixed(2));
}

function getBillerReportTitle(key: BillerReportKey): string {
  const titles: Record<BillerReportKey, string> = {
    DAILY_SALES_BILLING: 'Daily Sales & Billing Report',
    ORDER_SOURCE: 'Order Source Report (Shopkeeper vs Salesman vs Biller)',
    PENDING_ORDERS: 'Pending Orders Report',
    PACKING_PROGRESS_PACKED: 'Packing Progress & Packed Orders Report',
    PACKER_WORK: 'Packer Work Report',
    SELF_PACKING: 'Self-Packing Report',
    DELIVERY_ASSIGNED_DISPATCH: 'Delivery Assigned & Dispatch Report',
    DELIVERY_BOY_WISE: 'Delivery Boy-wise Report',
    DELIVERED_ORDERS: 'Delivered Orders Report',
    RETURNED_FAILED_PARTIAL: 'Returned / Failed / Partial Delivery Report',
    SALESMAN_ORDERS: 'Salesman-wise Order Report',
    SALESMAN_COLLECTIONS: 'Salesman Collection Report',
    DELIVERY_COLLECTIONS: 'Delivery Collection Report',
    MODE_WISE_COLLECTIONS: 'Cash vs Online vs UPI vs Cheque Collection Report',
    PAYMENT_PENDING_VERIFICATION: 'Payment Pending Verification Report',
    CASH_HANDOVER: 'Cash Handover Report',
    DAILY_CLOSING: 'Daily Closing Report',
    OUTSTANDING_ADJUSTMENTS: 'Shopkeeper Outstanding & Adjustment Report',
    PRODUCT_STOCK_MOVEMENT: 'Product Stock Movement Report',
    DAYBOOK_FINANCIAL_SUMMARY: 'Daybook Financial Summary Report',
    OUTSTANDING_AGEING: 'Outstanding Ageing Report (6-Bucket)',
    VILLAGE_WISE_RECOVERY: 'Village-wise Recovery Report',
    PAYMENT_PROMISE_REPORT: 'Payment Promise vs Actual Report',
    STOCK_DIFFERENCE_AUDIT: 'Stock Difference / Audit Report',
    STOCK_ADJUSTMENT_HISTORY: 'Stock Adjustment History Report',
    LOW_STOCK_REPORT: 'Low Stock & Out-of-Stock Report',
    EXPIRY_STOCK_REPORT: 'Expiry / Near-Expiry Stock Report',
    RETURN_DAMAGE_REPORT: 'Return & Damage Report',
    EMPLOYEE_ACTIVITY_REPORT: 'Employee Activity & Audit Report',
    PACKER_PERFORMANCE_REPORT: 'Packer Performance Report',
    DELIVERY_BOY_PERFORMANCE_REPORT: 'Delivery Boy Performance Report',
    SALESMAN_PERFORMANCE_REPORT: 'Salesman Performance Report',
    RATE_CHANGE_HISTORY_REPORT: 'Rate Change History Report',
    CREDIT_LIMIT_REPORT: 'Credit Limit & Over-Limit Report',
    DUPLICATE_ORDER_WARNING_REPORT: 'Duplicate Order Warning Report',
    COMPLAINT_RESOLUTION_REPORT: 'Complaint Resolution Report',
    DOCUMENT_EXPIRY_REPORT: 'Document Expiry & Re-KYC Report',
  };
  return titles[key] || key;
}

function buildBillerSuiteReportData(
  state: DbState,
  actor: StoredUser,
  params: {
    reportKey: BillerReportKey;
    date?: string;
    dateFrom?: string;
    dateTo?: string;
    employeeId?: string;
    village?: string;
    shopkeeperQuery?: string;
    orderNumber?: string;
    status?: string;
  }
): {
  reportKey: BillerReportKey;
  title: string;
  generatedAt: string;
  filters: Record<string, string>;
  summaryCards: Array<{ label: string; value: string | number }>;
  columns: Array<{ key: string; label: string; align?: 'left' | 'right' }>;
  rows: Array<Record<string, string | number>>;
} {
  const nowIso = new Date().toISOString();
  const reportKey = params.reportKey;
  const dateFilter = (params.date || '').trim();
  const from = (params.dateFrom || dateFilter || '').trim();
  const to = (params.dateTo || dateFilter || '').trim();
  const empFilter = (params.employeeId || '').trim();
  const villageFilter = (params.village || '').trim().toLowerCase();
  const shopFilter = (params.shopkeeperQuery || '').trim().toLowerCase();
  const orderNumberFilter = (params.orderNumber || '').trim().toLowerCase();
  const statusFilter = (params.status || '').trim().toUpperCase();

  const fmtDt = (iso?: string) => {
    if (!iso) return '-';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  };

  const canSeeCost =
    isAdminRole(actor.role) || (actor.role === 'BILLER' && actor.billerPermissions?.viewProfitAndLoss === true);

  const inRange = (iso?: string) => {
    if (!iso) return true;
    const d = iso.slice(0, 10);
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  };

  const matchShopAndVillage = (shop?: string, village?: string) => {
    if (villageFilter && !(village || '').toLowerCase().includes(villageFilter)) return false;
    if (shopFilter && !(shop || '').toLowerCase().includes(shopFilter)) return false;
    return true;
  };

  const filterOrders = () =>
    state.orders.filter(
      (o) =>
        inRange(o.busyInvoiceDate || o.packingCompletedAt || o.createdAt) &&
        matchShopAndVillage(o.retailerName, o.village) &&
        (!orderNumberFilter || (o.orderNumber || '').toLowerCase().includes(orderNumberFilter)) &&
        (!empFilter ||
          o.salesmanId === empFilter ||
          o.packerId === empFilter ||
          o.assignedPackerId === empFilter ||
          o.selfPackingById === empFilter ||
          o.billerId === empFilter ||
          o.deliveryBoyId === empFilter) &&
        (!statusFilter || statusFilter === 'ALL' || o.status === statusFilter)
    );

  const bills = syncBillRegisterForState(state);
  const accountAdj = listAccountAdjustments();
  const stockAdj = listStockAdjustments(500);

  let columns: Array<{ key: string; label: string; align?: 'left' | 'right' }> = [];
  let rows: Array<Record<string, string | number>> = [];
  let summaryCards: Array<{ label: string; value: string | number }> = [];

  switch (reportKey) {
    case 'DAILY_SALES_BILLING': {
      const filteredBills = bills.filter(
        (b) =>
          inRange(b.invoiceDate) &&
          matchShopAndVillage(b.shopName, b.village) &&
          (!empFilter || b.salesmanId === empFilter || b.packerId === empFilter || b.billerId === empFilter) &&
          (!statusFilter || statusFilter === 'ALL' || b.deliveryStatus === statusFilter || b.paymentStatus === statusFilter)
      );
      const totalBilled = round2(filteredBills.reduce((s, b) => s + b.invoiceAmount, 0));
      const totalOutstanding = round2(filteredBills.reduce((s, b) => s + b.outstandingAmount, 0));
      summaryCards = [
        { label: 'Total Bills', value: filteredBills.length },
        { label: 'Total Billed Amount', value: `₹${totalBilled.toLocaleString('en-IN')}` },
        { label: 'Invoice Outstanding', value: `₹${totalOutstanding.toLocaleString('en-IN')}` },
      ];
      columns = [
        { key: 'invoiceDate', label: 'Bill Date' },
        { key: 'invoiceNumber', label: 'Invoice #' },
        { key: 'orderNumber', label: 'Order #' },
        { key: 'shopName', label: 'Shopkeeper' },
        { key: 'village', label: 'Village' },
        { key: 'orderSource', label: 'Source' },
        { key: 'billerName', label: 'Biller' },
        { key: 'invoiceAmount', label: 'Amount (₹)', align: 'right' },
        { key: 'paymentStatus', label: 'Payment' },
        { key: 'deliveryStatus', label: 'Delivery Status' },
      ];
      rows = filteredBills.map((b) => ({
        invoiceDate: b.invoiceDate,
        invoiceNumber: b.invoiceNumber,
        orderNumber: b.orderNumber,
        shopName: b.shopName,
        village: b.village,
        orderSource: b.orderSource,
        billerName: b.billerName || '-',
        invoiceAmount: b.invoiceAmount,
        paymentStatus: b.paymentStatus,
        deliveryStatus: b.deliveryStatus,
      }));
      break;
    }

    case 'ORDER_SOURCE': {
      const orders = filterOrders();
      const shopCount = orders.filter((o) => o.placedByRole === 'RETAILER' || o.placedByRole === 'REORDER').length;
      const salesCount = orders.filter((o) => !['RETAILER', 'REORDER', 'BILLER'].includes(o.placedByRole || '')).length;
      const billerCount = orders.filter((o) => o.placedByRole === 'BILLER').length;
      summaryCards = [
        { label: 'Shopkeeper Self Orders', value: shopCount },
        { label: 'Salesman Orders', value: salesCount },
        { label: 'Biller Created Orders', value: billerCount },
        { label: 'Total Value', value: `₹${round2(orders.reduce((s, o) => s + (o.busyInvoiceAmount ?? o.totalAmount), 0)).toLocaleString('en-IN')}` },
      ];
      columns = [
        { key: 'date', label: 'Order Date' },
        { key: 'orderNumber', label: 'Order #' },
        { key: 'sourceLabel', label: 'Order Source' },
        { key: 'shopName', label: 'Shopkeeper' },
        { key: 'village', label: 'Village' },
        { key: 'createdBy', label: 'Salesman / Biller' },
        { key: 'status', label: 'Status' },
        { key: 'amount', label: 'Amount (₹)', align: 'right' },
      ];
      rows = orders.map((o) => ({
        date: o.createdAt.slice(0, 10),
        orderNumber: o.orderNumber,
        sourceLabel:
          o.orderSourceLabel ||
          (o.placedByRole === 'BILLER'
            ? 'Biller Created Order'
            : o.placedByRole === 'RETAILER' || o.placedByRole === 'REORDER'
            ? 'Shopkeeper Self Order'
            : 'Salesman Order'),
        shopName: o.retailerName,
        village: o.village,
        createdBy: o.placedByRole === 'BILLER' ? o.billerName || '-' : o.salesmanName || '-',
        status: o.status,
        amount: round2(o.busyInvoiceAmount ?? o.totalAmount),
      }));
      break;
    }

    case 'PENDING_ORDERS': {
      const pending = filterOrders().filter(
        (o) => !['DELIVERED', 'CANCELLED', 'REJECTED'].includes(o.status)
      );
      summaryCards = [
        { label: 'Pending Orders', value: pending.length },
        { label: 'Pending Packing', value: pending.filter((o) => o.status === 'PENDING_PACKING' || o.status === 'PACKING_IN_PROGRESS').length },
        { label: 'Packed – Bill Pending', value: pending.filter((o) => !o.busyInvoiceNumber && (o.status === 'PACKED' || Boolean(o.packedAt))).length },
      ];
      columns = [
        { key: 'date', label: 'Order Date' },
        { key: 'orderNumber', label: 'Order #' },
        { key: 'shopName', label: 'Shopkeeper' },
        { key: 'village', label: 'Village' },
        { key: 'status', label: 'Current Stage' },
        { key: 'packer', label: 'Packer' },
        { key: 'invoiceNumber', label: 'Invoice #' },
        { key: 'amount', label: 'Amount (₹)', align: 'right' },
      ];
      rows = pending.map((o) => ({
        date: o.createdAt.slice(0, 10),
        orderNumber: o.orderNumber,
        shopName: o.retailerName,
        village: o.village,
        status: o.status,
        packer: o.selfPackingByName ? `${o.selfPackingByName} (Self)` : o.packerName || 'Common Inbox',
        invoiceNumber: o.busyInvoiceNumber || 'Pending Bill',
        amount: round2(o.busyInvoiceAmount ?? o.totalAmount),
      }));
      break;
    }

    case 'PACKING_PROGRESS_PACKED': {
      const relevant = filterOrders().filter(
        (o) =>
          ['PENDING_PACKING', 'PACKING_IN_PROGRESS', 'PACKING_CORRECTION_PENDING', 'PACKED', 'PENDING_BILLING', 'BILLED_DISPATCHED', 'DELIVERY_SCHEDULED', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(o.status) ||
          Boolean(o.packingCompletedAt || o.packedAt)
      );
      summaryCards = [
        { label: 'Total Tracked', value: relevant.length },
        { label: 'In Progress', value: relevant.filter((o) => o.status === 'PACKING_IN_PROGRESS').length },
        { label: 'Packed', value: relevant.filter((o) => Boolean(o.packedAt || o.packingCompletedAt)).length },
        { label: 'Total Nag', value: relevant.reduce((s, o) => s + Number(o.totalNagCount || 0), 0) },
      ];
      columns = [
        { key: 'packer', label: 'Packer Name' },
        { key: 'orderNumber', label: 'Order #' },
        { key: 'shopName', label: 'Shop Name' },
        { key: 'village', label: 'Village' },
        { key: 'packingStartedAt', label: 'Packing Started' },
        { key: 'packingCompletedAt', label: 'Packing Completed' },
        { key: 'originalItems', label: 'Orig Items', align: 'right' },
        { key: 'addedItems', label: 'Added', align: 'right' },
        { key: 'removedItems', label: 'Removed', align: 'right' },
        { key: 'qtyChanges', label: 'Qty Changed', align: 'right' },
        { key: 'cartons', label: 'Cartons', align: 'right' },
        { key: 'boxes', label: 'Boxes', align: 'right' },
        { key: 'packets', label: 'Packets', align: 'right' },
        { key: 'totalPackages', label: 'Total Nag', align: 'right' },
        { key: 'packingRemarks', label: 'Packing Remarks' },
        { key: 'billingStatus', label: 'Billing Status' },
        { key: 'deliveredStatus', label: 'Delivered Status' },
      ];
      rows = relevant.map((o) => {
        const items = o.items || [];
        const originalItems = items.filter((it) => !it.addedDuringPacking).length;
        const addedItems = items.filter((it) => Boolean(it.addedDuringPacking)).length;
        const removedItems = items.filter(
          (it) => Boolean(it.removedDuringPacking) || ((it.packedQuantity ?? it.quantity) === 0 && (it.originalQuantity ?? it.quantity) > 0)
        ).length;
        const qtyChanges = items.filter((it) => {
          if (it.addedDuringPacking || it.removedDuringPacking) return false;
          const orig = it.originalQuantity ?? it.quantity;
          const packed = it.packedQuantity ?? it.quantity;
          return packed !== orig;
        }).length;
        return {
          packer: o.selfPackingByName ? `${o.selfPackingByName} (Self)` : o.packerName || o.assignedPackerName || 'Unassigned',
          orderNumber: o.orderNumber,
          shopName: o.retailerName,
          village: o.village || '-',
          packingStartedAt: fmtDt(o.packingStartedAt || o.packingClaimedAt),
          packingCompletedAt: fmtDt(o.packingCompletedAt || o.packedAt),
          originalItems,
          addedItems,
          removedItems,
          qtyChanges,
          cartons: o.cartonPackageCount ?? o.packedBoxesCount ?? 0,
          boxes: o.packedBoxesPackageCount ?? 0,
          packets: o.packedPacketsPackageCount ?? 0,
          totalPackages: o.totalNagCount ?? 0,
          packingRemarks: o.packingNotes || '-',
          billingStatus: o.busyInvoiceNumber ? `Billed (${o.busyInvoiceNumber})` : 'Bill Pending',
          deliveredStatus:
            o.status === 'DELIVERED'
              ? 'Delivered Complete'
              : o.status === 'OUT_FOR_DELIVERY'
              ? 'Out For Delivery'
              : o.deliveryBoyId
              ? 'Delivery Assigned'
              : 'Pending',
        };
      });
      break;
    }

    case 'PACKER_WORK': {
      const packed = filterOrders().filter((o) => Boolean(o.packerId || o.assignedPackerId || o.packedAt || o.packingCompletedAt));
      const byPacker = new Map<
        string,
        {
          name: string;
          orders: number;
          completed: number;
          cartons: number;
          boxes: number;
          packets: number;
          totalNag: number;
          itemsCount: number;
          addedCount: number;
          removedCount: number;
          qtyChangedCount: number;
          returned: number;
          billed: number;
          delivered: number;
        }
      >();
      for (const o of packed) {
        const key = o.packerId || o.assignedPackerId || o.selfPackingById || 'unknown';
        const name = o.selfPackingByName ? `${o.selfPackingByName} (Self)` : o.packerName || o.assignedPackerName || 'Packer';
        const cur = byPacker.get(key) || {
          name,
          orders: 0,
          completed: 0,
          cartons: 0,
          boxes: 0,
          packets: 0,
          totalNag: 0,
          itemsCount: 0,
          addedCount: 0,
          removedCount: 0,
          qtyChangedCount: 0,
          returned: 0,
          billed: 0,
          delivered: 0,
        };
        cur.orders += 1;
        if (o.packedAt || o.packingCompletedAt) cur.completed += 1;
        cur.cartons += Number(o.cartonPackageCount ?? o.packedBoxesCount ?? 0);
        cur.boxes += Number(o.packedBoxesPackageCount ?? 0);
        cur.packets += Number(o.packedPacketsPackageCount ?? 0);
        cur.totalNag += Number(o.totalNagCount || 0);
        cur.itemsCount += (o.items || []).length;
        cur.addedCount += (o.items || []).filter((it) => Boolean(it.addedDuringPacking)).length;
        cur.removedCount += (o.items || []).filter((it) => Boolean(it.removedDuringPacking)).length;
        cur.qtyChangedCount += (o.items || []).filter((it) => !it.addedDuringPacking && !it.removedDuringPacking && (it.packedQuantity ?? it.quantity) !== (it.originalQuantity ?? it.quantity)).length;
        cur.returned += (o.returnedForPackingHistory?.length || 0) + (o.correctionQueryHistory?.length || 0);
        if (o.busyInvoiceNumber) cur.billed += 1;
        if (o.status === 'DELIVERED') cur.delivered += 1;
        byPacker.set(key, cur);
      }
      summaryCards = [
        { label: 'Active Packers', value: byPacker.size },
        { label: 'Total Orders Handled', value: packed.length },
        { label: 'Total Nag Packed', value: Array.from(byPacker.values()).reduce((s, v) => s + v.totalNag, 0) },
      ];
      columns = [
        { key: 'packerName', label: 'Packer Name' },
        { key: 'ordersPacked', label: 'Handled', align: 'right' },
        { key: 'completed', label: 'Completed', align: 'right' },
        { key: 'totalItems', label: 'Items', align: 'right' },
        { key: 'addedCount', label: 'Added', align: 'right' },
        { key: 'removedCount', label: 'Removed', align: 'right' },
        { key: 'qtyChangedCount', label: 'Qty Changed', align: 'right' },
        { key: 'cartons', label: 'Cartons', align: 'right' },
        { key: 'boxes', label: 'Boxes', align: 'right' },
        { key: 'packets', label: 'Packets', align: 'right' },
        { key: 'totalNag', label: 'Total Nag', align: 'right' },
        { key: 'returnedCount', label: 'Corrections', align: 'right' },
        { key: 'billed', label: 'Billed', align: 'right' },
        { key: 'delivered', label: 'Delivered', align: 'right' },
      ];
      rows = Array.from(byPacker.values()).map((v) => ({
        packerName: v.name,
        ordersPacked: v.orders,
        completed: v.completed,
        totalItems: v.itemsCount,
        addedCount: v.addedCount,
        removedCount: v.removedCount,
        qtyChangedCount: v.qtyChangedCount,
        cartons: v.cartons,
        boxes: v.boxes,
        packets: v.packets,
        totalNag: v.totalNag,
        returnedCount: v.returned,
        billed: v.billed,
        delivered: v.delivered,
      }));
      break;
    }

    case 'SELF_PACKING': {
      const selfPacked = filterOrders().filter(
        (o) => Boolean(o.workflowMode === 'DIRECT_SELF_PACKING' || o.selfPackingById || o.packingType === 'SELF_PACK')
      );
      summaryCards = [
        { label: 'Self-Packed Orders', value: selfPacked.length },
        { label: 'Total Self-Pack Nag', value: selfPacked.reduce((s, o) => s + Number(o.totalNagCount || 0), 0) },
      ];
      columns = [
        { key: 'date', label: 'Packed Date' },
        { key: 'orderNumber', label: 'Order #' },
        { key: 'refNumber', label: 'Self-Pack Ref' },
        { key: 'shopName', label: 'Shopkeeper' },
        { key: 'billerName', label: 'Self-Packed By' },
        { key: 'packages', label: 'Carton/Thaila/Katta/Loose' },
        { key: 'invoiceNumber', label: 'Invoice #' },
        { key: 'status', label: 'Status' },
      ];
      rows = selfPacked.map((o) => ({
        date: (o.packedAt || o.packingCompletedAt || o.createdAt).slice(0, 10),
        orderNumber: o.orderNumber,
        refNumber: o.activePackingRefNumber || '-',
        shopName: o.retailerName,
        billerName: o.selfPackingByName || o.billerName || '-',
        packages: `${o.cartonPackageCount ?? o.packedBoxesCount ?? 0}C / ${o.thailaPackageCount ?? o.packedTheliCount ?? 0}T / ${o.kattaPackageCount ?? o.packedKattaCount ?? 0}K / ${o.loosePackageCount ?? o.otherPackageCount ?? 0}L`,
        invoiceNumber: o.busyInvoiceNumber || 'Bill Pending',
        status: o.status,
      }));
      break;
    }

    case 'DELIVERY_ASSIGNED_DISPATCH': {
      const assigned = filterOrders().filter((o) => Boolean(o.deliveryBoyId));
      summaryCards = [
        { label: 'Total Assigned/Dispatched', value: assigned.length },
        { label: 'Scheduled', value: assigned.filter((o) => o.status === 'DELIVERY_SCHEDULED').length },
        { label: 'Out For Delivery', value: assigned.filter((o) => o.status === 'OUT_FOR_DELIVERY').length },
      ];
      columns = [
        { key: 'sequence', label: 'Seq #', align: 'right' },
        { key: 'orderNumber', label: 'Order #' },
        { key: 'invoiceNumber', label: 'Invoice #' },
        { key: 'shopName', label: 'Shopkeeper' },
        { key: 'village', label: 'Village' },
        { key: 'deliveryBoyName', label: 'Delivery Boy' },
        { key: 'expectedDeliveryDate', label: 'Exp Date' },
        { key: 'status', label: 'Status' },
      ];
      rows = assigned.map((o) => ({
        sequence: o.deliverySequence ?? '-',
        orderNumber: o.orderNumber,
        invoiceNumber: o.busyInvoiceNumber || '-',
        shopName: o.retailerName,
        village: o.village,
        deliveryBoyName: o.deliveryBoyName || '-',
        expectedDeliveryDate: o.expectedDeliveryDate || '-',
        status: o.status,
      }));
      break;
    }

    case 'DELIVERY_BOY_WISE': {
      const assigned = filterOrders().filter((o) => Boolean(o.deliveryBoyId));
      const grouped = new Map<string, { name: string; assigned: number; delivered: number; failed: number; amount: number }>();
      for (const o of assigned) {
        const key = o.deliveryBoyId!;
        const cur = grouped.get(key) || { name: o.deliveryBoyName || 'Delivery Boy', assigned: 0, delivered: 0, failed: 0, amount: 0 };
        cur.assigned += 1;
        if (o.status === 'DELIVERED') cur.delivered += 1;
        if (['FAILED_DELIVERY', 'PARTIALLY_DELIVERED', 'RETURNED'].includes(o.status)) cur.failed += 1;
        cur.amount = round2(cur.amount + Number(o.busyInvoiceAmount ?? o.totalAmount ?? 0));
        grouped.set(key, cur);
      }
      summaryCards = [
        { label: 'Delivery Boys Active', value: grouped.size },
        { label: 'Total Trips/Stops', value: assigned.length },
      ];
      columns = [
        { key: 'deliveryBoyName', label: 'Delivery Boy' },
        { key: 'assigned', label: 'Assigned', align: 'right' },
        { key: 'delivered', label: 'Delivered', align: 'right' },
        { key: 'failed', label: 'Failed/Partial', align: 'right' },
        { key: 'amount', label: 'Bill Value (₹)', align: 'right' },
      ];
      rows = Array.from(grouped.values());
      break;
    }

    case 'DELIVERED_ORDERS': {
      const delivered = filterOrders().filter((o) => o.status === 'DELIVERED');
      summaryCards = [
        { label: 'Delivered Orders', value: delivered.length },
        { label: 'Total Delivered Value', value: `₹${round2(delivered.reduce((s, o) => s + Number(o.busyInvoiceAmount ?? o.totalAmount ?? 0), 0)).toLocaleString('en-IN')}` },
      ];
      columns = [
        { key: 'deliveredDate', label: 'Delivered Date' },
        { key: 'orderNumber', label: 'Order #' },
        { key: 'invoiceNumber', label: 'Invoice #' },
        { key: 'shopName', label: 'Shopkeeper' },
        { key: 'village', label: 'Village' },
        { key: 'deliveryBoyName', label: 'Delivered By' },
        { key: 'amount', label: 'Bill Amount (₹)', align: 'right' },
      ];
      rows = delivered.map((o) => ({
        deliveredDate: (o.deliveredAt || o.createdAt).slice(0, 10),
        orderNumber: o.orderNumber,
        invoiceNumber: o.busyInvoiceNumber || '-',
        shopName: o.retailerName,
        village: o.village,
        deliveryBoyName: o.deliveryBoyName || '-',
        amount: round2(o.busyInvoiceAmount ?? o.totalAmount),
      }));
      break;
    }

    case 'RETURNED_FAILED_PARTIAL': {
      const issues = filterOrders().filter((o) =>
        ['CANCELLED', 'REJECTED', 'FAILED_DELIVERY', 'PARTIALLY_DELIVERED', 'RETURNED'].includes(o.status)
      );
      summaryCards = [
        { label: 'Cancelled / Returned / Failed', value: issues.length },
        { label: 'Failed Delivery', value: issues.filter((o) => o.status === 'FAILED_DELIVERY').length },
        { label: 'Partial Delivery', value: issues.filter((o) => o.status === 'PARTIALLY_DELIVERED').length },
      ];
      columns = [
        { key: 'date', label: 'Date' },
        { key: 'orderNumber', label: 'Order #' },
        { key: 'invoiceNumber', label: 'Invoice #' },
        { key: 'shopName', label: 'Shopkeeper' },
        { key: 'status', label: 'Status' },
        { key: 'deliveryBoyName', label: 'Delivery Boy' },
        { key: 'reason', label: 'Reason / Remarks' },
      ];
      rows = issues.map((o) => ({
        date: (o.deliveryProofCompletedAt || o.deliveredAt || o.createdAt).slice(0, 10),
        orderNumber: o.orderNumber,
        invoiceNumber: o.busyInvoiceNumber || '-',
        shopName: o.retailerName,
        status: o.status,
        deliveryBoyName: o.deliveryBoyName || '-',
        reason: o.failedDeliveryReason || o.partialDeliveredReason || o.deliveryRemarks || '-',
      }));
      break;
    }

    case 'SALESMAN_ORDERS': {
      const orders = filterOrders().filter((o) => o.placedByRole === 'SALESMAN' || Boolean(o.salesmanId));
      const grouped = new Map<string, { salesmanName: string; count: number; totalValue: number; billedCount: number }>();
      for (const o of orders) {
        const key = o.salesmanId || 'unassigned';
        const cur = grouped.get(key) || { salesmanName: o.salesmanName || 'Salesman', count: 0, totalValue: 0, billedCount: 0 };
        cur.count += 1;
        cur.totalValue = round2(cur.totalValue + Number(o.busyInvoiceAmount ?? o.totalAmount ?? 0));
        if (o.busyInvoiceNumber) cur.billedCount += 1;
        grouped.set(key, cur);
      }
      summaryCards = [
        { label: 'Salesmen', value: grouped.size },
        { label: 'Total Orders', value: orders.length },
      ];
      columns = [
        { key: 'salesmanName', label: 'Salesman' },
        { key: 'count', label: 'Orders', align: 'right' },
        { key: 'billedCount', label: 'Billed Orders', align: 'right' },
        { key: 'totalValue', label: 'Total Value (₹)', align: 'right' },
      ];
      rows = Array.from(grouped.values());
      break;
    }

    case 'SALESMAN_COLLECTIONS': {
      const entries = state.salesmanCollectionEntries.filter(
        (c) =>
          inRange(c.collectedAt) &&
          matchShopAndVillage(c.retailerName, c.village) &&
          (!empFilter || c.salesmanId === empFilter) &&
          (!statusFilter || statusFilter === 'ALL' || (c.verificationStatus || 'PENDING') === statusFilter)
      );
      summaryCards = [
        { label: 'Entries', value: entries.length },
        { label: 'Total Collected', value: `₹${round2(entries.reduce((s, e) => s + Number(e.amount || 0), 0)).toLocaleString('en-IN')}` },
      ];
      columns = [
        { key: 'date', label: 'Date' },
        { key: 'receiptNumber', label: 'Receipt #' },
        { key: 'salesmanName', label: 'Salesman' },
        { key: 'shopName', label: 'Shopkeeper' },
        { key: 'mode', label: 'Mode' },
        { key: 'status', label: 'Verification' },
        { key: 'amount', label: 'Amount (₹)', align: 'right' },
      ];
      rows = entries.map((e) => ({
        date: e.collectedAt.slice(0, 10),
        receiptNumber: e.receiptNumber || e.id,
        salesmanName: e.salesmanName,
        shopName: e.retailerName,
        mode: e.mode,
        status: e.verificationStatus || 'PENDING',
        amount: round2(e.amount),
      }));
      break;
    }

    case 'DELIVERY_COLLECTIONS': {
      const entries = state.deliveryCollectionEntries.filter(
        (c) =>
          inRange(c.collectedAt) &&
          matchShopAndVillage(c.retailerName, c.village) &&
          (!empFilter || c.deliveryBoyId === empFilter) &&
          (!statusFilter || statusFilter === 'ALL' || (c.verificationStatus || 'PENDING') === statusFilter)
      );
      summaryCards = [
        { label: 'Entries', value: entries.length },
        { label: 'Total Delivery Collection', value: `₹${round2(entries.reduce((s, e) => s + Number(e.amountCollected || 0), 0)).toLocaleString('en-IN')}` },
      ];
      columns = [
        { key: 'date', label: 'Date' },
        { key: 'receiptNumber', label: 'Receipt #' },
        { key: 'deliveryBoyName', label: 'Delivery Boy' },
        { key: 'shopName', label: 'Shopkeeper' },
        { key: 'mode', label: 'Mode' },
        { key: 'status', label: 'Verification' },
        { key: 'amount', label: 'Amount (₹)', align: 'right' },
      ];
      rows = entries.map((e) => ({
        date: e.collectedAt.slice(0, 10),
        receiptNumber: e.receiptNumber || e.id,
        deliveryBoyName: e.deliveryBoyName,
        shopName: e.retailerName,
        mode: e.method,
        status: e.verificationStatus || 'PENDING',
        amount: round2(e.amountCollected),
      }));
      break;
    }

    case 'MODE_WISE_COLLECTIONS': {
      const payments = state.payments.filter(
        (p) =>
          inRange(p.paymentDate || p.timestamp) &&
          matchShopAndVillage(p.retailerName, '') &&
          (!empFilter || p.collectorId === empFilter) &&
          (!statusFilter || statusFilter === 'ALL' || p.status === statusFilter)
      );
      const byMode = new Map<string, { mode: string; count: number; verified: number; pending: number; total: number }>();
      for (const p of payments) {
        const mode = String(p.mode || 'OTHER').toUpperCase();
        const cur = byMode.get(mode) || { mode, count: 0, verified: 0, pending: 0, total: 0 };
        cur.count += 1;
        if (p.status === 'VERIFIED') cur.verified = round2(cur.verified + p.amount);
        else if (p.status === 'PENDING_APPROVAL') cur.pending = round2(cur.pending + p.amount);
        cur.total = round2(cur.total + p.amount);
        byMode.set(mode, cur);
      }
      summaryCards = [
        { label: 'Payment Modes', value: byMode.size },
        { label: 'Total Verified', value: `₹${round2(payments.filter((p) => p.status === 'VERIFIED').reduce((s, p) => s + p.amount, 0)).toLocaleString('en-IN')}` },
      ];
      columns = [
        { key: 'mode', label: 'Payment Mode' },
        { key: 'count', label: 'Count', align: 'right' },
        { key: 'verified', label: 'Verified (₹)', align: 'right' },
        { key: 'pending', label: 'Pending (₹)', align: 'right' },
        { key: 'total', label: 'Total (₹)', align: 'right' },
      ];
      rows = Array.from(byMode.values());
      break;
    }

    case 'PAYMENT_PENDING_VERIFICATION': {
      const pending = state.payments.filter(
        (p) =>
          p.status === 'PENDING_APPROVAL' &&
          inRange(p.paymentDate || p.timestamp) &&
          (!empFilter || p.collectorId === empFilter)
      );
      summaryCards = [
        { label: 'Pending Count', value: pending.length },
        { label: 'Pending Amount', value: `₹${round2(pending.reduce((s, p) => s + p.amount, 0)).toLocaleString('en-IN')}` },
      ];
      columns = [
        { key: 'date', label: 'Date' },
        { key: 'receiptNumber', label: 'Receipt / Ref' },
        { key: 'shopName', label: 'Shopkeeper' },
        { key: 'collector', label: 'Collector' },
        { key: 'mode', label: 'Mode' },
        { key: 'utr', label: 'UTR / Cheque #' },
        { key: 'amount', label: 'Amount (₹)', align: 'right' },
      ];
      rows = pending.map((p) => ({
        date: (p.paymentDate || p.timestamp).slice(0, 10),
        receiptNumber: p.receiptNumber || p.id,
        shopName: p.retailerName,
        collector: `${p.collectorName || '-'} (${p.collectedByRole || '-'})`,
        mode: p.mode,
        utr: p.upiTxnId || p.chequeNumber || '-',
        amount: round2(p.amount),
      }));
      break;
    }

    case 'CASH_HANDOVER': {
      const handovers = state.cashHandoverRecords.filter(
        (h) => inRange(h.date || h.submittedAt) && (!empFilter || h.employeeId === empFilter)
      );
      summaryCards = [
        { label: 'Handover Records', value: handovers.length },
        { label: 'Total Handed Over Cash', value: `₹${round2(handovers.reduce((s, h) => s + Number(h.receivedCashAmount ?? h.submittedCashAmount ?? 0), 0)).toLocaleString('en-IN')}` },
      ];
      columns = [
        { key: 'date', label: 'Date' },
        { key: 'employeeName', label: 'Employee' },
        { key: 'role', label: 'Role' },
        { key: 'declaredCash', label: 'Declared Cash (₹)', align: 'right' },
        { key: 'receivedCash', label: 'Actual Received (₹)', align: 'right' },
        { key: 'difference', label: 'Diff (₹)', align: 'right' },
        { key: 'status', label: 'Status' },
      ];
      rows = handovers.map((h) => ({
        date: h.date || h.submittedAt.slice(0, 10),
        employeeName: h.employeeName,
        role: h.employeeRole,
        declaredCash: round2(h.submittedCashAmount),
        receivedCash: round2(h.receivedCashAmount ?? h.submittedCashAmount),
        difference: round2(h.discrepancyAmount ?? 0),
        status: h.status,
      }));
      break;
    }

    case 'DAILY_CLOSING': {
      const closings = state.employeeCollectionClosings.filter(
        (c) => inRange(c.closingDate) && (!empFilter || c.employeeId === empFilter)
      );
      summaryCards = [
        { label: 'Closing Submissions', value: closings.length },
        { label: 'Verified Closings', value: closings.filter((c) => c.status === 'VERIFIED').length },
        { label: 'Total Cash Closed', value: `₹${round2(closings.reduce((s, c) => s + Number(c.cashTotal || 0), 0)).toLocaleString('en-IN')}` },
      ];
      columns = [
        { key: 'closingDate', label: 'Closing Date' },
        { key: 'employeeName', label: 'Employee' },
        { key: 'role', label: 'Role' },
        { key: 'cashCollected', label: 'Cash (₹)', align: 'right' },
        { key: 'onlineCollected', label: 'Online (₹)', align: 'right' },
        { key: 'totalCollected', label: 'Total (₹)', align: 'right' },
        { key: 'status', label: 'Status' },
      ];
      rows = closings.map((c) => ({
        closingDate: c.closingDate,
        employeeName: c.employeeName,
        role: c.employeeRole,
        cashCollected: round2(c.cashTotal),
        onlineCollected: round2((c.upiTotal || 0) + (c.bankTransferTotal || 0)),
        totalCollected: round2(c.totalCollected),
        status: c.status,
      }));
      break;
    }

    case 'OUTSTANDING_ADJUSTMENTS': {
      const filteredAdj = accountAdj.filter(
        (a) =>
          inRange(a.createdAt) &&
          matchShopAndVillage(a.shopName, '') &&
          (!statusFilter || statusFilter === 'ALL' || a.approvalStatus === statusFilter)
      );
      const totalOutstanding = round2(state.retailers.reduce((s, r) => s + Number(r.currentDue || 0), 0));
      summaryCards = [
        { label: 'Total Shopkeeper Outstanding', value: `₹${totalOutstanding.toLocaleString('en-IN')}` },
        { label: 'Account Adjustments', value: filteredAdj.length },
        { label: 'Pending Admin Approval', value: filteredAdj.filter((a) => a.approvalStatus === 'PENDING_ADMIN_APPROVAL').length },
      ];
      columns = [
        { key: 'date', label: 'Date' },
        { key: 'adjustmentNumber', label: 'Adj #' },
        { key: 'shopName', label: 'Shopkeeper' },
        { key: 'adjustmentType', label: 'Type' },
        { key: 'previousOutstanding', label: 'Prev Due (₹)', align: 'right' },
        { key: 'amount', label: 'Adjustment (₹)', align: 'right' },
        { key: 'newOutstanding', label: 'New Due (₹)', align: 'right' },
        { key: 'approvalStatus', label: 'Status' },
        { key: 'reason', label: 'Reason' },
      ];
      rows = filteredAdj.map((a) => ({
        date: a.createdAt.slice(0, 10),
        adjustmentNumber: a.adjustmentNumber,
        shopName: a.shopName,
        adjustmentType: a.adjustmentType,
        previousOutstanding: a.previousOutstanding,
        amount: a.amount,
        newOutstanding: a.newOutstanding,
        approvalStatus: a.approvalStatus,
        reason: a.reason,
      }));
      break;
    }

    case 'PRODUCT_STOCK_MOVEMENT': {
      const prods = state.products.filter((p) => !p.isArchived);
      summaryCards = [
        { label: 'Active Products', value: prods.length },
        { label: 'Out of Stock / Unavailable', value: prods.filter((p) => (p.currentAvailableUnits ?? 0) <= 0 || p.availability === 'TEMPORARILY_UNAVAILABLE').length },
        { label: 'Stock Adjustments', value: stockAdj.filter((s) => inRange(s.createdAt)).length },
      ];
      columns = [
        { key: 'productCode', label: 'Code' },
        { key: 'name', label: 'Product Name' },
        { key: 'company', label: 'Company' },
        { key: 'opening', label: 'Opening', align: 'right' },
        { key: 'received', label: 'Inward', align: 'right' },
        { key: 'sold', label: 'Sold', align: 'right' },
        { key: 'adjusted', label: 'Net Adj', align: 'right' },
        { key: 'available', label: 'Available Units', align: 'right' },
      ];
      if (canSeeCost) {
        columns.push({ key: 'stockValuation', label: 'Stock Valuation (₹)', align: 'right' });
      }
      rows = prods.map((p) => {
        const base: Record<string, string | number> = {
          productCode: p.productCode || p.id,
          name: p.name,
          company: p.company || p.brand || '-',
          opening: round2(p.openingStockUnits ?? 0),
          received: round2(p.stockReceivedUnits ?? 0),
          sold: round2(p.soldUnits ?? 0),
          adjusted: round2(-(p.adjustedUnits ?? 0)),
          available: round2(p.currentAvailableUnits ?? 0),
        };
        if (canSeeCost) {
          base.stockValuation = round2(p.stockValuation ?? 0);
        }
        return base;
      });
      break;
    }

    case 'DAYBOOK_FINANCIAL_SUMMARY': {
      syncDayBookFromVerifiedSources(state);
      const dbRows = db
        .prepare('SELECT * FROM day_book_entries ORDER BY entry_date DESC, entry_datetime DESC LIMIT 500')
        .all() as Array<Record<string, unknown>>;
      const filteredDb = dbRows.filter((r) => inRange(String(r.entry_date || '')));
      const totalIn = round2(
        filteredDb
          .filter((r) => r.direction === 'MONEY_RECEIVED' || r.direction === 'IN')
          .reduce((s, r) => s + Number(r.amount || 0), 0)
      );
      const totalOut = round2(
        filteredDb
          .filter((r) => r.direction === 'MONEY_PAID' || r.direction === 'OUT')
          .reduce((s, r) => s + Number(r.amount || 0), 0)
      );
      summaryCards = [
        { label: 'Total Entries', value: filteredDb.length },
        { label: 'Total Inflow', value: `₹${totalIn.toLocaleString('en-IN')}` },
        { label: 'Total Outflow', value: `₹${totalOut.toLocaleString('en-IN')}` },
        { label: 'Net Position', value: `₹${round2(totalIn - totalOut).toLocaleString('en-IN')}` },
      ];
      columns = [
        { key: 'entryDate', label: 'Date' },
        { key: 'txnNumber', label: 'Txn #' },
        { key: 'direction', label: 'IN/OUT' },
        { key: 'category', label: 'Category' },
        { key: 'paymentMode', label: 'Mode' },
        { key: 'partyName', label: 'Party' },
        { key: 'amount', label: 'Amount (₹)', align: 'right' },
      ];
      rows = filteredDb.map((r) => ({
        entryDate: String(r.entry_date || ''),
        txnNumber: String(r.txn_number || ''),
        direction: String(r.direction || ''),
        category: String(r.category || ''),
        paymentMode: String(r.payment_mode || ''),
        partyName: String(r.party_name || r.employee_name || '-'),
        amount: round2(Number(r.amount || 0)),
      }));
      break;
    }

    default: {
      const p2 = buildPhase2ReportData(state, params);
      if (p2) {
        summaryCards = p2.summaryCards;
        columns = p2.columns;
        rows = p2.rows;
      }
      break;
    }
  }

  return {
    reportKey,
    title: getBillerReportTitle(reportKey),
    generatedAt: nowIso,
    filters: {
      date: dateFilter,
      dateFrom: from,
      dateTo: to,
      employeeId: empFilter,
      village: params.village || '',
      shopkeeperQuery: params.shopkeeperQuery || '',
      status: statusFilter,
    },
    summaryCards,
    columns,
    rows,
  };
}

export function registerBillerWorkflowRoutes(app: Express, ctx: BillerWorkflowRouteContext): void {
  const { requireAuth, requireRoles, pushAudit, pushNotif, hasBillerWorkPerm } = ctx;

  // Mount server-side paginated Biller Order Workflow Engine & transition APIs
  registerBillerOrderWorkflowEngineRoutes(app, {
    requireAuth,
    requireRoles,
    pushAudit,
    pushNotif,
  });

  // =========================================================================
  // 1. PACKER HELD/STUCK REASSIGNMENT & RETURN FOR PACKING CORRECTION
  // =========================================================================

  app.post('/api/orders/:id/reassign-packer', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    if (actor.role === 'BILLER') {
      const perm = hasBillerWorkPerm(actor, 'reassignStuckPacking');
      if (!perm.allowed) {
        res.status(403).json({ error: perm.reason });
        return;
      }
    }
    const order = state.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.packedAt || order.packingCompletedAt || ['DELIVERED', 'CANCELLED'].includes(order.status)) {
      res.status(400).json({ error: 'पूर्ण या रद्द ऑर्डर पर पैकर री-असाइन नहीं किया जा सकता।' });
      return;
    }
    const currentPacker = order.packerId ? state.users.find((u) => u.id === order.packerId) : undefined;
    const isHeldOrStuck =
      order.packingPriority === 'HOLD' ||
      Boolean(order.isHoldOrder) ||
      order.packingLockStatus === 'ON_HOLD' ||
      order.packingForwardStatus === 'PENDING_ACCEPTANCE' ||
      order.packingForwardStatus === 'FORWARDED_TO_BILLER' ||
      Boolean(order.forwardedToBiller) ||
      order.status === 'PACKING_IN_PROGRESS' ||
      Boolean(currentPacker && (!currentPacker.status || currentPacker.status !== 'ACTIVE' || currentPacker.isBlocked));
    if (!isHeldOrStuck) {
      res.status(400).json({
        error: 'सामान्य ऑर्डर के लिए मैन्युअल पैकर असाइनमेंट बंद है — केवल Hold, Forwarded या Active/Stuck पैकिंग ऑर्डर ही री-असाइन किए जा सकते हैं।',
      });
      return;
    }

    const targetPackerId = String(req.body?.packerId || '').trim();
    const reason = String(req.body?.reason || '').trim();
    if (!reason) {
      res.status(400).json({ error: 'Stuck/Held पैकिंग री-असाइन करने के लिए कारण (Reason) अनिवार्य है।' });
      return;
    }

    const newPacker = targetPackerId
      ? state.users.find((u) => u.id === targetPackerId && u.role === 'PACKER' && u.status === 'ACTIVE' && !u.isBlocked)
      : undefined;
    if (targetPackerId && !newPacker) {
      res.status(404).json({ error: 'चयनित नया पैकर सक्रिय नहीं है।' });
      return;
    }

    const now = new Date().toISOString();
    const prevName = order.packerName || order.assignedPackerName || 'Unassigned';
    const prevId = order.packerId || order.assignedPackerId;

    if (newPacker) {
      // Transfer atomic SQLite packing lock cleanly so the newly assigned Packer owns the lock immediately
      transferAtomicPackingLock(order.id, prevId, newPacker.id, newPacker.name, true);
      order.assignedPackerId = newPacker.id;
      order.assignedPackerName = newPacker.name;
      order.packerId = newPacker.id;
      order.packerName = newPacker.name;
      order.packerEmployeeId = newPacker.employeeId;
      order.packerLoginId = newPacker.username;
      order.packingLockStatus = 'LOCKED';
      if (!order.packingClaimedAt) order.packingClaimedAt = now;
      if (order.status === 'PENDING_PACKING') order.status = 'PACKING_IN_PROGRESS';
      order.packingForwardStatus = 'ACCEPTED';
      order.forwardedToPackerId = newPacker.id;
      order.forwardedToPackerName = newPacker.name;
      order.packingForwardHistory = [
        ...(order.packingForwardHistory || []),
        {
          id: `pfwd-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          orderId: order.id,
          orderNumber: order.orderNumber,
          fromPackerId: prevId || actor.id,
          fromPackerName: prevName,
          toPackerId: newPacker.id,
          toPackerName: newPacker.name,
          forwardedById: actor.id,
          forwardedByName: actor.name,
          forwardedByRole: actor.role,
          reason: `[Reassigned by ${actor.name}] ${reason}`,
          forwardedAt: now,
        },
      ];
    } else {
      // Release atomic lock back to common Available Orders Inbox while preserving any draft progress
      releasePackingLock(order.id);
      order.assignedPackerId = undefined;
      order.assignedPackerName = undefined;
      order.packerId = undefined;
      order.packerName = undefined;
      order.packerEmployeeId = undefined;
      order.packerLoginId = undefined;
      order.packingLockStatus = 'UNLOCKED';
      order.packingForwardStatus = 'NONE';
      order.forwardedToPackerId = undefined;
      order.forwardedToPackerName = undefined;
      order.status = 'PENDING_PACKING';
    }
    if (order.packingPriority === 'HOLD') order.packingPriority = 'NORMAL';
    order.isHoldOrder = false;
    order.holdReason = undefined;
    order.forwardedToBiller = false;
    order.updatedAt = now;

    order.statusTimeline = [
      ...(order.statusTimeline || []),
      {
        step: 'PACKER_REASSIGNED',
        label: newPacker
          ? `Packing Reassigned: ${prevName} → ${newPacker.name}`
          : `Packing Released Back to Common Packer Inbox (from ${prevName})`,
        timestamp: now,
        actorName: actor.name,
        note: reason,
      },
    ];

    if (prevId) {
      pushNotif(state, {
        title: `Packing Reassigned: ${order.orderNumber}`,
        message: `${actor.name} reassigned order ${order.orderNumber} (${reason}).`,
        hindiMessage: `ऑर्डर ${order.orderNumber} की पैकिंग री-असाइन की गई: ${reason}`,
        type: 'ORDER',
        targetRole: 'PACKER',
        targetUserId: prevId,
        relatedId: order.id,
      });
    }
    if (newPacker) {
      pushNotif(state, {
        title: `Held Packing Assigned: ${order.orderNumber}`,
        message: `${order.retailerName} reassigned to you by ${actor.name}: ${reason}`,
        hindiMessage: `होल्ड ऑर्डर ${order.orderNumber} (${order.retailerName}) की पैकिंग आपको सौंपी गई।`,
        type: 'ORDER',
        targetRole: 'PACKER',
        targetUserId: newPacker.id,
        relatedId: order.id,
      });
    }

    pushAudit(
      state,
      actor,
      'PACKER_ASSIGNED',
      `Reassigned Stuck Packing ${order.orderNumber}`,
      `${prevName} → ${newPacker ? newPacker.name : 'Common Inbox'} | Reason: ${reason}`,
      { relatedId: order.id, reason }
    );
    saveState(state);
    res.json({ order, bootstrap: buildBootstrapForUser(state, actor) });
  });

  app.post('/api/orders/:id/return-for-packing', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    if (actor.role === 'BILLER') {
      const perm = hasBillerWorkPerm(actor, 'packingCorrectionRequest');
      if (!perm.allowed) {
        res.status(403).json({ error: perm.reason });
        return;
      }
    }
    const order = state.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.isMergedChild || ['DELIVERED', 'PARTIALLY_DELIVERED', 'CANCELLED'].includes(order.status) || order.deliveredAt) {
      res.status(409).json({
        error: 'डिलीवर या बंद हो चुके ऑर्डर को पैकिंग सुधार के लिए वापस नहीं भेजा जा सकता (Use Complaint / Shortage / Return process)।',
      });
      return;
    }
    if (order.busyInvoiceNumber && !isAdminRole(actor.role)) {
      res.status(409).json({
        error: `बिल ${order.busyInvoiceNumber} पहले से बन चुका है — पैकिंग सुधार के लिए Admin Approval या Post-Bill Correction का उपयोग करें।`,
      });
      return;
    }
    if (!order.packedAt && !order.packingCompletedAt && order.status !== 'PACKED' && order.status !== 'PENDING_BILLING') {
      res.status(400).json({ error: 'केवल पैक हो चुके ऑर्डर को पैकिंग सुधार के लिए वापस भेजा जा सकता है।' });
      return;
    }
    const reason = String(req.body?.reason || '').trim();
    if (!reason) {
      res.status(400).json({ error: 'पैकिंग सुधार के लिए वापस भेजने का कारण दर्ज करना अनिवार्य है।' });
      return;
    }

    ensureOriginalOrderSnapshot(order);
    const now = new Date().toISOString();
    const prevPackerId = order.packerId;
    const prevPackerName = order.selfPackingByName ? `${order.selfPackingByName} (Self)` : order.packerName;
    const nextVersion = (order.currentOrderVersion || 1) + 1;

    const prevStatus = order.status;
    order.returnedForPackingHistory = [
      ...(order.returnedForPackingHistory || []),
      {
        id: `ret-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        returnedAt: now,
        returnedById: actor.id,
        returnedByName: actor.name,
        reason: prevPackerName ? `${reason} (Previous Packer: ${prevPackerName})` : reason,
        previousStatus: prevStatus,
        packingVersion: nextVersion,
      },
    ];
    order.currentOrderVersion = nextVersion;
    order.status = 'PENDING_PACKING';
    order.correctionRequired = true;
    order.billerPackingReview = undefined;
    order.packedAt = undefined;
    order.packingCompletedAt = undefined;
    order.packingNotes = `${order.packingNotes ? `${order.packingNotes} | ` : ''}[Returned v${nextVersion}: ${reason}]`;
    order.statusTimeline = [
      ...(order.statusTimeline || []),
      {
        step: 'RETURNED_FOR_PACKING_CORRECTION',
        label: `Returned to Packing for Correction by ${actor.name} (v${nextVersion})`,
        timestamp: now,
        actorName: actor.name,
        note: reason,
      },
    ];

    pushNotif(state, {
      title: `Returned for Packing Correction: ${order.orderNumber}`,
      message: `${actor.name} returned ${order.orderNumber} (${order.retailerName}) for packing correction: ${reason}`,
      hindiMessage: `ऑर्डर ${order.orderNumber} पैकिंग सुधार हेतु वापस भेजा गया: ${reason}`,
      type: 'EMERGENCY',
      targetRole: 'PACKER',
      targetUserId: prevPackerId || undefined,
      relatedId: order.id,
    });
    pushAudit(state, actor, 'PACKING_CORRECTION', `Returned for Packing: ${order.orderNumber}`, reason, {
      relatedId: order.id,
      reason,
      version: nextVersion,
    });
    saveState(state);
    res.json({ order, bootstrap: buildBootstrapForUser(state, actor) });
  });

  // =========================================================================
  // 1B. AUTHORIZED BILLER PACKED QUANTITY EDIT (PRESERVES PRIOR PACKER DATA)
  // =========================================================================

  app.patch('/api/biller/orders/:id/packed-items', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const isAdmin = isAdminRole(actor.role);
    if (!isAdmin) {
      const packPerm = hasBillerWorkPerm(actor, 'submitPackingDetails');
      if (!packPerm.allowed) {
        res.status(403).json({
          error: packPerm.reason || 'You are not authorized to edit packed quantities. Request a packing correction instead.',
        });
        return;
      }
    }

    const order = state.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.busyInvoiceNumber || ['DELIVERED', 'PARTIALLY_DELIVERED', 'CANCELLED'].includes(order.status)) {
      res.status(409).json({
        error: 'Cannot edit packed quantities after billing or delivery completion.',
      });
      return;
    }
    if (!order.packedAt && !order.packingCompletedAt && !['PACKED', 'PENDING_BILLING', 'BILLING_IN_PROGRESS'].includes(order.status)) {
      res.status(400).json({ error: 'Only packed orders ready for billing can have packed quantities verified/edited.' });
      return;
    }

    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 3) {
      res.status(400).json({ error: 'A clear reason (at least 3 characters) is required when editing packed quantities.' });
      return;
    }

    const rawEdits = Array.isArray(req.body?.items) ? req.body.items : [];
    if (rawEdits.length === 0) {
      res.status(400).json({ error: 'At least one item update is required.' });
      return;
    }

    ensureOriginalOrderSnapshot(order);
    const now = new Date().toISOString();
    const changes: Array<{
      productId: string;
      productName: string;
      previousPackedQuantity: number;
      newPackedQuantity: number;
      orderedQuantity: number;
      previousStatus?: string;
      newStatus?: string;
    }> = [];

    for (const edit of rawEdits) {
      const pid = String(edit?.productId || '').trim();
      const target = order.items.find((it) => it.productId === pid);
      if (!target) continue;

      const parsedQty = Number(edit?.packedQuantity);
      if (!Number.isFinite(parsedQty) || parsedQty < 0) {
        res.status(400).json({ error: `Invalid packed quantity for ${target.productName}.` });
        return;
      }

      const orderedQty = target.addedDuringPacking ? 0 : (target.originalQuantity ?? target.quantity);
      const prevPacked = target.removedDuringPacking ? 0 : (target.packedQuantity ?? target.quantity);
      const prevStatus = target.packingStatus;
      const requestedStatus = edit?.packingStatus as OrderItem['packingStatus'] | undefined;
      const note = typeof edit?.remarks === 'string' ? edit.remarks.trim() : undefined;

      if (target.originalQuantity === undefined && !target.addedDuringPacking) {
        target.originalQuantity = target.quantity;
      }

      const nextStatus: OrderItem['packingStatus'] =
        requestedStatus ||
        (parsedQty === 0 && orderedQty > 0
          ? prevStatus === 'OUT_OF_STOCK'
            ? 'OUT_OF_STOCK'
            : 'REMOVED'
          : parsedQty < orderedQty
          ? 'SHORT'
          : 'PACKED');

      const changed =
        prevPacked !== parsedQty ||
        (requestedStatus && requestedStatus !== prevStatus) ||
        (note !== undefined && note !== (target.packerNotes || ''));

      if (changed) {
        target.packedQuantity = parsedQty;
        target.removedDuringPacking = parsedQty === 0 && orderedQty > 0 && nextStatus === 'REMOVED';
        target.packingStatus = nextStatus;
        target.shortQuantity = orderedQty > parsedQty ? orderedQty - parsedQty : 0;
        target.extraQuantity = parsedQty > orderedQty ? parsedQty - orderedQty : 0;
        target.billerModifiedQty = parsedQty;
        target.billerModifiedAt = now;
        target.billerModifiedBy = actor.name;
        target.quantityChangeReason = note || reason;
        target.quantityChangedBy = actor.name;
        target.quantityChangedAt = now;
        if (note !== undefined && note.length > 0) {
          target.packerNotes = note;
        }
        target.total = Math.round(parsedQty * (target.rate || 0) * 100) / 100;

        changes.push({
          productId: target.productId,
          productName: target.productName,
          previousPackedQuantity: prevPacked,
          newPackedQuantity: parsedQty,
          orderedQuantity: orderedQty,
          previousStatus: prevStatus,
          newStatus: nextStatus,
        });
      }
    }

    if (changes.length === 0) {
      res.status(400).json({ error: 'No quantity or status changes were detected.' });
      return;
    }

    order.billerPackedQtyEditHistory = [
      ...(order.billerPackedQtyEditHistory || []),
      {
        id: `bqedit-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        editedAt: now,
        editedById: actor.id,
        editedByName: actor.name,
        reason,
        changes,
      },
    ];
    order.subtotal = Math.round(order.items.reduce((s, it) => s + (it.total || 0), 0) * 100) / 100;
    order.totalAmount = Math.max(0, Math.round((order.subtotal - (order.schemeDiscount || 0) + (order.taxAmount || 0)) * 100) / 100);
    // Reset prior approval if quantities changed so Biller explicitly re-approves
    order.billerPackingReview = undefined;
    order.updatedDuringPacking = true;
    order.statusTimeline = [
      ...(order.statusTimeline || []),
      {
        step: 'BILLER_PACKED_QTY_EDITED',
        label: `Packed Quantities Edited by ${actor.name} (${changes.length} item${changes.length > 1 ? 's' : ''})`,
        timestamp: now,
        actorName: actor.name,
        note: reason,
      },
    ];

    pushAudit(
      state,
      actor,
      'PACKING_MODIFICATION',
      `Edited Packed Qty: ${order.orderNumber}`,
      `${changes.map((c) => `${c.productName}: ${c.previousPackedQuantity}→${c.newPackedQuantity}`).join(', ')} | Reason: ${reason}`,
      { relatedId: order.id, reason, changesCount: changes.length }
    );
    saveState(state);
    const discrepancySummary = analyzeOrderPackingDiscrepancies(order);
    res.json({ order, discrepancySummary, bootstrap: buildBootstrapForUser(state, actor) });
  });

  // =========================================================================
  // 1C. APPROVE PACKING FOR BILLING (ENFORCES DISCREPANCY GATE + OVERRIDE)
  // =========================================================================

  app.post('/api/biller/orders/:id/approve-packing', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const order = state.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (!order.packedAt && !order.packingCompletedAt && !['PACKED', 'PENDING_BILLING', 'BILLING_IN_PROGRESS'].includes(order.status)) {
      res.status(400).json({ error: 'Only packed orders can be approved for billing.' });
      return;
    }

    const summary = analyzeOrderPackingDiscrepancies(order);
    const authorizedOverride = Boolean(req.body?.authorizedOverride);
    const overrideReason = String(req.body?.overrideReason || '').trim();
    const note = String(req.body?.note || '').trim();

    if (order.correctionRequired) {
      res.status(409).json({
        error: 'Packing correction is currently pending on this order. Wait for Packer resubmission before approving.',
        requiresOverride: false,
        discrepancies: summary.discrepancies,
      });
      return;
    }

    if (summary.discrepancies.length > 0) {
      if (!authorizedOverride) {
        res.status(409).json({
          error: `${summary.discrepancies.length} unresolved packing discrepancy item(s) found. Resolve them, request packing correction, or use an authorized override with a mandatory reason.`,
          requiresOverride: true,
          discrepancies: summary.discrepancies,
        });
        return;
      }

      const canOverride =
        isAdminRole(actor.role) ||
        (hasBillerWorkPerm(actor, 'directBilling').allowed && hasBillerWorkPerm(actor, 'createBusyInvoiceRef').allowed);
      if (!canOverride) {
        res.status(403).json({
          error: 'You are not authorized to override packing discrepancies. Please request a packing correction or ask Admin.',
        });
        return;
      }

      if (overrideReason.length < 5) {
        res.status(400).json({
          error: 'An explicit override reason (at least 5 characters) is mandatory when approving with packing discrepancies.',
        });
        return;
      }
    }

    const now = new Date().toISOString();
    const currentVersion = order.currentOrderVersion || 1;
    order.billerPackingReview = {
      reviewedAt: now,
      reviewedById: actor.id,
      reviewedByName: actor.name,
      approved: true,
      overrideUsed: summary.discrepancies.length > 0 && authorizedOverride,
      overrideReason: summary.discrepancies.length > 0 ? overrideReason : undefined,
      discrepancyCountAtApproval: summary.discrepancies.length,
      packingVersion: currentVersion,
    };
    order.billerPackingDiffApprovalStatus = 'APPROVED';
    order.billerPackingDiffApprovedBy = actor.name;
    order.billerPackingDiffApprovedAt = now;
    order.billerPackingDiffApprovalNote =
      summary.discrepancies.length > 0
        ? `Override Approved: ${overrideReason}`
        : note || 'All packed items verified and approved for billing';

    order.statusTimeline = [
      ...(order.statusTimeline || []),
      {
        step: summary.discrepancies.length > 0 ? 'PACKING_OVERRIDE_APPROVED' : 'PACKING_VERIFIED_FOR_BILLING',
        label:
          summary.discrepancies.length > 0
            ? `Packing Discrepancy Override Approved by ${actor.name}`
            : `Packing Verified & Approved for Billing by ${actor.name}`,
        timestamp: now,
        actorName: actor.name,
        note: summary.discrepancies.length > 0 ? overrideReason : note || `${order.items.length} items verified`,
      },
    ];

    pushAudit(
      state,
      actor,
      'PACKING_MODIFICATION',
      summary.discrepancies.length > 0
        ? `Packing Discrepancy Override: ${order.orderNumber}`
        : `Approved Packing: ${order.orderNumber}`,
      summary.discrepancies.length > 0
        ? `Overrode ${summary.discrepancies.length} discrepancy item(s). Reason: ${overrideReason}`
        : `Verified ${order.items.length} items with 0 discrepancies.`,
      {
        relatedId: order.id,
        overrideUsed: summary.discrepancies.length > 0,
        overrideReason: summary.discrepancies.length > 0 ? overrideReason : undefined,
        discrepancyCount: summary.discrepancies.length,
      }
    );

    saveState(state);
    const updatedSummary = analyzeOrderPackingDiscrepancies(order);
    res.json({ order, discrepancySummary: updatedSummary, bootstrap: buildBootstrapForUser(state, actor) });
  });

  // =========================================================================
  // 2. PERMANENT BILL REGISTER QUERY
  // =========================================================================

  app.get('/api/biller/bills', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const state = loadState();
    const bills = syncBillRegisterForState(state);
    const q = String(req.query.search || '').trim().toLowerCase();
    const date = String(req.query.date || '').trim();
    const from = String(req.query.from || '').trim();
    const to = String(req.query.to || '').trim();
    const retailerId = String(req.query.retailerId || '').trim();
    const village = String(req.query.village || '').trim().toLowerCase();
    const invoiceNumber = String(req.query.invoiceNumber || '').trim().toLowerCase();
    const salesmanId = String(req.query.salesmanId || '').trim();
    const packerId = String(req.query.packerId || '').trim();
    const paymentStatus = String(req.query.paymentStatus || '').trim().toUpperCase();
    const deliveryStatus = String(req.query.deliveryStatus || '').trim().toUpperCase();
    const minAmount = req.query.minAmount !== undefined && req.query.minAmount !== '' ? Number(req.query.minAmount) : undefined;
    const maxAmount = req.query.maxAmount !== undefined && req.query.maxAmount !== '' ? Number(req.query.maxAmount) : undefined;

    const filtered = bills.filter((b) => {
      if (date && b.invoiceDate !== date) return false;
      if (from && b.invoiceDate < from) return false;
      if (to && b.invoiceDate > to) return false;
      if (retailerId && b.retailerId !== retailerId) return false;
      if (village && !b.village.toLowerCase().includes(village)) return false;
      if (invoiceNumber && !b.invoiceNumber.toLowerCase().includes(invoiceNumber)) return false;
      if (salesmanId && b.salesmanId !== salesmanId) return false;
      if (packerId && b.packerId !== packerId) return false;
      if (paymentStatus && paymentStatus !== 'ALL' && b.paymentStatus !== paymentStatus) return false;
      if (deliveryStatus && deliveryStatus !== 'ALL' && b.deliveryStatus !== deliveryStatus) return false;
      if (minAmount !== undefined && Number.isFinite(minAmount) && b.invoiceAmount < minAmount) return false;
      if (maxAmount !== undefined && Number.isFinite(maxAmount) && b.invoiceAmount > maxAmount) return false;
      if (
        q &&
        !b.invoiceNumber.toLowerCase().includes(q) &&
        !b.orderNumber.toLowerCase().includes(q) &&
        !b.shopName.toLowerCase().includes(q) &&
        !b.village.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    res.json({
      bills: filtered,
      summary: {
        count: filtered.length,
        totalAmount: round2(filtered.reduce((s, b) => s + b.invoiceAmount, 0)),
        totalOutstanding: round2(filtered.reduce((s, b) => s + b.outstandingAmount, 0)),
      },
    });
  });

  // =========================================================================
  // 3. SHOPKEEPER ACCOUNT ADJUSTMENTS (DISCOUNT / CREDIT / DEBIT / LESS-ADD)
  // =========================================================================

  app.get('/api/biller/account-adjustments', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const retailerId = req.query.retailerId ? String(req.query.retailerId) : undefined;
    res.json({ adjustments: listAccountAdjustments(retailerId) });
  });

  app.post('/api/biller/account-adjustments', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    if (actor.role === 'BILLER') {
      const perm = hasBillerWorkPerm(actor, 'createAccountAdjustment');
      if (!perm.allowed) {
        res.status(403).json({ error: perm.reason });
        return;
      }
    }

    const b = req.body || {};
    const retailerId = String(b.retailerId || '').trim();
    const adjustmentType = String(b.adjustmentType || '').toUpperCase() as AccountAdjustmentType;
    const amount = round2(Number(b.amount || 0));
    const reason = String(b.reason || '').trim();
    const referenceInvoice = b.referenceInvoice ? String(b.referenceInvoice).trim() : undefined;
    const idempotencyKey = b.idempotencyKey ? String(b.idempotencyKey).trim() : undefined;
    const validTypes: AccountAdjustmentType[] = ['DISCOUNT', 'CREDIT_NOTE', 'AMOUNT_LESS', 'AMOUNT_ADD', 'APPROVED_CORRECTION', 'OTHER'];

    if (!retailerId || !validTypes.includes(adjustmentType)) {
      res.status(400).json({ error: 'दुकानदार और सही समायोजन प्रकार चुनना अनिवार्य है।' });
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'समायोजन राशि 0 से अधिक होनी चाहिए।' });
      return;
    }
    if (!reason) {
      res.status(400).json({ error: 'खाता समायोजन के लिए कारण (Reason) अनिवार्य है।' });
      return;
    }
    const retailer = state.retailers.find((r) => r.id === retailerId);
    if (!retailer) {
      res.status(404).json({ error: 'Shopkeeper not found.' });
      return;
    }

    const existing = listAccountAdjustments(retailerId);
    if (idempotencyKey && existing.some((e) => e.idempotencyKey === idempotencyKey)) {
      res.status(409).json({ error: 'यह समायोजन अनुरोध पहले ही सबमिट हो चुका है (Duplicate Blocked)।' });
      return;
    }
    const nowMs = Date.now();
    const dupRecent = existing.find(
      (e) =>
        e.adjustmentType === adjustmentType &&
        e.amount === amount &&
        e.reason.toLowerCase() === reason.toLowerCase() &&
        nowMs - Date.parse(e.createdAt) < 60_000
    );
    if (dupRecent) {
      res.status(409).json({ error: `समान राशि ₹${amount} और कारण का समायोजन कुछ सेकंड पहले दर्ज हुआ है।` });
      return;
    }

    const summary = calculateShopkeeperOutstanding(state, retailerId);
    const previousOutstanding = summary.currentOutstanding;
    const direction =
      adjustmentType === 'AMOUNT_ADD' ||
      ((adjustmentType === 'APPROVED_CORRECTION' || adjustmentType === 'OTHER') && String(b.direction || '').toUpperCase() === 'ADD')
        ? 'ADD'
        : 'LESS';
    const newOutstanding = round2(
      direction === 'ADD' ? previousOutstanding + amount : Math.max(0, previousOutstanding - amount)
    );

    const limit = Number(state.companySettings.accountAdjustmentApprovalLimit ?? 2000);
    const needsAdminApproval = !isAdminRole(actor.role) && amount > limit;
    const now = new Date().toISOString();
    const adjNumber = nextFinancialYearReceiptNumber('MI/DLR');

    const record: AccountAdjustmentRecord = {
      id: `aadj-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      adjustmentNumber: adjNumber,
      idempotencyKey,
      retailerId: retailer.id,
      shopName: retailer.shopName,
      adjustmentType,
      amount,
      previousOutstanding,
      newOutstanding: needsAdminApproval ? previousOutstanding : newOutstanding,
      reason,
      referenceInvoice,
      approvalStatus: needsAdminApproval ? 'PENDING_ADMIN_APPROVAL' : 'AUTO_APPLIED',
      createdById: actor.id,
      createdByName: actor.name,
      createdByRole: actor.role,
      createdAt: now,
    };

    if (!needsAdminApproval) {
      const noteType: CreditDebitNote['type'] = direction === 'ADD' ? 'DEBIT_NOTE' : 'CREDIT_NOTE';
      const note: CreditDebitNote = {
        id: `cdn-${record.id}`,
        noteNumber: adjNumber,
        type: noteType,
        noteType,
        retailerId: retailer.id,
        retailerName: retailer.shopName,
        invoiceNumber: referenceInvoice,
        amount,
        reason: `[${adjustmentType}] ${reason}`,
        status: 'APPLIED',
        createdBy: actor.name,
        createdById: actor.id,
        createdByName: actor.name,
        approvedBy: actor.name,
        approvedAt: now,
        createdAt: now,
      };
      state.creditDebitNotes.unshift(note);
      record.newOutstanding = syncRetailerOutstandingFromLedger(state, retailer.id);
      syncBillRegisterForState(state);
    }

    insertAccountAdjustmentRow(record);

    const shopUser = state.users.find((u) => u.role === 'RETAILER' && u.retailerId === retailer.id);
    if (needsAdminApproval) {
      pushNotif(state, {
        title: `Account Adjustment Approval Needed: ${retailer.shopName}`,
        message: `${actor.name} submitted ${adjustmentType} ₹${amount} (> ₹${limit} limit): ${reason}`,
        hindiMessage: `${retailer.shopName} पर ₹${amount} खाता समायोजन Admin अनुमोदन हेतु लंबित है।`,
        type: 'PAYMENT',
        targetRole: 'ADMIN',
        relatedId: record.id,
      });
    } else if (shopUser) {
      pushNotif(state, {
        title: `Account Adjusted (${adjNumber}): ₹${amount}`,
        message: `${adjustmentType} ₹${amount} applied. Updated Outstanding: ₹${record.newOutstanding.toLocaleString('en-IN')}.`,
        hindiMessage: `आपके खाते में ${adjustmentType} ₹${amount} का समायोजन हुआ। नया बकाया: ₹${record.newOutstanding.toLocaleString('en-IN')}।`,
        type: 'PAYMENT',
        targetRole: 'RETAILER',
        targetUserId: shopUser.id,
        relatedId: record.id,
      });
    }

    pushAudit(
      state,
      actor,
      'BALANCE_ADJUST',
      `Account Adjustment ${adjNumber}: ${retailer.shopName}`,
      `${adjustmentType} ₹${amount} (${previousOutstanding} → ${record.newOutstanding}) | ${record.approvalStatus} | ${reason}`,
      { relatedId: record.id, amount, reason }
    );
    saveState(state);
    res.status(201).json({ adjustment: record, previewNewOutstanding: newOutstanding, bootstrap: buildBootstrapForUser(state, actor) });
  });

  app.post('/api/biller/account-adjustments/:id/review', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const record = listAccountAdjustments().find((a) => a.id === req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Account adjustment record not found.' });
      return;
    }
    if (record.approvalStatus !== 'PENDING_ADMIN_APPROVAL') {
      res.status(409).json({ error: `Adjustment already finalized (${record.approvalStatus}).` });
      return;
    }
    const action = String(req.body?.action || '').toUpperCase() === 'REJECT' ? 'REJECT' : 'APPROVE';
    const reviewReason = String(req.body?.reason || '').trim();
    if (action === 'REJECT' && !reviewReason) {
      res.status(400).json({ error: 'Reject करने के लिए कारण अनिवार्य है।' });
      return;
    }

    const now = new Date().toISOString();
    record.reviewedById = actor.id;
    record.reviewedByName = actor.name;
    record.reviewedAt = now;
    record.reviewReason = reviewReason || (action === 'APPROVE' ? 'Approved by Admin' : 'Rejected');

    if (action === 'APPROVE') {
      const currentDue = calculateShopkeeperOutstanding(state, record.retailerId).currentOutstanding;
      record.previousOutstanding = currentDue;
      const isAdd = record.adjustmentType === 'AMOUNT_ADD';
      const noteType: CreditDebitNote['type'] = isAdd ? 'DEBIT_NOTE' : 'CREDIT_NOTE';
      const note: CreditDebitNote = {
        id: `cdn-${record.id}`,
        noteNumber: record.adjustmentNumber,
        type: noteType,
        noteType,
        retailerId: record.retailerId,
        retailerName: record.shopName,
        invoiceNumber: record.referenceInvoice,
        amount: record.amount,
        reason: `[${record.adjustmentType}] ${record.reason}`,
        status: 'APPLIED',
        createdBy: record.createdByName,
        createdById: record.createdById,
        createdByName: record.createdByName,
        approvedBy: actor.name,
        approvedAt: now,
        createdAt: now,
      };
      state.creditDebitNotes.unshift(note);
      record.newOutstanding = syncRetailerOutstandingFromLedger(state, record.retailerId);
      record.approvalStatus = 'APPROVED';
      syncBillRegisterForState(state);

      const shopUser = state.users.find((u) => u.role === 'RETAILER' && u.retailerId === record.retailerId);
      if (shopUser) {
        pushNotif(state, {
          title: `Account Adjustment Approved: ₹${record.amount}`,
          message: `Updated Outstanding: ₹${record.newOutstanding.toLocaleString('en-IN')}.`,
          hindiMessage: `आपका ₹${record.amount} खाता समायोजन स्वीकृत हो गया। नया बकाया: ₹${record.newOutstanding.toLocaleString('en-IN')}।`,
          type: 'PAYMENT',
          targetRole: 'RETAILER',
          targetUserId: shopUser.id,
          relatedId: record.id,
        });
      }
    } else {
      record.approvalStatus = 'REJECTED';
    }

    updateAccountAdjustmentRow(record);
    pushAudit(
      state,
      actor,
      'ADMIN_APPROVAL',
      `Account Adjustment ${action}: ${record.adjustmentNumber}`,
      `${record.shopName} ₹${record.amount} — ${record.reviewReason}`,
      { relatedId: record.id }
    );
    saveState(state);
    res.json({ adjustment: record, bootstrap: buildBootstrapForUser(state, actor) });
  });

  // =========================================================================
  // 4. PRODUCT STOCK ADJUSTMENTS (IMMUTABLE AUDIT + SIGN CONVENTION)
  // =========================================================================

  app.get('/api/biller/stock-adjustments', requireAuth, requireRoles('ADMIN', 'BILLER'), (_req: AuthedRequest, res: Response) => {
    res.json({ stockAdjustments: listStockAdjustments(250) });
  });

  app.post('/api/biller/stock-adjustments', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const b = req.body || {};
    const productId = String(b.productId || '').trim();
    const adjustmentType = String(b.adjustmentType || '').toUpperCase() === 'ADD' ? 'ADD' : 'LESS';
    const unitMode = String(b.unitMode || 'PCS').toUpperCase() === 'CS' ? 'CS' : 'PCS';
    const rawQty = round2(Number(b.quantityUnits || 0));
    const reason = String(b.reason || '').trim();
    const referenceNote = b.referenceNote ? String(b.referenceNote).trim() : undefined;

    if (actor.role === 'BILLER') {
      const basePerm = hasBillerWorkPerm(actor, 'adjustStock');
      const dirPerm = hasBillerWorkPerm(actor, adjustmentType === 'ADD' ? 'stockIncrease' : 'stockDecrease');
      if (!basePerm.allowed || !dirPerm.allowed) {
        res.status(403).json({
          error: !dirPerm.allowed
            ? dirPerm.reason || `स्टॉक ${adjustmentType === 'ADD' ? 'बढ़ाने (Increase)' : 'घटाने (Decrease)'} की अनुमति Admin द्वारा बंद है।`
            : basePerm.reason,
        });
        return;
      }
    }

    if (!productId || !Number.isFinite(rawQty) || rawQty <= 0 || !reason) {
      res.status(400).json({ error: 'प्रोडक्ट, मात्रा (> 0) और कारण (Reason) अनिवार्य हैं।' });
      return;
    }

    const prod = state.products.find((p) => p.id === productId);
    if (!prod) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const cpFactor = Math.max(1, Number(prod.casePack || 1));
    const quantityUnits = unitMode === 'CS' ? round2(rawQty * cpFactor) : rawQty;

    const beforeRecalc = recalcProductStockFields(prod);
    const previousUnits = Number(beforeRecalc.currentAvailableUnits ?? 0);
    if (adjustmentType === 'LESS' && previousUnits - quantityUnits < 0) {
      res.status(400).json({
        error: `स्टॉक 0 से कम (Negative) नहीं हो सकता (उपलब्ध स्टॉक: ${previousUnits} ${prod.unit}, घटाने की मात्रा: ${quantityUnits} ${prod.unit})।`,
      });
      return;
    }

    // IMPORTANT sign convention in recalcProductStockFields:
    // currentAvailable = opening + received + returns - sold - adjusted - damaged
    // So LESS adds +quantityUnits to adjustedUnits; ADD subtracts quantityUnits from adjustedUnits.
    prod.adjustedUnits = round2(
      Number(prod.adjustedUnits ?? 0) + (adjustmentType === 'LESS' ? quantityUnits : -quantityUnits)
    );
    Object.assign(prod, recalcProductStockFields(prod));
    const newUnits = Number(prod.currentAvailableUnits ?? 0);
    const now = new Date().toISOString();
    const adjNumber = nextFinancialYearReceiptNumber('MI/SI');

    const record: StockAdjustmentRecord = {
      id: `sadj-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      adjustmentNumber: adjNumber,
      productId: prod.id,
      productName: prod.name,
      adjustmentType,
      quantityUnits,
      previousUnits,
      newUnits,
      reason,
      referenceNote,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role,
      createdAt: now,
    };
    insertStockAdjustmentRow(record);

    const cp = Math.max(1, Number(prod.casePack || 1));
    state.stockLedger.unshift({
      id: `sl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      productId: prod.id,
      productName: prod.name,
      changeType: 'ADJUSTMENT',
      deltaCases: Number(((adjustmentType === 'ADD' ? quantityUnits : -quantityUnits) / cp).toFixed(2)),
      balanceAfterCases: Number(prod.stockCases ?? 0),
      godown: prod.godownLocation || 'Main Godown',
      referenceId: adjNumber,
      actorName: actor.name,
      reason: `[${adjustmentType} ${quantityUnits} ${prod.unit}] ${reason}`,
      timestamp: now,
    });

    pushAudit(
      state,
      actor,
      'STOCK_ADJUST',
      `Stock ${adjustmentType}: ${prod.name}`,
      `${adjNumber}: ${previousUnits} → ${newUnits} ${prod.unit} | Reason: ${reason}`,
      { relatedId: prod.id, reason }
    );
    saveState(state);

    const canSeeCost =
      isAdminRole(actor.role) || (actor.role === 'BILLER' && actor.billerPermissions?.viewProfitAndLoss === true);
    const safeProd = canSeeCost
      ? prod
      : { ...prod, purchaseRate: 0, weightedAvgPurchaseRate: undefined, lastPurchaseRate: undefined, stockValuation: undefined };

    res.status(201).json({ adjustment: record, product: safeProd, bootstrap: buildBootstrapForUser(state, actor) });
  });

  // =========================================================================
  // 5. COMPANY-WISE & PRODUCT-WISE CUSTOM SORTING
  // =========================================================================

  app.put('/api/sorting/companies', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    if (state.companySettings.sortSequenceLocked && !isAdminRole(actor.role)) {
      const ov = hasBillerWorkPerm(actor, 'overrideSortLock');
      if (!ov.allowed) {
        res.status(403).json({ error: 'Admin ने Company/Product Sort Order को लॉक किया हुआ है (Override Lock आवश्यक)।' });
        return;
      }
    }

    const orderedIds: string[] = Array.isArray(req.body?.orderedCompanyIds)
      ? req.body.orderedCompanyIds.map(String)
      : [];
    const items: Array<{ id: string; displayOrder: number }> = Array.isArray(req.body?.items)
      ? req.body.items
      : orderedIds.map((id, idx) => ({ id, displayOrder: idx + 1 }));

    if (items.length === 0) {
      res.status(400).json({ error: 'Sorting order list is required.' });
      return;
    }

    const orderMap = new Map<string, number>();
    items.forEach((it, idx) => {
      orderMap.set(String(it.id), Number.isFinite(Number(it.displayOrder)) ? Number(it.displayOrder) : idx + 1);
    });

    const now = new Date().toISOString();
    (state.companies || []).forEach((c) => {
      if (orderMap.has(c.id)) {
        c.displayOrder = orderMap.get(c.id)!;
        c.updatedAt = now;
        c.updatedBy = actor.name;
        syncCompanyRow(c);
        state.companyDisplaySettings.forEach((cd) => {
          if (cd.companyName.trim().toLowerCase() === c.name.trim().toLowerCase()) {
            cd.displayOrder = c.displayOrder!;
          }
        });
      }
    });

    pushAudit(state, actor, 'PRODUCT_MASTER', 'Updated Company Custom Sort Order', `${items.length} companies reordered`, {
      module: 'SORTING',
    });
    saveState(state);
    res.json({ bootstrap: buildBootstrapForUser(state, actor) });
  });

  app.put('/api/sorting/products', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    if (state.companySettings.sortSequenceLocked && !isAdminRole(actor.role)) {
      const ov = hasBillerWorkPerm(actor, 'overrideSortLock');
      if (!ov.allowed) {
        res.status(403).json({ error: 'Admin ने Company/Product Sort Order को लॉक किया हुआ है (Override Lock आवश्यक)।' });
        return;
      }
    }

    const orderedIds: string[] = Array.isArray(req.body?.orderedProductIds)
      ? req.body.orderedProductIds.map(String)
      : [];
    const items: Array<{ id: string; displayOrder: number }> = Array.isArray(req.body?.items)
      ? req.body.items
      : orderedIds.map((id, idx) => ({ id, displayOrder: idx + 1 }));

    if (items.length === 0) {
      res.status(400).json({ error: 'Product sorting list is required.' });
      return;
    }

    const orderMap = new Map<string, number>();
    items.forEach((it, idx) => {
      orderMap.set(String(it.id), Number.isFinite(Number(it.displayOrder)) ? Number(it.displayOrder) : idx + 1);
    });

    // Pure displayOrder update — never modifies SKU, stock, prices, or invoices
    state.products.forEach((p) => {
      if (orderMap.has(p.id)) {
        p.displayOrder = orderMap.get(p.id)!;
      }
    });

    pushAudit(
      state,
      actor,
      'PRODUCT_MASTER',
      `Updated Product Sort Order${req.body?.companyName ? ` (${req.body.companyName})` : ''}`,
      `${items.length} products reordered without altering SKU/stock/rates`,
      { module: 'SORTING' }
    );
    saveState(state);
    res.json({ bootstrap: buildBootstrapForUser(state, actor) });
  });

  app.post('/api/sorting/lock', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const locked = Boolean(req.body?.locked);
    state.companySettings.sortSequenceLocked = locked;
    pushAudit(state, actor, 'PERMISSION_UPDATE', `Company/Product Sort Sequence ${locked ? 'Locked' : 'Unlocked'}`, `sortSequenceLocked=${locked}`);
    saveState(state);
    res.json({ sortSequenceLocked: locked, bootstrap: buildBootstrapForUser(state, actor) });
  });

  // =========================================================================
  // 6. ALL 20 NAMED BILLER REPORTS + PERMANENT REPORT HISTORY ARCHIVE
  // =========================================================================

  app.get('/api/reports/biller-suite', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const reportKey = String(req.query.reportKey || 'DAILY_SALES_BILLING').toUpperCase() as BillerReportKey;
    const data = buildBillerSuiteReportData(state, actor, {
      reportKey,
      date: req.query.date ? String(req.query.date) : undefined,
      dateFrom: req.query.dateFrom ? String(req.query.dateFrom) : undefined,
      dateTo: req.query.dateTo ? String(req.query.dateTo) : undefined,
      employeeId: req.query.employeeId ? String(req.query.employeeId) : undefined,
      village: req.query.village ? String(req.query.village) : undefined,
      shopkeeperQuery: req.query.shopkeeperQuery ? String(req.query.shopkeeperQuery) : undefined,
      orderNumber: req.query.orderNumber ? String(req.query.orderNumber) : undefined,
      status: req.query.status ? String(req.query.status) : undefined,
    });
    res.json({ report: data });
  });

  app.post('/api/reports/biller-suite/archive', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (actor.role === 'BILLER' && actor.billerPermissions?.viewReportHistory === false) {
      res.status(403).json({ error: 'Report History permission is disabled by Admin.' });
      return;
    }
    const state = loadState();
    const b = req.body || {};
    const reportKey = String(b.reportKey || 'DAILY_SALES_BILLING').toUpperCase() as BillerReportKey;
    const reportDate = String(b.date || b.dateTo || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const data = buildBillerSuiteReportData(state, actor, {
      reportKey,
      date: b.date ? String(b.date) : undefined,
      dateFrom: b.dateFrom ? String(b.dateFrom) : undefined,
      dateTo: b.dateTo ? String(b.dateTo) : undefined,
      employeeId: b.employeeId ? String(b.employeeId) : undefined,
      village: b.village ? String(b.village) : undefined,
      shopkeeperQuery: b.shopkeeperQuery ? String(b.shopkeeperQuery) : undefined,
      status: b.status ? String(b.status) : undefined,
    });

    const totalCash = round2(
      state.payments
        .filter((p) => p.status === 'VERIFIED' && p.mode === 'CASH' && (p.paymentDate || p.timestamp).slice(0, 10) === reportDate)
        .reduce((s, p) => s + p.amount, 0)
    );
    const totalOnline = round2(
      state.payments
        .filter((p) => p.status === 'VERIFIED' && p.mode !== 'CASH' && (p.paymentDate || p.timestamp).slice(0, 10) === reportDate)
        .reduce((s, p) => s + p.amount, 0)
    );

    const saved = upsertSavedReport({
      reportType: 'BILLER_SUITE_REPORT',
      title: `${data.title} — ${reportDate}`,
      reportDate,
      employeeId: b.employeeId ? String(b.employeeId) : actor.id,
      employeeName: actor.name,
      generatedById: actor.id,
      generatedByName: actor.name,
      totalCash,
      totalOnline,
      totalExpenses: 0,
      closingBalance: totalCash,
      verificationStatus: 'VERIFIED',
      payload: data as unknown as Record<string, unknown>,
      isLocked: true,
    });

    pushAudit(state, actor, 'BULK_ACTION', `Archived Report: ${data.title}`, `Ref: ${saved.reportNumber} (${data.rows.length} rows)`, {
      relatedId: saved.id,
    });
    saveState(state);
    res.status(201).json({ savedReport: saved, report: data });
  });

  // =========================================================================
  // 6. EMPLOYEE-WISE DAILY CLOSING FINALIZATION (LINKED TO RECEIPT VERIFICATION)
  // =========================================================================
  app.post('/api/biller/daily-closing/finalize-employee', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    if (actor.role === 'BILLER') {
      const perm = hasBillerWorkPerm(actor, 'verifyDailyCollectionClosing');
      if (!perm.allowed) {
        res.status(403).json({ error: perm.reason });
        return;
      }
    }
    const b = req.body || {};
    const employeeId = String(b.employeeId || '').trim();
    const employeeRole = String(b.employeeRole || '').toUpperCase() === 'DELIVERY_BOY' ? 'DELIVERY_BOY' : 'SALESMAN';
    const closingDate = String(b.closingDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const allowPartialClosing = Boolean(b.allowPartialClosing);
    const remarks = b.remarks ? String(b.remarks).trim() : '';

    if (!employeeId) {
      res.status(400).json({ error: 'Employee ID is required.' });
      return;
    }
    const emp = state.users.find((u) => u.id === employeeId);
    if (!emp) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }

    const now = new Date().toISOString();
    const isSameDay = (ts?: string) => Boolean(ts && ts.slice(0, 10) === closingDate);

    // Gather all receipts for this employee on closingDate
    const receipts: Array<{
      id: string;
      sourceType: 'SALESMAN' | 'DELIVERY';
      receiptNumber: string;
      retailerName: string;
      mode: string;
      declaredAmount: number;
      actualCashReceived?: number;
      shortExcessAmount?: number;
      verificationStatus: string;
      chequeStatus?: string;
    }> = [];

    if (employeeRole === 'SALESMAN') {
      state.salesmanCollectionEntries
        .filter((sc) => sc.salesmanId === employeeId && (sc.collectionDate === closingDate || isSameDay(sc.collectedAt)))
        .forEach((sc) => {
          receipts.push({
            id: sc.id,
            sourceType: 'SALESMAN',
            receiptNumber: sc.receiptNumber,
            retailerName: sc.retailerName,
            mode: sc.mode,
            declaredAmount: Number(sc.amount || 0),
            actualCashReceived: sc.actualCashReceived,
            shortExcessAmount: sc.shortExcessAmount,
            verificationStatus: sc.verificationStatus,
            chequeStatus: sc.chequeStatus,
          });
        });
    } else {
      state.deliveryCollectionEntries
        .filter((dc) => dc.deliveryBoyId === employeeId && isSameDay(dc.collectedAt))
        .forEach((dc) => {
          receipts.push({
            id: dc.id,
            sourceType: 'DELIVERY',
            receiptNumber: dc.receiptNumber || dc.id,
            retailerName: dc.retailerName,
            mode: dc.method,
            declaredAmount: Number(dc.amountCollected || 0),
            actualCashReceived: dc.actualCashReceived,
            shortExcessAmount: dc.shortExcessAmount,
            verificationStatus: dc.verificationStatus || 'PENDING_VERIFICATION',
            chequeStatus: dc.chequeStatus,
          });
        });
    }

    const isCash = (m: string) => m === 'CASH';
    const isCheque = (m: string) => m === 'CHEQUE';
    const isOnline = (m: string) => !isCash(m) && !isCheque(m);

    const totalCashDeclared = round2(receipts.filter((r) => isCash(r.mode)).reduce((s, r) => s + r.declaredAmount, 0));
    const totalCashVerified = round2(
      receipts
        .filter((r) => isCash(r.mode) && r.verificationStatus === 'VERIFIED')
        .reduce((s, r) => s + (r.actualCashReceived ?? r.declaredAmount), 0)
    );
    const totalOnlineDeclared = round2(receipts.filter((r) => isOnline(r.mode)).reduce((s, r) => s + r.declaredAmount, 0));
    const totalOnlineVerified = round2(
      receipts
        .filter((r) => isOnline(r.mode) && r.verificationStatus === 'VERIFIED')
        .reduce((s, r) => s + r.declaredAmount, 0)
    );
    const totalChequeReceived = round2(receipts.filter((r) => isCheque(r.mode)).reduce((s, r) => s + r.declaredAmount, 0));
    const totalChequeCleared = round2(
      receipts
        .filter((r) => isCheque(r.mode) && r.chequeStatus === 'CLEARED' && r.verificationStatus === 'VERIFIED')
        .reduce((s, r) => s + r.declaredAmount, 0)
    );
    const shortExcessDifference = round2(
      receipts
        .filter((r) => isCash(r.mode) && r.verificationStatus === 'VERIFIED')
        .reduce((s, r) => s + Number(r.shortExcessAmount ?? ((r.actualCashReceived ?? r.declaredAmount) - r.declaredAmount)), 0)
    );
    const totalVerifiedCollection = round2(totalCashVerified + totalOnlineVerified + totalChequeCleared);

    const pendingOrDisputedReceipts = receipts.filter((r) => {
      if (isCheque(r.mode)) {
        // Received/Deposited cheques are tracked separately; only rejected/bounced/clarification count as dispute
        return r.verificationStatus === 'REJECTED' || r.verificationStatus === 'CLARIFICATION_NEEDED' || r.chequeStatus === 'BOUNCED';
      }
      return r.verificationStatus !== 'VERIFIED';
    });
    const pendingVerificationAmount = round2(
      receipts
        .filter((r) => !isCheque(r.mode) && r.verificationStatus !== 'VERIFIED')
        .reduce((s, r) => s + r.declaredAmount, 0)
    );
    const disputedCount = receipts.filter((r) => r.verificationStatus === 'REJECTED' || r.verificationStatus === 'CLARIFICATION_NEEDED').length;

    if (pendingOrDisputedReceipts.length > 0 && !allowPartialClosing) {
      res.status(400).json({
        error: `अभी ${pendingOrDisputedReceipts.length} रसीदें (₹${pendingVerificationAmount.toLocaleString('en-IN')}) Pending या Disputed हैं। पहले सभी रसीदें Verify करें, या Admin नीति के अनुसार Partial Closing विकल्प चुनें।`,
      });
      return;
    }

    const empExpenses = (state.staffExpenses || []).filter(
      (ex) => ex.userId === employeeId && (ex.date === closingDate || isSameDay(ex.createdAt))
    );
    const totalExpenses = round2(empExpenses.reduce((s, ex) => s + Number(ex.amount || 0), 0));
    const approvedExpenses = round2(
      empExpenses
        .filter((ex) => ['APPROVED', 'PARTIALLY_APPROVED', 'PAID', 'CLOSED'].includes(ex.status))
        .reduce((s, ex) => s + Number(ex.approvedAmount ?? ex.amount ?? 0), 0)
    );
    const pendingExpenses = round2(
      empExpenses
        .filter((ex) => ['PENDING_APPROVAL', 'REVISION_REQUIRED', 'REIMBURSEMENT_PENDING'].includes(ex.status))
        .reduce((s, ex) => s + Number(ex.amount || 0), 0)
    );
    const finalClosingAmount = round2(totalVerifiedCollection - approvedExpenses);

    const dayOrders = state.orders.filter((o) =>
      employeeRole === 'SALESMAN'
        ? o.salesmanId === employeeId && isSameDay(o.createdAt)
        : o.deliveryBoyId === employeeId && (isSameDay(o.deliveredAt) || isSameDay(o.assignedAt) || isSameDay(o.createdAt))
    );
    const orderValueTotal = round2(dayOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0));
    const invoiceAmountTotal = round2(dayOrders.reduce((s, o) => s + Number(o.busyInvoiceAmount || 0), 0));

    const existingClosing = state.employeeCollectionClosings.find(
      (c) => c.employeeId === employeeId && c.closingDate === closingDate
    );
    const finalStatus: EmployeeCollectionClosing['status'] =
      disputedCount > 0 || Math.abs(shortExcessDifference) > 0.01
        ? 'DISCREPANCY_FOUND'
        : pendingOrDisputedReceipts.length > 0
        ? 'PARTIALLY_VERIFIED'
        : 'CLOSED';

    const closingNumber =
      existingClosing?.closingNumber || `DC-${closingDate.replace(/-/g, '')}-${emp.employeeId || emp.id.slice(-4)}`;
    let closingRecord: EmployeeCollectionClosing;

    if (!existingClosing) {
      closingRecord = {
        id: `ecc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        closingNumber,
        employeeId: emp.id,
        employeeCode: emp.employeeId,
        employeeName: emp.name,
        employeeRole,
        closingDate,
        orderValueTotal,
        invoiceAmountTotal,
        cashTotal: totalCashDeclared,
        upiTotal: totalOnlineDeclared,
        bankTransferTotal: 0,
        chequeTotal: totalChequeReceived,
        totalCollected: round2(totalCashDeclared + totalOnlineDeclared + totalChequeReceived),
        cashSubmitted: totalCashVerified,
        actualCashReceived: totalCashVerified,
        pendingCashAmount: pendingVerificationAmount,
        discrepancyAmount: shortExcessDifference,
        discrepancyRemarks: remarks || undefined,
        collectionEntryIds: receipts.map((r) => r.id),
        paymentRefsSummary: receipts
          .map((r) => r.receiptNumber)
          .filter(Boolean)
          .slice(0, 20),
        status: finalStatus,
        modeVerifications: {
          cashVerified: receipts.filter((r) => isCash(r.mode)).every((r) => r.verificationStatus === 'VERIFIED'),
          upiVerified: receipts.filter((r) => isOnline(r.mode)).every((r) => r.verificationStatus === 'VERIFIED'),
          bankVerified: receipts.filter((r) => isOnline(r.mode)).every((r) => r.verificationStatus === 'VERIFIED'),
          chequeVerified: receipts.filter((r) => isCheque(r.mode)).every((r) => r.chequeStatus === 'CLEARED'),
          note: remarks || undefined,
        },
        submittedAt: now,
        verifiedById: actor.id,
        verifiedByName: actor.name,
        verifiedAt: now,
        closedById: finalStatus === 'CLOSED' ? actor.id : undefined,
        closedByName: finalStatus === 'CLOSED' ? actor.name : undefined,
        closedAt: finalStatus === 'CLOSED' ? now : undefined,
        auditHistory: [],
      };
      state.employeeCollectionClosings.unshift(closingRecord);
    } else {
      closingRecord = existingClosing;
      closingRecord.orderValueTotal = orderValueTotal;
      closingRecord.invoiceAmountTotal = invoiceAmountTotal;
      closingRecord.cashTotal = totalCashDeclared;
      closingRecord.upiTotal = totalOnlineDeclared;
      closingRecord.chequeTotal = totalChequeReceived;
      closingRecord.totalCollected = round2(totalCashDeclared + totalOnlineDeclared + totalChequeReceived);
      closingRecord.cashSubmitted = totalCashVerified;
      closingRecord.actualCashReceived = totalCashVerified;
      closingRecord.pendingCashAmount = pendingVerificationAmount;
      closingRecord.discrepancyAmount = shortExcessDifference;
      closingRecord.discrepancyRemarks = remarks || closingRecord.discrepancyRemarks;
      closingRecord.collectionEntryIds = receipts.map((r) => r.id);
      closingRecord.paymentRefsSummary = receipts
        .map((r) => r.receiptNumber)
        .filter(Boolean)
        .slice(0, 20);
      closingRecord.status = finalStatus;
      closingRecord.verifiedById = actor.id;
      closingRecord.verifiedByName = actor.name;
      closingRecord.verifiedAt = now;
      if (finalStatus === 'CLOSED') {
        closingRecord.closedById = actor.id;
        closingRecord.closedByName = actor.name;
        closingRecord.closedAt = now;
      }
    }

    closingRecord.auditHistory.unshift({
      timestamp: now,
      actorName: actor.name,
      actorRole: actor.role,
      action: finalStatus,
      note: `Verified ₹${totalVerifiedCollection} · Pending ₹${pendingVerificationAmount} · Short/Excess ₹${shortExcessDifference} · Expenses ₹${approvedExpenses}${remarks ? ` · ${remarks}` : ''}`,
    });

    // Link every receipt to this closingId
    if (employeeRole === 'SALESMAN') {
      state.salesmanCollectionEntries.forEach((sc) => {
        if (sc.salesmanId === employeeId && (sc.collectionDate === closingDate || isSameDay(sc.collectedAt))) {
          sc.closingId = closingRecord.id;
        }
      });
    } else {
      state.deliveryCollectionEntries.forEach((dc) => {
        if (dc.deliveryBoyId === employeeId && isSameDay(dc.collectedAt)) {
          dc.closingId = closingRecord.id;
        }
      });
    }

    const savedReport = upsertSavedReport({
      reportType: employeeRole === 'SALESMAN' ? 'SALESMAN_DAILY_REPORT' : 'DELIVERY_DAILY_REPORT',
      title: `Daily Closing & Payment Verification — ${emp.name} (${closingDate})`,
      reportDate: closingDate,
      employeeId: emp.id,
      employeeName: emp.name,
      generatedById: actor.id,
      generatedByName: actor.name,
      totalCash: totalCashVerified,
      totalOnline: totalOnlineVerified,
      totalExpenses: approvedExpenses,
      closingBalance: finalClosingAmount,
      verificationStatus: finalStatus,
      payload: {
        closingId: closingRecord.id,
        closingNumber: closingRecord.closingNumber,
        employeeId: emp.id,
        employeeCode: emp.employeeId,
        employeeName: emp.name,
        employeeRole,
        closingDate,
        totalCashDeclared,
        totalCashVerified,
        totalOnlineDeclared,
        totalOnlineVerified,
        totalChequeReceived,
        totalChequeCleared,
        totalVerifiedCollection,
        pendingVerificationAmount,
        shortExcessDifference,
        totalExpenses,
        approvedExpenses,
        pendingExpenses,
        finalClosingAmount,
        verifiedById: actor.id,
        verifiedByName: actor.name,
        verifiedByEmployeeId: actor.employeeId,
        verifiedAt: now,
        finalizedAt: now,
        remarks,
        receipts,
      },
      isLocked: finalStatus === 'CLOSED',
    });

    pushAudit(
      state,
      actor,
      'COLLECTION_CLOSING',
      `Finalized Daily Closing: ${emp.name} (${closingDate})`,
      `Status: ${finalStatus} · Verified: ₹${totalVerifiedCollection} · Pending: ₹${pendingVerificationAmount} · Short/Excess: ₹${shortExcessDifference} · Report: ${savedReport.reportNumber}`,
      { module: 'COLLECTIONS', relatedId: closingRecord.id, amount: totalVerifiedCollection, status: finalStatus }
    );
    saveState(state);
    res.json({ closing: closingRecord, savedReport, bootstrap: buildBootstrapForUser(state, actor) });
  });
}

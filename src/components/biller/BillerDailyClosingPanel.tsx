import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  FileText,
  HelpCircle,
  Landmark,
  Lock,
  QrCode,
  Receipt,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Truck,
  UserCheck,
  Wallet,
  WalletCards,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  DeliveryCollectionEntry,
  DeliveryDayClosing,
  EmployeeCollectionClosing,
  SalesmanCollectionEntry,
  StaffExpenseEntry,
} from '../../types';
import { SparkKpiCard } from '../common/ErpCharts';

interface BillerDailyClosingPanelProps {
  isAdminView?: boolean;
}

interface UnifiedReceipt {
  id: string;
  sourceType: 'SALESMAN' | 'DELIVERY';
  receiptNumber: string;
  retailerId: string;
  retailerName: string;
  retailerCode?: string;
  village: string;
  orderId?: string;
  orderNumber?: string;
  invoiceNumber?: string;
  collectedAt: string;
  mode: string;
  amount: number;
  utrRef?: string;
  chequeNumber?: string;
  chequeBank?: string;
  chequeDate?: string;
  chequeDepositStatus?: 'RECEIVED' | 'DEPOSITED';
  chequeStatus?: 'PENDING' | 'RECEIVED' | 'DEPOSITED' | 'CLEARED' | 'BOUNCED';
  proofUrl?: string;
  collectorId: string;
  collectorName: string;
  collectorEmployeeId?: string;
  verificationStatus: string;
  verifiedByName?: string;
  verifiedAt?: string;
  verificationNote?: string;
  actualCashReceived?: number;
  shortExcessAmount?: number;
  shortExcessReason?: string;
  clarificationNote?: string;
  closingId?: string;
  gatewayVerified?: boolean;
  gatewayPaymentId?: string;
  gatewayOrderId?: string;
  notes?: string;
}

interface EmployeeDailyRow {
  userId: string;
  employeeId: string;
  name: string;
  role: 'SALESMAN' | 'DELIVERY_BOY';
  phone?: string;
  closingDate: string;
  totalOrders: number;
  deliveredOrders: number;
  cashTotal: number;
  onlineTotal: number;
  chequeTotal: number;
  totalCollection: number;
  totalExpenses: number;
  approvedExpenses: number;
  pendingExpenses: number;
  totalReceipts: number;
  verifiedReceipts: number;
  pendingReceipts: number;
  disputedReceipts: number;
  verificationStatus: 'ALL_VERIFIED' | 'PARTIAL' | 'PENDING' | 'DISPUTED' | 'NO_ACTIVITY';
  closingRecord?: EmployeeCollectionClosing;
  closingStatus: string;
}

const getTodayStr = () => new Date().toISOString().slice(0, 10);

const normalizeDate = (iso?: string) => (iso ? String(iso).slice(0, 10) : '');

const formatInr = (val: number) => `₹${Number(val || 0).toLocaleString('en-IN')}`;

const formatDateTime = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const BillerDailyClosingPanel: React.FC<BillerDailyClosingPanelProps> = ({ isAdminView = false }) => {
  const {
    currentUser,
    users,
    orders,
    retailers,
    shopVisits,
    staffExpenses,
    salesmanCollectionEntries,
    deliveryCollectionEntries,
    employeeCollectionClosings,
    paymentGatewayLogs,
    verifyCollectionEntry,
    finalizeEmployeeDailyClosing,
    resolveExpense,
    verifyEmployeeCollectionClosing,
    reopenEmployeeCollectionClosing,
    billerCashHandoverRegister,
    deliveryDayClosings,
    actionDeliveryDayClosing,
    externalUpiSubmissions,
    verifyExternalUpi,
  } = useApp();

  const billerPerms = currentUser?.billerPermissions as Record<string, unknown> | undefined;

  const canVerify =
    isAdminView ||
    currentUser?.role === 'ADMIN' ||
    billerPerms?.verifyDailyCollectionClosing !== false;
  const canVerifyExternalUpi =
    isAdminView ||
    currentUser?.role === 'ADMIN' ||
    billerPerms?.verifyExternalUpi !== false;
  const canReopen =
    isAdminView ||
    currentUser?.role === 'ADMIN' ||
    Boolean(billerPerms?.reopenClosedDayClosing);

  // Top-level workspace switcher
  const [workspaceTab, setWorkspaceTab] = useState<'EMPLOYEE_WISE' | 'HANDOVER_REGISTER'>('EMPLOYEE_WISE');
  const [selectedDate, setSelectedDate] = useState<string>(getTodayStr());
  const [employeeSearch, setEmployeeSearch] = useState<string>('');
  const [showOnlyActive, setShowOnlyActive] = useState<boolean>(false);

  // Selected employee detail view
  const [selectedEmpKey, setSelectedEmpKey] = useState<{ userId: string; role: 'SALESMAN' | 'DELIVERY_BOY' } | null>(null);
  const [detailTab, setDetailTab] = useState<'RECEIPTS' | 'TIMELINE' | 'EXPENSES_CLOSING'>('RECEIPTS');

  // Receipt-level verification interactive states
  const [cashInputMap, setCashInputMap] = useState<Record<string, number>>({});
  const [cashDiffReasonMap, setCashDiffReasonMap] = useState<Record<string, string>>({});
  const [receiptActionNoteMap, setReceiptActionNoteMap] = useState<Record<string, string>>({});
  const [receiptBusyId, setReceiptBusyId] = useState<string | null>(null);
  const [detailReceipt, setDetailReceipt] = useState<UnifiedReceipt | null>(null);
  const [receiptFilterMode, setReceiptFilterMode] = useState<'ALL' | 'CASH' | 'ONLINE' | 'CHEQUE' | 'PENDING'>('ALL');

  // Expense verification interactive states
  const [expenseRemarkMap, setExpenseRemarkMap] = useState<Record<string, string>>({});
  const [expenseBusyId, setExpenseBusyId] = useState<string | null>(null);

  // Finalize closing states
  const [allowPartialClosing, setAllowPartialClosing] = useState<boolean>(false);
  const [closingRemarks, setClosingRemarks] = useState<string>('');

  // Legacy handover & closing sheet modals
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'SALESMAN' | 'DELIVERY_BOY'>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [activeClosing, setActiveClosing] = useState<EmployeeCollectionClosing | null>(null);
  const [actualCash, setActualCash] = useState<number>(0);
  const [modeChecks, setModeChecks] = useState({
    cashVerified: true,
    upiVerified: true,
    bankVerified: true,
    chequeVerified: true,
    note: '',
  });
  const [verifyNote, setVerifyNote] = useState('');
  const [reopenTarget, setReopenTarget] = useState<EmployeeCollectionClosing | null>(null);
  const [reopenReason, setReopenReason] = useState('');
  const [cashVerifyClosing, setCashVerifyClosing] = useState<DeliveryDayClosing | null>(null);
  const [countedCashInput, setCountedCashInput] = useState<number>(0);
  const [cashVerifyReason, setCashVerifyReason] = useState('');
  const [upiActionId, setUpiActionId] = useState<string | null>(null);
  const [upiRejectReasonMap, setUpiRejectReasonMap] = useState<Record<string, string>>({});

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Build retailer code lookup
  const retailerMap = useMemo(() => {
    const map = new Map<string, { code?: string; village?: string; phone?: string }>();
    retailers.forEach((r) => {
      map.set(r.id, { code: r.retailerCode || r.id, village: r.village, phone: r.phone });
    });
    return map;
  }, [retailers]);

  // Normalize all receipts for the selectedDate
  const receiptsForDate = useMemo<UnifiedReceipt[]>(() => {
    const smList: UnifiedReceipt[] = salesmanCollectionEntries
      .filter((e) => normalizeDate(e.collectionDate || e.collectedAt) === selectedDate)
      .map((e: SalesmanCollectionEntry) => {
        const ord = e.orderId ? orders.find((o) => o.id === e.orderId) : undefined;
        return {
          id: e.id,
          sourceType: 'SALESMAN',
          receiptNumber: e.finalReceiptNumber || e.receiptNumber || e.id,
          retailerId: e.retailerId,
          retailerName: e.retailerName,
          retailerCode: e.retailerCode || retailerMap.get(e.retailerId)?.code || e.retailerId,
          village: e.village || retailerMap.get(e.retailerId)?.village || '',
          orderId: e.orderId,
          orderNumber: ord?.orderNumber,
          invoiceNumber: e.invoiceNumber || ord?.busyInvoiceNumber,
          collectedAt: e.collectedAt,
          mode: String(e.mode || 'CASH').toUpperCase(),
          amount: Number(e.amount || 0),
          utrRef: e.utrRef,
          chequeNumber: e.chequeNumber,
          chequeBank: e.chequeBank,
          chequeDate: e.chequeDate,
          chequeDepositStatus: e.chequeDepositStatus || (e.chequeStatus === 'DEPOSITED' ? 'DEPOSITED' : 'RECEIVED'),
          chequeStatus: e.chequeStatus || 'PENDING',
          proofUrl: e.proofPhotoUrl || e.proofUrl || e.hardReceiptPhotoUrl,
          collectorId: e.salesmanId,
          collectorName: e.salesmanName,
          collectorEmployeeId: e.salesmanEmployeeId,
          verificationStatus: e.verificationStatus || 'PENDING_VERIFICATION',
          verifiedByName: e.verifiedByName,
          verifiedAt: e.verifiedAt,
          verificationNote: e.verificationNote,
          actualCashReceived: e.actualCashReceived,
          shortExcessAmount: e.shortExcessAmount,
          shortExcessReason: e.shortExcessReason,
          clarificationNote: e.clarificationNote,
          closingId: e.closingId,
          gatewayVerified: Boolean(e.gatewayPaymentId),
          gatewayPaymentId: e.gatewayPaymentId,
          gatewayOrderId: e.gatewayOrderId,
          notes: e.remarks,
        };
      });

    const delList: UnifiedReceipt[] = deliveryCollectionEntries
      .filter((e) => normalizeDate(e.collectedAt) === selectedDate)
      .map((e: DeliveryCollectionEntry) => {
        const ord = e.orderId ? orders.find((o) => o.id === e.orderId) : undefined;
        return {
          id: e.id,
          sourceType: 'DELIVERY',
          receiptNumber: e.receiptNumber || e.id,
          retailerId: e.retailerId,
          retailerName: e.retailerName,
          retailerCode: retailerMap.get(e.retailerId)?.code || e.retailerId,
          village: e.village || retailerMap.get(e.retailerId)?.village || '',
          orderId: e.orderId,
          orderNumber: e.orderNumber || ord?.orderNumber,
          invoiceNumber: e.busyInvoiceNumber || ord?.busyInvoiceNumber,
          collectedAt: e.collectedAt,
          mode: String(e.method || 'CASH').toUpperCase(),
          amount: Number(e.amountCollected || 0),
          utrRef: e.utrRef,
          chequeNumber: e.chequeNumber,
          chequeBank: e.chequeBank,
          chequeDate: e.chequeDate,
          chequeDepositStatus: e.chequeDepositStatus || (e.chequeStatus === 'DEPOSITED' ? 'DEPOSITED' : 'RECEIVED'),
          chequeStatus: e.chequeStatus || 'PENDING',
          proofUrl: e.receiptPhotoUrl,
          collectorId: e.deliveryBoyId,
          collectorName: e.deliveryBoyName,
          collectorEmployeeId: e.deliveryBoyEmployeeId,
          verificationStatus: e.verificationStatus || 'PENDING_VERIFICATION',
          verifiedByName: e.verifiedByName,
          verifiedAt: e.verifiedAt,
          verificationNote: e.verificationNote,
          actualCashReceived: e.actualCashReceived,
          shortExcessAmount: e.shortExcessAmount,
          shortExcessReason: e.shortExcessReason,
          clarificationNote: e.clarificationNote,
          closingId: e.closingId,
          gatewayVerified: Boolean(e.gatewayVerified),
          notes: e.notes,
        };
      });

    return [...smList, ...delList].sort((a, b) => b.collectedAt.localeCompare(a.collectedAt));
  }, [salesmanCollectionEntries, deliveryCollectionEntries, selectedDate, orders, retailerMap]);

  // Build Employee-wise rows for Salesmen and Delivery Boys
  const { salesmanRows, deliveryBoyRows } = useMemo(() => {
    const buildRowsForRole = (role: 'SALESMAN' | 'DELIVERY_BOY'): EmployeeDailyRow[] => {
      const roleUsers = users.filter((u) => u.role === role);
      const q = employeeSearch.trim().toLowerCase();

      return roleUsers
        .map((u): EmployeeDailyRow => {
          const empReceipts = receiptsForDate.filter(
            (r) => r.collectorId === u.id && r.sourceType === (role === 'SALESMAN' ? 'SALESMAN' : 'DELIVERY')
          );
          const empOrders = orders.filter((o) => {
            if (role === 'SALESMAN') {
              return o.salesmanId === u.id && normalizeDate(o.createdAt) === selectedDate;
            }
            return (
              o.deliveryBoyId === u.id &&
              (normalizeDate(o.deliveredAt) === selectedDate ||
                normalizeDate(o.assignedAt) === selectedDate ||
                normalizeDate(o.createdAt) === selectedDate)
            );
          });
          const deliveredOrders = empOrders.filter((o) => o.status === 'DELIVERED').length;
          const empExpenses = staffExpenses.filter(
            (ex) => ex.userId === u.id && normalizeDate(ex.date || ex.createdAt) === selectedDate && ex.status !== 'DRAFT'
          );

          const cashTotal = empReceipts.filter((r) => r.mode === 'CASH').reduce((s, r) => s + r.amount, 0);
          const onlineTotal = empReceipts
            .filter((r) => r.mode === 'UPI' || r.mode === 'BANK_TRANSFER' || r.mode === 'ONLINE')
            .reduce((s, r) => s + r.amount, 0);
          const chequeTotal = empReceipts.filter((r) => r.mode === 'CHEQUE').reduce((s, r) => s + r.amount, 0);
          const totalCollection = cashTotal + onlineTotal + chequeTotal;

          const totalExpenses = empExpenses.reduce((s, ex) => s + Number(ex.amount || 0), 0);
          const approvedExpenses = empExpenses
            .filter((ex) => ex.status === 'APPROVED' || ex.status === 'PARTIALLY_APPROVED' || ex.status === 'PAID' || ex.status === 'CLOSED')
            .reduce((s, ex) => s + Number(ex.approvedAmount ?? ex.amount ?? 0), 0);
          const pendingExpenses = empExpenses
            .filter((ex) => ex.status === 'PENDING_APPROVAL' || ex.status === 'REIMBURSEMENT_PENDING' || ex.status === 'REVISION_REQUIRED')
            .reduce((s, ex) => s + Number(ex.amount || 0), 0);

          const verifiedReceipts = empReceipts.filter((r) =>
            r.mode === 'CHEQUE' ? r.chequeStatus === 'CLEARED' : r.verificationStatus === 'VERIFIED'
          ).length;
          const disputedReceipts = empReceipts.filter(
            (r) =>
              r.verificationStatus === 'REJECTED' ||
              r.verificationStatus === 'CLARIFICATION_NEEDED' ||
              r.chequeStatus === 'BOUNCED'
          ).length;
          const pendingReceipts = Math.max(0, empReceipts.length - verifiedReceipts - disputedReceipts);

          let verificationStatus: EmployeeDailyRow['verificationStatus'] = 'NO_ACTIVITY';
          if (empReceipts.length > 0) {
            if (disputedReceipts > 0) verificationStatus = 'DISPUTED';
            else if (pendingReceipts === 0) verificationStatus = 'ALL_VERIFIED';
            else if (verifiedReceipts > 0) verificationStatus = 'PARTIAL';
            else verificationStatus = 'PENDING';
          }

          const closingRecord = employeeCollectionClosings.find(
            (c) => c.employeeId === u.id && c.employeeRole === role && c.closingDate === selectedDate
          );

          return {
            userId: u.id,
            employeeId: u.employeeId || u.id,
            name: u.name,
            role,
            phone: u.phone,
            closingDate: selectedDate,
            totalOrders: empOrders.length,
            deliveredOrders,
            cashTotal,
            onlineTotal,
            chequeTotal,
            totalCollection,
            totalExpenses,
            approvedExpenses,
            pendingExpenses,
            totalReceipts: empReceipts.length,
            verifiedReceipts,
            pendingReceipts,
            disputedReceipts,
            verificationStatus,
            closingRecord,
            closingStatus: closingRecord?.status || (empReceipts.length > 0 || empExpenses.length > 0 ? 'OPEN' : 'NO_CLOSING'),
          };
        })
        .filter((row) => {
          if (q && !row.name.toLowerCase().includes(q) && !row.employeeId.toLowerCase().includes(q)) {
            return false;
          }
          if (
            showOnlyActive &&
            row.totalOrders === 0 &&
            row.totalReceipts === 0 &&
            row.totalExpenses === 0 &&
            !row.closingRecord
          ) {
            return false;
          }
          return true;
        })
        .sort((a, b) => b.totalCollection - a.totalCollection || b.totalOrders - a.totalOrders || a.name.localeCompare(b.name));
    };

    return {
      salesmanRows: buildRowsForRole('SALESMAN'),
      deliveryBoyRows: buildRowsForRole('DELIVERY_BOY'),
    };
  }, [users, receiptsForDate, orders, staffExpenses, employeeCollectionClosings, selectedDate, employeeSearch, showOnlyActive]);

  // Selected Employee computed detail dataset
  const selectedEmployeeDetail = useMemo(() => {
    if (!selectedEmpKey) return null;
    const allRows = [...salesmanRows, ...deliveryBoyRows];
    const row = allRows.find((r) => r.userId === selectedEmpKey.userId && r.role === selectedEmpKey.role);
    if (!row) return null;

    const empReceipts = receiptsForDate.filter(
      (r) => r.collectorId === row.userId && r.sourceType === (row.role === 'SALESMAN' ? 'SALESMAN' : 'DELIVERY')
    );
    const empExpenses = staffExpenses.filter(
      (ex) => ex.userId === row.userId && normalizeDate(ex.date || ex.createdAt) === selectedDate && ex.status !== 'DRAFT'
    );
    const empVisits =
      row.role === 'SALESMAN'
        ? shopVisits.filter((v) => v.salesmanId === row.userId && normalizeDate(v.visitDate) === selectedDate)
        : [];
    const empOrders = orders.filter((o) => {
      if (row.role === 'SALESMAN') {
        return o.salesmanId === row.userId && normalizeDate(o.createdAt) === selectedDate;
      }
      return (
        o.deliveryBoyId === row.userId &&
        (normalizeDate(o.deliveredAt) === selectedDate ||
          normalizeDate(o.assignedAt) === selectedDate ||
          normalizeDate(o.createdAt) === selectedDate)
      );
    });

    // Build chronological activity timeline
    type TimelineItem = {
      id: string;
      time: string;
      kind: 'VISIT' | 'ORDER' | 'DELIVERY' | 'PAYMENT' | 'EXPENSE';
      title: string;
      subtitle: string;
      amount?: number;
      statusBadge: string;
      tone: 'blue' | 'emerald' | 'amber' | 'rose' | 'purple';
    };

    const timeline: TimelineItem[] = [];
    empVisits.forEach((v) => {
      timeline.push({
        id: `visit-${v.id}`,
        time: `${v.visitDate}T${v.startTime || '09:00'}:00`,
        kind: 'VISIT',
        title: `Shop Visit — ${v.retailerName} (${v.village})`,
        subtitle: `Result: ${v.result}${v.notes ? ` · ${v.notes}` : ''}`,
        statusBadge: v.result,
        tone: v.isProductive ? 'emerald' : 'amber',
      });
    });
    empOrders.forEach((o) => {
      timeline.push({
        id: `ord-${o.id}`,
        time: row.role === 'DELIVERY_BOY' ? o.deliveredAt || o.assignedAt || o.createdAt : o.createdAt,
        kind: row.role === 'DELIVERY_BOY' ? 'DELIVERY' : 'ORDER',
        title: `${row.role === 'DELIVERY_BOY' ? 'Delivery' : 'Order'} ${o.orderNumber} — ${o.retailerName}`,
        subtitle: `${o.village} · ${o.items.length} items${o.busyInvoiceNumber ? ` · Bill: ${o.busyInvoiceNumber}` : ''}`,
        amount: o.busyInvoiceAmount ?? o.totalAmount,
        statusBadge: o.status,
        tone: o.status === 'DELIVERED' ? 'emerald' : o.status === 'FAILED_DELIVERY' ? 'rose' : 'blue',
      });
    });
    empReceipts.forEach((r) => {
      timeline.push({
        id: `rcpt-${r.id}`,
        time: r.collectedAt,
        kind: 'PAYMENT',
        title: `Payment Receipt ${r.receiptNumber} — ${r.retailerName}`,
        subtitle: `Mode: ${r.mode}${r.utrRef ? ` · UTR: ${r.utrRef}` : ''}${r.chequeNumber ? ` · Chq #${r.chequeNumber}` : ''}`,
        amount: r.amount,
        statusBadge: r.mode === 'CHEQUE' ? `CHQ: ${r.chequeStatus || 'RECEIVED'}` : r.verificationStatus,
        tone:
          r.verificationStatus === 'VERIFIED' || r.chequeStatus === 'CLEARED'
            ? 'emerald'
            : r.verificationStatus === 'REJECTED' || r.chequeStatus === 'BOUNCED'
            ? 'rose'
            : 'amber',
      });
    });
    empExpenses.forEach((ex) => {
      timeline.push({
        id: `exp-${ex.id}`,
        time: ex.submittedAt || ex.createdAt || `${ex.date}T12:00:00`,
        kind: 'EXPENSE',
        title: `Expense (${ex.categoryLabel || ex.category}) — ${ex.expenseNumber || ex.id}`,
        subtitle: `${ex.description}${ex.routeOrShopName ? ` · ${ex.routeOrShopName}` : ''}`,
        amount: ex.amount,
        statusBadge: ex.status,
        tone: ex.status === 'APPROVED' || ex.status === 'PAID' ? 'emerald' : ex.status === 'REJECTED' ? 'rose' : 'purple',
      });
    });
    timeline.sort((a, b) => a.time.localeCompare(b.time));

    // Detailed closing summary math
    const cashDeclared = empReceipts.filter((r) => r.mode === 'CASH').reduce((s, r) => s + r.amount, 0);
    const cashVerified = empReceipts
      .filter((r) => r.mode === 'CASH' && r.verificationStatus === 'VERIFIED')
      .reduce((s, r) => s + Number(r.actualCashReceived ?? r.amount), 0);
    const cashShortExcess = empReceipts
      .filter((r) => r.mode === 'CASH' && r.verificationStatus === 'VERIFIED')
      .reduce((s, r) => s + Number(r.shortExcessAmount ?? (Number(r.actualCashReceived ?? r.amount) - r.amount)), 0);

    const onlineDeclared = empReceipts
      .filter((r) => r.mode === 'UPI' || r.mode === 'BANK_TRANSFER' || r.mode === 'ONLINE')
      .reduce((s, r) => s + r.amount, 0);
    const onlineVerified = empReceipts
      .filter(
        (r) =>
          (r.mode === 'UPI' || r.mode === 'BANK_TRANSFER' || r.mode === 'ONLINE') &&
          r.verificationStatus === 'VERIFIED'
      )
      .reduce((s, r) => s + r.amount, 0);

    const chequeReceived = empReceipts.filter((r) => r.mode === 'CHEQUE').reduce((s, r) => s + r.amount, 0);
    const chequeDeposited = empReceipts
      .filter((r) => r.mode === 'CHEQUE' && (r.chequeDepositStatus === 'DEPOSITED' || r.chequeStatus === 'DEPOSITED' || r.chequeStatus === 'CLEARED'))
      .reduce((s, r) => s + r.amount, 0);
    const chequeCleared = empReceipts
      .filter((r) => r.mode === 'CHEQUE' && r.chequeStatus === 'CLEARED')
      .reduce((s, r) => s + r.amount, 0);

    const totalVerifiedCollection = cashVerified + onlineVerified + chequeCleared;
    const pendingVerificationAmount = empReceipts
      .filter((r) =>
        r.mode === 'CHEQUE'
          ? r.chequeStatus !== 'CLEARED' && r.chequeStatus !== 'BOUNCED'
          : r.verificationStatus !== 'VERIFIED' && r.verificationStatus !== 'REJECTED' && r.verificationStatus !== 'REVERSED'
      )
      .reduce((s, r) => s + r.amount, 0);
    const disputedAmount = empReceipts
      .filter((r) => r.verificationStatus === 'REJECTED' || r.verificationStatus === 'CLARIFICATION_NEEDED' || r.chequeStatus === 'BOUNCED')
      .reduce((s, r) => s + r.amount, 0);
    const finalClosingAmount = Math.max(0, totalVerifiedCollection - row.approvedExpenses);

    return {
      row,
      empReceipts,
      empExpenses,
      empVisits,
      empOrders,
      timeline,
      summary: {
        cashDeclared,
        cashVerified,
        cashShortExcess,
        onlineDeclared,
        onlineVerified,
        chequeReceived,
        chequeDeposited,
        chequeCleared,
        totalVerifiedCollection,
        pendingVerificationAmount,
        disputedAmount,
        totalExpenses: row.totalExpenses,
        approvedExpenses: row.approvedExpenses,
        pendingExpenses: row.pendingExpenses,
        finalClosingAmount,
      },
    };
  }, [selectedEmpKey, salesmanRows, deliveryBoyRows, receiptsForDate, staffExpenses, shopVisits, orders, selectedDate]);

  // Match real gateway/external UPI status for an online receipt
  const getGatewayCheckStatus = (r: UnifiedReceipt) => {
    if (r.gatewayVerified || r.gatewayPaymentId) {
      return { verified: true, label: `Gateway Verified (${r.gatewayPaymentId || 'API'})`, tone: 'emerald' as const };
    }
    const utr = (r.utrRef || '').trim().toLowerCase();
    if (utr) {
      const extMatch = externalUpiSubmissions.find((u) => (u.utrNumber || '').trim().toLowerCase() === utr);
      if (extMatch) {
        if (extMatch.verificationStatus === 'VERIFIED') {
          return { verified: true, label: `Bank/UPI Verified (${extMatch.utrNumber})`, tone: 'emerald' as const };
        }
        return { verified: false, label: `External UPI: ${extMatch.verificationStatus}`, tone: 'amber' as const };
      }
      const gwLog = paymentGatewayLogs.find(
        (l) =>
          (l.gatewayPaymentId && l.gatewayPaymentId.toLowerCase() === utr) ||
          (l.gatewayOrderId && r.gatewayOrderId && l.gatewayOrderId === r.gatewayOrderId)
      );
      if (gwLog) {
        const ok = gwLog.signatureVerified && (gwLog.status === 'PAID' || gwLog.status === 'CAPTURED' || gwLog.status === 'SUCCESS');
        return {
          verified: ok,
          label: ok ? `Gateway Log Verified (${gwLog.provider})` : `Gateway Log: ${gwLog.status}`,
          tone: ok ? ('emerald' as const) : ('amber' as const),
        };
      }
    }
    return {
      verified: false,
      label: 'Gateway Match Not Found — Bank/UTR Check Required',
      tone: 'amber' as const,
    };
  };

  const handleReceiptAction = async (
    receipt: UnifiedReceipt,
    action: 'VERIFY' | 'REJECT' | 'NEED_CLARIFICATION' | 'DEPOSIT_CHEQUE' | 'CLEAR_CHEQUE' | 'BOUNCE_CHEQUE'
  ) => {
    setErr(null);
    setMsg(null);
    const note = (receiptActionNoteMap[receipt.id] || '').trim();
    const actualCashVal =
      cashInputMap[receipt.id] !== undefined
        ? cashInputMap[receipt.id]
        : receipt.actualCashReceived ?? receipt.amount;
    const cashDiff = Number((actualCashVal - receipt.amount).toFixed(2));
    const cashDiffReason = (cashDiffReasonMap[receipt.id] || receipt.shortExcessReason || '').trim();

    if (receipt.mode === 'CASH' && action === 'VERIFY' && Math.abs(cashDiff) > 0.01 && !cashDiffReason) {
      setErr(`Receipt ${receipt.receiptNumber}: Cash में ₹${cashDiff} का अंतर (Short/Excess) है — कारण लिखना अनिवार्य है।`);
      return;
    }
    if ((action === 'REJECT' || action === 'NEED_CLARIFICATION' || action === 'BOUNCE_CHEQUE') && !note) {
      setErr(`Receipt ${receipt.receiptNumber}: ${action} के लिए कारण / टिप्पणी लिखना अनिवार्य है।`);
      return;
    }

    setReceiptBusyId(receipt.id);
    const res = await verifyCollectionEntry(
      receipt.sourceType,
      receipt.id,
      action,
      note || (action === 'VERIFY' ? 'Verified by Biller in Daily Closing' : undefined),
      receipt.mode === 'CASH'
        ? {
            actualCashReceived: actualCashVal,
            shortExcessReason: cashDiffReason || undefined,
          }
        : undefined
    );
    setReceiptBusyId(null);

    if (!res.success) {
      setErr(res.error || 'रसीद सत्यापन विफल रहा।');
      return;
    }
    setMsg(`Receipt ${receipt.receiptNumber} सफलतापूर्वक अपडेट हुई (${action})!`);
  };

  const handleExpenseAction = async (
    ex: StaffExpenseEntry,
    action: 'APPROVE' | 'REJECT' | 'REQUEST_REVISION'
  ) => {
    setErr(null);
    setMsg(null);
    const remarks = (expenseRemarkMap[ex.id] || '').trim();
    if ((action === 'REJECT' || action === 'REQUEST_REVISION') && !remarks) {
      setErr(`Expense ${ex.expenseNumber || ex.id}: ${action === 'REJECT' ? 'Reject' : 'Clarification'} के लिए टिप्पणी लिखना अनिवार्य है।`);
      return;
    }
    setExpenseBusyId(ex.id);
    const res = await resolveExpense(ex.id, action, { remarks: remarks || 'Verified in Daily Closing' });
    setExpenseBusyId(null);
    if (!res.success) {
      setErr(res.error || 'खर्च सत्यापन विफल रहा।');
      return;
    }
    setMsg(`Expense ${ex.expenseNumber || ex.id} अपडेट हुआ (${action}) — Expense Approvals में सिंक हो गया!`);
  };

  const handleFinalizeClosing = async () => {
    if (!selectedEmployeeDetail) return;
    setErr(null);
    setMsg(null);
    const { row, summary } = selectedEmployeeDetail;
    if (summary.pendingVerificationAmount > 0 && !allowPartialClosing) {
      setErr(
        `₹${summary.pendingVerificationAmount.toLocaleString('en-IN')} की रसीदें अभी Pending हैं। पहले सभी रसीदें Verify करें या Partial Closing चेकबॉक्स चुनें।`
      );
      return;
    }
    setBusy(true);
    const res = await finalizeEmployeeDailyClosing({
      employeeId: row.userId,
      employeeRole: row.role,
      closingDate: row.closingDate,
      allowPartialClosing,
      remarks: closingRemarks.trim() || undefined,
    });
    setBusy(false);
    if (!res.success) {
      setErr(res.error || 'Daily Closing Finalize करने में त्रुटि आई।');
      return;
    }
    setMsg(`${row.name} (${row.closingDate}) की Daily Closing सुरक्षित रूप से Save & Finalize हो गई!`);
    setClosingRemarks('');
    setAllowPartialClosing(false);
  };

  // Legacy Employee Closing sheet filters
  const filteredLegacyClosings = useMemo(() => {
    return employeeCollectionClosings.filter((c) => {
      if (roleFilter !== 'ALL' && c.employeeRole !== roleFilter) return false;
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      return true;
    });
  }, [employeeCollectionClosings, roleFilter, statusFilter]);

  const totalDayCollection = [...salesmanRows, ...deliveryBoyRows].reduce((s, r) => s + r.totalCollection, 0);
  const totalDayPendingReceipts = [...salesmanRows, ...deliveryBoyRows].reduce((s, r) => s + r.pendingReceipts, 0);
  const totalDayExpenses = [...salesmanRows, ...deliveryBoyRows].reduce((s, r) => s + r.totalExpenses, 0);
  const totalClosedEmployees = [...salesmanRows, ...deliveryBoyRows].filter(
    (r) => r.closingStatus === 'CLOSED' || r.closingStatus === 'VERIFIED'
  ).length;

  const openVerify = (c: EmployeeCollectionClosing) => {
    setActiveClosing(c);
    setActualCash(c.actualCashReceived ?? c.cashSubmitted);
    setModeChecks({
      cashVerified: c.modeVerifications?.cashVerified ?? true,
      upiVerified: c.modeVerifications?.upiVerified ?? true,
      bankVerified: c.modeVerifications?.bankVerified ?? true,
      chequeVerified: c.modeVerifications?.chequeVerified ?? true,
      note: c.modeVerifications?.note || '',
    });
    setVerifyNote(c.discrepancyRemarks || '');
    setErr(null);
  };

  const handleLegacyAction = async (action: 'VERIFY' | 'CLARIFICATION' | 'REJECT' | 'CLOSE') => {
    if (!activeClosing) return;
    if ((action === 'CLARIFICATION' || action === 'REJECT') && !verifyNote.trim()) {
      setErr('विसंगति, स्पष्टीकरण या अस्वीकृति के लिए नोट दर्ज करना अनिवार्य है');
      return;
    }
    setBusy(true);
    setErr(null);
    const res = await verifyEmployeeCollectionClosing(activeClosing.id, {
      action,
      actualCashReceived: actualCash,
      cashVerified: modeChecks.cashVerified,
      upiVerified: modeChecks.upiVerified,
      bankVerified: modeChecks.bankVerified,
      chequeVerified: modeChecks.chequeVerified,
      discrepancyRemarks: verifyNote.trim() || undefined,
    });
    setBusy(false);
    if (!res.success) {
      setErr(res.error || 'कार्रवाई विफल रही');
      return;
    }
    setMsg(`${activeClosing.employeeName} की दैनिक क्लोज़िंग अपडेट हो गई (${action})!`);
    setActiveClosing(null);
  };

  const renderStatusPill = (status: string) => {
    const s = String(status || '').toUpperCase();
    if (s === 'CLOSED' || s === 'VERIFIED' || s === 'ALL_VERIFIED' || s === 'CLEARED' || s === 'APPROVED' || s === 'PAID') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          {s === 'CLOSED' ? <Lock className="w-2.5 h-2.5" /> : <CheckCircle2 className="w-2.5 h-2.5" />}
          {s.replace(/_/g, ' ')}
        </span>
      );
    }
    if (s === 'DISPUTED' || s === 'REJECTED' || s === 'BOUNCED' || s === 'DISCREPANCY_FOUND') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
          <XCircle className="w-2.5 h-2.5" />
          {s.replace(/_/g, ' ')}
        </span>
      );
    }
    if (s === 'CLARIFICATION_NEEDED' || s === 'REVISION_REQUIRED' || s === 'RECONCILIATION_PENDING') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
          <HelpCircle className="w-2.5 h-2.5" />
          {s.replace(/_/g, ' ')}
        </span>
      );
    }
    if (s === 'NO_ACTIVITY' || s === 'NO_CLOSING') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-500 border border-slate-200">
          No Activity
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
        <Clock className="w-2.5 h-2.5" />
        {s.replace(/_/g, ' ')}
      </span>
    );
  };

  const renderEmployeeSectionTable = (
    title: string,
    subtitle: string,
    icon: React.ReactNode,
    rows: EmployeeDailyRow[],
    showDeliveredCol: boolean
  ) => (
    <div className="mi-card overflow-hidden">
      <div className="px-4 py-3 border-b border-[var(--erp-border)] bg-white flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#111C35] text-white flex items-center justify-center">{icon}</div>
          <div>
            <h3 className="text-sm font-bold text-[#18243A]">{title}</h3>
            <p className="text-[11px] text-[#718096]">{subtitle}</p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-lg bg-[#F5F7FB] border border-[#E5EAF1] text-[11px] font-bold text-[#18243A]">
          {rows.length} Employees
        </span>
      </div>
      <div className="erp-table-wrap overflow-x-auto">
        <table className="w-full mi-table tabular-nums text-left">
          <thead>
            <tr>
              <th>Employee Name &amp; ID</th>
              <th>Closing Date</th>
              <th className="text-right">Orders</th>
              {showDeliveredCol && <th className="text-right">Delivered</th>}
              <th className="text-right">Cash</th>
              <th className="text-right">Online</th>
              <th className="text-right">Cheque</th>
              <th className="text-right">Expenses</th>
              <th className="text-center">Receipts</th>
              <th>Verification</th>
              <th>Closing Status</th>
              <th className="text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={showDeliveredCol ? 12 : 11} className="text-center py-6 text-[#718096]">
                  इस दिनांक ({selectedDate}) के लिए कोई कर्मचारी रिकॉर्ड नहीं मिला।
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={`${row.role}-${row.userId}`}
                  onClick={() => {
                    setSelectedEmpKey({ userId: row.userId, role: row.role });
                    setDetailTab('RECEIPTS');
                    setErr(null);
                    setMsg(null);
                  }}
                  className="hover:bg-[#F5F7FB] cursor-pointer transition-colors"
                >
                  <td>
                    <div className="font-bold text-[#315FEA] hover:underline">{row.name}</div>
                    <div className="text-[10px] font-mono text-[#718096]">ID: {row.employeeId}</div>
                  </td>
                  <td className="font-mono text-[11px] text-[#18243A]">{row.closingDate}</td>
                  <td className="text-right font-mono font-bold">{row.totalOrders}</td>
                  {showDeliveredCol && (
                    <td className="text-right font-mono font-bold text-emerald-700">{row.deliveredOrders}</td>
                  )}
                  <td className="text-right font-mono font-semibold text-[#18243A]">{formatInr(row.cashTotal)}</td>
                  <td className="text-right font-mono font-semibold text-[#0F9D91]">{formatInr(row.onlineTotal)}</td>
                  <td className="text-right font-mono font-semibold text-indigo-700">{formatInr(row.chequeTotal)}</td>
                  <td className="text-right font-mono font-semibold text-rose-700">{formatInr(row.totalExpenses)}</td>
                  <td className="text-center font-mono">
                    <span className="font-bold text-[#18243A]">{row.totalReceipts}</span>
                    {row.pendingReceipts > 0 && (
                      <span className="block text-[10px] text-amber-700 font-semibold">
                        {row.pendingReceipts} pending
                      </span>
                    )}
                  </td>
                  <td>{renderStatusPill(row.verificationStatus)}</td>
                  <td>{renderStatusPill(row.closingStatus)}</td>
                  <td className="text-right" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEmpKey({ userId: row.userId, role: row.role });
                        setDetailTab('RECEIPTS');
                        setErr(null);
                        setMsg(null);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#315FEA] hover:bg-[#244FD4] text-white font-bold text-[11px] cursor-pointer whitespace-nowrap"
                    >
                      {row.closingStatus === 'CLOSED' ? 'View Sheet' : 'Open & Verify'}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  // ============================================================================
  // EMPLOYEE DAILY ACTIVITY DETAIL VIEW
  // ============================================================================
  if (workspaceTab === 'EMPLOYEE_WISE' && selectedEmployeeDetail) {
    const { row, empReceipts, empExpenses, empVisits, empOrders, timeline, summary } = selectedEmployeeDetail;
    const filteredReceipts = empReceipts.filter((r) => {
      if (receiptFilterMode === 'CASH') return r.mode === 'CASH';
      if (receiptFilterMode === 'ONLINE') return r.mode === 'UPI' || r.mode === 'BANK_TRANSFER' || r.mode === 'ONLINE';
      if (receiptFilterMode === 'CHEQUE') return r.mode === 'CHEQUE';
      if (receiptFilterMode === 'PENDING') {
        return r.mode === 'CHEQUE'
          ? r.chequeStatus !== 'CLEARED' && r.chequeStatus !== 'BOUNCED'
          : r.verificationStatus !== 'VERIFIED' && r.verificationStatus !== 'REJECTED';
      }
      return true;
    });

    const isClosedLocked = row.closingRecord?.status === 'CLOSED';

    return (
      <div className="space-y-4 text-xs mi-animate-in">
        {/* Top Employee Header */}
        <div className="mi-card p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setSelectedEmpKey(null);
                setErr(null);
                setMsg(null);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-[#E5EAF1] bg-[#F5F7FB] hover:bg-slate-200/70 text-[#18243A] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Staff List</span>
            </button>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-[#18243A]">{row.name}</h2>
                <span className="px-2 py-0.5 rounded bg-[#111C35] text-white font-mono text-[10px] font-bold">
                  {row.employeeId}
                </span>
                <span className="px-2 py-0.5 rounded bg-blue-50 text-[#315FEA] border border-blue-200 text-[10px] font-bold">
                  {row.role === 'SALESMAN' ? 'Salesman' : 'Delivery Boy'}
                </span>
                {renderStatusPill(row.closingStatus)}
              </div>
              <p className="text-[11px] text-[#718096] mt-0.5">
                Closing Date: <strong className="font-mono text-[#18243A]">{row.closingDate}</strong> · Orders: {empOrders.length} · Receipts: {empReceipts.length} · Expenses: {empExpenses.length}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="mi-input font-mono font-bold"
            />
            {isClosedLocked && canReopen && row.closingRecord && (
              <button
                type="button"
                onClick={() => {
                  setReopenTarget(row.closingRecord!);
                  setReopenReason('');
                  setErr(null);
                }}
                className="px-3 py-1.5 rounded-lg bg-[#315FEA] hover:bg-[#244FD4] text-white font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Admin Reopen</span>
              </button>
            )}
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 font-mono tabular-nums">
          <div className="mi-card p-3">
            <span className="text-[10px] font-sans font-semibold text-[#718096] block">Cash Declared / Verified</span>
            <strong className="text-sm text-[#18243A]">{formatInr(summary.cashDeclared)}</strong>
            <span className="block text-[10px] text-emerald-700 font-bold">Verified: {formatInr(summary.cashVerified)}</span>
          </div>
          <div className="mi-card p-3">
            <span className="text-[10px] font-sans font-semibold text-[#718096] block">Online Declared / Verified</span>
            <strong className="text-sm text-[#0F9D91]">{formatInr(summary.onlineDeclared)}</strong>
            <span className="block text-[10px] text-emerald-700 font-bold">Verified: {formatInr(summary.onlineVerified)}</span>
          </div>
          <div className="mi-card p-3">
            <span className="text-[10px] font-sans font-semibold text-[#718096] block">Cheque Recv / Cleared</span>
            <strong className="text-sm text-indigo-700">{formatInr(summary.chequeReceived)}</strong>
            <span className="block text-[10px] text-emerald-700 font-bold">Cleared: {formatInr(summary.chequeCleared)}</span>
          </div>
          <div className="mi-card p-3">
            <span className="text-[10px] font-sans font-semibold text-[#718096] block">Total Verified Coll.</span>
            <strong className="text-sm text-emerald-700">{formatInr(summary.totalVerifiedCollection)}</strong>
            <span className="block text-[10px] text-amber-700 font-bold">Pending: {formatInr(summary.pendingVerificationAmount)}</span>
          </div>
          <div className="mi-card p-3">
            <span className="text-[10px] font-sans font-semibold text-[#718096] block">Expenses (Appr / Pend)</span>
            <strong className="text-sm text-rose-700">{formatInr(summary.totalExpenses)}</strong>
            <span className="block text-[10px] text-[#718096]">
              Appr: {formatInr(summary.approvedExpenses)} · Pend: {formatInr(summary.pendingExpenses)}
            </span>
          </div>
          <div className="mi-card p-3 bg-[#111C35] text-white border-[#111C35]">
            <span className="text-[10px] font-sans font-semibold text-slate-300 block">Final Closing Amount</span>
            <strong className="text-sm text-white">{formatInr(summary.finalClosingAmount)}</strong>
            <span className="block text-[10px] text-teal-300">
              Short/Exc: {summary.cashShortExcess >= 0 ? `+${formatInr(summary.cashShortExcess)}` : `-${formatInr(Math.abs(summary.cashShortExcess))}`}
            </span>
          </div>
        </div>

        {/* Alerts */}
        {msg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              {msg}
            </span>
            <button type="button" onClick={() => setMsg(null)} className="text-emerald-700 hover:underline text-[11px] cursor-pointer">
              Dismiss
            </button>
          </div>
        )}
        {err && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              {err}
            </span>
            <button type="button" onClick={() => setErr(null)} className="text-rose-700 hover:underline text-[11px] cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        {/* Detail Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#E5EAF1] pb-2">
          <button
            type="button"
            onClick={() => setDetailTab('RECEIPTS')}
            className={`px-3.5 py-2 rounded-lg font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              detailTab === 'RECEIPTS'
                ? 'bg-[#315FEA] text-white'
                : 'bg-white border border-[#E5EAF1] text-[#18243A] hover:bg-[#F5F7FB]'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Receipt-by-Receipt Verification ({empReceipts.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setDetailTab('TIMELINE')}
            className={`px-3.5 py-2 rounded-lg font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              detailTab === 'TIMELINE'
                ? 'bg-[#315FEA] text-white'
                : 'bg-white border border-[#E5EAF1] text-[#18243A] hover:bg-[#F5F7FB]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Daily Activity Timeline ({timeline.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setDetailTab('EXPENSES_CLOSING')}
            className={`px-3.5 py-2 rounded-lg font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              detailTab === 'EXPENSES_CLOSING'
                ? 'bg-[#315FEA] text-white'
                : 'bg-white border border-[#E5EAF1] text-[#18243A] hover:bg-[#F5F7FB]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Expenses ({empExpenses.length}) &amp; Finalize Closing</span>
          </button>
        </div>

        {/* TAB 1: RECEIPT-BY-RECEIPT PAYMENT VERIFICATION */}
        {detailTab === 'RECEIPTS' && (
          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="text-[11px]">
                  <strong>Strict Receipt-by-Receipt Rules:</strong> हर रसीद अलग-अलग Verify होती है। Online पेमेंट में केवल Screenshot प्रमाण नहीं माना जाता — Gateway/Bank UTR जांचना अनिवार्य है। Cheque Received होने पर Cleared नहीं माना जाता; केवल <strong>Clear Cheque</strong> होने पर ही बैलेंस कम होता है।
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {(['ALL', 'PENDING', 'CASH', 'ONLINE', 'CHEQUE'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setReceiptFilterMode(m)}
                    className={`px-2.5 py-1 rounded-md text-[10px] font-bold cursor-pointer ${
                      receiptFilterMode === m
                        ? 'bg-[#111C35] text-white'
                        : 'bg-white border border-amber-300 text-amber-900'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {filteredReceipts.length === 0 ? (
              <div className="mi-card p-8 text-center text-[#718096]">
                इस फ़िल्टर के अंतर्गत {row.name} की कोई पेमेंट रसीद नहीं मिली।
              </div>
            ) : (
              <div className="space-y-3">
                {filteredReceipts.map((r) => {
                  const isCash = r.mode === 'CASH';
                  const isCheque = r.mode === 'CHEQUE';
                  const isOnline = !isCash && !isCheque;
                  const gwInfo = isOnline ? getGatewayCheckStatus(r) : null;

                  const enteredCash =
                    cashInputMap[r.id] !== undefined ? cashInputMap[r.id] : r.actualCashReceived ?? r.amount;
                  const cashDelta = Number((enteredCash - r.amount).toFixed(2));
                  const isFinalizedReceipt =
                    isCheque
                      ? r.chequeStatus === 'CLEARED' || r.chequeStatus === 'BOUNCED'
                      : r.verificationStatus === 'VERIFIED' || r.verificationStatus === 'REJECTED' || r.verificationStatus === 'REVERSED';

                  return (
                    <div
                      key={r.id}
                      className={`mi-card p-4 space-y-3 border-l-4 ${
                        (isCheque ? r.chequeStatus === 'CLEARED' : r.verificationStatus === 'VERIFIED')
                          ? 'border-l-emerald-500'
                          : r.verificationStatus === 'REJECTED' || r.chequeStatus === 'BOUNCED'
                          ? 'border-l-rose-500'
                          : r.verificationStatus === 'CLARIFICATION_NEEDED'
                          ? 'border-l-purple-500'
                          : 'border-l-amber-500'
                      }`}
                    >
                      {/* Top row: Receipt header */}
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5EAF1] pb-2.5">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-sm text-[#18243A]">{r.receiptNumber}</span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                isCash
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : isCheque
                                  ? 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                                  : 'bg-teal-50 text-teal-800 border border-teal-200'
                              }`}
                            >
                              {r.mode}
                            </span>
                            {renderStatusPill(r.verificationStatus)}
                            {isCheque && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                                Deposit: {r.chequeDepositStatus || 'RECEIVED'} · Clearing: {r.chequeStatus || 'PENDING'}
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-bold text-[#18243A]">
                            {r.retailerName}{' '}
                            <span className="font-mono text-[11px] font-normal text-[#718096]">
                              ({r.retailerCode} · {r.village})
                            </span>
                          </div>
                          <div className="text-[11px] text-[#718096] flex flex-wrap gap-x-3 gap-y-0.5">
                            <span>Time: {formatDateTime(r.collectedAt)}</span>
                            <span>Collected By: {r.collectorName}</span>
                            {r.orderNumber && <span>Order: <strong className="font-mono text-[#18243A]">{r.orderNumber}</strong></span>}
                            {r.invoiceNumber && <span>Bill: <strong className="font-mono text-[#18243A]">{r.invoiceNumber}</strong></span>}
                          </div>
                        </div>

                        <div className="text-right">
                          <span className="text-[10px] text-[#718096] block">Declared Amount</span>
                          <span className="text-lg font-mono font-extrabold text-[#18243A]">{formatInr(r.amount)}</span>
                          <div className="mt-1 flex items-center justify-end gap-2">
                            {r.proofUrl && (
                              <a
                                href={r.proofUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0F9D91] hover:underline"
                              >
                                <Eye className="w-3.5 h-3.5" /> Proof
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => setDetailReceipt(r)}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-[#315FEA] hover:underline cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5" /> View Details
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Mode-Specific Verification Box */}
                      {isCash && (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3 rounded-xl bg-[#F5F7FB] border border-[#E5EAF1]">
                          <div>
                            <label className="block text-[10px] font-bold text-[#718096] mb-1">
                              Physical Cash Received at Counter (₹)
                            </label>
                            <input
                              type="number"
                              min={0}
                              disabled={isFinalizedReceipt || isClosedLocked}
                              value={enteredCash}
                              onChange={(e) =>
                                setCashInputMap((p) => ({
                                  ...p,
                                  [r.id]: Math.max(0, Number(e.target.value) || 0),
                                }))
                              }
                              className="mi-input w-full font-mono font-bold bg-white"
                            />
                          </div>
                          <div>
                            <span className="block text-[10px] font-bold text-[#718096] mb-1">Auto Short / Excess</span>
                            <div
                              className={`px-3 py-2 rounded-lg font-mono font-bold text-xs border ${
                                Math.abs(cashDelta) < 0.01
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : cashDelta < 0
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-sky-50 text-sky-700 border-sky-200'
                              }`}
                            >
                              {Math.abs(cashDelta) < 0.01
                                ? 'Exact Match (₹0)'
                                : cashDelta < 0
                                ? `SHORT: -${formatInr(Math.abs(cashDelta))}`
                                : `EXCESS: +${formatInr(cashDelta)}`}
                            </div>
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-[#718096] mb-1">
                              Difference Reason {Math.abs(cashDelta) > 0.01 ? '*' : '(if any)'}
                            </label>
                            <input
                              type="text"
                              disabled={isFinalizedReceipt || isClosedLocked}
                              value={cashDiffReasonMap[r.id] ?? r.shortExcessReason ?? ''}
                              onChange={(e) => setCashDiffReasonMap((p) => ({ ...p, [r.id]: e.target.value }))}
                              placeholder="Short/Excess होने पर कारण अनिवार्य..."
                              className="mi-input w-full bg-white"
                            />
                          </div>
                        </div>
                      )}

                      {isOnline && gwInfo && (
                        <div className="p-3 rounded-xl bg-[#F5F7FB] border border-[#E5EAF1] flex flex-wrap items-center justify-between gap-2">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <CreditCard className="w-3.5 h-3.5 text-[#0F9D91]" />
                              <span className="font-bold text-[#18243A]">
                                UTR / Transaction Ref:{' '}
                                <span className="font-mono text-[#315FEA]">{r.utrRef || 'Not Provided'}</span>
                              </span>
                            </div>
                            <p className="text-[11px] text-[#718096]">
                              चेतावनी: केवल Screenshot देखकर Verify न करें — Bank Statement या Payment Gateway Status से मिलान अवश्य करें।
                            </p>
                          </div>
                          <span
                            className={`px-2.5 py-1 rounded-lg font-bold text-[11px] border ${
                              gwInfo.tone === 'emerald'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {gwInfo.label}
                          </span>
                        </div>
                      )}

                      {isCheque && (
                        <div className="p-3 rounded-xl bg-indigo-50/50 border border-indigo-200/80 grid grid-cols-1 sm:grid-cols-4 gap-2 text-[11px]">
                          <div>
                            <span className="text-[#718096] block text-[10px]">Cheque Number</span>
                            <strong className="font-mono text-[#18243A]">{r.chequeNumber || '—'}</strong>
                          </div>
                          <div>
                            <span className="text-[#718096] block text-[10px]">Bank Name</span>
                            <strong className="text-[#18243A]">{r.chequeBank || '—'}</strong>
                          </div>
                          <div>
                            <span className="text-[#718096] block text-[10px]">Cheque Date</span>
                            <strong className="font-mono text-[#18243A]">{r.chequeDate || '—'}</strong>
                          </div>
                          <div>
                            <span className="text-[#718096] block text-[10px]">Balance Effect</span>
                            <strong className={r.chequeStatus === 'CLEARED' ? 'text-emerald-700' : 'text-amber-700'}>
                              {r.chequeStatus === 'CLEARED' ? 'Cleared (Settled)' : 'Pending Clearing (Not Counted)'}
                            </strong>
                          </div>
                        </div>
                      )}

                      {/* Existing Note / Clarification */}
                      {(r.verificationNote || r.clarificationNote) && (
                        <div className="px-3 py-2 rounded-lg bg-slate-50 border border-[#E5EAF1] text-[11px] text-[#18243A]">
                          <strong>Last Note:</strong> {r.clarificationNote || r.verificationNote}
                          {r.verifiedByName && (
                            <span className="text-[#718096]"> — by {r.verifiedByName} ({formatDateTime(r.verifiedAt)})</span>
                          )}
                        </div>
                      )}

                      {/* Individual Action Controls */}
                      {canVerify && !isClosedLocked && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <input
                            type="text"
                            value={receiptActionNoteMap[r.id] || ''}
                            onChange={(e) => setReceiptActionNoteMap((p) => ({ ...p, [r.id]: e.target.value }))}
                            placeholder="Verification note / Reject or Clarification reason *"
                            className="mi-input flex-1 min-w-[220px]"
                          />
                          <div className="flex flex-wrap items-center gap-1.5">
                            {!isCheque ? (
                              <>
                                {r.verificationStatus !== 'VERIFIED' && (
                                  <button
                                    type="button"
                                    disabled={receiptBusyId === r.id}
                                    onClick={() => handleReceiptAction(r, 'VERIFY')}
                                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Verify</span>
                                  </button>
                                )}
                                {r.verificationStatus !== 'VERIFIED' && r.verificationStatus !== 'REJECTED' && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={receiptBusyId === r.id}
                                      onClick={() => handleReceiptAction(r, 'NEED_CLARIFICATION')}
                                      className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                    >
                                      <HelpCircle className="w-3.5 h-3.5" />
                                      <span>Need Clarification</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={receiptBusyId === r.id}
                                      onClick={() => handleReceiptAction(r, 'REJECT')}
                                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                    >
                                      <XCircle className="w-3.5 h-3.5" />
                                      <span>Reject / Dispute</span>
                                    </button>
                                  </>
                                )}
                              </>
                            ) : (
                              <>
                                {r.chequeDepositStatus !== 'DEPOSITED' && r.chequeStatus !== 'CLEARED' && r.chequeStatus !== 'BOUNCED' && (
                                  <button
                                    type="button"
                                    disabled={receiptBusyId === r.id}
                                    onClick={() => handleReceiptAction(r, 'DEPOSIT_CHEQUE')}
                                    className="px-3 py-1.5 rounded-lg bg-[#315FEA] hover:bg-[#244FD4] text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                  >
                                    <Landmark className="w-3.5 h-3.5" />
                                    <span>Mark Deposited</span>
                                  </button>
                                )}
                                {r.chequeStatus !== 'CLEARED' && r.chequeStatus !== 'BOUNCED' && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={receiptBusyId === r.id}
                                      onClick={() => handleReceiptAction(r, 'CLEAR_CHEQUE')}
                                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      <span>Clear Cheque</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={receiptBusyId === r.id}
                                      onClick={() => handleReceiptAction(r, 'BOUNCE_CHEQUE')}
                                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                    >
                                      <XCircle className="w-3.5 h-3.5" />
                                      <span>Bounce Cheque</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={receiptBusyId === r.id}
                                      onClick={() => handleReceiptAction(r, 'NEED_CLARIFICATION')}
                                      className="px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold cursor-pointer disabled:opacity-50"
                                    >
                                      Clarification
                                    </button>
                                  </>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: DAILY ACTIVITY TIMELINE */}
        {detailTab === 'TIMELINE' && (
          <div className="mi-card p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EAF1] pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-[#18243A]">
                  Complete Daily Activity Timeline — {row.name} ({row.closingDate})
                </h3>
                <p className="text-[11px] text-[#718096]">
                  Shops Visited: {empVisits.length} · Orders: {empOrders.length} · Receipts: {empReceipts.length} · Expenses: {empExpenses.length}
                </p>
              </div>
            </div>

            {timeline.length === 0 ? (
              <div className="py-8 text-center text-[#718096]">इस दिनांक के लिए कोई गतिविधि लॉग उपलब्ध नहीं है।</div>
            ) : (
              <div className="relative pl-5 space-y-3 before:content-[''] before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-[#E5EAF1]">
                {timeline.map((ev) => (
                  <div key={ev.id} className="relative p-3 rounded-xl border border-[#E5EAF1] bg-[#F5F7FB]/60 flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`w-3 h-3 rounded-full absolute -left-[1.15rem] top-4 ring-4 ring-white ${
                        ev.tone === 'emerald'
                          ? 'bg-emerald-500'
                          : ev.tone === 'rose'
                          ? 'bg-rose-500'
                          : ev.tone === 'purple'
                          ? 'bg-purple-500'
                          : ev.tone === 'amber'
                          ? 'bg-amber-500'
                          : 'bg-[#315FEA]'
                      }`}
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[10px] font-bold text-[#718096]">{formatDateTime(ev.time)}</span>
                        <span className="px-1.5 py-0.5 rounded bg-white border border-[#E5EAF1] text-[10px] font-bold text-[#18243A]">
                          {ev.kind}
                        </span>
                        <span className="font-bold text-[#18243A]">{ev.title}</span>
                      </div>
                      <p className="text-[11px] text-[#718096] mt-0.5">{ev.subtitle}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {ev.amount !== undefined && (
                        <span className="font-mono font-bold text-sm text-[#18243A]">{formatInr(ev.amount)}</span>
                      )}
                      {renderStatusPill(ev.statusBadge)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: EXPENSE VERIFICATION & FINALIZE DAILY CLOSING */}
        {detailTab === 'EXPENSES_CLOSING' && (
          <div className="space-y-4">
            {/* Employee Separate Expense Verification */}
            <div className="mi-card overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E5EAF1] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#18243A] flex items-center gap-1.5">
                    <Wallet className="w-4 h-4 text-[#315FEA]" />
                    <span>Employee Daily Expenses Verification ({empExpenses.length})</span>
                  </h3>
                  <p className="text-[11px] text-[#718096]">
                    यहां से Approve / Reject होने वाला खर्च सीधे <strong>Expense Management / Expense Approvals</strong> में अपडेट होता है (कोई Duplicate Entry नहीं बनती)।
                  </p>
                </div>
                <span className="font-mono font-bold text-xs text-rose-700">
                  Total: {formatInr(summary.totalExpenses)}
                </span>
              </div>

              {empExpenses.length === 0 ? (
                <div className="p-6 text-center text-[#718096]">
                  {row.name} द्वारा {row.closingDate} को कोई खर्च (Expense) दर्ज नहीं किया गया है।
                </div>
              ) : (
                <div className="divide-y divide-[#E5EAF1]">
                  {empExpenses.map((ex) => {
                    const isPendingExp =
                      ex.status === 'PENDING_APPROVAL' ||
                      ex.status === 'REIMBURSEMENT_PENDING' ||
                      ex.status === 'REVISION_REQUIRED';

                    return (
                      <div key={ex.id} className="p-4 flex flex-col gap-2.5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-bold text-[#18243A]">{ex.expenseNumber || ex.id}</span>
                              <span className="px-2 py-0.5 rounded bg-slate-100 text-[#18243A] font-bold text-[10px]">
                                {ex.categoryLabel || ex.category}
                              </span>
                              {renderStatusPill(ex.status)}
                            </div>
                            <p className="font-semibold text-[#18243A] mt-1">{ex.description}</p>
                            <div className="text-[11px] text-[#718096] flex flex-wrap gap-3 mt-0.5">
                              <span>Date: {ex.date}</span>
                              {ex.routeOrShopName && <span>Shop/Route: {ex.routeOrShopName}</span>}
                              {ex.deliveryOrderRef && <span>Order Ref: {ex.deliveryOrderRef}</span>}
                              <span>Submitted By: {ex.userName}</span>
                              {(ex.receiptPhotoUrl || ex.attachmentUrl) && (
                                <a
                                  href={ex.receiptPhotoUrl || ex.attachmentUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[#0F9D91] font-bold underline inline-flex items-center gap-1"
                                >
                                  <Eye className="w-3 h-3" /> Bill Photo
                                </a>
                              )}
                            </div>
                          </div>
                          <div className="text-right font-mono">
                            <div className="text-base font-extrabold text-rose-700">{formatInr(ex.amount)}</div>
                            {ex.approvedAmount !== undefined && ex.approvedAmount !== ex.amount && (
                              <div className="text-[10px] text-emerald-700">Approved: {formatInr(ex.approvedAmount)}</div>
                            )}
                          </div>
                        </div>

                        {isPendingExp && canVerify && !isClosedLocked && (
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={expenseRemarkMap[ex.id] || ''}
                              onChange={(e) => setExpenseRemarkMap((p) => ({ ...p, [ex.id]: e.target.value }))}
                              placeholder="Remarks / Reject or Clarification reason..."
                              className="mi-input flex-1 min-w-[200px]"
                            />
                            <button
                              type="button"
                              disabled={expenseBusyId === ex.id}
                              onClick={() => handleExpenseAction(ex, 'APPROVE')}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-50"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={expenseBusyId === ex.id}
                              onClick={() => handleExpenseAction(ex, 'REQUEST_REVISION')}
                              className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold cursor-pointer disabled:opacity-50"
                            >
                              Need Clarification
                            </button>
                            <button
                              type="button"
                              disabled={expenseBusyId === ex.id}
                              onClick={() => handleExpenseAction(ex, 'REJECT')}
                              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Final Closing Summary & Save/Finalize */}
            <div className="mi-card p-5 space-y-4 border-2 border-[#315FEA]/25">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EAF1] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-[#18243A] flex items-center gap-2">
                    <Lock className="w-4 h-4 text-[#315FEA]" />
                    <span>Final Daily Closing Summary &amp; Lock — {row.name} ({row.closingDate})</span>
                  </h3>
                  <p className="text-[11px] text-[#718096]">
                    Finalize होने पर Biller Name, ID, Date/Time सुरक्षित होता है, सभी रसीदें Closing ID से लिंक होती हैं और स्थायी रिपोर्ट बनती है।
                  </p>
                </div>
                {row.closingRecord?.verifiedByName && (
                  <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                    Verified by {row.closingRecord.verifiedByName} ({formatDateTime(row.closingRecord.verifiedAt)})
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 font-mono tabular-nums text-xs">
                <div className="p-3 rounded-xl bg-[#F5F7FB] border border-[#E5EAF1]">
                  <span className="text-[10px] font-sans text-[#718096] block">Cash Declared / Verified</span>
                  <strong>{formatInr(summary.cashDeclared)}</strong>
                  <span className="block text-emerald-700 font-bold text-[11px]">Ver: {formatInr(summary.cashVerified)}</span>
                </div>
                <div className="p-3 rounded-xl bg-[#F5F7FB] border border-[#E5EAF1]">
                  <span className="text-[10px] font-sans text-[#718096] block">Online Declared / Verified</span>
                  <strong>{formatInr(summary.onlineDeclared)}</strong>
                  <span className="block text-emerald-700 font-bold text-[11px]">Ver: {formatInr(summary.onlineVerified)}</span>
                </div>
                <div className="p-3 rounded-xl bg-[#F5F7FB] border border-[#E5EAF1]">
                  <span className="text-[10px] font-sans text-[#718096] block">Cheque Recv / Cleared</span>
                  <strong>{formatInr(summary.chequeReceived)}</strong>
                  <span className="block text-emerald-700 font-bold text-[11px]">Clr: {formatInr(summary.chequeCleared)}</span>
                </div>
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                  <span className="text-[10px] font-sans text-amber-800 block">Pending Verification</span>
                  <strong className="text-amber-900">{formatInr(summary.pendingVerificationAmount)}</strong>
                  <span className="block text-rose-700 font-bold text-[11px]">Disputed: {formatInr(summary.disputedAmount)}</span>
                </div>
                <div className="p-3 rounded-xl bg-[#111C35] text-white">
                  <span className="text-[10px] font-sans text-slate-300 block">Final Closing Amount</span>
                  <strong className="text-base">{formatInr(summary.finalClosingAmount)}</strong>
                  <span className="block text-teal-300 text-[10px]">Verified − Approved Exp</span>
                </div>
              </div>

              {!isClosedLocked && canVerify ? (
                <div className="space-y-3 pt-2">
                  {summary.pendingVerificationAmount > 0 && (
                    <label className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowPartialClosing}
                        onChange={(e) => setAllowPartialClosing(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span className="text-[11px] text-amber-950">
                        <strong>Allow Partial Closing (Pending Amount Separately Preserved):</strong> ₹{summary.pendingVerificationAmount.toLocaleString('en-IN')} की लंबित/चेक रसीदों को छिपाया नहीं जाएगा — वे अलग Pending Verification के रूप में सुरक्षित रहेंगी।
                      </span>
                    </label>
                  )}

                  <div>
                    <label className="block font-bold text-[#18243A] mb-1">Final Closing Remarks (Optional)</label>
                    <textarea
                      rows={2}
                      value={closingRemarks}
                      onChange={(e) => setClosingRemarks(e.target.value)}
                      placeholder="Counter handover summary, short/excess notes, cheque deposit reference..."
                      className="mi-input w-full"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleFinalizeClosing}
                      className="px-5 py-2.5 rounded-xl bg-[#315FEA] hover:bg-[#244FD4] text-white font-bold text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 shadow-sm"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>{busy ? 'Finalizing...' : 'Save & Finalize Daily Closing'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold flex items-center gap-2">
                  <Lock className="w-4 h-4 text-emerald-700" />
                  <span>यह Daily Closing लॉक (Closed) हो चुकी है और Permanent Daily Closing Report में सुरक्षित है।</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Receipt Details Modal */}
        {detailReceipt && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
            <div className="w-full max-w-lg mi-card overflow-hidden text-xs">
              <div className="px-5 py-3.5 bg-[#111C35] text-white flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-sm">Receipt Details — {detailReceipt.receiptNumber}</h3>
                  <p className="text-[11px] text-slate-300">{detailReceipt.retailerName} ({detailReceipt.retailerCode})</p>
                </div>
                <button type="button" onClick={() => setDetailReceipt(null)} className="text-slate-300 hover:text-white cursor-pointer">
                  ✕
                </button>
              </div>
              <div className="p-5 space-y-2.5">
                <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-[#F5F7FB] border border-[#E5EAF1]">
                  <div><span className="text-[#718096] block text-[10px]">Amount</span><strong className="font-mono text-sm">{formatInr(detailReceipt.amount)}</strong></div>
                  <div><span className="text-[#718096] block text-[10px]">Payment Mode</span><strong>{detailReceipt.mode}</strong></div>
                  <div><span className="text-[#718096] block text-[10px]">Collected At</span><strong className="font-mono">{formatDateTime(detailReceipt.collectedAt)}</strong></div>
                  <div><span className="text-[#718096] block text-[10px]">Collected By</span><strong>{detailReceipt.collectorName}</strong></div>
                  <div><span className="text-[#718096] block text-[10px]">Order / Invoice</span><strong className="font-mono">{detailReceipt.orderNumber || detailReceipt.invoiceNumber || '—'}</strong></div>
                  <div><span className="text-[#718096] block text-[10px]">Verification Status</span><div>{renderStatusPill(detailReceipt.verificationStatus)}</div></div>
                  {detailReceipt.utrRef && <div><span className="text-[#718096] block text-[10px]">UTR / Ref</span><strong className="font-mono">{detailReceipt.utrRef}</strong></div>}
                  {detailReceipt.chequeNumber && <div><span className="text-[#718096] block text-[10px]">Cheque Details</span><strong className="font-mono">{detailReceipt.chequeNumber} ({detailReceipt.chequeBank})</strong></div>}
                  {detailReceipt.actualCashReceived !== undefined && (
                    <div><span className="text-[#718096] block text-[10px]">Actual Cash Counted</span><strong className="font-mono">{formatInr(detailReceipt.actualCashReceived)}</strong></div>
                  )}
                  {detailReceipt.closingId && (
                    <div><span className="text-[#718096] block text-[10px]">Linked Closing ID</span><strong className="font-mono">{detailReceipt.closingId}</strong></div>
                  )}
                </div>
                {detailReceipt.notes && (
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-[#E5EAF1]">
                    <span className="font-bold text-[#718096] block text-[10px]">Collector Remarks</span>
                    <span>{detailReceipt.notes}</span>
                  </div>
                )}
                {detailReceipt.verificationNote && (
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                    <span className="font-bold text-emerald-800 block text-[10px]">Biller Verification Note</span>
                    <span>{detailReceipt.verificationNote}</span>
                  </div>
                )}
                {detailReceipt.proofUrl && (
                  <div>
                    <a
                      href={detailReceipt.proofUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-[#315FEA] font-bold underline"
                    >
                      <Eye className="w-4 h-4" /> Open Proof Attachment in New Tab
                    </a>
                  </div>
                )}
                <div className="flex justify-end pt-2 border-t border-[#E5EAF1]">
                  <button type="button" onClick={() => setDetailReceipt(null)} className="mi-btn-primary px-4 py-1.5">
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Reopen Modal */}
        {reopenTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
            <div className="w-full max-w-md mi-card overflow-hidden text-xs">
              <div className="px-5 py-3.5 bg-[#111C35] text-white">
                <h3 className="font-bold text-sm text-white">Reopen Closed Collection Day — {reopenTarget.employeeName}</h3>
              </div>
              <div className="p-5 space-y-3">
                {err && <div className="p-2 rounded bg-rose-50 text-rose-800 font-bold">{err}</div>}
                <input
                  type="text"
                  value={reopenReason}
                  onChange={(e) => setReopenReason(e.target.value)}
                  placeholder="Mandatory reopen reason for audit log..."
                  className="mi-input w-full"
                />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setReopenTarget(null)} className="mi-btn-outline px-3 py-1.5 text-xs">
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!reopenReason.trim() || busy}
                    onClick={async () => {
                      setBusy(true);
                      const res = await reopenEmployeeCollectionClosing(reopenTarget.id, reopenReason.trim());
                      setBusy(false);
                      if (!res.success) {
                        setErr(res.error || 'Reopen failed');
                        return;
                      }
                      setMsg(`Reopened closing for ${reopenTarget.employeeName}`);
                      setReopenTarget(null);
                    }}
                    className="px-4 py-1.5 rounded-lg bg-[#315FEA] hover:bg-[#244FD4] text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    Confirm Reopen
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // MAIN DAILY CLOSING WORKSPACE (STAFF LIST + HANDOVER REGISTER)
  // ============================================================================
  return (
    <div className="space-y-4 text-xs mi-animate-in">
      {/* Header & Top Switcher */}
      <div className="mi-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#18243A]">
            Daily Closing — Salesman &amp; Delivery Boy Wise Verification
          </h2>
          <p className="text-[11px] text-[#718096]">
            कर्मचारी के नाम पर क्लिक करके उसकी Daily Activity Timeline, एक-एक Payment Receipt और Expenses सत्यापित करें व Daily Closing Finalize करें।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-[#F5F7FB] p-1 border border-[#E5EAF1]">
            <button
              type="button"
              onClick={() => setWorkspaceTab('EMPLOYEE_WISE')}
              className={`px-3 py-1.5 rounded-lg font-bold text-xs cursor-pointer transition-colors ${
                workspaceTab === 'EMPLOYEE_WISE'
                  ? 'bg-[#315FEA] text-white shadow-xs'
                  : 'text-[#18243A] hover:bg-white'
              }`}
            >
              Employee Daily Closing
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceTab('HANDOVER_REGISTER')}
              className={`px-3 py-1.5 rounded-lg font-bold text-xs cursor-pointer transition-colors ${
                workspaceTab === 'HANDOVER_REGISTER'
                  ? 'bg-[#315FEA] text-white shadow-xs'
                  : 'text-[#18243A] hover:bg-white'
              }`}
            >
              Handover Register &amp; External UPI ({externalUpiSubmissions.filter((u) => u.verificationStatus === 'PENDING_VERIFICATION').length})
            </button>
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <SparkKpiCard
          title="Selected Day Collection"
          value={formatInr(totalDayCollection)}
          subtitle={`Date: ${selectedDate}`}
          icon={<WalletCards className="w-4 h-4" />}
          tone="navy"
        />
        <SparkKpiCard
          title="Pending Receipts"
          value={totalDayPendingReceipts}
          subtitle="Awaiting individual verification"
          icon={<AlertTriangle className="w-4 h-4" />}
          tone="gold"
        />
        <SparkKpiCard
          title="Day Staff Expenses"
          value={formatInr(totalDayExpenses)}
          subtitle="Linked with Expense Approvals"
          icon={<Wallet className="w-4 h-4" />}
          tone="gold"
        />
        <SparkKpiCard
          title="Closed Employees"
          value={totalClosedEmployees}
          subtitle={`Out of ${salesmanRows.length + deliveryBoyRows.length} staff`}
          icon={<CheckCircle2 className="w-4 h-4" />}
          tone="teal"
        />
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{msg}</span>
        </div>
      )}
      {err && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600" />
          <span>{err}</span>
        </div>
      )}

      {workspaceTab === 'EMPLOYEE_WISE' ? (
        <div className="space-y-4">
          {/* Date & Search Controls */}
          <div className="mi-card p-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Calendar className="w-3.5 h-3.5 text-[#718096] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="mi-input pl-8 font-mono font-bold"
                />
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#718096] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={employeeSearch}
                  onChange={(e) => setEmployeeSearch(e.target.value)}
                  placeholder="Search Employee Name or ID..."
                  className="mi-input pl-8 w-56"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-[#18243A] cursor-pointer">
              <input
                type="checkbox"
                checked={showOnlyActive}
                onChange={(e) => setShowOnlyActive(e.target.checked)}
              />
              <span>Show only employees with activity today</span>
            </label>
          </div>

          {/* Section 1: Salesman Daily Closing */}
          {renderEmployeeSectionTable(
            'Salesman Daily Closing',
            'हर Salesman के ऑर्डर, Cash/Online/Cheque कलेक्शन, खर्च और रसीद सत्यापन की स्थिति',
            <UserCheck className="w-4 h-4" />,
            salesmanRows,
            false
          )}

          {/* Section 2: Delivery Boy Daily Closing */}
          {renderEmployeeSectionTable(
            'Delivery Boy Daily Closing',
            'हर Delivery Boy के डिलीवर्ड ऑर्डर, Cash/Online/Cheque कलेक्शन, खर्च और रसीद सत्यापन की स्थिति',
            <Truck className="w-4 h-4" />,
            deliveryBoyRows,
            true
          )}
        </div>
      ) : (
        /* SECONDARY TAB: EXISTING HANDOVER REGISTER, SUBMITTED SHEETS & EXTERNAL UPI */
        <div className="space-y-4">
          {/* Submitted Employee Closing Sheets */}
          <div className="mi-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EAF1] pb-2.5">
              <div>
                <h3 className="font-bold text-sm text-[#18243A]">Submitted Closing Sheets History</h3>
                <p className="text-[11px] text-[#718096]">पिछली व वर्तमान सबमिट की गई क्लोज़िंग शीट्स</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as any)} className="mi-input font-bold">
                  <option value="ALL">All Staff</option>
                  <option value="SALESMAN">Salesmen</option>
                  <option value="DELIVERY_BOY">Delivery Boys</option>
                </select>
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="mi-input font-semibold">
                  <option value="ALL">All Statuses</option>
                  <option value="PENDING_BILLER_VERIFICATION">Pending Verify</option>
                  <option value="VERIFIED">Verified</option>
                  <option value="DISCREPANCY_FOUND">Discrepancy</option>
                  <option value="RECONCILIATION_PENDING">Clarification Needed</option>
                  <option value="CLOSED">Closed / Locked</option>
                </select>
              </div>
            </div>

            {filteredLegacyClosings.length === 0 ? (
              <div className="py-6 text-center text-[#718096]">कोई सबमिट की गई क्लोज़िंग शीट नहीं मिली।</div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {filteredLegacyClosings.map((c) => {
                  const diff = (c.actualCashReceived ?? c.cashSubmitted) - c.cashTotal;
                  return (
                    <div key={c.id} className="p-3.5 rounded-xl border border-[#E5EAF1] bg-[#F5F7FB]/50 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-sm text-[#18243A]">
                            {c.employeeName} <span className="font-mono text-[11px] text-[#718096]">({c.employeeRole})</span>
                          </div>
                          <div className="text-[11px] font-mono text-[#718096]">
                            Date: {c.closingDate} · Submitted: {formatDateTime(c.submittedAt)}
                          </div>
                        </div>
                        {renderStatusPill(c.status)}
                      </div>
                      <div className="grid grid-cols-4 gap-2 font-mono text-[11px]">
                        <div className="p-2 rounded bg-white border border-[#E5EAF1]">
                          <span className="text-[10px] font-sans text-[#718096] block">Collected</span>
                          <strong>{formatInr(c.totalCollected)}</strong>
                        </div>
                        <div className="p-2 rounded bg-white border border-[#E5EAF1]">
                          <span className="text-[10px] font-sans text-[#718096] block">Cash Sub.</span>
                          <strong>{formatInr(c.cashSubmitted)}</strong>
                        </div>
                        <div className="p-2 rounded bg-white border border-[#E5EAF1]">
                          <span className="text-[10px] font-sans text-[#718096] block">Pending</span>
                          <strong>{formatInr(c.pendingCashAmount)}</strong>
                        </div>
                        <div className="p-2 rounded bg-white border border-[#E5EAF1]">
                          <span className="text-[10px] font-sans text-[#718096] block">Diff</span>
                          <strong className={diff < 0 ? 'text-rose-600' : 'text-emerald-700'}>
                            {diff >= 0 ? `+${formatInr(diff)}` : `-${formatInr(Math.abs(diff))}`}
                          </strong>
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] text-[#718096]">
                          {c.verifiedByName ? `Verified by ${c.verifiedByName}` : 'Pending Verification'}
                        </span>
                        <div className="flex gap-2">
                          {c.status !== 'CLOSED' && canVerify && (
                            <button type="button" onClick={() => openVerify(c)} className="mi-btn-primary px-2.5 py-1 text-[11px]">
                              Verify / Reconcile
                            </button>
                          )}
                          {c.status === 'CLOSED' && canReopen && (
                            <button
                              type="button"
                              onClick={() => {
                                setReopenTarget(c);
                                setReopenReason('');
                                setErr(null);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#315FEA] text-white font-bold text-[11px] cursor-pointer"
                            >
                              Admin Reopen
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Delivery Boy Cash Verification Register */}
          <div className="mi-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EAF1] pb-2.5">
              <div>
                <h3 className="font-bold text-sm text-[#18243A] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#0F9D91]" />
                  <span>Delivery Boy Cash Verification Register (Counter Handover — Zero Double Counting)</span>
                </h3>
                <p className="text-[11px] text-[#718096]">
                  ग्राहक का कैश डिलीवरी समय Pending रहता है; केवल Biller द्वारा काउंटर पर भौतिक गिनती सत्यापन के बाद ही Shopkeeper बैलेंस Settled होता है।
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-[#111C35] text-white font-mono font-bold text-[11px]">
                {billerCashHandoverRegister.length} Entries
              </span>
            </div>

            {deliveryDayClosings.filter((d) => (d.closingStatus || d.status) !== 'VERIFIED' && d.status !== 'VERIFIED_BY_ADMIN').length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {deliveryDayClosings
                  .filter((d) => (d.closingStatus || d.status) !== 'VERIFIED' && d.status !== 'VERIFIED_BY_ADMIN')
                  .map((dc) => (
                    <div key={dc.id} className="p-3 rounded-xl border border-[#E5EAF1] bg-[#F5F7FB] flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-[#18243A]">
                          {dc.deliveryBoyName} · <span className="font-mono text-[#0F9D91]">{dc.handoverRefNumber || dc.reportNumber || dc.id}</span>
                        </div>
                        <div className="text-[11px] font-mono text-[#718096]">
                          Date: {dc.date} · Cash: {formatInr(dc.cashCollected)} · UPI: {formatInr(dc.upiCollected)}
                        </div>
                      </div>
                      {canVerify && (
                        <button
                          type="button"
                          onClick={() => {
                            setCashVerifyClosing(dc);
                            setCountedCashInput(dc.cashCollected);
                            setCashVerifyReason('');
                            setErr(null);
                          }}
                          className="mi-btn-primary px-3 py-1.5"
                        >
                          Count &amp; Verify Cash
                        </button>
                      )}
                    </div>
                  ))}
              </div>
            )}

            <div className="erp-table-wrap border border-[#E5EAF1] rounded-xl overflow-hidden">
              <table className="w-full mi-table tabular-nums text-left">
                <thead>
                  <tr>
                    <th>Handover Ref</th>
                    <th>Date</th>
                    <th>Delivery Boy</th>
                    <th>Declared Cash</th>
                    <th>Counted Cash</th>
                    <th>Diff</th>
                    <th>Verified By</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {billerCashHandoverRegister.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-5 text-[#718096]">
                        अभी कोई Counter Cash Handover रजिस्टर एंट्री नहीं है।
                      </td>
                    </tr>
                  ) : (
                    billerCashHandoverRegister.map((reg) => (
                      <tr key={reg.id}>
                        <td className="font-mono font-bold text-[#0F9D91]">{reg.handoverRefNumber}</td>
                        <td className="font-mono">{reg.date}</td>
                        <td className="font-bold">{reg.deliveryBoyName}</td>
                        <td className="font-mono">{formatInr(reg.declaredCash)}</td>
                        <td className="font-mono font-bold">{formatInr(reg.physicallyCountedCash)}</td>
                        <td className={`font-mono font-bold ${Math.abs(reg.differenceAmount || 0) > 0.01 ? 'text-rose-600' : 'text-emerald-600'}`}>
                          {formatInr(reg.differenceAmount)}
                        </td>
                        <td>{reg.billerName || '—'}</td>
                        <td>{renderStatusPill(reg.status)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* External / Invoice QR UPI Verification Queue */}
          <div className="mi-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EAF1] pb-2.5">
              <div>
                <h3 className="font-bold text-sm text-[#18243A] flex items-center gap-1.5">
                  <QrCode className="w-4 h-4 text-[#0F9D91]" />
                  <span>External / Invoice QR UPI Verification Queue</span>
                </h3>
                <p className="text-[11px] text-[#718096]">
                  Approve होने तक Shopkeeper बैलेंस कम नहीं होता।
                </p>
              </div>
            </div>

            {externalUpiSubmissions.length === 0 ? (
              <p className="text-center py-5 text-[#718096]">कोई External / Invoice QR UPI सबमिशन नहीं मिला।</p>
            ) : (
              <div className="erp-table-wrap border border-[#E5EAF1] rounded-xl overflow-hidden">
                <table className="w-full mi-table tabular-nums text-left">
                  <thead>
                    <tr>
                      <th>UTR &amp; Source</th>
                      <th>Shopkeeper &amp; Staff</th>
                      <th>Amount</th>
                      <th>Paid Time</th>
                      <th>Proof</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {externalUpiSubmissions.map((sub) => (
                      <tr key={sub.id}>
                        <td>
                          <div className="font-mono font-bold">{sub.utrNumber}</div>
                          <span className="text-[10px] text-[#718096]">{sub.upiReference || sub.receiptRef}</span>
                        </td>
                        <td>
                          <div className="font-bold">{sub.retailerName || sub.retailerId}</div>
                          <span className="text-[10px] text-[#718096]">By: {sub.deliveryBoyName}</span>
                        </td>
                        <td className="font-mono font-bold text-[#0F9D91]">{formatInr(sub.amount)}</td>
                        <td className="font-mono text-[11px]">{sub.paymentTimestamp || sub.createdAt.slice(0, 16)}</td>
                        <td>
                          {sub.screenshotUrl ? (
                            <a href={sub.screenshotUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#0F9D91] font-bold underline">
                              <Eye className="w-3.5 h-3.5" /> Proof
                            </a>
                          ) : '—'}
                        </td>
                        <td>{renderStatusPill(sub.verificationStatus)}</td>
                        <td>
                          {sub.verificationStatus === 'PENDING_VERIFICATION' && canVerifyExternalUpi ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={upiActionId === sub.id}
                                onClick={async () => {
                                  setUpiActionId(sub.id);
                                  const r = await verifyExternalUpi(sub.id, 'APPROVE', 'Verified against bank statement');
                                  setUpiActionId(null);
                                  if (!r.success) setErr(r.error || 'Verify failed');
                                  else setMsg(`UTR ${sub.utrNumber} verified & settled!`);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-50"
                              >
                                Approve
                              </button>
                              <input
                                type="text"
                                placeholder="Reject reason *"
                                value={upiRejectReasonMap[sub.id] || ''}
                                onChange={(e) => setUpiRejectReasonMap((p) => ({ ...p, [sub.id]: e.target.value }))}
                                className="mi-input py-1 w-32"
                              />
                              <button
                                type="button"
                                disabled={upiActionId === sub.id}
                                onClick={async () => {
                                  const reason = (upiRejectReasonMap[sub.id] || '').trim();
                                  if (!reason) {
                                    setErr('Reject करने के लिए कारण अनिवार्य है।');
                                    return;
                                  }
                                  setUpiActionId(sub.id);
                                  const r = await verifyExternalUpi(sub.id, 'REJECT', reason);
                                  setUpiActionId(null);
                                  if (!r.success) setErr(r.error || 'Reject failed');
                                  else setMsg(`UTR ${sub.utrNumber} rejected.`);
                                }}
                                className="mi-btn-danger px-2.5 py-1"
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-[#718096]">
                              {sub.verifiedByName ? `By ${sub.verifiedByName}` : sub.verificationNote || '—'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Legacy Verify Modal */}
      {activeClosing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg mi-card overflow-hidden text-xs">
            <div className="px-5 py-3.5 bg-[#111C35] text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-white">Verify Collection Closing — {activeClosing.employeeName}</h3>
                <p className="text-[11px] text-slate-300">Date: {activeClosing.closingDate}</p>
              </div>
              <button type="button" onClick={() => setActiveClosing(null)} className="text-slate-300 hover:text-white cursor-pointer">
                ✕
              </button>
            </div>
            <div className="p-5 space-y-3">
              {err && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{err}</span>
                </div>
              )}
              <div>
                <label className="block font-bold mb-1">Actual Cash Received in Counter (₹) *</label>
                <input
                  type="number"
                  value={actualCash}
                  onChange={(e) => setActualCash(Math.max(0, Number(e.target.value) || 0))}
                  className="mi-input w-full font-mono font-bold"
                />
                <span className="text-[11px] text-[#718096]">
                  Declared Cash: {formatInr(activeClosing.cashTotal)} · Difference: <strong>{formatInr(actualCash - activeClosing.cashTotal)}</strong>
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 p-3 rounded-xl bg-[#F5F7FB] border border-[#E5EAF1]">
                {(
                  [
                    ['cashVerified', `Cash (${formatInr(activeClosing.cashTotal)})`],
                    ['upiVerified', `UPI (${formatInr(activeClosing.upiTotal)})`],
                    ['bankVerified', `Bank (${formatInr(activeClosing.bankTransferTotal)})`],
                    ['chequeVerified', `Cheque (${formatInr(activeClosing.chequeTotal)})`],
                  ] as const
                ).map(([k, lbl]) => (
                  <label key={k} className="flex items-center gap-2 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(modeChecks[k])}
                      onChange={(e) => setModeChecks((p) => ({ ...p, [k]: e.target.checked }))}
                    />
                    <span>{lbl}</span>
                  </label>
                ))}
              </div>
              <textarea
                rows={2}
                value={verifyNote}
                onChange={(e) => setVerifyNote(e.target.value)}
                placeholder="Verification / Discrepancy Notes..."
                className="mi-input w-full"
              />
              <div className="flex flex-wrap gap-2 justify-end pt-2 border-t border-[#E5EAF1]">
                <button type="button" disabled={busy} onClick={() => handleLegacyAction('CLARIFICATION')} className="px-3 py-1.5 rounded-lg bg-purple-600 text-white font-bold cursor-pointer">
                  Clarification
                </button>
                <button type="button" disabled={busy} onClick={() => handleLegacyAction('REJECT')} className="mi-btn-danger px-3 py-1.5 text-xs">
                  Reject
                </button>
                <button type="button" disabled={busy} onClick={() => handleLegacyAction('VERIFY')} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer">
                  Verify Only
                </button>
                <button type="button" disabled={busy} onClick={() => handleLegacyAction('CLOSE')} className="mi-btn-primary px-3.5 py-1.5 text-xs">
                  Verify &amp; Close Lock
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reopen Modal */}
      {reopenTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
          <div className="w-full max-w-md mi-card overflow-hidden text-xs">
            <div className="px-5 py-3.5 bg-[#111C35] text-white">
              <h3 className="font-bold text-sm text-white">Reopen Closed Collection Day — {reopenTarget.employeeName}</h3>
            </div>
            <div className="p-5 space-y-3">
              {err && <div className="p-2 rounded bg-rose-50 text-rose-800 font-bold">{err}</div>}
              <input
                type="text"
                value={reopenReason}
                onChange={(e) => setReopenReason(e.target.value)}
                placeholder="Mandatory reopen reason for audit log..."
                className="mi-input w-full"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setReopenTarget(null)} className="mi-btn-outline px-3 py-1.5 text-xs">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!reopenReason.trim() || busy}
                  onClick={async () => {
                    setBusy(true);
                    const res = await reopenEmployeeCollectionClosing(reopenTarget.id, reopenReason.trim());
                    setBusy(false);
                    if (!res.success) {
                      setErr(res.error || 'Reopen failed');
                      return;
                    }
                    setMsg(`Reopened closing for ${reopenTarget.employeeName}`);
                    setReopenTarget(null);
                  }}
                  className="px-4 py-1.5 rounded-lg bg-[#315FEA] hover:bg-[#244FD4] text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  Confirm Reopen
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Physical Counter Cash Handover Verification Modal */}
      {cashVerifyClosing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
          <div className="w-full max-w-md mi-card overflow-hidden text-xs">
            <div className="px-5 py-3.5 bg-[#111C35] text-white flex items-center justify-between">
              <h3 className="font-bold text-sm">Verify Cash Handover — {cashVerifyClosing.deliveryBoyName}</h3>
              <button type="button" onClick={() => setCashVerifyClosing(null)} className="text-slate-300 hover:text-white cursor-pointer">
                ✕
              </button>
            </div>
            <div className="p-5 space-y-3">
              {err && <div className="p-2 rounded bg-rose-50 text-rose-700 font-bold">{err}</div>}
              <div className="grid grid-cols-2 gap-2 p-3 rounded-xl bg-[#F5F7FB] border border-[#E5EAF1] font-mono">
                <div>
                  <span className="text-[10px] font-sans text-[#718096] block">Declared Cash</span>
                  <strong>{formatInr(cashVerifyClosing.cashCollected)}</strong>
                </div>
                <div>
                  <span className="text-[10px] font-sans text-[#718096] block">Difference</span>
                  <strong className={Math.abs(countedCashInput - cashVerifyClosing.cashCollected) > 0.01 ? 'text-rose-600' : 'text-emerald-600'}>
                    {formatInr(countedCashInput - cashVerifyClosing.cashCollected)}
                  </strong>
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Physically Counted Cash at Counter (₹) *</label>
                <input
                  type="number"
                  min={0}
                  value={countedCashInput}
                  onChange={(e) => setCountedCashInput(Math.max(0, Number(e.target.value) || 0))}
                  className="mi-input w-full font-mono font-bold"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">
                  Remark / Discrepancy Reason {Math.abs(countedCashInput - cashVerifyClosing.cashCollected) > 0.01 ? '*' : '(Optional)'}
                </label>
                <textarea
                  rows={2}
                  value={cashVerifyReason}
                  onChange={(e) => setCashVerifyReason(e.target.value)}
                  className="mi-input w-full"
                />
              </div>
              <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[#E5EAF1]">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (!cashVerifyReason.trim()) {
                      setErr('Clarification मांगने के लिए कारण लिखें।');
                      return;
                    }
                    setBusy(true);
                    const r = await actionDeliveryDayClosing(cashVerifyClosing.id, {
                      action: 'REQUEST_CLARIFICATION',
                      physicallyCountedCash: countedCashInput,
                      reason: cashVerifyReason.trim(),
                      note: cashVerifyReason.trim(),
                    });
                    setBusy(false);
                    if (!r.success) setErr(r.error || 'Action failed');
                    else {
                      setMsg(`Clarification requested from ${cashVerifyClosing.deliveryBoyName}.`);
                      setCashVerifyClosing(null);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#315FEA] text-white font-bold cursor-pointer"
                >
                  Clarification
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (!cashVerifyReason.trim()) {
                      setErr('Discrepancy चिह्नित करने के लिए कारण अनिवार्य है।');
                      return;
                    }
                    setBusy(true);
                    const r = await actionDeliveryDayClosing(cashVerifyClosing.id, {
                      action: 'MARK_DISCREPANCY',
                      physicallyCountedCash: countedCashInput,
                      reason: cashVerifyReason.trim(),
                      note: cashVerifyReason.trim(),
                    });
                    setBusy(false);
                    if (!r.success) setErr(r.error || 'Action failed');
                    else {
                      setMsg(`Discrepancy flagged for ${cashVerifyClosing.deliveryBoyName}.`);
                      setCashVerifyClosing(null);
                    }
                  }}
                  className="mi-btn-danger px-3 py-1.5"
                >
                  Discrepancy
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (Math.abs(countedCashInput - cashVerifyClosing.cashCollected) > 0.01 && !cashVerifyReason.trim()) {
                      setErr('गिने गए कैश में अंतर होने पर कारण लिखना अनिवार्य है।');
                      return;
                    }
                    setBusy(true);
                    const r = await actionDeliveryDayClosing(cashVerifyClosing.id, {
                      action: 'VERIFY_CASH_HANDOVER',
                      physicallyCountedCash: countedCashInput,
                      reason: cashVerifyReason.trim() || 'Physical cash verified at counter',
                      note: cashVerifyReason.trim() || 'Physical cash verified at counter',
                    });
                    setBusy(false);
                    if (!r.success) setErr(r.error || 'Verification failed');
                    else {
                      setMsg(`Cash Handover verified & settled!`);
                      setCashVerifyClosing(null);
                    }
                  }}
                  className="mi-btn-primary px-3.5 py-1.5"
                >
                  Verify Cash Handover
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

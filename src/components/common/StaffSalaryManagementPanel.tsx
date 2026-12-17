import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  Calculator,
  CheckCircle2,
  CreditCard,
  Download,
  FileText,
  History,
  Lock,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Users,
  Wallet,
  X,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import { useApp } from '../../context/AppContext';
import { erpApiFetch } from '../../utils/erpApi';

export type SalaryPortalMode = 'ADMIN' | 'BILLER';

export type AdminSalaryTab =
  | 'DASHBOARD'
  | 'STRUCTURE'
  | 'MONTHLY_PROCESSING'
  | 'ADVANCE'
  | 'DEDUCTION'
  | 'INCENTIVES'
  | 'ATTENDANCE_CALC'
  | 'LEAVE_DEDUCTION'
  | 'PAYMENT'
  | 'PENDING'
  | 'SLIPS'
  | 'HISTORY'
  | 'REPORTS';

export type BillerSalaryTab =
  | 'DASHBOARD'
  | 'STAFF_DETAILS'
  | 'MONTHLY_RECORDS'
  | 'ADVANCE'
  | 'DEDUCTION'
  | 'INCENTIVES'
  | 'PAYMENT'
  | 'PENDING'
  | 'PAID'
  | 'HISTORY'
  | 'SLIPS'
  | 'REPORTS';

interface SalaryStructureRow {
  userId: string;
  employeeId: string;
  userName: string;
  phone: string;
  role: string;
  salaryType: string;
  basicSalary: number;
  hra: number;
  conveyanceAllowance: number;
  specialAllowance: number;
  otherAllowance: number;
  totalAllowances: number;
  pfDeduction: number;
  esiDeduction: number;
  taxDeduction: number;
  fixedDeductions: number;
  grossStructure: number;
  effectiveFrom: string;
  updatedByName: string;
  updatedAt: string;
  notes: string;
}

interface MonthlySalaryRow {
  payrollRecordId: string | null;
  payrollStatus: string;
  userId: string;
  employeeId: string;
  userName: string;
  phone: string;
  role: string;
  month: string;
  basicSalary: number;
  allowances: number;
  allowanceBreakdown: { hra: number; conveyance: number; special: number; other: number };
  approvedIncentives: number;
  approvedDeductions: number;
  advanceTakenTotal: number;
  advanceBalanceTotal: number;
  advanceRecovery: number;
  attendanceSummary: {
    monthDays: number;
    presentDays: number;
    halfDays: number;
    absentDays: number;
    lateCount: number;
    approvedPaidLeaveDays: number;
    approvedUnpaidLeaveDays: number;
  };
  applicableLeaveDeduction: number;
  approvedCorrectionDelta: number;
  netPayable: number;
  paidAmount: number;
  pendingApprovalPaymentAmt: number;
  pendingAmount: number;
  paymentStatus: 'PAID' | 'PARTIAL' | 'PENDING';
  paymentDate: string;
  paymentMode: string;
  transactionRef: string;
  remarks: string;
  paymentEntriesCount: number;
}

interface SalaryOverviewResponse {
  viewerRole: string;
  viewerUserId: string;
  policy: {
    requireAdminApprovalForBillerAdvance: boolean;
    requireAdminApprovalForBillerDeduction: boolean;
    requireAdminApprovalForBillerPayment: boolean;
    allowBillerEditBasicSalary: boolean;
    updatedBy: string;
    updatedAt: string;
  };
  summary: {
    month: string;
    staffCount: number;
    totalBasic: number;
    totalAllowances: number;
    totalIncentives: number;
    totalDeductions: number;
    totalAdvanceRecovery: number;
    totalNetPayable: number;
    totalPaid: number;
    totalPending: number;
    pendingApprovalsCount: number;
  };
  structures: SalaryStructureRow[];
  monthlySheet: MonthlySalaryRow[];
  advances: Array<{
    id: string;
    userId: string;
    userName: string;
    amount: number;
    date: string;
    reason: string;
    monthlyRecoveryAmount: number;
    recoveredAmount: number;
    balanceAmount: number;
    status: string;
    paymentMode: string;
    referenceNumber: string;
    approvalStatus: string;
    submittedByName: string;
    submittedByRole: string;
    approvedByName: string;
  }>;
  deductions: Array<{
    id: string;
    user_id: string;
    user_name: string;
    month: string;
    category: string;
    amount: number;
    deduction_date: string;
    reason: string;
    document_ref: string;
    status: string;
    submitted_by_name: string;
    submitted_by_role: string;
    approved_by_name: string | null;
    created_at: string;
  }>;
  payments: Array<{
    id: string;
    receipt_number: string;
    user_id: string;
    user_name: string;
    month: string;
    amount: number;
    payment_mode: string;
    reference_number: string;
    payment_date: string;
    remarks: string;
    status: string;
    created_by_name: string;
    created_by_role: string;
    approved_by_name: string | null;
    created_at: string;
  }>;
  corrections: Array<{
    id: string;
    user_id: string;
    user_name: string;
    month: string;
    field_changed: string;
    old_value: string;
    new_value: string;
    delta_amount: number;
    reason: string;
    status: string;
    created_by_name: string;
    created_by_role: string;
    created_at: string;
  }>;
  incentives: Array<{
    id: string;
    user_id: string;
    user_name: string;
    month: string;
    rule_name: string;
    basis_amount: number;
    calculated_amount: number;
    status: string;
    remarks: string;
    approved_by_name: string | null;
    created_at: string;
  }>;
}

function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

interface Props {
  mode: SalaryPortalMode;
  initialTab?: string;
}

const ADMIN_TABS: Array<{ id: AdminSalaryTab; label: string }> = [
  { id: 'DASHBOARD', label: 'Salary Dashboard' },
  { id: 'STRUCTURE', label: 'Salary Structure' },
  { id: 'MONTHLY_PROCESSING', label: 'Monthly Processing' },
  { id: 'ADVANCE', label: 'Salary Advance' },
  { id: 'DEDUCTION', label: 'Salary Deduction' },
  { id: 'INCENTIVES', label: 'Incentives' },
  { id: 'ATTENDANCE_CALC', label: 'Attendance Calculation' },
  { id: 'LEAVE_DEDUCTION', label: 'Leave Deduction' },
  { id: 'PAYMENT', label: 'Salary Payment' },
  { id: 'PENDING', label: 'Pending Salary' },
  { id: 'SLIPS', label: 'Salary Slips' },
  { id: 'HISTORY', label: 'Salary History' },
  { id: 'REPORTS', label: 'Salary Reports' },
];

const BILLER_TABS: Array<{ id: BillerSalaryTab; label: string }> = [
  { id: 'DASHBOARD', label: 'Salary Dashboard' },
  { id: 'STAFF_DETAILS', label: 'Staff Salary Details' },
  { id: 'MONTHLY_RECORDS', label: 'Monthly Records' },
  { id: 'ADVANCE', label: 'Salary Advance Entry' },
  { id: 'DEDUCTION', label: 'Salary Deduction Entry' },
  { id: 'INCENTIVES', label: 'Incentive Records' },
  { id: 'PAYMENT', label: 'Salary Payment Entry' },
  { id: 'PENDING', label: 'Pending Salary' },
  { id: 'PAID', label: 'Paid Salary' },
  { id: 'HISTORY', label: 'Salary History' },
  { id: 'SLIPS', label: 'Salary Slip / Print' },
  { id: 'REPORTS', label: 'Salary Reports' },
];

export const StaffSalaryManagementPanel: React.FC<Props> = ({ mode, initialTab }) => {
  const { companySettings, refreshBootstrap } = useApp();
  const isAdmin = mode === 'ADMIN';

  const [activeTab, setActiveTab] = useState<string>(initialTab || 'DASHBOARD');
  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);
  const [month, setMonth] = useState<string>(() => new Date().toISOString().slice(0, 7));
  const [data, setData] = useState<SalaryOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Filters & Pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PAID' | 'PARTIAL' | 'PENDING'>('ALL');
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  // Structure edit modal (Admin)
  const [editingStructure, setEditingStructure] = useState<SalaryStructureRow | null>(null);
  const [structForm, setStructForm] = useState({
    basicSalary: 0,
    hra: 0,
    conveyanceAllowance: 0,
    specialAllowance: 0,
    otherAllowance: 0,
    pfDeduction: 0,
    esiDeduction: 0,
    taxDeduction: 0,
    effectiveFrom: new Date().toISOString().slice(0, 10),
    reason: '',
    notes: '',
  });

  // Advance form
  const [advForm, setAdvForm] = useState({
    userId: '',
    amount: 2000,
    monthlyRecoveryAmount: 1000,
    date: new Date().toISOString().slice(0, 10),
    paymentMode: 'CASH',
    referenceNumber: '',
    reason: '',
  });

  // Deduction form
  const [dedForm, setDedForm] = useState({
    userId: '',
    category: 'SHORTAGE_DAMAGE',
    amount: 500,
    deductionDate: new Date().toISOString().slice(0, 10),
    documentRef: '',
    reason: '',
  });

  // Payment form (supports partial & multiple payments)
  const [payForm, setPayForm] = useState({
    userId: '',
    amount: 0,
    paymentMode: 'BANK_TRANSFER',
    referenceNumber: '',
    paymentDate: new Date().toISOString().slice(0, 10),
    remarks: '',
  });

  // Correction modal (immutable)
  const [corrTarget, setCorrTarget] = useState<MonthlySalaryRow | null>(null);
  const [corrForm, setCorrForm] = useState({
    fieldChanged: 'ARREAR_BONUS',
    deltaAmount: 500,
    reason: '',
  });

  // Policy edit modal (Admin)
  const [showPolicyModal, setShowPolicyModal] = useState(false);

  const notify = (msg: string) => {
    setErrorMsg(null);
    setToast(msg);
    setTimeout(() => setToast(null), 4500);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await erpApiFetch<SalaryOverviewResponse>(`/api/salary/overview?month=${encodeURIComponent(month)}`);
      setData(res);
      if (res.structures.length > 0) {
        const defaultEmp = res.structures.find((s) => s.userId !== res.viewerUserId) || res.structures[0];
        setAdvForm((p) => (p.userId ? p : { ...p, userId: defaultEmp.userId }));
        setDedForm((p) => (p.userId ? p : { ...p, userId: defaultEmp.userId }));
        setPayForm((p) => (p.userId ? p : { ...p, userId: defaultEmp.userId }));
        setSelectedStaffId((prev) => prev || defaultEmp.userId);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load staff salary data.');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  // Auto-fill pending balance when selecting employee in payment form
  const selectedPayRow = useMemo(
    () => data?.monthlySheet.find((r) => r.userId === payForm.userId) || null,
    [data, payForm.userId]
  );

  const filteredSheet = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (data?.monthlySheet || []).filter((r) => {
      if (statusFilter !== 'ALL' && r.paymentStatus !== statusFilter) return false;
      if (activeTab === 'PENDING' && r.pendingAmount <= 0) return false;
      if (activeTab === 'PAID' && r.paidAmount <= 0) return false;
      if (!q) return true;
      return (
        r.userName.toLowerCase().includes(q) ||
        r.employeeId.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        r.role.toLowerCase().includes(q)
      );
    });
  }, [data, searchQuery, statusFilter, activeTab]);

  const totalPages = Math.max(1, Math.ceil(filteredSheet.length / pageSize));
  const pagedSheet = filteredSheet.slice((page - 1) * pageSize, page * pageSize);

  const generateSalarySlipPdf = (row: MonthlySalaryRow) => {
    const doc = new jsPDF();
    doc.setFontSize(15);
    doc.text(companySettings.companyName || 'Monika Industries', 14, 18);
    doc.setFontSize(9);
    doc.text(`${companySettings.address}, ${companySettings.cityStatePin}`, 14, 24);
    doc.text(`GSTIN: ${companySettings.gstNumber} · Official Staff Salary Slip (${row.month})`, 14, 29);
    doc.line(14, 33, 196, 33);

    doc.setFontSize(10);
    doc.text(`Employee: ${row.userName} (${row.employeeId})`, 14, 41);
    doc.text(`Role: ${row.role} · Mobile: ${row.phone}`, 14, 47);
    doc.text(`Payment Status: ${row.paymentStatus} · Paid: Rs. ${row.paidAmount.toLocaleString('en-IN')} · Pending: Rs. ${row.pendingAmount.toLocaleString('en-IN')}`, 14, 53);
    if (row.transactionRef) {
      doc.text(`Last Payment: ${row.paymentDate} · Mode: ${row.paymentMode} · Ref: ${row.transactionRef}`, 14, 59);
    }

    doc.line(14, 64, 196, 64);
    doc.setFontSize(9);
    doc.text(
      `Attendance (${row.attendanceSummary.monthDays} days): Present ${row.attendanceSummary.presentDays} · Half ${row.attendanceSummary.halfDays} · Absent ${row.attendanceSummary.absentDays} · Paid Leave ${row.attendanceSummary.approvedPaidLeaveDays} · Unpaid Leave ${row.attendanceSummary.approvedUnpaidLeaveDays}`,
      14,
      71
    );

    doc.line(14, 76, 196, 76);
    const lines: [string, string][] = [
      ['Basic Salary', `Rs. ${row.basicSalary.toLocaleString('en-IN')}`],
      ['Allowances (HRA + Conv + Special + Other)', `+ Rs. ${row.allowances.toLocaleString('en-IN')}`],
      ['Approved Incentives', `+ Rs. ${row.approvedIncentives.toLocaleString('en-IN')}`],
      ['Approved Corrections / Arrears', `${row.approvedCorrectionDelta >= 0 ? '+' : '-'} Rs. ${Math.abs(row.approvedCorrectionDelta).toLocaleString('en-IN')}`],
      ['Approved Deductions (Fixed + Monthly)', `- Rs. ${row.approvedDeductions.toLocaleString('en-IN')}`],
      ['Advance Recovery (EMI)', `- Rs. ${row.advanceRecovery.toLocaleString('en-IN')}`],
      ['Applicable Leave / Absence Deduction', `- Rs. ${row.applicableLeaveDeduction.toLocaleString('en-IN')}`],
    ];
    let y = 84;
    for (const [k, v] of lines) {
      doc.text(k, 16, y);
      doc.text(v, 192, y, { align: 'right' });
      y += 7;
    }
    doc.line(14, y, 196, y);
    y += 8;
    doc.setFontSize(12);
    doc.text('NET PAYABLE SALARY', 16, y);
    doc.text(`Rs. ${row.netPayable.toLocaleString('en-IN')}`, 192, y, { align: 'right' });
    y += 8;
    doc.setFontSize(10);
    doc.text(`Paid Amount: Rs. ${row.paidAmount.toLocaleString('en-IN')}`, 16, y);
    doc.text(`Pending Balance: Rs. ${row.pendingAmount.toLocaleString('en-IN')}`, 192, y, { align: 'right' });
    doc.save(`SalarySlip_${row.userName.replace(/\s+/g, '_')}_${row.month}.pdf`);
  };

  const generatePaymentReceiptPdf = (pay: SalaryOverviewResponse['payments'][number]) => {
    const doc = new jsPDF();
    doc.setFontSize(15);
    doc.text(companySettings.companyName || 'Monika Industries', 14, 18);
    doc.setFontSize(10);
    doc.text('SALARY PAYMENT RECEIPT', 14, 26);
    doc.line(14, 30, 196, 30);
    doc.setFontSize(10);
    const lines = [
      `Receipt Number: ${pay.receipt_number}`,
      `Employee: ${pay.user_name}`,
      `Salary Month: ${pay.month}`,
      `Amount Paid: Rs. ${Number(pay.amount).toLocaleString('en-IN')}`,
      `Payment Mode: ${pay.payment_mode}`,
      `Transaction Reference: ${pay.reference_number}`,
      `Payment Date: ${pay.payment_date}`,
      `Approval Status: ${pay.status}`,
      `Recorded By: ${pay.created_by_name} (${pay.created_by_role})`,
      `Approved By: ${pay.approved_by_name || 'Pending Admin Approval'}`,
      `Remarks: ${pay.remarks || '-'}`,
    ];
    let y = 40;
    for (const l of lines) {
      doc.text(l, 14, y);
      y += 8;
    }
    doc.save(`SalaryReceipt_${pay.receipt_number}.pdf`);
  };

  const generateEmployeeStatementPdf = (empId: string) => {
    if (!data) return;
    const emp = data.structures.find((s) => s.userId === empId);
    const empPays = data.payments.filter((p) => p.user_id === empId);
    const empAdvs = data.advances.filter((a) => a.userId === empId);
    const empDeds = data.deductions.filter((d) => d.user_id === empId);
    const doc = new jsPDF();
    doc.setFontSize(14);
    doc.text(`${companySettings.companyName || 'Monika Industries'} — Staff Salary Statement`, 14, 18);
    doc.setFontSize(10);
    doc.text(`Employee: ${emp?.userName || empId} (${emp?.employeeId || ''}) · Role: ${emp?.role || ''}`, 14, 26);
    doc.text(`Current Basic: Rs. ${(emp?.basicSalary || 0).toLocaleString('en-IN')} · Allowances: Rs. ${(emp?.totalAllowances || 0).toLocaleString('en-IN')}`, 14, 32);
    doc.line(14, 36, 196, 36);
    let y = 44;
    doc.setFontSize(10);
    doc.text(`Salary Payments (${empPays.length})`, 14, y);
    y += 6;
    doc.setFontSize(8.5);
    for (const p of empPays.slice(0, 15)) {
      doc.text(`${p.payment_date} | ${p.month} | ${p.receipt_number} | Rs. ${p.amount} | ${p.payment_mode} | ${p.status}`, 14, y);
      y += 5.5;
    }
    y += 5;
    doc.setFontSize(10);
    doc.text(`Salary Advances (${empAdvs.length}) & Deductions (${empDeds.length})`, 14, y);
    y += 6;
    doc.setFontSize(8.5);
    for (const a of empAdvs.slice(0, 8)) {
      doc.text(`ADV ${a.date} | Amt Rs. ${a.amount} | Bal Rs. ${a.balanceAmount} | ${a.approvalStatus} | ${a.reason}`, 14, y);
      y += 5.5;
    }
    for (const d of empDeds.slice(0, 8)) {
      doc.text(`DED ${d.deduction_date} | ${d.month} | ${d.category} | Rs. ${d.amount} | ${d.status} | ${d.reason}`, 14, y);
      y += 5.5;
    }
    doc.save(`SalaryStatement_${(emp?.userName || empId).replace(/\s+/g, '_')}.pdf`);
  };

  // Handlers
  const handleProcessMonth = async () => {
    setBusy(true);
    try {
      const res = await erpApiFetch<{ createdCount: number; updatedDraftCount: number; skippedLockedCount: number }>(
        '/api/salary/process-month',
        { method: 'POST', body: JSON.stringify({ month }) }
      );
      notify(
        `Processed ${month} salary: Created ${res.createdCount}, Updated ${res.updatedDraftCount}, Locked Preserved ${res.skippedLockedCount}.`
      );
      await loadData();
      void refreshBootstrap();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process month');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveStructure = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStructure) return;
    setBusy(true);
    try {
      await erpApiFetch(`/api/salary/structure/${encodeURIComponent(editingStructure.userId)}`, {
        method: 'PUT',
        body: JSON.stringify(structForm),
      });
      notify(`Updated salary structure for ${editingStructure.userName}.`);
      setEditingStructure(null);
      await loadData();
      void refreshBootstrap();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update salary structure');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await erpApiFetch<{ advance: { approvalStatus: string } }>('/api/salary/advances', {
        method: 'POST',
        body: JSON.stringify(advForm),
      });
      notify(
        res.advance.approvalStatus === 'PENDING_APPROVAL'
          ? 'Salary advance submitted for Admin approval.'
          : 'Salary advance recorded and added to employee salary history.'
      );
      setAdvForm((p) => ({ ...p, referenceNumber: '', reason: '' }));
      await loadData();
      void refreshBootstrap();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Advance save failed');
    } finally {
      setBusy(false);
    }
  };

  const handleAdvanceDecision = async (id: string, decision: 'APPROVE' | 'REJECT' | 'RECOVER', recoverAmount?: number) => {
    setBusy(true);
    try {
      await erpApiFetch(`/api/salary/advances/${encodeURIComponent(id)}/decision`, {
        method: 'PATCH',
        body: JSON.stringify({ decision, recoverAmount }),
      });
      notify(`Advance marked ${decision}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Advance update failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateDeduction = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await erpApiFetch<{ status: string }>('/api/salary/deductions', {
        method: 'POST',
        body: JSON.stringify({ ...dedForm, month }),
      });
      notify(
        res.status === 'PENDING_APPROVAL'
          ? 'Salary deduction submitted for Admin approval.'
          : 'Salary deduction approved and applied.'
      );
      setDedForm((p) => ({ ...p, documentRef: '', reason: '' }));
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Deduction failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDeductionDecision = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    setBusy(true);
    try {
      await erpApiFetch(`/api/salary/deductions/${encodeURIComponent(id)}/decision`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      notify(`Deduction ${decision}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Deduction update failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await erpApiFetch<{ payment: { receiptNumber: string; status: string } }>('/api/salary/payments', {
        method: 'POST',
        body: JSON.stringify({ ...payForm, month }),
      });
      notify(
        res.payment.status === 'PENDING_APPROVAL'
          ? `Payment ${res.payment.receiptNumber} recorded and sent for Admin approval.`
          : `Salary payment ${res.payment.receiptNumber} recorded! Remaining balance updated.`
      );
      setPayForm((p) => ({ ...p, amount: 0, referenceNumber: '', remarks: '' }));
      await loadData();
      void refreshBootstrap();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Payment entry failed');
    } finally {
      setBusy(false);
    }
  };

  const handlePaymentDecision = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    setBusy(true);
    try {
      await erpApiFetch(`/api/salary/payments/${encodeURIComponent(id)}/decision`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      notify(`Salary payment ${decision}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Payment decision failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!corrTarget) return;
    setBusy(true);
    try {
      const res = await erpApiFetch<{ status: string }>('/api/salary/corrections', {
        method: 'POST',
        body: JSON.stringify({
          userId: corrTarget.userId,
          month: corrTarget.month,
          fieldChanged: corrForm.fieldChanged,
          deltaAmount: Number(corrForm.deltaAmount),
          reason: corrForm.reason,
        }),
      });
      notify(
        res.status === 'PENDING_APPROVAL'
          ? 'Salary correction logged (immutable) and sent for Admin approval.'
          : 'Salary correction applied with full audit trail.'
      );
      setCorrTarget(null);
      setCorrForm({ fieldChanged: 'ARREAR_BONUS', deltaAmount: 500, reason: '' });
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Correction failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCorrectionDecision = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    setBusy(true);
    try {
      await erpApiFetch(`/api/salary/corrections/${encodeURIComponent(id)}/decision`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      notify(`Salary correction ${decision}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Correction decision failed');
    } finally {
      setBusy(false);
    }
  };

  const handleIncentiveDecision = async (id: string, decision: 'APPROVED' | 'REJECTED' | 'PAID') => {
    setBusy(true);
    try {
      await erpApiFetch(`/api/targets-schemes/incentive-payouts/${encodeURIComponent(id)}/decision`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      notify(`Incentive payout marked ${decision}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Incentive decision failed');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdatePolicy = async (patch: Partial<SalaryOverviewResponse['policy']>) => {
    if (!data) return;
    setBusy(true);
    try {
      await erpApiFetch('/api/salary/policy', {
        method: 'PUT',
        body: JSON.stringify({ ...data.policy, ...patch }),
      });
      notify('Salary approval policy updated.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Policy update failed');
    } finally {
      setBusy(false);
    }
  };

  const exportMonthlyCsv = () => {
    if (!data) return;
    downloadCsv(
      `StaffSalary_${month}.csv`,
      [
        'Employee ID',
        'Employee Name',
        'Role',
        'Basic',
        'Allowances',
        'Approved Incentives',
        'Approved Deductions',
        'Advance Recovery',
        'Leave Deduction',
        'Net Payable',
        'Paid Amount',
        'Pending Balance',
        'Status',
        'Last Payment Date',
        'Payment Mode',
        'Reference',
      ],
      data.monthlySheet.map((r) => [
        r.employeeId,
        r.userName,
        r.role,
        r.basicSalary,
        r.allowances,
        r.approvedIncentives,
        r.approvedDeductions,
        r.advanceRecovery,
        r.applicableLeaveDeduction,
        r.netPayable,
        r.paidAmount,
        r.pendingAmount,
        r.paymentStatus,
        r.paymentDate,
        r.paymentMode,
        r.transactionRef,
      ])
    );
  };

  const tabs = isAdmin ? ADMIN_TABS : BILLER_TABS;
  const selectedStaffDetail = useMemo(() => {
    if (!data || !selectedStaffId) return null;
    return {
      structure: data.structures.find((s) => s.userId === selectedStaffId) || null,
      sheet: data.monthlySheet.find((m) => m.userId === selectedStaffId) || null,
      advances: data.advances.filter((a) => a.userId === selectedStaffId),
      deductions: data.deductions.filter((d) => d.user_id === selectedStaffId),
      payments: data.payments.filter((p) => p.user_id === selectedStaffId),
      incentives: data.incentives.filter((i) => i.user_id === selectedStaffId),
      corrections: data.corrections.filter((c) => c.user_id === selectedStaffId),
    };
  }, [data, selectedStaffId]);

  const statusTone = (st: string) => {
    if (st === 'PAID' || st === 'APPROVED' || st === 'SETTLED') return 'text-emerald-700 dark:text-emerald-400';
    if (st === 'PARTIAL' || st === 'PENDING_APPROVAL') return 'text-amber-700 dark:text-amber-400';
    if (st === 'REJECTED' || st === 'CANCELLED') return 'text-rose-700 dark:text-rose-400';
    return 'text-slate-600 dark:text-slate-300';
  };

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Wallet className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <span>{isAdmin ? 'Central Staff Salary Management (Admin)' : 'Staff Salary Management (Biller Desk)'}</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Shared Employee Master &amp; Salary Ledger · Net Payable = Basic + Allowances + Approved Incentives − Approved Deductions − Advance Recovery − Leave Deduction
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={exportMonthlyCsv}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => setShowPolicyModal(true)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Approval Policy</span>
              </button>
              <button
                type="button"
                onClick={() => void handleProcessMonth()}
                disabled={busy}
                className="px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>Process {month} Salary</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Role Policy Notice for Biller */}
      {!isAdmin && data?.policy && (
        <div className="bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
          <span>
            Biller Access Policy: Basic salary structure is locked by Admin · Self-salary payments are blocked ·{' '}
            {data.policy.requireAdminApprovalForBillerPayment
              ? 'Salary payments require Admin approval before settling balance.'
              : 'Salary payments settle immediately with audit log.'}
          </span>
          <span className="font-mono text-[11px] text-slate-500">Shared Salary DB</span>
        </div>
      )}

      {toast && (
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 rounded-lg px-4 py-2.5 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
      {errorMsg && (
        <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 rounded-lg px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </span>
          <button type="button" onClick={() => setErrorMsg(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Submenu Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setActiveTab(t.id);
              setPage(1);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
              activeTab === t.id
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* KPI Strip */}
      {data && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 tabular-nums">
          {[
            { label: 'Total Staff', value: String(data.summary.staffCount), sub: month, target: isAdmin ? 'STRUCTURE' : 'STAFF_DETAILS' },
            { label: 'Net Payable', value: `₹${data.summary.totalNetPayable.toLocaleString('en-IN')}`, sub: `Basic ₹${data.summary.totalBasic.toLocaleString('en-IN')}`, target: isAdmin ? 'MONTHLY_PROCESSING' : 'MONTHLY_RECORDS' },
            { label: 'Paid Salary', value: `₹${data.summary.totalPaid.toLocaleString('en-IN')}`, sub: 'Approved payments', target: isAdmin ? 'PAYMENT' : 'PAID' },
            { label: 'Pending Salary', value: `₹${data.summary.totalPending.toLocaleString('en-IN')}`, sub: 'Remaining balance', target: 'PENDING' },
            { label: 'Approved Incentives', value: `₹${data.summary.totalIncentives.toLocaleString('en-IN')}`, sub: 'Rule-based payouts', target: 'INCENTIVES' },
            { label: 'Pending Approvals', value: String(data.summary.pendingApprovalsCount), sub: 'Adv / Ded / Pay / Corr', target: 'HISTORY' },
          ].map((k) => (
            <button
              key={k.label}
              type="button"
              onClick={() => setActiveTab(k.target)}
              className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 hover:border-blue-400 transition cursor-pointer"
            >
              <div className="text-[11px] text-slate-500 dark:text-slate-400">{k.label}</div>
              <div className="text-lg font-bold font-mono text-slate-900 dark:text-white mt-0.5">{k.value}</div>
              <div className="text-[11px] text-slate-400 mt-0.5 truncate">{k.sub}</div>
            </button>
          ))}
        </div>
      )}

      {/* TAB: DASHBOARD / MONTHLY PROCESSING / MONTHLY RECORDS / PENDING / PAID / SLIPS / ATTENDANCE_CALC / LEAVE_DEDUCTION */}
      {data &&
        ['DASHBOARD', 'MONTHLY_PROCESSING', 'MONTHLY_RECORDS', 'PENDING', 'PAID', 'SLIPS', 'ATTENDANCE_CALC', 'LEAVE_DEDUCTION'].includes(activeTab) && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search employee by name, ID, mobile, or role..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {(['ALL', 'PENDING', 'PARTIAL', 'PAID'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setStatusFilter(st);
                      setPage(1);
                    }}
                    className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                      statusFilter === st
                        ? 'bg-slate-900 dark:bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                    <th className="p-3">Employee</th>
                    <th className="p-3 text-right">Basic + Allow.</th>
                    <th className="p-3 text-right">Attendance / Leave</th>
                    <th className="p-3 text-right">Incentives</th>
                    <th className="p-3 text-right">Ded. + Leave Ded.</th>
                    <th className="p-3 text-right">Adv. Rec.</th>
                    <th className="p-3 text-right">Net Payable</th>
                    <th className="p-3 text-right">Paid / Pending</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {pagedSheet.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="p-8 text-center text-slate-400">
                        No matching employee salary records for {month}.
                      </td>
                    </tr>
                  ) : (
                    pagedSheet.map((row) => (
                      <tr key={row.userId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="p-3">
                          <div className="font-semibold text-slate-900 dark:text-white">{row.userName}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {row.employeeId} · {row.role} · {row.phone}
                          </div>
                        </td>
                        <td className="p-3 text-right font-mono">
                          <div className="text-slate-900 dark:text-white">₹{row.basicSalary.toLocaleString('en-IN')}</div>
                          <div className="text-[11px] text-slate-500">+₹{row.allowances.toLocaleString('en-IN')}</div>
                        </td>
                        <td className="p-3 text-right font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          P:{row.attendanceSummary.presentDays} · HD:{row.attendanceSummary.halfDays} · A:{row.attendanceSummary.absentDays}
                          <div className="text-slate-400">
                            PL:{row.attendanceSummary.approvedPaidLeaveDays} · UL:{row.attendanceSummary.approvedUnpaidLeaveDays}
                          </div>
                        </td>
                        <td className="p-3 text-right font-mono text-emerald-700 dark:text-emerald-400">
                          +₹{row.approvedIncentives.toLocaleString('en-IN')}
                        </td>
                        <td className="p-3 text-right font-mono text-rose-600 dark:text-rose-400">
                          -₹{(row.approvedDeductions + row.applicableLeaveDeduction).toLocaleString('en-IN')}
                          {row.applicableLeaveDeduction > 0 && (
                            <div className="text-[10px] text-slate-400">Leave: ₹{row.applicableLeaveDeduction}</div>
                          )}
                        </td>
                        <td className="p-3 text-right font-mono text-amber-700 dark:text-amber-400">
                          -₹{row.advanceRecovery.toLocaleString('en-IN')}
                          {row.advanceBalanceTotal > 0 && (
                            <div className="text-[10px] text-slate-400">Bal: ₹{row.advanceBalanceTotal.toLocaleString('en-IN')}</div>
                          )}
                        </td>
                        <td className="p-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                          ₹{row.netPayable.toLocaleString('en-IN')}
                        </td>
                        <td className="p-3 text-right font-mono">
                          <div className="text-emerald-700 dark:text-emerald-400">₹{row.paidAmount.toLocaleString('en-IN')}</div>
                          <div className="text-rose-600 dark:text-rose-400 font-semibold">
                            Bal ₹{row.pendingAmount.toLocaleString('en-IN')}
                          </div>
                          {row.pendingApprovalPaymentAmt > 0 && (
                            <div className="text-[10px] text-amber-600">
                              ₹{row.pendingApprovalPaymentAmt.toLocaleString('en-IN')} pending approval
                            </div>
                          )}
                        </td>
                        <td className="p-3">
                          <span className={`font-bold ${statusTone(row.paymentStatus)}`}>{row.paymentStatus}</span>
                          {row.transactionRef && (
                            <div className="text-[10px] text-slate-400 font-mono truncate max-w-[120px]">
                              {row.paymentMode} · {row.transactionRef}
                            </div>
                          )}
                        </td>
                        <td className="p-3 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            {row.pendingAmount > 0 && (isAdmin || row.userId !== data.viewerUserId) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPayForm({
                                    userId: row.userId,
                                    amount: row.pendingAmount,
                                    paymentMode: 'BANK_TRANSFER',
                                    referenceNumber: '',
                                    paymentDate: new Date().toISOString().slice(0, 10),
                                    remarks: '',
                                  });
                                  setActiveTab('PAYMENT');
                                }}
                                className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                              >
                                Pay
                              </button>
                            )}
                            {(isAdmin || row.userId !== data.viewerUserId) && (
                              <button
                                type="button"
                                onClick={() => setCorrTarget(row)}
                                className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
                              >
                                Correct
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => generateSalarySlipPdf(row)}
                              className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Printer className="w-3 h-3" /> Slip
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
                <span>
                  Page {page} of {totalPages} ({filteredSheet.length} employees)
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

      {/* TAB: ADMIN EMPLOYEE SALARY STRUCTURE */}
      {data && activeTab === 'STRUCTURE' && isAdmin && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Employee Salary Structure Master</h3>
              <p className="text-xs text-slate-500">Admin controls approved basic salary, allowances, and fixed statutory deductions.</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                  <th className="p-3">Employee</th>
                  <th className="p-3 text-right">Basic Salary</th>
                  <th className="p-3 text-right">HRA</th>
                  <th className="p-3 text-right">Conveyance</th>
                  <th className="p-3 text-right">Special / Other</th>
                  <th className="p-3 text-right">Fixed Ded (PF/ESI/Tax)</th>
                  <th className="p-3 text-right">Gross Structure</th>
                  <th className="p-3">Effective From</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.structures.map((st) => (
                  <tr key={st.userId}>
                    <td className="p-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{st.userName}</div>
                      <div className="text-[11px] text-slate-500">{st.employeeId} · {st.role}</div>
                    </td>
                    <td className="p-3 text-right font-mono font-bold">₹{st.basicSalary.toLocaleString('en-IN')}</td>
                    <td className="p-3 text-right font-mono">₹{st.hra.toLocaleString('en-IN')}</td>
                    <td className="p-3 text-right font-mono">₹{st.conveyanceAllowance.toLocaleString('en-IN')}</td>
                    <td className="p-3 text-right font-mono">₹{(st.specialAllowance + st.otherAllowance).toLocaleString('en-IN')}</td>
                    <td className="p-3 text-right font-mono text-rose-600">₹{st.fixedDeductions.toLocaleString('en-IN')}</td>
                    <td className="p-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      ₹{st.grossStructure.toLocaleString('en-IN')}
                    </td>
                    <td className="p-3 font-mono text-[11px] text-slate-500">{st.effectiveFrom}</td>
                    <td className="p-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingStructure(st);
                          setStructForm({
                            basicSalary: st.basicSalary,
                            hra: st.hra,
                            conveyanceAllowance: st.conveyanceAllowance,
                            specialAllowance: st.specialAllowance,
                            otherAllowance: st.otherAllowance,
                            pfDeduction: st.pfDeduction,
                            esiDeduction: st.esiDeduction,
                            taxDeduction: st.taxDeduction,
                            effectiveFrom: st.effectiveFrom || new Date().toISOString().slice(0, 10),
                            reason: '',
                            notes: st.notes || '',
                          });
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-semibold cursor-pointer"
                      >
                        Edit Structure
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: BILLER STAFF SALARY DETAILS (Searchable profile with structure, attendance, advances, deductions, payments) */}
      {data && activeTab === 'STAFF_DETAILS' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, ID or mobile..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[500px] overflow-y-auto">
              {data.structures
                .filter((s) => {
                  const q = searchQuery.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    s.userName.toLowerCase().includes(q) ||
                    s.employeeId.toLowerCase().includes(q) ||
                    s.phone.toLowerCase().includes(q)
                  );
                })
                .map((s) => (
                  <button
                    key={s.userId}
                    type="button"
                    onClick={() => setSelectedStaffId(s.userId)}
                    className={`w-full text-left p-2.5 rounded-lg transition cursor-pointer ${
                      selectedStaffId === s.userId
                        ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-200'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="text-xs font-bold">{s.userName}</div>
                    <div className="text-[11px] text-slate-500">
                      {s.employeeId} · {s.role} · {s.phone}
                    </div>
                  </button>
                ))}
            </div>
          </div>

          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
            {selectedStaffDetail?.structure && selectedStaffDetail.sheet ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {selectedStaffDetail.structure.userName} ({selectedStaffDetail.structure.employeeId})
                    </h3>
                    <p className="text-xs text-slate-500">
                      {selectedStaffDetail.structure.role} · {selectedStaffDetail.structure.phone} · Effective {selectedStaffDetail.structure.effectiveFrom}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => generateSalarySlipPdf(selectedStaffDetail.sheet!)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" /> Salary Slip PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => generateEmployeeStatementPdf(selectedStaffDetail.structure!.userId)}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" /> Statement PDF
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                    <div className="text-slate-500">Approved Basic</div>
                    <div className="font-mono font-bold text-sm mt-0.5">₹{selectedStaffDetail.structure.basicSalary.toLocaleString('en-IN')}</div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                    <div className="text-slate-500">Allowances</div>
                    <div className="font-mono font-bold text-sm mt-0.5">₹{selectedStaffDetail.structure.totalAllowances.toLocaleString('en-IN')}</div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                    <div className="text-slate-500">{month} Paid</div>
                    <div className="font-mono font-bold text-sm text-emerald-700 dark:text-emerald-400 mt-0.5">
                      ₹{selectedStaffDetail.sheet.paidAmount.toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                    <div className="text-slate-500">{month} Pending</div>
                    <div className="font-mono font-bold text-sm text-rose-600 dark:text-rose-400 mt-0.5">
                      ₹{selectedStaffDetail.sheet.pendingAmount.toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>

                <div className="text-xs text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800 pt-3">
                  <strong>Attendance ({month}):</strong> Present {selectedStaffDetail.sheet.attendanceSummary.presentDays} · Half Day {selectedStaffDetail.sheet.attendanceSummary.halfDays} · Absent {selectedStaffDetail.sheet.attendanceSummary.absentDays} · Approved Paid Leave {selectedStaffDetail.sheet.attendanceSummary.approvedPaidLeaveDays} · Unpaid Leave {selectedStaffDetail.sheet.attendanceSummary.approvedUnpaidLeaveDays}
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white">Payment History ({selectedStaffDetail.payments.length})</h4>
                  {selectedStaffDetail.payments.length === 0 ? (
                    <p className="text-xs text-slate-400">No salary payments recorded yet for this employee.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs tabular-nums">
                      {selectedStaffDetail.payments.map((p) => (
                        <div key={p.id} className="py-2 flex items-center justify-between gap-2">
                          <div>
                            <span className="font-mono font-semibold">{p.receipt_number}</span> · {p.month} · {p.payment_date} · {p.payment_mode} ({p.reference_number})
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold">₹{Number(p.amount).toLocaleString('en-IN')}</span>
                            <span className={`font-semibold ${statusTone(p.status)}`}>{p.status}</span>
                            <button
                              type="button"
                              onClick={() => generatePaymentReceiptPdf(p)}
                              className="text-blue-600 hover:underline cursor-pointer"
                            >
                              Receipt
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 border-t border-slate-100 dark:border-slate-800 pt-3 text-xs">
                  <div>
                    <h4 className="font-bold text-slate-900 dark:text-white mb-1.5">Advances ({selectedStaffDetail.advances.length})</h4>
                    {selectedStaffDetail.advances.length === 0 ? (
                      <p className="text-slate-400">No advances recorded.</p>
                    ) : (
                      selectedStaffDetail.advances.map((a) => (
                        <div key={a.id} className="py-1.5 border-b border-slate-100 dark:border-slate-800 flex justify-between">
                          <span>{a.date} · {a.reason}</span>
                          <span className="font-mono">₹{a.amount.toLocaleString('en-IN')} (Bal ₹{a.balanceAmount})</span>
                        </div>
                      ))
                    )}
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900 dark:text-white mb-1.5">Deductions ({selectedStaffDetail.deductions.length})</h4>
                    {selectedStaffDetail.deductions.length === 0 ? (
                      <p className="text-slate-400">No deductions recorded.</p>
                    ) : (
                      selectedStaffDetail.deductions.map((d) => (
                        <div key={d.id} className="py-1.5 border-b border-slate-100 dark:border-slate-800 flex justify-between">
                          <span>{d.month} · {d.category} · {d.reason}</span>
                          <span className="font-mono">₹{Number(d.amount).toLocaleString('en-IN')} ({d.status})</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-400">Select an employee to view complete salary profile.</p>
            )}
          </div>
        </div>
      )}

      {/* TAB: SALARY ADVANCE */}
      {data && activeTab === 'ADVANCE' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form
            onSubmit={handleCreateAdvance}
            className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Banknote className="w-4 h-4 text-blue-600" /> Record Salary Advance
            </h3>
            <div>
              <label className="block font-semibold mb-1">Employee *</label>
              <select
                value={advForm.userId}
                onChange={(e) => setAdvForm((p) => ({ ...p, userId: e.target.value }))}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                {data.structures.map((s) => (
                  <option key={s.userId} value={s.userId}>
                    {s.userName} ({s.employeeId} · {s.role})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold mb-1">Advance Amount (₹) *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={advForm.amount}
                  onChange={(e) => setAdvForm((p) => ({ ...p, amount: Number(e.target.value) }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Monthly Recovery EMI (₹)</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={advForm.monthlyRecoveryAmount}
                  onChange={(e) => setAdvForm((p) => ({ ...p, monthlyRecoveryAmount: Number(e.target.value) }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold mb-1">Date *</label>
                <input
                  type="date"
                  value={advForm.date}
                  onChange={(e) => setAdvForm((p) => ({ ...p, date: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Payment Mode *</label>
                <select
                  value={advForm.paymentMode}
                  onChange={(e) => setAdvForm((p) => ({ ...p, paymentMode: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">Reference Number</label>
              <input
                type="text"
                value={advForm.referenceNumber}
                onChange={(e) => setAdvForm((p) => ({ ...p, referenceNumber: e.target.value }))}
                placeholder="UTR / Voucher / Cash Slip No."
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Remarks / Reason *</label>
              <input
                type="text"
                required
                value={advForm.reason}
                onChange={(e) => setAdvForm((p) => ({ ...p, reason: e.target.value }))}
                placeholder="Reason for advance"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-semibold cursor-pointer"
            >
              {isAdmin ? 'Save Salary Advance' : 'Submit Salary Advance'}
            </button>
          </form>

          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                    <th className="p-3">Employee / Date</th>
                    <th className="p-3 text-right">Amount</th>
                    <th className="p-3 text-right">Recovered / Bal</th>
                    <th className="p-3">Mode / Ref</th>
                    <th className="p-3">Approval</th>
                    {isAdmin && <th className="p-3 text-right">Admin Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.advances.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-slate-400">No salary advances recorded yet.</td>
                    </tr>
                  ) : (
                    data.advances.map((a) => (
                      <tr key={a.id}>
                        <td className="p-3">
                          <div className="font-semibold text-slate-900 dark:text-white">{a.userName}</div>
                          <div className="text-[11px] text-slate-500">{a.date} · {a.reason}</div>
                        </td>
                        <td className="p-3 text-right font-mono font-bold">₹{a.amount.toLocaleString('en-IN')}</td>
                        <td className="p-3 text-right font-mono">
                          <div className="text-emerald-700 dark:text-emerald-400">Rec ₹{a.recoveredAmount.toLocaleString('en-IN')}</div>
                          <div className="text-rose-600 dark:text-rose-400 font-semibold">Bal ₹{a.balanceAmount.toLocaleString('en-IN')}</div>
                        </td>
                        <td className="p-3 text-[11px] font-mono">
                          {a.paymentMode} {a.referenceNumber ? `· ${a.referenceNumber}` : ''}
                        </td>
                        <td className="p-3">
                          <span className={`font-bold ${statusTone(a.approvalStatus)}`}>{a.approvalStatus}</span>
                          <div className="text-[10px] text-slate-400">By {a.submittedByName}</div>
                        </td>
                        {isAdmin && (
                          <td className="p-3 text-right">
                            <div className="inline-flex gap-1.5">
                              {a.approvalStatus === 'PENDING_APPROVAL' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleAdvanceDecision(a.id, 'APPROVE')}
                                    className="px-2 py-1 rounded bg-emerald-600 text-white font-semibold cursor-pointer"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleAdvanceDecision(a.id, 'REJECT')}
                                    className="px-2 py-1 rounded bg-rose-600 text-white font-semibold cursor-pointer"
                                  >
                                    Reject
                                  </button>
                                </>
                              )}
                              {a.approvalStatus === 'APPROVED' && a.status === 'ACTIVE' && a.balanceAmount > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleAdvanceDecision(
                                      a.id,
                                      'RECOVER',
                                      Math.min(a.monthlyRecoveryAmount || a.balanceAmount, a.balanceAmount)
                                    )
                                  }
                                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
                                >
                                  Recover EMI
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: SALARY DEDUCTION */}
      {data && activeTab === 'DEDUCTION' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form
            onSubmit={handleCreateDeduction}
            className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Record Salary Deduction ({month})</h3>
            <div>
              <label className="block font-semibold mb-1">Employee *</label>
              <select
                value={dedForm.userId}
                onChange={(e) => setDedForm((p) => ({ ...p, userId: e.target.value }))}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                {data.structures.map((s) => (
                  <option key={s.userId} value={s.userId}>
                    {s.userName} ({s.role})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold mb-1">Category *</label>
                <select
                  value={dedForm.category}
                  onChange={(e) => setDedForm((p) => ({ ...p, category: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="SHORTAGE_DAMAGE">Stock Shortage / Damage</option>
                  <option value="CASH_SHORTAGE">Cash Shortage</option>
                  <option value="LATE_PENALTY">Late / Discipline Penalty</option>
                  <option value="UNIFORM_EQUIPMENT">Uniform / Asset</option>
                  <option value="OTHER">Other Deduction</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Amount (₹) *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={dedForm.amount}
                  onChange={(e) => setDedForm((p) => ({ ...p, amount: Number(e.target.value) }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold mb-1">Date *</label>
                <input
                  type="date"
                  value={dedForm.deductionDate}
                  onChange={(e) => setDedForm((p) => ({ ...p, deductionDate: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Supporting Doc Ref</label>
                <input
                  type="text"
                  value={dedForm.documentRef}
                  onChange={(e) => setDedForm((p) => ({ ...p, documentRef: e.target.value }))}
                  placeholder="Memo / Photo / Challan #"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">Reason *</label>
              <input
                type="text"
                required
                value={dedForm.reason}
                onChange={(e) => setDedForm((p) => ({ ...p, reason: e.target.value }))}
                placeholder="Explain deduction reason"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-semibold cursor-pointer"
            >
              {isAdmin ? 'Approve & Save Deduction' : 'Submit Deduction for Approval'}
            </button>
          </form>

          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                    <th className="p-3">Employee / Month</th>
                    <th className="p-3">Category &amp; Reason</th>
                    <th className="p-3 text-right">Amount</th>
                    <th className="p-3">Status</th>
                    {isAdmin && <th className="p-3 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.deductions.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-400">No salary deductions logged yet.</td>
                    </tr>
                  ) : (
                    data.deductions.map((d) => (
                      <tr key={d.id}>
                        <td className="p-3">
                          <div className="font-semibold text-slate-900 dark:text-white">{d.user_name}</div>
                          <div className="text-[11px] text-slate-500">{d.month} · {d.deduction_date}</div>
                        </td>
                        <td className="p-3">
                          <div className="font-semibold">{d.category}</div>
                          <div className="text-[11px] text-slate-500">{d.reason} {d.document_ref ? `· Ref: ${d.document_ref}` : ''}</div>
                        </td>
                        <td className="p-3 text-right font-mono font-bold text-rose-600 dark:text-rose-400">
                          -₹{Number(d.amount).toLocaleString('en-IN')}
                        </td>
                        <td className="p-3">
                          <span className={`font-bold ${statusTone(d.status)}`}>{d.status}</span>
                          <div className="text-[10px] text-slate-400">By {d.submitted_by_name}</div>
                        </td>
                        {isAdmin && (
                          <td className="p-3 text-right">
                            {d.status === 'PENDING_APPROVAL' && (
                              <div className="inline-flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleDeductionDecision(d.id, 'APPROVED')}
                                  className="px-2 py-1 rounded bg-emerald-600 text-white font-semibold cursor-pointer"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeductionDecision(d.id, 'REJECTED')}
                                  className="px-2 py-1 rounded bg-rose-600 text-white font-semibold cursor-pointer"
                                >
                                  Reject
                                </button>
                              </div>
                            )}
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: SALARY PAYMENT ENTRY (PARTIAL & MULTIPLE PAYMENTS + RECEIPT) */}
      {data && activeTab === 'PAYMENT' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form
            onSubmit={handleRecordPayment}
            className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-emerald-600" /> Record Salary Payment ({month})
            </h3>
            <div>
              <label className="block font-semibold mb-1">Employee *</label>
              <select
                value={payForm.userId}
                onChange={(e) => {
                  const uid = e.target.value;
                  const row = data.monthlySheet.find((r) => r.userId === uid);
                  setPayForm((p) => ({ ...p, userId: uid, amount: row ? row.pendingAmount : 0 }));
                }}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                {data.monthlySheet.map((r) => (
                  <option key={r.userId} value={r.userId}>
                    {r.userName} ({r.role}) — Pending ₹{r.pendingAmount.toLocaleString('en-IN')}
                  </option>
                ))}
              </select>
            </div>

            {selectedPayRow && (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 space-y-1 tabular-nums text-[11px]">
                <div className="flex justify-between">
                  <span>Approved Net Payable ({month}):</span>
                  <strong className="font-mono">₹{selectedPayRow.netPayable.toLocaleString('en-IN')}</strong>
                </div>
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>Already Paid (Approved):</span>
                  <strong className="font-mono">₹{selectedPayRow.paidAmount.toLocaleString('en-IN')}</strong>
                </div>
                <div className="flex justify-between text-rose-600 dark:text-rose-400 border-t border-slate-200 dark:border-slate-700 pt-1">
                  <span>Current Remaining Balance:</span>
                  <strong className="font-mono">₹{selectedPayRow.pendingAmount.toLocaleString('en-IN')}</strong>
                </div>
                <div className="flex justify-between text-blue-700 dark:text-blue-400">
                  <span>Balance After This Payment:</span>
                  <strong className="font-mono">
                    ₹{Math.max(0, selectedPayRow.pendingAmount - Number(payForm.amount || 0)).toLocaleString('en-IN')}
                  </strong>
                </div>
              </div>
            )}

            {!isAdmin && payForm.userId === data.viewerUserId && (
              <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold">
                Self-salary payment is restricted for Billers. Only Admin can process your salary.
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold mb-1">Payment Amount (₹) *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={payForm.amount || ''}
                  onChange={(e) => setPayForm((p) => ({ ...p, amount: Number(e.target.value) }))}
                  placeholder="Supports partial payment"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Payment Mode *</label>
                <select
                  value={payForm.paymentMode}
                  onChange={(e) => setPayForm((p) => ({ ...p, paymentMode: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="UPI">UPI</option>
                  <option value="CASH">Cash</option>
                  <option value="CHEQUE">Cheque</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold mb-1">Transaction Reference *</label>
                <input
                  type="text"
                  required
                  value={payForm.referenceNumber}
                  onChange={(e) => setPayForm((p) => ({ ...p, referenceNumber: e.target.value }))}
                  placeholder="UTR / Cash Voucher #"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Payment Date *</label>
                <input
                  type="date"
                  required
                  value={payForm.paymentDate}
                  onChange={(e) => setPayForm((p) => ({ ...p, paymentDate: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold mb-1">Remarks</label>
              <input
                type="text"
                value={payForm.remarks}
                onChange={(e) => setPayForm((p) => ({ ...p, remarks: e.target.value }))}
                placeholder="Part payment / Full settlement note"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>

            <button
              type="submit"
              disabled={busy || (!isAdmin && payForm.userId === data.viewerUserId)}
              className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold cursor-pointer"
            >
              {isAdmin ? 'Record Payment & Generate Receipt' : 'Submit Payment Entry'}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white">
              Salary Payment Ledger ({data.payments.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                    <th className="p-3">Receipt / Date</th>
                    <th className="p-3">Employee / Month</th>
                    <th className="p-3 text-right">Amount</th>
                    <th className="p-3">Mode / Ref</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.payments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-slate-400">No salary payments recorded yet.</td>
                    </tr>
                  ) : (
                    data.payments.map((p) => (
                      <tr key={p.id}>
                        <td className="p-3 font-mono">
                          <div className="font-bold text-slate-900 dark:text-white">{p.receipt_number}</div>
                          <div className="text-[10px] text-slate-400">{p.payment_date}</div>
                        </td>
                        <td className="p-3">
                          <div className="font-semibold">{p.user_name}</div>
                          <div className="text-[11px] text-slate-500">{p.month} · By {p.created_by_name}</div>
                        </td>
                        <td className="p-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                          ₹{Number(p.amount).toLocaleString('en-IN')}
                        </td>
                        <td className="p-3 text-[11px] font-mono">
                          {p.payment_mode} · {p.reference_number}
                        </td>
                        <td className="p-3">
                          <span className={`font-bold ${statusTone(p.status)}`}>{p.status}</span>
                        </td>
                        <td className="p-3 text-right">
                          <div className="inline-flex gap-1.5">
                            {isAdmin && p.status === 'PENDING_APPROVAL' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handlePaymentDecision(p.id, 'APPROVED')}
                                  className="px-2 py-1 rounded bg-emerald-600 text-white font-semibold cursor-pointer"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handlePaymentDecision(p.id, 'REJECTED')}
                                  className="px-2 py-1 rounded bg-rose-600 text-white font-semibold cursor-pointer"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => generatePaymentReceiptPdf(p)}
                              className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
                            >
                              Receipt PDF
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: INCENTIVES */}
      {data && activeTab === 'INCENTIVES' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Rule-Based Staff Incentive Payouts</h3>
              <p className="text-xs text-slate-500">
                Incentives are calculated strictly from configured Incentive Rules under Targets &amp; Schemes. Admin must approve before inclusion in Net Payable.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                  <th className="p-3">Employee / Month</th>
                  <th className="p-3">Rule Applied</th>
                  <th className="p-3 text-right">Basis</th>
                  <th className="p-3 text-right">Calculated Incentive</th>
                  <th className="p-3">Status</th>
                  {isAdmin && <th className="p-3 text-right">Admin Approval</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.incentives.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-slate-400">
                      No calculated incentives yet. Configure rules in Sales Targets &amp; Schemes and run incentive calculation.
                    </td>
                  </tr>
                ) : (
                  data.incentives.map((inc) => (
                    <tr key={inc.id}>
                      <td className="p-3">
                        <div className="font-semibold text-slate-900 dark:text-white">{inc.user_name}</div>
                        <div className="text-[11px] text-slate-500">{inc.month}</div>
                      </td>
                      <td className="p-3">
                        <div className="font-semibold">{inc.rule_name}</div>
                        <div className="text-[11px] text-slate-500">{inc.remarks}</div>
                      </td>
                      <td className="p-3 text-right font-mono">₹{Number(inc.basis_amount).toLocaleString('en-IN')}</td>
                      <td className="p-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        ₹{Number(inc.calculated_amount).toLocaleString('en-IN')}
                      </td>
                      <td className="p-3">
                        <span className={`font-bold ${statusTone(inc.status)}`}>{inc.status}</span>
                      </td>
                      {isAdmin && (
                        <td className="p-3 text-right">
                          {inc.status === 'PENDING_APPROVAL' && (
                            <div className="inline-flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleIncentiveDecision(inc.id, 'APPROVED')}
                                className="px-2 py-1 rounded bg-emerald-600 text-white font-semibold cursor-pointer"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleIncentiveDecision(inc.id, 'REJECTED')}
                                className="px-2 py-1 rounded bg-rose-600 text-white font-semibold cursor-pointer"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: SALARY HISTORY & AUDIT CORRECTIONS */}
      {data && activeTab === 'HISTORY' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <History className="w-4 h-4 text-blue-600" /> Employee Salary Statement &amp; Complete History
              </h3>
              <div className="flex items-center gap-2">
                <select
                  value={selectedStaffId}
                  onChange={(e) => setSelectedStaffId(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  {data.structures.map((s) => (
                    <option key={s.userId} value={s.userId}>
                      {s.userName} ({s.employeeId})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => selectedStaffId && generateEmployeeStatementPdf(selectedStaffId)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print Salary Statement
                </button>
              </div>
            </div>

            <div className="text-xs text-slate-500">
              Immutable Salary Corrections Log ({data.corrections.length}) — Historical salary records are never overwritten.
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                    <th className="p-2.5">Date / Month</th>
                    <th className="p-2.5">Employee</th>
                    <th className="p-2.5">Field / Reason</th>
                    <th className="p-2.5 text-right">Delta (₹)</th>
                    <th className="p-2.5">Status</th>
                    {isAdmin && <th className="p-2.5 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.corrections.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-5 text-center text-slate-400">No salary corrections recorded.</td>
                    </tr>
                  ) : (
                    data.corrections.map((c) => (
                      <tr key={c.id}>
                        <td className="p-2.5 font-mono text-[11px]">{c.created_at.slice(0, 10)} · {c.month}</td>
                        <td className="p-2.5 font-semibold">{c.user_name}</td>
                        <td className="p-2.5">
                          <span className="font-semibold">{c.field_changed}</span> — {c.reason}
                          <div className="text-[10px] text-slate-400">By {c.created_by_name} ({c.created_by_role})</div>
                        </td>
                        <td className={`p-2.5 text-right font-mono font-bold ${Number(c.delta_amount) >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                          {Number(c.delta_amount) >= 0 ? '+' : ''}₹{Number(c.delta_amount).toLocaleString('en-IN')}
                        </td>
                        <td className={`p-2.5 font-bold ${statusTone(c.status)}`}>{c.status}</td>
                        {isAdmin && (
                          <td className="p-2.5 text-right">
                            {c.status === 'PENDING_APPROVAL' && (
                              <div className="inline-flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleCorrectionDecision(c.id, 'APPROVED')}
                                  className="px-2 py-0.5 rounded bg-emerald-600 text-white font-semibold cursor-pointer"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleCorrectionDecision(c.id, 'REJECTED')}
                                  className="px-2 py-0.5 rounded bg-rose-600 text-white font-semibold cursor-pointer"
                                >
                                  Reject
                                </button>
                              </div>
                            )}
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: SALARY REPORTS */}
      {data && activeTab === 'REPORTS' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Monthly Salary Register &amp; Export Report ({month})</h3>
              <p className="text-slate-500">Complete payroll cost breakdown, disbursements, pending liabilities, advances, and deductions.</p>
            </div>
            <button
              type="button"
              onClick={exportMonthlyCsv}
              className="px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Download Monthly Salary CSV
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70">
              <div className="text-slate-500">Gross Basic + Allowances</div>
              <div className="font-mono font-bold text-base mt-1">
                ₹{(data.summary.totalBasic + data.summary.totalAllowances).toLocaleString('en-IN')}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70">
              <div className="text-slate-500">Total Deductions + Leave</div>
              <div className="font-mono font-bold text-base text-rose-600 mt-1">
                ₹{data.summary.totalDeductions.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70">
              <div className="text-slate-500">Disbursed (Paid)</div>
              <div className="font-mono font-bold text-base text-emerald-700 dark:text-emerald-400 mt-1">
                ₹{data.summary.totalPaid.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70">
              <div className="text-slate-500">Unpaid Liability</div>
              <div className="font-mono font-bold text-base text-amber-700 dark:text-amber-400 mt-1">
                ₹{data.summary.totalPending.toLocaleString('en-IN')}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: EDIT SALARY STRUCTURE (ADMIN) */}
      {editingStructure && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveStructure}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl max-w-lg w-full p-5 space-y-3 text-xs shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Edit Salary Structure — {editingStructure.userName}
                </h3>
                <p className="text-[11px] text-slate-500">{editingStructure.employeeId} · {editingStructure.role}</p>
              </div>
              <button type="button" onClick={() => setEditingStructure(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block font-semibold mb-1">Basic Salary (₹) *</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={structForm.basicSalary}
                  onChange={(e) => setStructForm((p) => ({ ...p, basicSalary: Number(e.target.value) }))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">HRA (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={structForm.hra}
                  onChange={(e) => setStructForm((p) => ({ ...p, hra: Number(e.target.value) }))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Conveyance (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={structForm.conveyanceAllowance}
                  onChange={(e) => setStructForm((p) => ({ ...p, conveyanceAllowance: Number(e.target.value) }))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Special Allow. (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={structForm.specialAllowance}
                  onChange={(e) => setStructForm((p) => ({ ...p, specialAllowance: Number(e.target.value) }))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Other Allow. (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={structForm.otherAllowance}
                  onChange={(e) => setStructForm((p) => ({ ...p, otherAllowance: Number(e.target.value) }))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">PF Deduction (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={structForm.pfDeduction}
                  onChange={(e) => setStructForm((p) => ({ ...p, pfDeduction: Number(e.target.value) }))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">ESI Deduction (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={structForm.esiDeduction}
                  onChange={(e) => setStructForm((p) => ({ ...p, esiDeduction: Number(e.target.value) }))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Tax / TDS (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={structForm.taxDeduction}
                  onChange={(e) => setStructForm((p) => ({ ...p, taxDeduction: Number(e.target.value) }))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Effective From</label>
                <input
                  type="date"
                  value={structForm.effectiveFrom}
                  onChange={(e) => setStructForm((p) => ({ ...p, effectiveFrom: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold mb-1">Audit Reason *</label>
              <input
                type="text"
                required
                value={structForm.reason}
                onChange={(e) => setStructForm((p) => ({ ...p, reason: e.target.value }))}
                placeholder="Annual appraisal / Role change"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingStructure(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-semibold cursor-pointer"
              >
                Save Structure
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: IMMUTABLE SALARY CORRECTION */}
      {corrTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateCorrection}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl max-w-md w-full p-5 space-y-3 text-xs shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
              <h3 className="text-sm font-bold">Salary Correction — {corrTarget.userName} ({corrTarget.month})</h3>
              <button type="button" onClick={() => setCorrTarget(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-slate-500">
              Historical salary entries are preserved. Corrections are stored as an audited delta entry.
            </p>
            <div>
              <label className="block font-semibold mb-1">Correction Type</label>
              <select
                value={corrForm.fieldChanged}
                onChange={(e) => setCorrForm((p) => ({ ...p, fieldChanged: e.target.value }))}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="ARREAR_BONUS">Arrear / Bonus (+)</option>
                <option value="ATTENDANCE_CORRECTION">Attendance Correction (+/-)</option>
                <option value="ALLOWANCE_ADJUSTMENT">Allowance Adjustment (+/-)</option>
                <option value="DEDUCTION_REVERSAL">Deduction Reversal (+)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Adjustment Delta Amount (₹) * (use negative for reduction)</label>
              <input
                type="number"
                required
                value={corrForm.deltaAmount}
                onChange={(e) => setCorrForm((p) => ({ ...p, deltaAmount: Number(e.target.value) }))}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Mandatory Audit Reason *</label>
              <input
                type="text"
                required
                value={corrForm.reason}
                onChange={(e) => setCorrForm((p) => ({ ...p, reason: e.target.value }))}
                placeholder="Explain why correction is needed"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCorrTarget(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-semibold cursor-pointer"
              >
                {isAdmin ? 'Apply Correction' : 'Submit for Approval'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: ADMIN APPROVAL POLICY */}
      {showPolicyModal && data && isAdmin && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl max-w-md w-full p-5 space-y-3 text-xs shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
              <h3 className="text-sm font-bold flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-blue-600" /> Biller Salary Approval Controls
              </h3>
              <button type="button" onClick={() => setShowPolicyModal(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {[
              {
                key: 'requireAdminApprovalForBillerAdvance' as const,
                label: 'Require Admin Approval for Biller Salary Advances',
              },
              {
                key: 'requireAdminApprovalForBillerDeduction' as const,
                label: 'Require Admin Approval for Biller Salary Deductions',
              },
              {
                key: 'requireAdminApprovalForBillerPayment' as const,
                label: 'Require Admin Approval for Biller Salary Payments',
              },
              {
                key: 'allowBillerEditBasicSalary' as const,
                label: 'Allow Biller to Edit Approved Basic Salary Structure (Not Recommended)',
              },
            ].map((item) => (
              <label key={item.key} className="flex items-center justify-between gap-3 py-1.5 cursor-pointer">
                <span className="font-medium text-slate-700 dark:text-slate-200">{item.label}</span>
                <input
                  type="checkbox"
                  checked={data.policy[item.key]}
                  onChange={(e) => void handleUpdatePolicy({ [item.key]: e.target.checked })}
                  className="rounded border-slate-300"
                />
              </label>
            ))}
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setShowPolicyModal(false)}
                className="px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

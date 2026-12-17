import type { Express, Request, Response, NextFunction } from 'express';
import { db, loadState, saveState, generateNextSeriesNumber } from './db.ts';
import type { DbState } from './db.ts';
import type { User, UserRole, PayrollRecord, SalaryAdvance } from '../src/types/index.ts';

type StoredUser = DbState['users'][number];
type AuthedRequest = Request & { authUser?: StoredUser };

export interface ErpExpansionRouteDeps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  requireRoles: (...roles: UserRole[]) => (req: AuthedRequest, res: Response, next: NextFunction) => void;
  pushAudit: (
    state: DbState,
    actor: User,
    actionType: string,
    title: string,
    details: string,
    extra?: Record<string, unknown>
  ) => void;
  pushNotif: (state: DbState, n: Record<string, unknown>) => void;
}

function ensureExpansionTables(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS salary_structures (
      user_id TEXT PRIMARY KEY,
      basic_salary REAL NOT NULL DEFAULT 0,
      hra REAL NOT NULL DEFAULT 0,
      conveyance_allowance REAL NOT NULL DEFAULT 0,
      special_allowance REAL NOT NULL DEFAULT 0,
      other_allowance REAL NOT NULL DEFAULT 0,
      pf_deduction REAL NOT NULL DEFAULT 0,
      esi_deduction REAL NOT NULL DEFAULT 0,
      tax_deduction REAL NOT NULL DEFAULT 0,
      effective_from TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      updated_by_name TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      notes TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS salary_deductions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      month TEXT NOT NULL,
      category TEXT NOT NULL,
      amount REAL NOT NULL,
      deduction_date TEXT NOT NULL,
      reason TEXT NOT NULL,
      document_ref TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'APPROVED',
      submitted_by TEXT NOT NULL,
      submitted_by_name TEXT NOT NULL,
      submitted_by_role TEXT NOT NULL,
      approved_by TEXT DEFAULT NULL,
      approved_by_name TEXT DEFAULT NULL,
      approved_at TEXT DEFAULT NULL,
      rejection_reason TEXT DEFAULT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS salary_payments (
      id TEXT PRIMARY KEY,
      receipt_number TEXT NOT NULL UNIQUE,
      payroll_record_id TEXT DEFAULT NULL,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      month TEXT NOT NULL,
      amount REAL NOT NULL,
      payment_mode TEXT NOT NULL,
      reference_number TEXT NOT NULL,
      payment_date TEXT NOT NULL,
      remarks TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'APPROVED',
      created_by TEXT NOT NULL,
      created_by_name TEXT NOT NULL,
      created_by_role TEXT NOT NULL,
      approved_by TEXT DEFAULT NULL,
      approved_by_name TEXT DEFAULT NULL,
      approved_at TEXT DEFAULT NULL,
      rejection_reason TEXT DEFAULT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS salary_corrections (
      id TEXT PRIMARY KEY,
      payroll_record_id TEXT DEFAULT NULL,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      month TEXT NOT NULL,
      field_changed TEXT NOT NULL,
      old_value TEXT NOT NULL,
      new_value TEXT NOT NULL,
      delta_amount REAL NOT NULL DEFAULT 0,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'APPROVED',
      created_by TEXT NOT NULL,
      created_by_name TEXT NOT NULL,
      created_by_role TEXT NOT NULL,
      approved_by TEXT DEFAULT NULL,
      approved_by_name TEXT DEFAULT NULL,
      approved_at TEXT DEFAULT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS salary_advance_meta (
      advance_id TEXT PRIMARY KEY,
      payment_mode TEXT NOT NULL DEFAULT 'CASH',
      reference_number TEXT DEFAULT '',
      approval_status TEXT NOT NULL DEFAULT 'APPROVED',
      submitted_by TEXT NOT NULL,
      submitted_by_name TEXT NOT NULL,
      submitted_by_role TEXT NOT NULL,
      approved_by TEXT DEFAULT NULL,
      approved_by_name TEXT DEFAULT NULL,
      approved_at TEXT DEFAULT NULL,
      rejection_reason TEXT DEFAULT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS salary_policy_config (
      id TEXT PRIMARY KEY,
      require_admin_approval_for_biller_advance INTEGER NOT NULL DEFAULT 1,
      require_admin_approval_for_biller_deduction INTEGER NOT NULL DEFAULT 1,
      require_admin_approval_for_biller_payment INTEGER NOT NULL DEFAULT 1,
      allow_biller_edit_basic_salary INTEGER NOT NULL DEFAULT 0,
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sales_targets (
      id TEXT PRIMARY KEY,
      period_type TEXT NOT NULL,
      period_key TEXT NOT NULL,
      scope_type TEXT NOT NULL,
      target_entity_id TEXT NOT NULL,
      target_entity_name TEXT NOT NULL,
      target_amount REAL NOT NULL DEFAULT 0,
      target_cases REAL NOT NULL DEFAULT 0,
      target_new_shops INTEGER NOT NULL DEFAULT 0,
      target_collection REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      notes TEXT DEFAULT '',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS staff_incentive_rules (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      rule_type TEXT NOT NULL,
      company_filter TEXT DEFAULT '',
      product_filter TEXT DEFAULT '',
      min_threshold REAL NOT NULL DEFAULT 0,
      max_threshold REAL NOT NULL DEFAULT 0,
      rate_value REAL NOT NULL DEFAULT 0,
      reward_type TEXT NOT NULL DEFAULT 'PERCENT',
      is_active INTEGER NOT NULL DEFAULT 1,
      effective_from TEXT NOT NULL,
      effective_to TEXT NOT NULL,
      notes TEXT DEFAULT '',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS staff_incentive_payouts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      month TEXT NOT NULL,
      rule_id TEXT NOT NULL,
      rule_name TEXT NOT NULL,
      basis_amount REAL NOT NULL DEFAULT 0,
      calculated_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
      remarks TEXT DEFAULT '',
      created_by TEXT NOT NULL,
      approved_by TEXT DEFAULT NULL,
      approved_by_name TEXT DEFAULT NULL,
      approved_at TEXT DEFAULT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS purchase_orders (
      id TEXT PRIMARY KEY,
      po_number TEXT NOT NULL UNIQUE,
      supplier_id TEXT NOT NULL,
      supplier_name TEXT NOT NULL,
      order_date TEXT NOT NULL,
      expected_date TEXT DEFAULT '',
      items_json TEXT NOT NULL,
      total_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ISSUED',
      notes TEXT DEFAULT '',
      linked_purchase_id TEXT DEFAULT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS supplier_payments (
      id TEXT PRIMARY KEY,
      voucher_number TEXT NOT NULL UNIQUE,
      supplier_id TEXT NOT NULL,
      supplier_name TEXT NOT NULL,
      amount REAL NOT NULL,
      payment_date TEXT NOT NULL,
      payment_mode TEXT NOT NULL,
      reference_number TEXT DEFAULT '',
      remarks TEXT DEFAULT '',
      created_by TEXT NOT NULL,
      created_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS communication_logs (
      id TEXT PRIMARY KEY,
      channel TEXT NOT NULL,
      category TEXT NOT NULL,
      audience_type TEXT NOT NULL,
      target_summary TEXT NOT NULL,
      recipient_count INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      delivery_status TEXT NOT NULL,
      provider_name TEXT NOT NULL,
      provider_response TEXT DEFAULT '',
      created_by TEXT NOT NULL,
      created_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  // Seed default salary policy if absent
  const pol = db.prepare(`SELECT id FROM salary_policy_config WHERE id = 'default'`).get();
  if (!pol) {
    db.prepare(
      `INSERT INTO salary_policy_config (
        id, require_admin_approval_for_biller_advance, require_admin_approval_for_biller_deduction,
        require_admin_approval_for_biller_payment, allow_biller_edit_basic_salary, updated_by, updated_at
      ) VALUES ('default', 1, 1, 1, 0, 'SYSTEM', ?)`
    ).run(new Date().toISOString());
  }
}

interface SalaryPolicyRow {
  require_admin_approval_for_biller_advance: number;
  require_admin_approval_for_biller_deduction: number;
  require_admin_approval_for_biller_payment: number;
  allow_biller_edit_basic_salary: number;
  updated_by: string;
  updated_at: string;
}

function getSalaryPolicy() {
  const r = db.prepare(`SELECT * FROM salary_policy_config WHERE id = 'default'`).get() as SalaryPolicyRow | undefined;
  return {
    requireAdminApprovalForBillerAdvance: Boolean(r ? r.require_admin_approval_for_biller_advance : 1),
    requireAdminApprovalForBillerDeduction: Boolean(r ? r.require_admin_approval_for_biller_deduction : 1),
    requireAdminApprovalForBillerPayment: Boolean(r ? r.require_admin_approval_for_biller_payment : 1),
    allowBillerEditBasicSalary: Boolean(r ? r.allow_biller_edit_basic_salary : 0),
    updatedBy: r?.updated_by || 'SYSTEM',
    updatedAt: r?.updated_at || new Date().toISOString(),
  };
}

function getMonthDays(monthStr: string): number {
  const [y, m] = monthStr.split('-').map(Number);
  if (!y || !m) return 30;
  return new Date(y, m, 0).getDate();
}

function parseIsoDay(raw?: string): string {
  if (!raw) return '';
  return String(raw).slice(0, 10);
}

function isOrderCountedForSales(status: string): boolean {
  return status !== 'CANCELLED' && status !== 'FAILED_DELIVERY';
}

export function registerErpExpansionRoutes(app: Express, deps: ErpExpansionRouteDeps): void {
  ensureExpansionTables();
  const { requireAuth, requireRoles, pushAudit, pushNotif } = deps;

  // =========================================================================
  // PART 2 & 3: SHARED STAFF SALARY MANAGEMENT (ADMIN + BILLER ONLY)
  // =========================================================================
  app.get('/api/salary/overview', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const month = String(req.query.month || new Date().toISOString().slice(0, 7)).slice(0, 7);
    const state = loadState();
    const policy = getSalaryPolicy();

    const staff = state.users
      .filter((u) => u.role !== 'RETAILER')
      .map((u) => ({
        id: u.id,
        employeeId: u.employeeId || u.id,
        name: u.name,
        phone: u.phone,
        role: u.role,
        status: u.status,
        employmentStatus: u.employmentStatus || 'ACTIVE',
        salaryType: u.salaryType || 'MONTHLY',
        baseSalary: Number(u.salary || 0),
        bankName: u.bankName || '',
        bankAccountNumber: u.bankAccountNumber || '',
        bankIfsc: u.bankIfsc || '',
        upiId: u.upiId || '',
      }));

    // Load or derive salary structures from shared employee master
    const structRows = db.prepare(`SELECT * FROM salary_structures`).all() as Array<{
      user_id: string;
      basic_salary: number;
      hra: number;
      conveyance_allowance: number;
      special_allowance: number;
      other_allowance: number;
      pf_deduction: number;
      esi_deduction: number;
      tax_deduction: number;
      effective_from: string;
      updated_by: string;
      updated_by_name: string;
      updated_at: string;
      notes: string;
    }>;
    const structMap = new Map(structRows.map((s) => [s.user_id, s]));

    const structures = staff.map((emp) => {
      const s = structMap.get(emp.id);
      const basicSalary = s ? Number(s.basic_salary) : emp.baseSalary;
      const hra = s ? Number(s.hra) : 0;
      const conveyanceAllowance = s ? Number(s.conveyance_allowance) : 0;
      const specialAllowance = s ? Number(s.special_allowance) : 0;
      const otherAllowance = s ? Number(s.other_allowance) : 0;
      const pfDeduction = s ? Number(s.pf_deduction) : 0;
      const esiDeduction = s ? Number(s.esi_deduction) : 0;
      const taxDeduction = s ? Number(s.tax_deduction) : 0;
      const totalAllowances = hra + conveyanceAllowance + specialAllowance + otherAllowance;
      const fixedDeductions = pfDeduction + esiDeduction + taxDeduction;
      return {
        userId: emp.id,
        employeeId: emp.employeeId,
        userName: emp.name,
        phone: emp.phone,
        role: emp.role,
        salaryType: emp.salaryType,
        basicSalary,
        hra,
        conveyanceAllowance,
        specialAllowance,
        otherAllowance,
        totalAllowances,
        pfDeduction,
        esiDeduction,
        taxDeduction,
        fixedDeductions,
        grossStructure: basicSalary + totalAllowances,
        effectiveFrom: s?.effective_from || new Date().toISOString().slice(0, 10),
        updatedBy: s?.updated_by || 'MASTER',
        updatedByName: s?.updated_by_name || 'Employee Master',
        updatedAt: s?.updated_at || '',
        notes: s?.notes || '',
      };
    });

    // Load advances + meta
    const advMetaRows = db.prepare(`SELECT * FROM salary_advance_meta`).all() as Array<{
      advance_id: string;
      payment_mode: string;
      reference_number: string;
      approval_status: string;
      submitted_by: string;
      submitted_by_name: string;
      submitted_by_role: string;
      approved_by: string | null;
      approved_by_name: string | null;
      approved_at: string | null;
      rejection_reason: string | null;
    }>;
    const advMetaMap = new Map(advMetaRows.map((m) => [m.advance_id, m]));

    const advances = state.salaryAdvances.map((a) => {
      const m = advMetaMap.get(a.id);
      return {
        ...a,
        paymentMode: m?.payment_mode || 'CASH',
        referenceNumber: m?.reference_number || '',
        approvalStatus: m?.approval_status || 'APPROVED',
        submittedByName: m?.submitted_by_name || a.approvedBy || 'Admin',
        submittedByRole: m?.submitted_by_role || 'ADMIN',
        approvedByName: m?.approved_by_name || a.approvedBy || 'Admin',
        approvedAt: m?.approved_at || a.createdAt,
        rejectionReason: m?.rejection_reason || null,
      };
    });

    const deductions = db
      .prepare(`SELECT * FROM salary_deductions ORDER BY created_at DESC LIMIT 500`)
      .all() as Array<Record<string, unknown>>;

    const payments = db
      .prepare(`SELECT * FROM salary_payments ORDER BY created_at DESC LIMIT 800`)
      .all() as Array<Record<string, unknown>>;

    const corrections = db
      .prepare(`SELECT * FROM salary_corrections ORDER BY created_at DESC LIMIT 300`)
      .all() as Array<Record<string, unknown>>;

    const incentives = db
      .prepare(`SELECT * FROM staff_incentive_payouts ORDER BY created_at DESC LIMIT 500`)
      .all() as Array<Record<string, unknown>>;

    // Compute live monthly salary sheet for requested month with exact formula:
    // Net Payable = Basic Salary + Allowances + Approved Incentives - Approved Deductions - Advance Recovery - Applicable Leave Deduction
    const monthDays = getMonthDays(month);
    const divisor =
      state.attendancePolicy?.payrollDivisorMode === 'FIXED_30' ? 30 : monthDays;

    const monthlySheet = structures.map((st) => {
      const existingRec = state.payrollRecords.find((p) => p.userId === st.userId && p.month === month);
      const empAtt = state.attendance.filter(
        (a) => a.userId === st.userId && String(a.date || '').startsWith(month)
      );
      const presentDays = empAtt.filter((a) => a.status === 'PRESENT').length;
      const halfDays = empAtt.filter((a) => a.status === 'HALF_DAY').length;
      const absentDays = empAtt.filter((a) => a.status === 'ABSENT').length;
      const lateCount = empAtt.filter((a) => Number(a.lateMinutes || 0) > 0).length;

      const empLeaves = state.leaveRequests.filter(
        (l) =>
          l.userId === st.userId &&
          l.status === 'APPROVED' &&
          (String(l.fromDate || '').startsWith(month) || String(l.toDate || '').startsWith(month))
      );
      const approvedPaidLeaveDays = empLeaves
        .filter((l) => l.leaveType !== 'UNPAID')
        .reduce((sum, l) => sum + Number(l.daysCount || 1), 0);
      const approvedUnpaidLeaveDays = empLeaves
        .filter((l) => l.leaveType === 'UNPAID')
        .reduce((sum, l) => sum + Number(l.daysCount || 1), 0);

      const perDayRate = divisor > 0 ? st.basicSalary / divisor : 0;
      const applicableLeaveDeduction = existingRec
        ? Number(existingRec.unpaidLeaveDeduction || 0) + Number(existingRec.lateDeductionAmount || 0)
        : Math.round((approvedUnpaidLeaveDays + absentDays + halfDays * 0.5) * perDayRate);

      const approvedIncentives = incentives
        .filter(
          (inc) =>
            inc.user_id === st.userId &&
            inc.month === month &&
            (inc.status === 'APPROVED' || inc.status === 'PAID')
        )
        .reduce((sum, inc) => sum + Number(inc.calculated_amount || 0), 0);

      const approvedMonthDeductions = deductions
        .filter((d) => d.user_id === st.userId && d.month === month && d.status === 'APPROVED')
        .reduce((sum, d) => sum + Number(d.amount || 0), 0);

      const totalApprovedDeductions = approvedMonthDeductions + st.fixedDeductions;

      const activeEmpAdvances = advances.filter(
        (a) => a.userId === st.userId && a.status === 'ACTIVE' && a.approvalStatus === 'APPROVED'
      );
      const advanceTakenTotal = activeEmpAdvances.reduce((sum, a) => sum + Number(a.amount || 0), 0);
      const advanceBalanceTotal = activeEmpAdvances.reduce((sum, a) => sum + Number(a.balanceAmount || 0), 0);
      const advanceRecovery = existingRec
        ? Number(existingRec.advanceRecoveryAmount || 0)
        : activeEmpAdvances.reduce(
            (sum, a) => sum + Math.min(Number(a.monthlyRecoveryAmount || 0), Number(a.balanceAmount || 0)),
            0
          );

      const approvedCorrectionDelta = corrections
        .filter((c) => c.user_id === st.userId && c.month === month && c.status === 'APPROVED')
        .reduce((sum, c) => sum + Number(c.delta_amount || 0), 0);

      const computedNetPayable = Math.max(
        0,
        Math.round(
          st.basicSalary +
            st.totalAllowances +
            approvedIncentives +
            approvedCorrectionDelta -
            totalApprovedDeductions -
            advanceRecovery -
            applicableLeaveDeduction
        )
      );

      // Sum approved partial/full salary payments from salary_payments table (+ legacy PAID payrollRecords without rows)
      const empMonthPayments = payments.filter((p) => p.user_id === st.userId && p.month === month);
      const approvedPaidFromLedger = empMonthPayments
        .filter((p) => p.status === 'APPROVED')
        .reduce((sum, p) => sum + Number(p.amount || 0), 0);
      const pendingApprovalPaymentAmt = empMonthPayments
        .filter((p) => p.status === 'PENDING_APPROVAL')
        .reduce((sum, p) => sum + Number(p.amount || 0), 0);

      const paidAmount =
        approvedPaidFromLedger > 0
          ? approvedPaidFromLedger
          : existingRec?.status === 'PAID'
          ? computedNetPayable
          : 0;

      const pendingAmount = Math.max(0, computedNetPayable - paidAmount);
      const paymentStatus: 'PAID' | 'PARTIAL' | 'PENDING' =
        computedNetPayable > 0 && pendingAmount === 0
          ? 'PAID'
          : paidAmount > 0
          ? 'PARTIAL'
          : 'PENDING';

      const latestPayment = empMonthPayments.find((p) => p.status === 'APPROVED') || empMonthPayments[0] || null;

      return {
        payrollRecordId: existingRec?.id || null,
        payrollStatus: existingRec?.status || 'NOT_PROCESSED',
        userId: st.userId,
        employeeId: st.employeeId,
        userName: st.userName,
        phone: st.phone,
        role: st.role,
        month,
        basicSalary: st.basicSalary,
        allowances: st.totalAllowances,
        allowanceBreakdown: {
          hra: st.hra,
          conveyance: st.conveyanceAllowance,
          special: st.specialAllowance,
          other: st.otherAllowance,
        },
        approvedIncentives,
        approvedDeductions: totalApprovedDeductions,
        advanceTakenTotal,
        advanceBalanceTotal,
        advanceRecovery,
        attendanceSummary: {
          monthDays,
          presentDays: existingRec?.presentDays ?? presentDays,
          halfDays: existingRec?.halfDays ?? halfDays,
          absentDays: existingRec?.absentDays ?? absentDays,
          lateCount: existingRec?.lateCount ?? lateCount,
          approvedPaidLeaveDays: existingRec?.paidLeaveDays ?? approvedPaidLeaveDays,
          approvedUnpaidLeaveDays: existingRec?.unpaidLeaveDays ?? approvedUnpaidLeaveDays,
        },
        applicableLeaveDeduction,
        approvedCorrectionDelta,
        netPayable: computedNetPayable,
        paidAmount,
        pendingApprovalPaymentAmt,
        pendingAmount,
        paymentStatus,
        paymentDate: (latestPayment?.payment_date as string) || existingRec?.paidAt?.slice(0, 10) || '',
        paymentMode: (latestPayment?.payment_mode as string) || existingRec?.paymentMode || '',
        transactionRef: (latestPayment?.reference_number as string) || existingRec?.paymentReference || '',
        remarks: (latestPayment?.remarks as string) || '',
        paymentEntriesCount: empMonthPayments.length,
      };
    });

    const summary = {
      month,
      staffCount: monthlySheet.length,
      totalBasic: monthlySheet.reduce((s, r) => s + r.basicSalary, 0),
      totalAllowances: monthlySheet.reduce((s, r) => s + r.allowances, 0),
      totalIncentives: monthlySheet.reduce((s, r) => s + r.approvedIncentives, 0),
      totalDeductions: monthlySheet.reduce((s, r) => s + r.approvedDeductions + r.applicableLeaveDeduction, 0),
      totalAdvanceRecovery: monthlySheet.reduce((s, r) => s + r.advanceRecovery, 0),
      totalNetPayable: monthlySheet.reduce((s, r) => s + r.netPayable, 0),
      totalPaid: monthlySheet.reduce((s, r) => s + r.paidAmount, 0),
      totalPending: monthlySheet.reduce((s, r) => s + r.pendingAmount, 0),
      pendingApprovalsCount:
        advances.filter((a) => a.approvalStatus === 'PENDING_APPROVAL').length +
        deductions.filter((d) => d.status === 'PENDING_APPROVAL').length +
        payments.filter((p) => p.status === 'PENDING_APPROVAL').length +
        corrections.filter((c) => c.status === 'PENDING_APPROVAL').length +
        incentives.filter((i) => i.status === 'PENDING_APPROVAL').length,
    };

    res.json({
      viewerRole: actor.role,
      viewerUserId: actor.id,
      policy,
      summary,
      structures,
      monthlySheet,
      advances,
      deductions,
      payments,
      corrections,
      incentives,
      historicalPayrolls: state.payrollRecords,
    });
  });

  // Update Employee Salary Structure (ADMIN only unless policy explicitly allows Biller)
  app.put('/api/salary/structure/:userId', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const policy = getSalaryPolicy();
    if (actor.role === 'BILLER' && !policy.allowBillerEditBasicSalary) {
      res.status(403).json({
        error: 'Biller cannot change the approved basic salary structure without Admin authorization.',
      });
      return;
    }

    const userId = String(req.params.userId || '').trim();
    const state = loadState();
    const emp = state.users.find((u) => u.id === userId && u.role !== 'RETAILER');
    if (!emp) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }

    const basicSalary = Math.max(0, Number(req.body?.basicSalary ?? emp.salary ?? 0));
    const hra = Math.max(0, Number(req.body?.hra ?? 0));
    const conveyanceAllowance = Math.max(0, Number(req.body?.conveyanceAllowance ?? 0));
    const specialAllowance = Math.max(0, Number(req.body?.specialAllowance ?? 0));
    const otherAllowance = Math.max(0, Number(req.body?.otherAllowance ?? 0));
    const pfDeduction = Math.max(0, Number(req.body?.pfDeduction ?? 0));
    const esiDeduction = Math.max(0, Number(req.body?.esiDeduction ?? 0));
    const taxDeduction = Math.max(0, Number(req.body?.taxDeduction ?? 0));
    const effectiveFrom = String(req.body?.effectiveFrom || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const notes = String(req.body?.notes || '').trim().slice(0, 300);
    const reason = String(req.body?.reason || 'Salary structure updated').trim().slice(0, 300);

    const prev = db.prepare(`SELECT * FROM salary_structures WHERE user_id = ?`).get(userId) as Record<string, unknown> | undefined;
    const oldBasic = prev ? Number(prev.basic_salary) : Number(emp.salary || 0);
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO salary_structures (
        user_id, basic_salary, hra, conveyance_allowance, special_allowance, other_allowance,
        pf_deduction, esi_deduction, tax_deduction, effective_from, updated_by, updated_by_name, updated_at, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        basic_salary = excluded.basic_salary,
        hra = excluded.hra,
        conveyance_allowance = excluded.conveyance_allowance,
        special_allowance = excluded.special_allowance,
        other_allowance = excluded.other_allowance,
        pf_deduction = excluded.pf_deduction,
        esi_deduction = excluded.esi_deduction,
        tax_deduction = excluded.tax_deduction,
        effective_from = excluded.effective_from,
        updated_by = excluded.updated_by,
        updated_by_name = excluded.updated_by_name,
        updated_at = excluded.updated_at,
        notes = excluded.notes`
    ).run(
      userId,
      basicSalary,
      hra,
      conveyanceAllowance,
      specialAllowance,
      otherAllowance,
      pfDeduction,
      esiDeduction,
      taxDeduction,
      effectiveFrom,
      actor.id,
      actor.name,
      now,
      notes
    );

    // Sync shared employee master salary
    emp.salary = basicSalary;
    pushAudit(
      state,
      actor,
      'POLICY_UPDATE',
      `Salary Structure Updated: ${emp.name}`,
      `Basic ₹${oldBasic} -> ₹${basicSalary}, Allowances ₹${hra + conveyanceAllowance + specialAllowance + otherAllowance}. Reason: ${reason}`,
      {
        module: 'SALARY',
        relatedId: emp.id,
        oldValue: String(oldBasic),
        newValue: String(basicSalary),
        reason,
      }
    );
    saveState(state);

    res.json({ success: true, userId, basicSalary });
  });

  // Process Monthly Salary (ADMIN only; preserves existing APPROVED/PAID entries without overwriting)
  app.post('/api/salary/process-month', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const month = String(req.body?.month || new Date().toISOString().slice(0, 7)).slice(0, 7);
    const state = loadState();
    const monthDays = getMonthDays(month);
    const divisor = state.attendancePolicy?.payrollDivisorMode === 'FIXED_30' ? 30 : monthDays;
    const now = new Date().toISOString();

    const structRows = db.prepare(`SELECT * FROM salary_structures`).all() as Array<Record<string, unknown>>;
    const structMap = new Map(structRows.map((s) => [String(s.user_id), s]));

    let createdCount = 0;
    let updatedDraftCount = 0;
    let skippedLockedCount = 0;

    for (const emp of state.users.filter((u) => u.role !== 'RETAILER')) {
      const existing = state.payrollRecords.find((p) => p.userId === emp.id && p.month === month);
      if (existing && (existing.status === 'APPROVED' || existing.status === 'PAID')) {
        skippedLockedCount += 1;
        continue;
      }

      const st = structMap.get(emp.id);
      const basicSalary = st ? Number(st.basic_salary) : Number(emp.salary || 0);
      const allowances = st
        ? Number(st.hra || 0) +
          Number(st.conveyance_allowance || 0) +
          Number(st.special_allowance || 0) +
          Number(st.other_allowance || 0)
        : 0;
      const fixedDed = st
        ? Number(st.pf_deduction || 0) + Number(st.esi_deduction || 0) + Number(st.tax_deduction || 0)
        : 0;

      const empAtt = state.attendance.filter((a) => a.userId === emp.id && String(a.date || '').startsWith(month));
      const presentDays = empAtt.filter((a) => a.status === 'PRESENT').length;
      const halfDays = empAtt.filter((a) => a.status === 'HALF_DAY').length;
      const absentDays = empAtt.filter((a) => a.status === 'ABSENT').length;
      const lateCount = empAtt.filter((a) => Number(a.lateMinutes || 0) > 0).length;
      const empLeaves = state.leaveRequests.filter(
        (l) => l.userId === emp.id && l.status === 'APPROVED' && String(l.fromDate || '').startsWith(month)
      );
      const paidLeaveDays = empLeaves.filter((l) => l.leaveType !== 'UNPAID').reduce((s, l) => s + Number(l.daysCount || 1), 0);
      const unpaidLeaveDays = empLeaves.filter((l) => l.leaveType === 'UNPAID').reduce((s, l) => s + Number(l.daysCount || 1), 0);

      const perDay = divisor > 0 ? basicSalary / divisor : 0;
      const unpaidLeaveDeduction = Math.round((unpaidLeaveDays + absentDays + halfDays * 0.5) * perDay);

      const incRow = db
        .prepare(
          `SELECT COALESCE(SUM(calculated_amount), 0) as total FROM staff_incentive_payouts
           WHERE user_id = ? AND month = ? AND status IN ('APPROVED', 'PAID')`
        )
        .get(emp.id, month) as { total: number };
      const incentiveAmount = Number(incRow?.total || 0);

      const dedRow = db
        .prepare(
          `SELECT COALESCE(SUM(amount), 0) as total FROM salary_deductions
           WHERE user_id = ? AND month = ? AND status = 'APPROVED'`
        )
        .get(emp.id, month) as { total: number };
      const approvedDed = Number(dedRow?.total || 0) + fixedDed;

      const advMetaApproved = new Set(
        (
          db.prepare(`SELECT advance_id FROM salary_advance_meta WHERE approval_status = 'PENDING_APPROVAL' OR approval_status = 'REJECTED'`).all() as Array<{ advance_id: string }>
        ).map((x) => x.advance_id)
      );
      const activeAdvs = state.salaryAdvances.filter(
        (a) => a.userId === emp.id && a.status === 'ACTIVE' && !advMetaApproved.has(a.id)
      );
      const advanceRecoveryAmount = activeAdvs.reduce(
        (s, a) => s + Math.min(Number(a.monthlyRecoveryAmount || 0), Number(a.balanceAmount || 0)),
        0
      );

      const grossPayable = Math.round(basicSalary + allowances + incentiveAmount);
      const netPayable = Math.max(0, Math.round(grossPayable - approvedDed - advanceRecoveryAmount - unpaidLeaveDeduction));

      const rec: PayrollRecord = {
        id: existing?.id || `payrec-${month}-${emp.id}`,
        userId: emp.id,
        userName: emp.name,
        employeeId: emp.employeeId,
        role: emp.role,
        month,
        salaryType: emp.salaryType || 'FIXED_MONTHLY',
        baseSalary: basicSalary,
        totalMonthDays: monthDays,
        presentDays,
        halfDays,
        weeklyOffDays: 4,
        paidHolidayDays: 0,
        paidLeaveDays,
        unpaidLeaveDays,
        absentDays,
        lateCount,
        deductibleLateCount: 0,
        overtimeHours: 0,
        grossPayable,
        unpaidLeaveDeduction,
        lateDeductionAmount: approvedDed,
        overtimeAmount: allowances,
        incentiveAmount,
        bonusAmount: 0,
        advanceRecoveryAmount,
        netPayable,
        status: 'APPROVED',
        lockedBy: actor.name,
        lockedAt: now,
        adjustments: existing?.adjustments || [],
        generatedAt: existing?.generatedAt || now,
        generatedBy: actor.name,
      };

      if (existing) {
        Object.assign(existing, rec);
        updatedDraftCount += 1;
      } else {
        state.payrollRecords.unshift(rec);
        createdCount += 1;
      }
    }

    pushAudit(
      state,
      actor,
      'POLICY_UPDATE',
      `Monthly Salary Processed (${month})`,
      `Created ${createdCount}, Updated Drafts ${updatedDraftCount}, Preserved Locked/Paid ${skippedLockedCount}`,
      { module: 'SALARY', month }
    );
    saveState(state);

    res.status(201).json({ success: true, month, createdCount, updatedDraftCount, skippedLockedCount });
  });

  // Create Salary Advance (Admin or Biller)
  app.post('/api/salary/advances', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const userId = String(req.body?.userId || '').trim();
    const amount = Number(req.body?.amount || 0);
    const monthlyRecoveryAmount = Math.max(0, Number(req.body?.monthlyRecoveryAmount ?? amount));
    const date = String(req.body?.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const paymentMode = String(req.body?.paymentMode || 'CASH').trim().toUpperCase();
    const referenceNumber = String(req.body?.referenceNumber || '').trim().slice(0, 100);
    const reason = String(req.body?.reason || '').trim().slice(0, 300);

    if (!userId || amount <= 0 || !reason) {
      res.status(400).json({ error: 'Employee, positive advance amount, and remarks/reason are required.' });
      return;
    }

    const state = loadState();
    const emp = state.users.find((u) => u.id === userId && u.role !== 'RETAILER');
    if (!emp) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }

    const policy = getSalaryPolicy();
    const needsApproval =
      actor.role === 'BILLER' && (policy.requireAdminApprovalForBillerAdvance || userId === actor.id);
    const approvalStatus = needsApproval ? 'PENDING_APPROVAL' : 'APPROVED';
    const now = new Date().toISOString();
    const id = `adv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const adv: SalaryAdvance = {
      id,
      userId: emp.id,
      userName: emp.name,
      role: emp.role,
      amount,
      date,
      reason,
      monthlyRecoveryAmount,
      recoveredAmount: 0,
      balanceAmount: amount,
      status: 'ACTIVE',
      approvedBy: approvalStatus === 'APPROVED' ? actor.name : 'Pending Admin Approval',
      createdAt: now,
    };

    state.salaryAdvances.unshift(adv);
    db.prepare(
      `INSERT INTO salary_advance_meta (
        advance_id, payment_mode, reference_number, approval_status, submitted_by, submitted_by_name, submitted_by_role,
        approved_by, approved_by_name, approved_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      paymentMode,
      referenceNumber,
      approvalStatus,
      actor.id,
      actor.name,
      actor.role,
      approvalStatus === 'APPROVED' ? actor.id : null,
      approvalStatus === 'APPROVED' ? actor.name : null,
      approvalStatus === 'APPROVED' ? now : null,
      now
    );

    if (needsApproval) {
      pushNotif(state, {
        targetRole: 'ADMIN',
        title: `Salary Advance Approval Required (${emp.name})`,
        message: `${actor.name} (${actor.role}) submitted ₹${amount.toLocaleString('en-IN')} salary advance for ${emp.name}.`,
        type: 'WARNING',
      });
    }

    pushAudit(
      state,
      actor,
      'POLICY_UPDATE',
      `Salary Advance Entry: ${emp.name} (₹${amount})`,
      `Mode: ${paymentMode}, Ref: ${referenceNumber || '-'}, Status: ${approvalStatus}. Reason: ${reason}`,
      { module: 'SALARY', relatedId: id, newValue: String(amount), reason }
    );
    saveState(state);

    res.status(201).json({ success: true, advance: { ...adv, paymentMode, referenceNumber, approvalStatus } });
  });

  // Admin Decision on Salary Advance (APPROVE / REJECT / RECOVER)
  app.patch('/api/salary/advances/:id/decision', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id || '').trim();
    const decision = String(req.body?.decision || '').toUpperCase();
    const reason = String(req.body?.reason || '').trim().slice(0, 300);
    const recoverAmount = Number(req.body?.recoverAmount || 0);

    const state = loadState();
    const adv = state.salaryAdvances.find((a) => a.id === id);
    if (!adv) {
      res.status(404).json({ error: 'Salary advance record not found.' });
      return;
    }

    const now = new Date().toISOString();
    if (decision === 'APPROVE') {
      adv.approvedBy = actor.name;
      db.prepare(
        `UPDATE salary_advance_meta SET approval_status = 'APPROVED', approved_by = ?, approved_by_name = ?, approved_at = ? WHERE advance_id = ?`
      ).run(actor.id, actor.name, now, id);
    } else if (decision === 'REJECT') {
      adv.status = 'CANCELLED';
      db.prepare(
        `UPDATE salary_advance_meta SET approval_status = 'REJECTED', approved_by = ?, approved_by_name = ?, approved_at = ?, rejection_reason = ? WHERE advance_id = ?`
      ).run(actor.id, actor.name, now, reason || 'Rejected by Admin', id);
    } else if (decision === 'RECOVER') {
      if (recoverAmount <= 0 || recoverAmount > adv.balanceAmount) {
        res.status(400).json({ error: 'Valid recovery amount within balance is required.' });
        return;
      }
      const oldBal = adv.balanceAmount;
      adv.recoveredAmount = Number(adv.recoveredAmount || 0) + recoverAmount;
      adv.balanceAmount = Math.max(0, Number(adv.balanceAmount || 0) - recoverAmount);
      if (adv.balanceAmount === 0) adv.status = 'SETTLED';
      pushAudit(
        state,
        actor,
        'POLICY_UPDATE',
        `Salary Advance Recovery: ${adv.userName}`,
        `Recovered ₹${recoverAmount}. Balance ₹${oldBal} -> ₹${adv.balanceAmount}. ${reason}`,
        { module: 'SALARY', relatedId: id, oldValue: String(oldBal), newValue: String(adv.balanceAmount), reason }
      );
      saveState(state);
      res.json({ success: true, advance: adv });
      return;
    } else {
      res.status(400).json({ error: 'Unsupported advance decision.' });
      return;
    }

    pushAudit(
      state,
      actor,
      'POLICY_UPDATE',
      `Salary Advance ${decision}: ${adv.userName}`,
      `Advance ₹${adv.amount} marked ${decision}. ${reason}`,
      { module: 'SALARY', relatedId: id, reason }
    );
    saveState(state);
    res.json({ success: true, advance: adv });
  });

  // Create Salary Deduction (Admin or Biller)
  app.post('/api/salary/deductions', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const userId = String(req.body?.userId || '').trim();
    const month = String(req.body?.month || new Date().toISOString().slice(0, 7)).slice(0, 7);
    const category = String(req.body?.category || 'OTHER').trim().slice(0, 60);
    const amount = Number(req.body?.amount || 0);
    const deductionDate = String(req.body?.deductionDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const reason = String(req.body?.reason || '').trim().slice(0, 300);
    const documentRef = String(req.body?.documentRef || '').trim().slice(0, 200);

    if (!userId || amount <= 0 || !reason) {
      res.status(400).json({ error: 'Employee, positive deduction amount, and reason are required.' });
      return;
    }

    const state = loadState();
    const emp = state.users.find((u) => u.id === userId && u.role !== 'RETAILER');
    if (!emp) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }

    const policy = getSalaryPolicy();
    const needsApproval = actor.role === 'BILLER' && (policy.requireAdminApprovalForBillerDeduction || userId === actor.id);
    const status = needsApproval ? 'PENDING_APPROVAL' : 'APPROVED';
    const id = `ded-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO salary_deductions (
        id, user_id, user_name, month, category, amount, deduction_date, reason, document_ref, status,
        submitted_by, submitted_by_name, submitted_by_role, approved_by, approved_by_name, approved_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      emp.id,
      emp.name,
      month,
      category,
      amount,
      deductionDate,
      reason,
      documentRef,
      status,
      actor.id,
      actor.name,
      actor.role,
      status === 'APPROVED' ? actor.id : null,
      status === 'APPROVED' ? actor.name : null,
      status === 'APPROVED' ? now : null,
      now
    );

    pushAudit(
      state,
      actor,
      'POLICY_UPDATE',
      `Salary Deduction (${status}): ${emp.name}`,
      `${category} ₹${amount} for ${month}. Reason: ${reason}`,
      { module: 'SALARY', relatedId: id, newValue: String(amount), reason }
    );
    saveState(state);

    res.status(201).json({ success: true, id, status });
  });

  // Admin Decision on Salary Deduction
  app.patch('/api/salary/deductions/:id/decision', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id || '').trim();
    const decision = String(req.body?.decision || '').toUpperCase();
    const reason = String(req.body?.reason || '').trim().slice(0, 300);

    if (!['APPROVED', 'REJECTED'].includes(decision)) {
      res.status(400).json({ error: 'Decision must be APPROVED or REJECTED.' });
      return;
    }

    const row = db.prepare(`SELECT * FROM salary_deductions WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Deduction not found.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE salary_deductions SET status = ?, approved_by = ?, approved_by_name = ?, approved_at = ?, rejection_reason = ? WHERE id = ?`
    ).run(decision, actor.id, actor.name, now, decision === 'REJECTED' ? reason || 'Rejected by Admin' : null, id);

    const state = loadState();
    pushAudit(
      state,
      actor,
      'POLICY_UPDATE',
      `Salary Deduction ${decision}: ${row.user_name}`,
      `₹${row.amount} (${row.category}) for ${row.month}. ${reason}`,
      { module: 'SALARY', relatedId: id, oldValue: String(row.status), newValue: decision, reason }
    );
    saveState(state);
    res.json({ success: true, id, status: decision });
  });

  // Record Salary Payment (Supports Partial & Multiple Payments; Blocks Biller Self-Salary Payment Approval)
  app.post('/api/salary/payments', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const userId = String(req.body?.userId || '').trim();
    const month = String(req.body?.month || new Date().toISOString().slice(0, 7)).slice(0, 7);
    const amount = Number(req.body?.amount || 0);
    const paymentMode = String(req.body?.paymentMode || 'BANK_TRANSFER').trim().toUpperCase();
    const referenceNumber = String(req.body?.referenceNumber || '').trim().slice(0, 120);
    const paymentDate = String(req.body?.paymentDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const remarks = String(req.body?.remarks || '').trim().slice(0, 300);

    if (!['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'OTHER'].includes(paymentMode)) {
      res.status(400).json({ error: 'Invalid payment mode.' });
      return;
    }
    if (!userId || amount <= 0 || !referenceNumber) {
      res.status(400).json({ error: 'Employee, positive payment amount, and transaction reference are required.' });
      return;
    }

    // Strict rule: Biller cannot approve/pay their own salary!
    if (actor.role === 'BILLER' && userId === actor.id) {
      res.status(403).json({
        error: 'Biller cannot process or approve their own salary payment. Admin approval is required.',
      });
      return;
    }

    const state = loadState();
    const emp = state.users.find((u) => u.id === userId && u.role !== 'RETAILER');
    if (!emp) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }

    const policy = getSalaryPolicy();
    const needsApproval = actor.role === 'BILLER' && policy.requireAdminApprovalForBillerPayment;
    const status = needsApproval ? 'PENDING_APPROVAL' : 'APPROVED';
    const id = `salpay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const receiptNumber = `SAL-${month.replace('-', '')}-${String(Date.now()).slice(-5)}`;
    const now = new Date().toISOString();

    const rec = state.payrollRecords.find((p) => p.userId === emp.id && p.month === month);

    db.prepare(
      `INSERT INTO salary_payments (
        id, receipt_number, payroll_record_id, user_id, user_name, month, amount, payment_mode,
        reference_number, payment_date, remarks, status, created_by, created_by_name, created_by_role,
        approved_by, approved_by_name, approved_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      receiptNumber,
      rec?.id || null,
      emp.id,
      emp.name,
      month,
      amount,
      paymentMode,
      referenceNumber,
      paymentDate,
      remarks,
      status,
      actor.id,
      actor.name,
      actor.role,
      status === 'APPROVED' ? actor.id : null,
      status === 'APPROVED' ? actor.name : null,
      status === 'APPROVED' ? now : null,
      now
    );

    // If approved, update legacy payrollRecord payment metadata when fully settled (never overwriting prior history)
    if (status === 'APPROVED' && rec) {
      const paidSumRow = db
        .prepare(`SELECT COALESCE(SUM(amount), 0) as total FROM salary_payments WHERE user_id = ? AND month = ? AND status = 'APPROVED'`)
        .get(emp.id, month) as { total: number };
      if (Number(paidSumRow?.total || 0) >= Number(rec.netPayable || 0)) {
        rec.status = 'PAID';
        rec.paidAt = now;
        rec.paymentMode = paymentMode === 'OTHER' ? 'CASH' : (paymentMode as PayrollRecord['paymentMode']);
        rec.paymentReference = referenceNumber;
      }
    }

    if (needsApproval) {
      pushNotif(state, {
        targetRole: 'ADMIN',
        title: `Salary Payment Pending Approval (${emp.name})`,
        message: `${actor.name} recorded ₹${amount.toLocaleString('en-IN')} (${paymentMode}) for ${emp.name} (${month}).`,
        type: 'WARNING',
      });
    }

    pushAudit(
      state,
      actor,
      'POLICY_UPDATE',
      `Salary Payment (${status}): ${emp.name} ₹${amount}`,
      `Receipt ${receiptNumber}, Month ${month}, Mode ${paymentMode}, Ref ${referenceNumber}. ${remarks}`,
      { module: 'SALARY', relatedId: id, newValue: String(amount), reason: remarks || 'Salary payment entry' }
    );
    saveState(state);

    res.status(201).json({
      success: true,
      payment: { id, receiptNumber, userId: emp.id, userName: emp.name, month, amount, paymentMode, referenceNumber, paymentDate, remarks, status },
    });
  });

  // Admin Approve/Reject Pending Salary Payment
  app.patch('/api/salary/payments/:id/decision', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id || '').trim();
    const decision = String(req.body?.decision || '').toUpperCase();
    const reason = String(req.body?.reason || '').trim().slice(0, 300);

    if (!['APPROVED', 'REJECTED'].includes(decision)) {
      res.status(400).json({ error: 'Decision must be APPROVED or REJECTED.' });
      return;
    }

    const row = db.prepare(`SELECT * FROM salary_payments WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Salary payment not found.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE salary_payments SET status = ?, approved_by = ?, approved_by_name = ?, approved_at = ?, rejection_reason = ? WHERE id = ?`
    ).run(decision, actor.id, actor.name, now, decision === 'REJECTED' ? reason || 'Rejected by Admin' : null, id);

    const state = loadState();
    pushAudit(
      state,
      actor,
      'POLICY_UPDATE',
      `Salary Payment ${decision}: ${row.user_name}`,
      `Receipt ${row.receipt_number}, ₹${row.amount} (${row.month}). ${reason}`,
      { module: 'SALARY', relatedId: id, oldValue: String(row.status), newValue: decision, reason }
    );
    saveState(state);
    res.json({ success: true, id, status: decision });
  });

  // Immutable Salary Correction (Never overwrites old records; requires reason)
  app.post('/api/salary/corrections', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const userId = String(req.body?.userId || '').trim();
    const month = String(req.body?.month || new Date().toISOString().slice(0, 7)).slice(0, 7);
    const fieldChanged = String(req.body?.fieldChanged || 'NET_ADJUSTMENT').trim().slice(0, 60);
    const deltaAmount = Number(req.body?.deltaAmount || 0);
    const reason = String(req.body?.reason || '').trim().slice(0, 300);

    if (!userId || !reason || deltaAmount === 0) {
      res.status(400).json({ error: 'Employee, non-zero adjustment delta, and mandatory reason are required.' });
      return;
    }
    if (actor.role === 'BILLER' && userId === actor.id) {
      res.status(403).json({ error: 'Biller cannot submit self-salary corrections.' });
      return;
    }

    const state = loadState();
    const emp = state.users.find((u) => u.id === userId && u.role !== 'RETAILER');
    if (!emp) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }

    const status = actor.role === 'ADMIN' ? 'APPROVED' : 'PENDING_APPROVAL';
    const id = `salcor-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO salary_corrections (
        id, user_id, user_name, month, field_changed, old_value, new_value, delta_amount, reason, status,
        created_by, created_by_name, created_by_role, approved_by, approved_by_name, approved_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      emp.id,
      emp.name,
      month,
      fieldChanged,
      '0',
      String(deltaAmount),
      deltaAmount,
      reason,
      status,
      actor.id,
      actor.name,
      actor.role,
      status === 'APPROVED' ? actor.id : null,
      status === 'APPROVED' ? actor.name : null,
      status === 'APPROVED' ? now : null,
      now
    );

    pushAudit(
      state,
      actor,
      'POLICY_UPDATE',
      `Salary Correction (${status}): ${emp.name}`,
      `${fieldChanged} delta ₹${deltaAmount} for ${month}. Reason: ${reason}`,
      { module: 'SALARY', relatedId: id, oldValue: '0', newValue: String(deltaAmount), reason }
    );
    saveState(state);

    res.status(201).json({ success: true, id, status });
  });

  app.patch('/api/salary/corrections/:id/decision', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id || '').trim();
    const decision = String(req.body?.decision || '').toUpperCase();
    if (!['APPROVED', 'REJECTED'].includes(decision)) {
      res.status(400).json({ error: 'Decision must be APPROVED or REJECTED.' });
      return;
    }
    const row = db.prepare(`SELECT * FROM salary_corrections WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Correction record not found.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE salary_corrections SET status = ?, approved_by = ?, approved_by_name = ?, approved_at = ? WHERE id = ?`
    ).run(decision, actor.id, actor.name, now, id);
    const state = loadState();
    pushAudit(
      state,
      actor,
      'POLICY_UPDATE',
      `Salary Correction ${decision}: ${row.user_name}`,
      `Delta ₹${row.delta_amount} for ${row.month} marked ${decision}.`,
      { module: 'SALARY', relatedId: id, oldValue: String(row.status), newValue: decision }
    );
    saveState(state);
    res.json({ success: true, id, status: decision });
  });

  // Update Salary Approval Policy (ADMIN only)
  app.put('/api/salary/policy', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const now = new Date().toISOString();
    const reqAdv = req.body?.requireAdminApprovalForBillerAdvance ? 1 : 0;
    const reqDed = req.body?.requireAdminApprovalForBillerDeduction ? 1 : 0;
    const reqPay = req.body?.requireAdminApprovalForBillerPayment ? 1 : 0;
    const allowEdit = req.body?.allowBillerEditBasicSalary ? 1 : 0;

    db.prepare(
      `UPDATE salary_policy_config SET
        require_admin_approval_for_biller_advance = ?,
        require_admin_approval_for_biller_deduction = ?,
        require_admin_approval_for_biller_payment = ?,
        allow_biller_edit_basic_salary = ?,
        updated_by = ?,
        updated_at = ?
       WHERE id = 'default'`
    ).run(reqAdv, reqDed, reqPay, allowEdit, actor.name, now);

    const state = loadState();
    pushAudit(
      state,
      actor,
      'POLICY_UPDATE',
      'Salary Approval Policy Updated',
      `Biller Advance Approval=${reqAdv}, Deduction Approval=${reqDed}, Payment Approval=${reqPay}, Edit Basic=${allowEdit}`,
      { module: 'SALARY' }
    );
    saveState(state);
    res.json({ success: true, policy: getSalaryPolicy() });
  });

  // =========================================================================
  // PART 1.2 & PART 4: SHARED STAFF SALES MANAGEMENT (ADMIN + BILLER)
  // =========================================================================
  app.get('/api/staff-sales/analytics', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const state = loadState();
    const from = String(req.query.from || '').slice(0, 10);
    const to = String(req.query.to || '').slice(0, 10);
    const employeeId = String(req.query.employeeId || '').trim();
    const companyFilter = String(req.query.company || '').trim().toLowerCase();
    const villageFilter = String(req.query.village || '').trim().toLowerCase();
    const beatFilter = String(req.query.beat || '').trim();
    const statusFilter = String(req.query.status || '').trim();

    const retailerMap = new Map(state.retailers.map((r) => [r.id, r]));
    const productMap = new Map(state.products.map((p) => [p.id, p]));

    const filteredOrders = state.orders.filter((o) => {
      if (statusFilter && statusFilter !== 'ALL') {
        if (o.status !== statusFilter) return false;
      } else if (!isOrderCountedForSales(o.status)) {
        return false;
      }
      const d = parseIsoDay(o.createdAt);
      if (from && d < from) return false;
      if (to && d > to) return false;
      if (employeeId && employeeId !== 'ALL' && o.salesmanId !== employeeId) return false;
      const ret = retailerMap.get(o.retailerId);
      if (villageFilter && villageFilter !== 'all') {
        if ((ret?.village || '').toLowerCase() !== villageFilter) return false;
      }
      if (beatFilter && beatFilter !== 'ALL') {
        if (ret?.beatId !== beatFilter) return false;
      }
      if (companyFilter && companyFilter !== 'all') {
        const hasCo = (o.items || []).some((it) => {
          const p = productMap.get(it.productId);
          return ((p?.company || p?.brand || '') as string).toLowerCase() === companyFilter;
        });
        if (!hasCo) return false;
      }
      return true;
    });

    const filteredPayments = state.payments.filter((p) => {
      if (p.status === 'REJECTED' || p.status === 'REVERSED') return false;
      const d = parseIsoDay(p.paymentDate || p.timestamp);
      if (from && d < from) return false;
      if (to && d > to) return false;
      if (employeeId && employeeId !== 'ALL' && p.collectorId !== employeeId) return false;
      return true;
    });

    const filteredVisits = (state.shopVisits || []).filter((v) => {
      const d = parseIsoDay(v.visitDate);
      if (from && d < from) return false;
      if (to && d > to) return false;
      if (employeeId && employeeId !== 'ALL' && v.salesmanId !== employeeId) return false;
      return true;
    });

    const targets = db.prepare(`SELECT * FROM sales_targets WHERE status = 'ACTIVE'`).all() as Array<{
      id: string;
      period_type: string;
      period_key: string;
      scope_type: string;
      target_entity_id: string;
      target_entity_name: string;
      target_amount: number;
      target_cases: number;
      target_new_shops: number;
      target_collection: number;
    }>;

    const incentivePayouts = db.prepare(`SELECT * FROM staff_incentive_payouts ORDER BY created_at DESC`).all() as Array<{
      id: string;
      user_id: string;
      user_name: string;
      month: string;
      rule_name: string;
      basis_amount: number;
      calculated_amount: number;
      status: string;
    }>;

    // Determine first order date per shop across all history (for repeat vs new)
    const firstOrderByRetailer = new Map<string, string>();
    for (const o of state.orders) {
      if (!isOrderCountedForSales(o.status)) continue;
      const d = parseIsoDay(o.createdAt);
      const cur = firstOrderByRetailer.get(o.retailerId);
      if (!cur || d < cur) firstOrderByRetailer.set(o.retailerId, d);
    }

    const salesStaff = state.users.filter((u) => u.role === 'SALESMAN' || u.role === 'BILLER' || u.role === 'ADMIN');
    const monthNow = (to || new Date().toISOString().slice(0, 10)).slice(0, 7);

    const staffRows = salesStaff
      .filter((u) => !employeeId || employeeId === 'ALL' || u.id === employeeId)
      .map((emp) => {
        const empOrders = filteredOrders.filter((o) => o.salesmanId === emp.id);
        const empPayments = filteredPayments.filter((p) => p.collectorId === emp.id);
        const empVisits = filteredVisits.filter((v) => v.salesmanId === emp.id);

        const achievedSales = empOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
        const totalCases = empOrders.reduce(
          (s, o) => s + (o.items || []).reduce((cs, it) => cs + Number(it.cartons || 0), 0),
          0
        );
        const collectionAchieved = empPayments.reduce((s, p) => s + Number(p.amount || 0), 0);

        const uniqueShopsOrdered = new Set(empOrders.map((o) => o.retailerId));
        let repeatOrdersCount = 0;
        for (const o of empOrders) {
          const first = firstOrderByRetailer.get(o.retailerId);
          if (first && first < parseIsoDay(o.createdAt)) repeatOrdersCount += 1;
        }

        const newShopsAdded = state.retailers.filter((r) => {
          if (r.registeredBySalesmanId !== emp.id && r.assignedSalesmanId !== emp.id) return false;
          const d = parseIsoDay(r.createdAt);
          if (from && d && d < from) return false;
          if (to && d && d > to) return false;
          return r.registeredBySalesmanId === emp.id;
        }).length;

        const assignedRetailers = state.retailers.filter((r) => r.assignedSalesmanId === emp.id);
        const assignedOutstanding = assignedRetailers.reduce((s, r) => s + Math.max(0, Number(r.currentDue || 0)), 0);
        const recoveryPct =
          collectionAchieved + assignedOutstanding > 0
            ? Math.round((collectionAchieved / (collectionAchieved + assignedOutstanding)) * 100)
            : 0;

        // Assigned beats & villages from shared Beat & SalesmanAreaAssignment
        const empAssignments = (state.salesmanAreaAssignments || []).filter(
          (a) => a.salesmanId === emp.id && a.status === 'ACTIVE'
        );
        const assignedBeatIds = new Set<string>([
          ...state.beats.filter((b) => b.assignedSalesmanId === emp.id).map((b) => b.id),
          ...empAssignments.flatMap((a) => a.beatIds || []),
        ]);
        const assignedBeats = state.beats.filter((b) => assignedBeatIds.has(b.id)).map((b) => b.name);
        const assignedVillages = Array.from(
          new Set([
            ...state.beats.filter((b) => assignedBeatIds.has(b.id)).flatMap((b) => b.villageList || []),
            ...(state.villages || []).filter((v) => v.assignedSalesmanId === emp.id).map((v) => v.name),
          ])
        );

        const empTargets = targets.filter((t) => t.scope_type === 'EMPLOYEE' && t.target_entity_id === emp.id);
        const salesTarget =
          empTargets.reduce((s, t) => s + Number(t.target_amount || 0), 0) || Number(emp.monthlyTarget || 0);
        const targetPct = salesTarget > 0 ? Math.round((achievedSales / salesTarget) * 100) : 0;

        const incentivesEarned = incentivePayouts
          .filter((p) => p.user_id === emp.id && (p.status === 'APPROVED' || p.status === 'PAID'))
          .reduce((s, p) => s + Number(p.calculated_amount || 0), 0);
        const incentivesPending = incentivePayouts
          .filter((p) => p.user_id === emp.id && p.status === 'PENDING_APPROVAL')
          .reduce((s, p) => s + Number(p.calculated_amount || 0), 0);

        // Monthly performance history (last 6 months)
        const monthlyMap = new Map<string, { month: string; sales: number; orders: number; collections: number }>();
        for (const o of state.orders) {
          if (o.salesmanId !== emp.id || !isOrderCountedForSales(o.status)) continue;
          const m = parseIsoDay(o.createdAt).slice(0, 7);
          if (!m) continue;
          const cur = monthlyMap.get(m) || { month: m, sales: 0, orders: 0, collections: 0 };
          cur.sales += Number(o.totalAmount || 0);
          cur.orders += 1;
          monthlyMap.set(m, cur);
        }
        for (const p of state.payments) {
          if (p.collectorId !== emp.id || p.status === 'REJECTED' || p.status === 'REVERSED') continue;
          const m = parseIsoDay(p.paymentDate || p.timestamp).slice(0, 7);
          if (!m) continue;
          const cur = monthlyMap.get(m) || { month: m, sales: 0, orders: 0, collections: 0 };
          cur.collections += Number(p.amount || 0);
          monthlyMap.set(m, cur);
        }
        const monthlyHistory = Array.from(monthlyMap.values())
          .sort((a, b) => b.month.localeCompare(a.month))
          .slice(0, 6);

        // Closing status & pending tasks
        const latestClosing = (state.employeeCollectionClosings || [])
          .filter((c) => c.employeeId === emp.id)
          .sort((a, b) => String(b.closingDate || '').localeCompare(String(a.closingDate || '')))[0];
        const pendingFollowUps = (state.followUps || []).filter(
          (f) => f.salesmanId === emp.id && f.status !== 'COMPLETED'
        ).length;

        // Growth comparison: current month vs previous month
        const curMonthRec = monthlyHistory.find((m) => m.month === monthNow);
        const prevMonthRec = monthlyHistory.find((m) => m.month < monthNow);
        const growthPct =
          prevMonthRec && prevMonthRec.sales > 0
            ? Math.round((((curMonthRec?.sales || 0) - prevMonthRec.sales) / prevMonthRec.sales) * 100)
            : null;

        return {
          userId: emp.id,
          employeeId: emp.employeeId || emp.id,
          name: emp.name,
          phone: emp.phone,
          role: emp.role,
          status: emp.status,
          assignedBeats,
          assignedVillages,
          salesTarget,
          achievedSales,
          targetPct,
          ordersCount: empOrders.length,
          totalCases,
          uniqueShopsOrdered: uniqueShopsOrdered.size,
          repeatOrdersCount,
          shopsVisited: empVisits.length,
          newShopsAdded,
          collectionAchieved,
          assignedOutstanding,
          recoveryPct,
          incentivesEarned,
          incentivesPending,
          growthPct,
          closingStatus: latestClosing?.status || 'NO_CLOSING_YET',
          lastClosingDate: latestClosing?.closingDate || '',
          pendingTasksCount: pendingFollowUps,
          monthlyHistory,
          recentOrders: empOrders.slice(0, 20).map((o) => ({
            id: o.id,
            retailerName: o.retailerName,
            date: parseIsoDay(o.createdAt),
            totalAmount: o.totalAmount,
            status: o.status,
          })),
        };
      })
      .sort((a, b) => b.achievedSales - a.achievedSales);

    // Breakdown aggregations: Daily, Company, Product, Village, Beat, Shop
    const byCompanyMap = new Map<string, { name: string; sales: number; orders: number; cases: number }>();
    const byProductMap = new Map<string, { id: string; name: string; company: string; sales: number; qty: number; cases: number }>();
    const byVillageMap = new Map<string, { name: string; sales: number; orders: number; shops: Set<string> }>();
    const byBeatMap = new Map<string, { id: string; name: string; sales: number; orders: number }>();
    const byShopMap = new Map<string, { id: string; name: string; village: string; sales: number; orders: number; due: number }>();
    const byDayMap = new Map<string, { date: string; sales: number; orders: number; collections: number }>();

    const beatNameMap = new Map(state.beats.map((b) => [b.id, b.name]));

    for (const o of filteredOrders) {
      const d = parseIsoDay(o.createdAt);
      const dayEntry = byDayMap.get(d) || { date: d, sales: 0, orders: 0, collections: 0 };
      dayEntry.sales += Number(o.totalAmount || 0);
      dayEntry.orders += 1;
      byDayMap.set(d, dayEntry);

      const ret = retailerMap.get(o.retailerId);
      const village = ret?.village || 'Unassigned';
      const vEntry = byVillageMap.get(village) || { name: village, sales: 0, orders: 0, shops: new Set<string>() };
      vEntry.sales += Number(o.totalAmount || 0);
      vEntry.orders += 1;
      vEntry.shops.add(o.retailerId);
      byVillageMap.set(village, vEntry);

      const bId = ret?.beatId || 'UNASSIGNED';
      const bName = beatNameMap.get(bId) || 'Unassigned Beat';
      const bEntry = byBeatMap.get(bId) || { id: bId, name: bName, sales: 0, orders: 0 };
      bEntry.sales += Number(o.totalAmount || 0);
      bEntry.orders += 1;
      byBeatMap.set(bId, bEntry);

      const sEntry = byShopMap.get(o.retailerId) || {
        id: o.retailerId,
        name: o.retailerName,
        village,
        sales: 0,
        orders: 0,
        due: Number(ret?.currentDue || 0),
      };
      sEntry.sales += Number(o.totalAmount || 0);
      sEntry.orders += 1;
      byShopMap.set(o.retailerId, sEntry);

      for (const it of o.items || []) {
        const prod = productMap.get(it.productId);
        const co = (prod?.company || prod?.brand || 'General') as string;
        const lineTotal = Number(it.total || Number(it.rate || 0) * Number(it.quantity || 0));

        const coEntry = byCompanyMap.get(co) || { name: co, sales: 0, orders: 0, cases: 0 };
        coEntry.sales += lineTotal;
        coEntry.orders += 1;
        coEntry.cases += Number(it.cartons || 0);
        byCompanyMap.set(co, coEntry);

        const pEntry = byProductMap.get(it.productId) || {
          id: it.productId,
          name: it.productName || prod?.name || it.productId,
          company: co,
          sales: 0,
          qty: 0,
          cases: 0,
        };
        pEntry.sales += lineTotal;
        pEntry.qty += Number(it.quantity || 0);
        pEntry.cases += Number(it.cartons || 0);
        byProductMap.set(it.productId, pEntry);
      }
    }

    for (const p of filteredPayments) {
      const d = parseIsoDay(p.paymentDate || p.timestamp);
      const dayEntry = byDayMap.get(d) || { date: d, sales: 0, orders: 0, collections: 0 };
      dayEntry.collections += Number(p.amount || 0);
      byDayMap.set(d, dayEntry);
    }

    const totalSales = filteredOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
    const totalCollections = filteredPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
    const totalTarget = staffRows.reduce((s, r) => s + r.salesTarget, 0);

    res.json({
      summary: {
        totalSales,
        totalOrders: filteredOrders.length,
        totalCollections,
        totalVisits: filteredVisits.length,
        totalNewShops: staffRows.reduce((s, r) => s + r.newShopsAdded, 0),
        totalRepeatOrders: staffRows.reduce((s, r) => s + r.repeatOrdersCount, 0),
        totalTarget,
        overallTargetPct: totalTarget > 0 ? Math.round((totalSales / totalTarget) * 100) : 0,
      },
      staffRanking: staffRows,
      byCompany: Array.from(byCompanyMap.values()).sort((a, b) => b.sales - a.sales),
      byProduct: Array.from(byProductMap.values()).sort((a, b) => b.sales - a.sales),
      byVillage: Array.from(byVillageMap.values())
        .map((v) => ({ name: v.name, sales: v.sales, orders: v.orders, activeShops: v.shops.size }))
        .sort((a, b) => b.sales - a.sales),
      byBeat: Array.from(byBeatMap.values()).sort((a, b) => b.sales - a.sales),
      byShop: Array.from(byShopMap.values()).sort((a, b) => b.sales - a.sales),
      byDay: Array.from(byDayMap.values()).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60),
      incentivePayouts,
    });
  });

  // =========================================================================
  // PART 1.3: SALES TARGETS & STAFF INCENTIVE RULES / APPROVALS
  // =========================================================================
  app.get('/api/targets-schemes/overview', requireAuth, requireRoles('ADMIN', 'BILLER'), (_req: AuthedRequest, res: Response) => {
    const state = loadState();
    const targets = db.prepare(`SELECT * FROM sales_targets ORDER BY created_at DESC`).all() as Array<Record<string, unknown>>;
    const incentiveRules = db.prepare(`SELECT * FROM staff_incentive_rules ORDER BY created_at DESC`).all() as Array<Record<string, unknown>>;
    const incentivePayouts = db.prepare(`SELECT * FROM staff_incentive_payouts ORDER BY created_at DESC`).all() as Array<Record<string, unknown>>;

    // Compute live target achievement for each target
    const productMap = new Map(state.products.map((p) => [p.id, p]));
    const enrichedTargets = targets.map((t) => {
      const periodKey = String(t.period_key || '');
      const matchingOrders = state.orders.filter((o) => {
        if (!isOrderCountedForSales(o.status)) return false;
        const d = parseIsoDay(o.createdAt);
        if (t.period_type === 'MONTHLY' && !d.startsWith(periodKey.slice(0, 7))) return false;
        if (t.scope_type === 'EMPLOYEE' && o.salesmanId !== t.target_entity_id) return false;
        return true;
      });

      let achievedAmount = 0;
      let achievedCases = 0;
      if (t.scope_type === 'EMPLOYEE') {
        achievedAmount = matchingOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
        achievedCases = matchingOrders.reduce(
          (s, o) => s + (o.items || []).reduce((cs, it) => cs + Number(it.cartons || 0), 0),
          0
        );
      } else if (t.scope_type === 'COMPANY') {
        const coLower = String(t.target_entity_name || '').toLowerCase();
        for (const o of matchingOrders) {
          for (const it of o.items || []) {
            const p = productMap.get(it.productId);
            if (((p?.company || p?.brand || '') as string).toLowerCase() === coLower) {
              achievedAmount += Number(it.total || Number(it.rate || 0) * Number(it.quantity || 0));
              achievedCases += Number(it.cartons || 0);
            }
          }
        }
      } else if (t.scope_type === 'PRODUCT') {
        for (const o of matchingOrders) {
          for (const it of o.items || []) {
            if (it.productId === t.target_entity_id) {
              achievedAmount += Number(it.total || Number(it.rate || 0) * Number(it.quantity || 0));
              achievedCases += Number(it.cartons || 0);
            }
          }
        }
      }

      const targetAmt = Number(t.target_amount || 0);
      const achievementPct = targetAmt > 0 ? Math.round((achievedAmount / targetAmt) * 100) : 0;

      return {
        ...t,
        achievedAmount: Math.round(achievedAmount),
        achievedCases,
        achievementPct,
      };
    });

    res.json({
      targets: enrichedTargets,
      incentiveRules,
      incentivePayouts,
    });
  });

  app.post('/api/targets-schemes/targets', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const periodType = String(req.body?.periodType || 'MONTHLY').toUpperCase();
    const periodKey = String(req.body?.periodKey || new Date().toISOString().slice(0, 7)).trim().slice(0, 20);
    const scopeType = String(req.body?.scopeType || 'EMPLOYEE').toUpperCase();
    const targetEntityId = String(req.body?.targetEntityId || '').trim();
    const targetEntityName = String(req.body?.targetEntityName || '').trim();
    const targetAmount = Math.max(0, Number(req.body?.targetAmount || 0));
    const targetCases = Math.max(0, Number(req.body?.targetCases || 0));
    const targetNewShops = Math.max(0, Number(req.body?.targetNewShops || 0));
    const targetCollection = Math.max(0, Number(req.body?.targetCollection || 0));
    const notes = String(req.body?.notes || '').trim().slice(0, 300);

    if (!['MONTHLY', 'WEEKLY'].includes(periodType) || !['EMPLOYEE', 'COMPANY', 'PRODUCT'].includes(scopeType)) {
      res.status(400).json({ error: 'Invalid periodType or scopeType.' });
      return;
    }
    if (!targetEntityId || !targetEntityName || (targetAmount <= 0 && targetCases <= 0)) {
      res.status(400).json({ error: 'Target entity and target amount/cases are required.' });
      return;
    }

    const id = `tgt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO sales_targets (
        id, period_type, period_key, scope_type, target_entity_id, target_entity_name,
        target_amount, target_cases, target_new_shops, target_collection, status, notes, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?)`
    ).run(
      id,
      periodType,
      periodKey,
      scopeType,
      targetEntityId,
      targetEntityName,
      targetAmount,
      targetCases,
      targetNewShops,
      targetCollection,
      notes,
      actor.name,
      now,
      now
    );

    const state = loadState();
    pushAudit(
      state,
      actor,
      'POLICY_UPDATE',
      `Sales Target Created: ${targetEntityName}`,
      `${periodType} (${periodKey}) ${scopeType} target ₹${targetAmount}, ${targetCases} cases`,
      { module: 'TARGETS', relatedId: id }
    );
    saveState(state);
    res.status(201).json({ success: true, id });
  });

  app.delete('/api/targets-schemes/targets/:id', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const id = String(req.params.id || '').trim();
    const info = db.prepare(`DELETE FROM sales_targets WHERE id = ?`).run(id);
    if (!info.changes) {
      res.status(404).json({ error: 'Target not found.' });
      return;
    }
    res.json({ success: true, id });
  });

  app.post('/api/targets-schemes/incentive-rules', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const name = String(req.body?.name || '').trim().slice(0, 120);
    const ruleType = String(req.body?.ruleType || 'SLAB_SALES').toUpperCase();
    const companyFilter = String(req.body?.companyFilter || '').trim().slice(0, 80);
    const productFilter = String(req.body?.productFilter || '').trim().slice(0, 80);
    const minThreshold = Math.max(0, Number(req.body?.minThreshold || 0));
    const maxThreshold = Math.max(0, Number(req.body?.maxThreshold || 0));
    const rateValue = Math.max(0, Number(req.body?.rateValue || 0));
    const rewardType = String(req.body?.rewardType || 'PERCENT').toUpperCase();
    const effectiveFrom = String(req.body?.effectiveFrom || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const effectiveTo = String(req.body?.effectiveTo || '2027-12-31').slice(0, 10);
    const notes = String(req.body?.notes || '').trim().slice(0, 300);

    if (!name || rateValue <= 0) {
      res.status(400).json({ error: 'Rule name and positive reward rate/value are required.' });
      return;
    }

    const id = `incrule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO staff_incentive_rules (
        id, name, rule_type, company_filter, product_filter, min_threshold, max_threshold,
        rate_value, reward_type, is_active, effective_from, effective_to, notes, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`
    ).run(
      id,
      name,
      ruleType,
      companyFilter,
      productFilter,
      minThreshold,
      maxThreshold,
      rateValue,
      rewardType,
      effectiveFrom,
      effectiveTo,
      notes,
      actor.name,
      now
    );

    const state = loadState();
    pushAudit(state, actor, 'POLICY_UPDATE', `Incentive Rule Added: ${name}`, `${ruleType} · Min ${minThreshold} · Reward ${rateValue} (${rewardType})`, {
      module: 'INCENTIVES',
      relatedId: id,
    });
    saveState(state);
    res.status(201).json({ success: true, id });
  });

  app.delete('/api/targets-schemes/incentive-rules/:id', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const id = String(req.params.id || '').trim();
    const info = db.prepare(`DELETE FROM staff_incentive_rules WHERE id = ?`).run(id);
    if (!info.changes) {
      res.status(404).json({ error: 'Incentive rule not found.' });
      return;
    }
    res.json({ success: true, id });
  });

  // Calculate Staff Incentives from Configured Rules (Creates PENDING_APPROVAL records — Admin must approve!)
  app.post('/api/targets-schemes/incentive-payouts/calculate', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const month = String(req.body?.month || new Date().toISOString().slice(0, 7)).slice(0, 7);
    const state = loadState();
    const activeRules = db.prepare(`SELECT * FROM staff_incentive_rules WHERE is_active = 1`).all() as Array<{
      id: string;
      name: string;
      rule_type: string;
      company_filter: string;
      min_threshold: number;
      max_threshold: number;
      rate_value: number;
      reward_type: string;
    }>;

    if (activeRules.length === 0) {
      res.status(400).json({ error: 'Configure at least one active incentive rule before calculating.' });
      return;
    }

    const productMap = new Map(state.products.map((p) => [p.id, p]));
    const salesmen = state.users.filter((u) => u.role === 'SALESMAN');
    const now = new Date().toISOString();
    let createdCount = 0;

    for (const sm of salesmen) {
      const smOrders = state.orders.filter(
        (o) => o.salesmanId === sm.id && isOrderCountedForSales(o.status) && parseIsoDay(o.createdAt).startsWith(month)
      );
      const smPayments = state.payments.filter(
        (p) =>
          p.collectorId === sm.id &&
          p.status !== 'REJECTED' &&
          p.status !== 'REVERSED' &&
          parseIsoDay(p.paymentDate || p.timestamp).startsWith(month)
      );
      const newShops = state.retailers.filter(
        (r) => r.registeredBySalesmanId === sm.id && parseIsoDay(r.createdAt).startsWith(month)
      ).length;

      for (const rule of activeRules) {
        let basis = 0;
        if (rule.rule_type === 'COLLECTION_RECOVERY') {
          basis = smPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
        } else if (rule.rule_type === 'NEW_SHOP_BONUS') {
          basis = newShops;
        } else if (rule.rule_type === 'PER_CASE') {
          basis = smOrders.reduce((s, o) => {
            return (
              s +
              (o.items || []).reduce((cs, it) => {
                const p = productMap.get(it.productId);
                if (rule.company_filter && ((p?.company || p?.brand || '') as string).toLowerCase() !== rule.company_filter.toLowerCase()) {
                  return cs;
                }
                return cs + Number(it.cartons || 0);
              }, 0)
            );
          }, 0);
        } else {
          // PERCENT_OF_SALES or SLAB_SALES
          basis = smOrders.reduce((s, o) => {
            if (!rule.company_filter) return s + Number(o.totalAmount || 0);
            const matched = (o.items || []).reduce((ls, it) => {
              const p = productMap.get(it.productId);
              if (((p?.company || p?.brand || '') as string).toLowerCase() === rule.company_filter.toLowerCase()) {
                return ls + Number(it.total || Number(it.rate || 0) * Number(it.quantity || 0));
              }
              return ls;
            }, 0);
            return s + matched;
          }, 0);
        }

        if (basis < Number(rule.min_threshold || 0)) continue;
        if (Number(rule.max_threshold || 0) > 0 && basis > Number(rule.max_threshold)) continue;

        const calculated =
          rule.reward_type === 'PERCENT'
            ? Math.round((basis * Number(rule.rate_value || 0)) / 100)
            : rule.rule_type === 'PER_CASE' || rule.rule_type === 'NEW_SHOP_BONUS'
            ? Math.round(basis * Number(rule.rate_value || 0))
            : Math.round(Number(rule.rate_value || 0));

        if (calculated <= 0) continue;

        // Avoid duplicate pending calculation for same user + month + rule
        const exists = db
          .prepare(`SELECT id FROM staff_incentive_payouts WHERE user_id = ? AND month = ? AND rule_id = ?`)
          .get(sm.id, month, rule.id);
        if (exists) continue;

        const pid = `incpay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        db.prepare(
          `INSERT INTO staff_incentive_payouts (
            id, user_id, user_name, month, rule_id, rule_name, basis_amount, calculated_amount,
            status, remarks, created_by, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_APPROVAL', ?, ?, ?)`
        ).run(
          pid,
          sm.id,
          sm.name,
          month,
          rule.id,
          rule.name,
          basis,
          calculated,
          `Calculated from rule "${rule.name}" (Basis: ${basis}) — awaiting Admin approval`,
          actor.name,
          now
        );
        createdCount += 1;
      }
    }

    pushAudit(
      state,
      actor,
      'POLICY_UPDATE',
      `Incentives Calculated (${month})`,
      `Generated ${createdCount} pending incentive payout(s) from configured rules.`,
      { module: 'INCENTIVES', month }
    );
    saveState(state);
    res.status(201).json({ success: true, month, createdCount });
  });

  app.patch('/api/targets-schemes/incentive-payouts/:id/decision', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id || '').trim();
    const decision = String(req.body?.decision || '').toUpperCase();
    const remarks = String(req.body?.remarks || '').trim().slice(0, 300);

    if (!['APPROVED', 'REJECTED', 'PAID'].includes(decision)) {
      res.status(400).json({ error: 'Decision must be APPROVED, REJECTED, or PAID.' });
      return;
    }

    const row = db.prepare(`SELECT * FROM staff_incentive_payouts WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Incentive payout record not found.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE staff_incentive_payouts SET status = ?, remarks = COALESCE(NULLIF(?, ''), remarks), approved_by = ?, approved_by_name = ?, approved_at = ? WHERE id = ?`
    ).run(decision, remarks, actor.id, actor.name, now, id);

    const state = loadState();
    pushAudit(
      state,
      actor,
      'POLICY_UPDATE',
      `Staff Incentive ${decision}: ${row.user_name}`,
      `₹${row.calculated_amount} (${row.rule_name}, ${row.month}). ${remarks}`,
      { module: 'INCENTIVES', relatedId: id, oldValue: String(row.status), newValue: decision, reason: remarks }
    );
    saveState(state);
    res.json({ success: true, id, status: decision });
  });

  // =========================================================================
  // PART 1.1: PURCHASE & SUPPLIER SUITE (ADMIN ONLY)
  // =========================================================================
  app.get('/api/purchases-suite/overview', requireAuth, requireRoles('ADMIN'), (_req: AuthedRequest, res: Response) => {
    const state = loadState();
    const purchaseOrders = db.prepare(`SELECT * FROM purchase_orders ORDER BY created_at DESC LIMIT 200`).all() as Array<Record<string, unknown>>;
    const supplierPayments = db.prepare(`SELECT * FROM supplier_payments ORDER BY created_at DESC LIMIT 300`).all() as Array<Record<string, unknown>>;

    // Build Purchase Rate History from actual purchase entries
    const rateHistory: Array<{
      date: string;
      purchaseNumber: string;
      supplierId: string;
      supplierName: string;
      productId: string;
      productName: string;
      cases: number;
      ratePerCase: number;
      type: string;
    }> = [];
    for (const p of state.purchases || []) {
      for (const it of p.items || []) {
        rateHistory.push({
          date: p.invoiceDate,
          purchaseNumber: p.purchaseNumber,
          supplierId: p.supplierId,
          supplierName: p.supplierName,
          productId: it.productId,
          productName: it.productName,
          cases: it.cases,
          ratePerCase: it.ratePerCase,
          type: p.type,
        });
      }
    }

    // Supplier-wise purchase summary
    const supplierSummary = (state.suppliers || []).map((sup) => {
      const supPurchases = (state.purchases || []).filter((p) => p.supplierId === sup.id && p.type === 'PURCHASE');
      const supReturns = (state.purchases || []).filter((p) => p.supplierId === sup.id && p.type === 'PURCHASE_RETURN');
      const supPays = supplierPayments.filter((sp) => sp.supplier_id === sup.id);
      const totalPurchased = supPurchases.reduce((s, p) => s + Number(p.totalAmount || 0), 0);
      const totalReturned = supReturns.reduce((s, p) => s + Number(p.totalAmount || 0), 0);
      const totalPaidViaVoucher = supPays.reduce((s, sp) => s + Number(sp.amount || 0), 0);
      const totalPaidAtInvoice = supPurchases.reduce((s, p) => s + Number(p.paidAmount || 0), 0);
      return {
        ...sup,
        purchaseCount: supPurchases.length,
        returnCount: supReturns.length,
        totalPurchased,
        totalReturned,
        totalPaid: totalPaidViaVoucher + totalPaidAtInvoice,
      };
    });

    res.json({
      busyMode: state.integrationSettings?.busyIntegrationMode || 'MANUAL_CSV_AND_PDF',
      suppliers: supplierSummary,
      purchaseOrders: purchaseOrders.map((po) => {
        let items: unknown[] = [];
        try {
          items = JSON.parse(String(po.items_json || '[]'));
        } catch {
          items = [];
        }
        return { ...po, items };
      }),
      purchases: state.purchases || [],
      supplierPayments,
      rateHistory: rateHistory.sort((a, b) => b.date.localeCompare(a.date)),
    });
  });

  app.put('/api/purchases-suite/suppliers/:id', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id || '').trim();
    const state = loadState();
    const sup = state.suppliers.find((s) => s.id === id);
    if (!sup) {
      res.status(404).json({ error: 'Supplier not found.' });
      return;
    }
    const oldSnap = `${sup.name} (${sup.phone})`;
    sup.name = String(req.body?.name ?? sup.name).trim();
    sup.companyName = String(req.body?.companyName ?? sup.companyName).trim();
    sup.phone = String(req.body?.phone ?? sup.phone).trim();
    sup.gstNumber = req.body?.gstNumber !== undefined ? String(req.body.gstNumber).trim() || undefined : sup.gstNumber;
    sup.address = String(req.body?.address ?? sup.address).trim();

    pushAudit(
      state,
      actor,
      'POLICY_UPDATE',
      `Supplier Updated: ${sup.name}`,
      `${oldSnap} -> ${sup.name} (${sup.phone}, GST: ${sup.gstNumber || '-'})`,
      { module: 'PURCHASE', relatedId: sup.id }
    );
    saveState(state);
    res.json({ success: true, supplier: sup });
  });

  app.post('/api/purchases-suite/po', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const supplierId = String(req.body?.supplierId || '').trim();
    const orderDate = String(req.body?.orderDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const expectedDate = String(req.body?.expectedDate || '').slice(0, 10);
    const notes = String(req.body?.notes || '').trim().slice(0, 300);
    const items = Array.isArray(req.body?.items) ? req.body.items : [];

    const state = loadState();
    const sup = state.suppliers.find((s) => s.id === supplierId);
    if (!sup || items.length === 0) {
      res.status(400).json({ error: 'Supplier and at least one item are required for Purchase Order.' });
      return;
    }

    const totalAmount = items.reduce(
      (s: number, it: Record<string, unknown>) => s + Number(it.cases || 0) * Number(it.ratePerCase || 0),
      0
    );
    const id = `po-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const poNumber = generateNextSeriesNumber('PURCHASE_ORDER');
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO purchase_orders (
        id, po_number, supplier_id, supplier_name, order_date, expected_date, items_json,
        total_amount, status, notes, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ISSUED', ?, ?, ?, ?)`
    ).run(id, poNumber, sup.id, sup.name, orderDate, expectedDate, JSON.stringify(items), totalAmount, notes, actor.name, now, now);

    pushAudit(state, actor, 'POLICY_UPDATE', `Purchase Order Created: ${poNumber}`, `Supplier ${sup.name}, Total ₹${totalAmount}`, {
      module: 'PURCHASE',
      relatedId: id,
    });
    saveState(state);
    res.status(201).json({ success: true, id, poNumber, totalAmount });
  });

  app.patch('/api/purchases-suite/po/:id/status', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id || '').trim();
    const status = String(req.body?.status || '').toUpperCase();
    if (!['DRAFT', 'ISSUED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'].includes(status)) {
      res.status(400).json({ error: 'Invalid PO status.' });
      return;
    }
    const row = db.prepare(`SELECT * FROM purchase_orders WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Purchase order not found.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(`UPDATE purchase_orders SET status = ?, updated_at = ? WHERE id = ?`).run(status, now, id);
    const state = loadState();
    pushAudit(state, actor, 'POLICY_UPDATE', `PO Status Changed: ${row.po_number}`, `${row.status} -> ${status}`, {
      module: 'PURCHASE',
      relatedId: id,
    });
    saveState(state);
    res.json({ success: true, id, status });
  });

  app.post('/api/purchases-suite/payments', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const supplierId = String(req.body?.supplierId || '').trim();
    const amount = Number(req.body?.amount || 0);
    const paymentDate = String(req.body?.paymentDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const paymentMode = String(req.body?.paymentMode || 'BANK_TRANSFER').toUpperCase();
    const referenceNumber = String(req.body?.referenceNumber || '').trim().slice(0, 120);
    const remarks = String(req.body?.remarks || '').trim().slice(0, 300);

    if (!supplierId || amount <= 0) {
      res.status(400).json({ error: 'Supplier and positive payment amount are required.' });
      return;
    }
    const state = loadState();
    const sup = state.suppliers.find((s) => s.id === supplierId);
    if (!sup) {
      res.status(404).json({ error: 'Supplier not found.' });
      return;
    }

    const oldDue = Number(sup.outstandingPayable || 0);
    sup.outstandingPayable = Math.max(0, oldDue - amount);

    const id = `suppay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const voucherNumber = generateNextSeriesNumber('PAYMENT_RECEIPT');
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO supplier_payments (
        id, voucher_number, supplier_id, supplier_name, amount, payment_date, payment_mode,
        reference_number, remarks, created_by, created_by_name, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, voucherNumber, sup.id, sup.name, amount, paymentDate, paymentMode, referenceNumber, remarks, actor.id, actor.name, now);

    pushAudit(
      state,
      actor,
      'POLICY_UPDATE',
      `Supplier Payment Recorded: ${sup.name}`,
      `Voucher ${voucherNumber}, ₹${amount} (${paymentMode}, Ref ${referenceNumber || '-'}). Payable ₹${oldDue} -> ₹${sup.outstandingPayable}`,
      { module: 'PURCHASE', relatedId: id, oldValue: String(oldDue), newValue: String(sup.outstandingPayable) }
    );
    saveState(state);
    res.status(201).json({ success: true, id, voucherNumber, newOutstandingPayable: sup.outstandingPayable });
  });

  // =========================================================================
  // PART 1.4: SMART STOCK MANAGEMENT ANALYTICS (REAL INVENTORY ONLY)
  // =========================================================================
  app.get('/api/smart-stock/analytics', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const state = loadState();
    const lookbackDays = Math.min(365, Math.max(7, Number(req.query.days || 30)));
    const cutoffDate = new Date(Date.now() - lookbackDays * 86400000).toISOString().slice(0, 10);

    const soldCasesByProduct = new Map<string, number>();
    const soldQtyByProduct = new Map<string, number>();
    for (const o of state.orders) {
      if (!isOrderCountedForSales(o.status)) continue;
      if (parseIsoDay(o.createdAt) < cutoffDate) continue;
      for (const it of o.items || []) {
        soldCasesByProduct.set(it.productId, (soldCasesByProduct.get(it.productId) || 0) + Number(it.cartons || 0));
        soldQtyByProduct.set(it.productId, (soldQtyByProduct.get(it.productId) || 0) + Number(it.quantity || 0));
      }
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const nearExpiryCutoff = new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10);

    const items = state.products
      .filter((p) => !p.isArchived)
      .map((p) => {
        const stockCases = Number(p.stockCases ?? 0);
        const minStockCases = Number(p.minStockCases ?? 10);
        const soldCases = soldCasesByProduct.get(p.id) || 0;
        const soldQty = soldQtyByProduct.get(p.id) || 0;
        const dailyVelocityCases = Number((soldCases / lookbackDays).toFixed(2));
        const daysOfCover = dailyVelocityCases > 0 ? Math.round(stockCases / dailyVelocityCases) : null;
        const suggestedReorderCases =
          stockCases <= minStockCases
            ? Math.max(minStockCases * 2 - stockCases, Math.ceil(dailyVelocityCases * 15))
            : dailyVelocityCases > 0 && daysOfCover !== null && daysOfCover < 10
            ? Math.ceil(dailyVelocityCases * 20 - stockCases)
            : 0;

        const expiryDate = (p as unknown as Record<string, unknown>).expiryDate as string | undefined;
        let expiryStatus: 'EXPIRED' | 'NEAR_EXPIRY' | 'OK' | 'NOT_RECORDED' = 'NOT_RECORDED';
        if (expiryDate) {
          if (expiryDate < todayIso) expiryStatus = 'EXPIRED';
          else if (expiryDate <= nearExpiryCutoff) expiryStatus = 'NEAR_EXPIRY';
          else expiryStatus = 'OK';
        }

        const stockStatus: 'OUT_OF_STOCK' | 'LOW_STOCK' | 'HEALTHY' =
          stockCases <= 0 ? 'OUT_OF_STOCK' : stockCases <= minStockCases ? 'LOW_STOCK' : 'HEALTHY';

        return {
          id: p.id,
          name: p.name,
          company: p.company || p.brand || 'General',
          category: p.category,
          stockCases,
          minStockCases,
          reservedCases: Number(p.reservedCases ?? 0),
          damagedCases: Number(p.damagedCases ?? 0),
          purchaseRate: p.purchaseRate ?? null,
          ratePerUnit: p.ratePerUnit ?? null,
          soldCases,
          soldQty,
          dailyVelocityCases,
          daysOfCover,
          suggestedReorderCases: Math.max(0, suggestedReorderCases),
          stockStatus,
          expiryDate: expiryDate || null,
          expiryStatus,
        };
      });

    const outOfStock = items.filter((i) => i.stockStatus === 'OUT_OF_STOCK');
    const lowStock = items.filter((i) => i.stockStatus === 'LOW_STOCK');
    const fastMoving = [...items].filter((i) => i.soldCases > 0).sort((a, b) => b.soldCases - a.soldCases).slice(0, 20);
    const slowMoving = [...items]
      .filter((i) => i.stockCases > 0 && i.soldCases <= 2)
      .sort((a, b) => a.soldCases - b.soldCases || b.stockCases - a.stockCases)
      .slice(0, 20);
    const reorderSuggestions = items
      .filter((i) => i.suggestedReorderCases > 0)
      .sort((a, b) => b.suggestedReorderCases - a.suggestedReorderCases);
    const expiryTracked = items.filter((i) => i.expiryDate !== null);

    res.json({
      lookbackDays,
      summary: {
        totalActiveProducts: items.length,
        totalStockCases: items.reduce((s, i) => s + i.stockCases, 0),
        outOfStockCount: outOfStock.length,
        lowStockCount: lowStock.length,
        reorderNeededCount: reorderSuggestions.length,
        expiryRecordedCount: expiryTracked.length,
        nearOrExpiredCount: expiryTracked.filter((i) => i.expiryStatus === 'EXPIRED' || i.expiryStatus === 'NEAR_EXPIRY').length,
      },
      items,
      fastMoving,
      slowMoving,
      reorderSuggestions,
      adjustmentHistory: (state.stockLedger || []).slice(0, 200),
    });
  });

  // =========================================================================
  // PART 1.5: PROFIT & BUSINESS ANALYTICS (ACTUAL VS ESTIMATED + INCOMPLETE COST TRANSPARENCY)
  // =========================================================================
  app.get('/api/analytics/business-profit', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const state = loadState();
    const from = String(req.query.from || '').slice(0, 10);
    const to = String(req.query.to || '').slice(0, 10);

    const productMap = new Map(state.products.map((p) => [p.id, p]));
    const orders = state.orders.filter((o) => {
      if (!isOrderCountedForSales(o.status)) return false;
      const d = parseIsoDay(o.createdAt);
      if (from && d < from) return false;
      if (to && d > to) return false;
      return true;
    });

    const purchases = (state.purchases || []).filter((p) => {
      const d = parseIsoDay(p.invoiceDate);
      if (from && d < from) return false;
      if (to && d > to) return false;
      return true;
    });

    const payments = state.payments.filter((p) => {
      if (p.status === 'REJECTED' || p.status === 'REVERSED') return false;
      const d = parseIsoDay(p.paymentDate || p.timestamp);
      if (from && d < from) return false;
      if (to && d > to) return false;
      return true;
    });

    const expenses = (state.staffExpenses || []).filter((e) => {
      if (e.status === 'REJECTED') return false;
      const d = parseIsoDay(e.date || e.createdAt);
      if (from && d < from) return false;
      if (to && d > to) return false;
      return true;
    });

    let totalGrossSales = 0;
    let totalSchemeDiscounts = 0;
    let totalCostKnown = 0;
    let salesWithKnownCost = 0;
    let salesWithMissingCost = 0;
    const missingCostProducts = new Set<string>();

    const companyMap = new Map<string, { company: string; sales: number; cost: number; missingCostSales: number; margin: number; complete: boolean }>();
    const prodMap = new Map<string, { productId: string; name: string; company: string; sales: number; cost: number | null; margin: number | null; marginPct: number | null; costComplete: boolean }>();
    const shopMap = new Map<string, { retailerId: string; shopName: string; sales: number; orders: number; collections: number; outstanding: number }>();
    const empMap = new Map<string, { userId: string; name: string; sales: number; orders: number; collections: number }>();
    const monthMap = new Map<string, { month: string; sales: number; purchases: number; collections: number; expenses: number }>();

    for (const o of orders) {
      const amt = Number(o.totalAmount || 0);
      totalGrossSales += amt;
      totalSchemeDiscounts += Number(o.schemeDiscount || 0);

      const m = parseIsoDay(o.createdAt).slice(0, 7);
      if (m) {
        const me = monthMap.get(m) || { month: m, sales: 0, purchases: 0, collections: 0, expenses: 0 };
        me.sales += amt;
        monthMap.set(m, me);
      }

      const ret = state.retailers.find((r) => r.id === o.retailerId);
      const sh = shopMap.get(o.retailerId) || {
        retailerId: o.retailerId,
        shopName: o.retailerName,
        sales: 0,
        orders: 0,
        collections: 0,
        outstanding: Number(ret?.currentDue || 0),
      };
      sh.sales += amt;
      sh.orders += 1;
      shopMap.set(o.retailerId, sh);

      if (o.salesmanId) {
        const em = empMap.get(o.salesmanId) || {
          userId: o.salesmanId,
          name: o.salesmanName || 'Staff',
          sales: 0,
          orders: 0,
          collections: 0,
        };
        em.sales += amt;
        em.orders += 1;
        empMap.set(o.salesmanId, em);
      }

      for (const it of o.items || []) {
        const prod = productMap.get(it.productId);
        const co = (prod?.company || prod?.brand || 'General') as string;
        const lineSales = Number(it.total || Number(it.rate || 0) * Number(it.quantity || 0));
        const hasCost = prod && typeof prod.purchaseRate === 'number' && prod.purchaseRate > 0;
        const lineCost = hasCost ? Number(prod.purchaseRate) * Number(it.quantity || 0) : null;

        if (hasCost && lineCost !== null) {
          totalCostKnown += lineCost;
          salesWithKnownCost += lineSales;
        } else {
          salesWithMissingCost += lineSales;
          missingCostProducts.add(prod?.name || it.productName || it.productId);
        }

        const ce = companyMap.get(co) || { company: co, sales: 0, cost: 0, missingCostSales: 0, margin: 0, complete: true };
        ce.sales += lineSales;
        if (lineCost !== null) {
          ce.cost += lineCost;
        } else {
          ce.missingCostSales += lineSales;
          ce.complete = false;
        }
        ce.margin = ce.sales - ce.missingCostSales - ce.cost;
        companyMap.set(co, ce);

        const pe = prodMap.get(it.productId) || {
          productId: it.productId,
          name: prod?.name || it.productName || it.productId,
          company: co,
          sales: 0,
          cost: hasCost ? 0 : null,
          margin: hasCost ? 0 : null,
          marginPct: null,
          costComplete: Boolean(hasCost),
        };
        pe.sales += lineSales;
        if (hasCost && lineCost !== null && pe.cost !== null) {
          pe.cost += lineCost;
          pe.margin = pe.sales - pe.cost;
          pe.marginPct = pe.sales > 0 ? Number(((pe.margin / pe.sales) * 100).toFixed(1)) : 0;
        } else {
          pe.costComplete = false;
          pe.cost = null;
          pe.margin = null;
          pe.marginPct = null;
        }
        prodMap.set(it.productId, pe);
      }
    }

    let totalPurchases = 0;
    let totalPurchaseReturns = 0;
    for (const p of purchases) {
      const m = parseIsoDay(p.invoiceDate).slice(0, 7);
      if (p.type === 'PURCHASE_RETURN') {
        totalPurchaseReturns += Number(p.totalAmount || 0);
      } else {
        totalPurchases += Number(p.totalAmount || 0);
        if (m) {
          const me = monthMap.get(m) || { month: m, sales: 0, purchases: 0, collections: 0, expenses: 0 };
          me.purchases += Number(p.totalAmount || 0);
          monthMap.set(m, me);
        }
      }
    }

    let totalCollections = 0;
    for (const p of payments) {
      const amt = Number(p.amount || 0);
      totalCollections += amt;
      const sh = shopMap.get(p.retailerId);
      if (sh) sh.collections += amt;
      if (p.collectorId) {
        const em = empMap.get(p.collectorId);
        if (em) em.collections += amt;
      }
      const m = parseIsoDay(p.paymentDate || p.timestamp).slice(0, 7);
      if (m) {
        const me = monthMap.get(m) || { month: m, sales: 0, purchases: 0, collections: 0, expenses: 0 };
        me.collections += amt;
        monthMap.set(m, me);
      }
    }

    const expenseByCat = new Map<string, number>();
    let totalExpenses = 0;
    for (const e of expenses) {
      const amt = Number(e.amount || 0);
      totalExpenses += amt;
      const cat = String(e.category || 'GENERAL');
      expenseByCat.set(cat, (expenseByCat.get(cat) || 0) + amt);
      const m = parseIsoDay(e.date || e.createdAt).slice(0, 7);
      if (m) {
        const me = monthMap.get(m) || { month: m, sales: 0, purchases: 0, collections: 0, expenses: 0 };
        me.expenses += amt;
        monthMap.set(m, me);
      }
    }

    const totalOutstanding = state.retailers.reduce((s, r) => s + Math.max(0, Number(r.currentDue || 0)), 0);
    const calculationComplete = missingCostProducts.size === 0;
    const knownGrossMargin = Math.round(salesWithKnownCost - totalCostKnown - totalSchemeDiscounts);
    const estimatedNetAfterExpenses = Math.round(knownGrossMargin - totalExpenses);

    res.json({
      calculationComplete,
      calculationStatusLabel: calculationComplete
        ? 'Actual Profit (All Sold Products Have Purchase Cost Recorded)'
        : `Incomplete Cost Data — ${missingCostProducts.size} product(s) missing purchase cost (Estimated Margin on Known Cost Items Only)`,
      missingCostProducts: Array.from(missingCostProducts),
      summary: {
        totalGrossSales: Math.round(totalGrossSales),
        totalSchemeDiscounts: Math.round(totalSchemeDiscounts),
        netPurchases: Math.round(totalPurchases - totalPurchaseReturns),
        totalPurchases: Math.round(totalPurchases),
        totalPurchaseReturns: Math.round(totalPurchaseReturns),
        salesWithKnownCost: Math.round(salesWithKnownCost),
        salesWithMissingCost: Math.round(salesWithMissingCost),
        totalCostKnown: Math.round(totalCostKnown),
        knownGrossMargin,
        totalExpenses: Math.round(totalExpenses),
        estimatedNetAfterExpenses,
        totalCollections: Math.round(totalCollections),
        totalOutstanding: Math.round(totalOutstanding),
      },
      byCompany: Array.from(companyMap.values()).sort((a, b) => b.sales - a.sales),
      byProduct: Array.from(prodMap.values()).sort((a, b) => b.sales - a.sales),
      byShop: Array.from(shopMap.values()).sort((a, b) => b.sales - a.sales),
      byEmployee: Array.from(empMap.values()).sort((a, b) => b.sales - a.sales),
      expenseBreakdown: Array.from(expenseByCat.entries()).map(([category, amount]) => ({ category, amount })),
      monthlyGrowth: Array.from(monthMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
    });
  });

  // =========================================================================
  // PART 1.6: COMMUNICATION CENTRE (TRUTHFUL PROVIDER STATUS & LOGS)
  // =========================================================================
  app.get('/api/communications/overview', requireAuth, requireRoles('ADMIN', 'BILLER'), (_req: AuthedRequest, res: Response) => {
    const state = loadState();
    const intCfg = state.integrationSettings;
    const whatsappConfigured = Boolean(intCfg?.whatsappRelayMode === 'API_READY');
    const smsConfigured = Boolean(intCfg?.smsGatewayMode === 'API_READY');

    const logs = db.prepare(`SELECT * FROM communication_logs ORDER BY created_at DESC LIMIT 200`).all();

    const overdueShops = state.retailers
      .filter((r) => Number(r.currentDue || 0) > 0)
      .sort((a, b) => Number(b.currentDue || 0) - Number(a.currentDue || 0))
      .slice(0, 40)
      .map((r) => ({
        id: r.id,
        shopName: r.shopName,
        ownerName: r.ownerName,
        phone: r.phone,
        village: r.village,
        currentDue: r.currentDue,
      }));

    res.json({
      providers: {
        inApp: { configured: true, statusLabel: 'Connected (In-App Real-Time Delivery)' },
        whatsapp: {
          configured: whatsappConfigured,
          mode: intCfg?.whatsappRelayMode || 'DEEP_LINK',
          statusLabel: whatsappConfigured
            ? 'WhatsApp Business API Ready'
            : 'Not Connected — Manual WhatsApp Deep-Link Only (Messages will NOT be marked as sent)',
        },
        sms: {
          configured: smsConfigured,
          mode: intCfg?.smsGatewayMode || 'LOCAL_LOG',
          statusLabel: smsConfigured
            ? 'SMS Gateway API Ready'
            : 'Not Connected — SMS Gateway Not Configured (Messages will NOT be marked as sent)',
        },
      },
      overdueShops,
      logs,
    });
  });

  app.post('/api/communications/send', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const channel = String(req.body?.channel || 'IN_APP').toUpperCase();
    const category = String(req.body?.category || 'SHOPKEEPER_ANNOUNCEMENT').toUpperCase();
    const audienceType = String(req.body?.audienceType || 'ALL_SHOPKEEPERS').toUpperCase();
    const targetIds = Array.isArray(req.body?.targetIds) ? req.body.targetIds.map(String) : [];
    const title = String(req.body?.title || '').trim().slice(0, 140);
    const message = String(req.body?.message || '').trim().slice(0, 1000);

    if (!['IN_APP', 'WHATSAPP', 'SMS'].includes(channel) || !title || !message) {
      res.status(400).json({ error: 'Channel, title, and message are required.' });
      return;
    }

    const state = loadState();
    const intCfg = state.integrationSettings;
    const whatsappConfigured = Boolean(intCfg?.whatsappRelayMode === 'API_READY');
    const smsConfigured = Boolean(intCfg?.smsGatewayMode === 'API_READY');

    // Determine recipients count truthfully
    let recipientCount = 0;
    let targetSummary = audienceType;
    if (audienceType === 'SELECTED_SHOPS') {
      recipientCount = targetIds.length;
      targetSummary = `${targetIds.length} Selected Shop(s)`;
    } else if (audienceType === 'OVERDUE_SHOPS') {
      recipientCount = state.retailers.filter((r) => Number(r.currentDue || 0) > 0).length;
      targetSummary = `Overdue Shops (${recipientCount})`;
    } else if (audienceType === 'ALL_SHOPKEEPERS') {
      recipientCount = state.retailers.length;
      targetSummary = `All Shopkeepers (${recipientCount})`;
    } else if (audienceType === 'ALL_EMPLOYEES') {
      recipientCount = state.users.filter((u) => u.role !== 'RETAILER').length;
      targetSummary = `All Employees (${recipientCount})`;
    } else if (audienceType === 'DELIVERY_BOYS') {
      recipientCount = state.users.filter((u) => u.role === 'DELIVERY_BOY').length;
      targetSummary = `Delivery Boys (${recipientCount})`;
    } else {
      recipientCount = Math.max(1, targetIds.length);
    }

    let deliveryStatus = 'IN_APP_DELIVERED';
    let providerName = 'Monika ERP In-App Notification Bus';
    let providerResponse = 'Stored in ERP notification feed';

    if (channel === 'IN_APP') {
      if (audienceType === 'ALL_EMPLOYEES') {
        for (const r of ['BILLER', 'SALESMAN', 'PACKER', 'DELIVERY_BOY']) {
          pushNotif(state, { targetRole: r, title, message, type: 'INFO' });
        }
      } else if (audienceType === 'DELIVERY_BOYS') {
        pushNotif(state, { targetRole: 'DELIVERY_BOY', title, message, type: 'INFO' });
      } else {
        pushNotif(state, { targetRole: 'RETAILER', title, message, type: 'INFO' });
      }
    } else if (channel === 'WHATSAPP') {
      providerName = whatsappConfigured ? 'WhatsApp Business API' : 'Unconfigured WhatsApp Channel';
      if (!whatsappConfigured) {
        // NEVER mark as sent when no provider confirmed!
        deliveryStatus = 'QUEUED_PROVIDER_NOT_CONFIGURED';
        providerResponse = 'WhatsApp provider not configured; logged as draft/queued only (not sent).';
      } else {
        deliveryStatus = 'QUEUED_PROVIDER_NOT_CONFIGURED';
        providerResponse = 'No external webhook confirmation received; kept as pending until provider acknowledges.';
      }
    } else if (channel === 'SMS') {
      providerName = smsConfigured ? 'SMS Gateway API' : 'Unconfigured SMS Channel';
      deliveryStatus = 'QUEUED_PROVIDER_NOT_CONFIGURED';
      providerResponse = 'SMS gateway not connected; logged as draft/queued only (not sent).';
    }

    const id = `comm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO communication_logs (
        id, channel, category, audience_type, target_summary, recipient_count, title, message,
        delivery_status, provider_name, provider_response, created_by, created_by_name, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      channel,
      category,
      audienceType,
      targetSummary,
      recipientCount,
      title,
      message,
      deliveryStatus,
      providerName,
      providerResponse,
      actor.id,
      actor.name,
      now
    );

    pushAudit(
      state,
      actor,
      'POLICY_UPDATE',
      `Communication Logged (${channel}): ${title}`,
      `Category ${category}, Audience ${targetSummary}, Status ${deliveryStatus}`,
      { module: 'COMMUNICATION', relatedId: id }
    );
    saveState(state);

    res.status(201).json({
      success: true,
      id,
      deliveryStatus,
      providerName,
      providerResponse,
    });
  });
}

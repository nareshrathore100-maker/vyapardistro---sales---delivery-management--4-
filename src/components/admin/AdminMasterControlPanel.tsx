import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  UserCheck,
  UserCog,
  UserX,
  X,
  XCircle,
} from 'lucide-react';
import type { UserRole } from '../../types';
import { erpApiFetch } from '../../utils/erpApi';
import { AdminOrderTimelineModal } from './AdminOrderTimelinePanel';

interface PortalCardData {
  role: string;
  title: string;
  activeUsers: number;
  inactiveUsers: number;
  pendingWork: number;
  completedWork: number;
  lastActivity: string | null;
  errorsAlerts: number;
  pendingApprovals: number;
  targetSection: string;
  targetSubTab: string;
}

interface EmployeeAccessRow {
  id: string;
  employeeId: string;
  name: string;
  username: string;
  phone: string;
  email: string;
  role: UserRole;
  status: string;
  isDisabled: boolean;
  mustChangePassword: boolean;
  activeSessionsCount: number;
  lastLoginAt: string | null;
  lastActivityAt: string | null;
  lastActivityDesc: string;
  assignedBeats: string[];
  assignedVillages: string[];
  recentLogins: Array<{ timestamp: string; status: string; device?: string }>;
}

interface MasterControlPayload {
  portals: PortalCardData[];
  employeesAccess: EmployeeAccessRow[];
  crossPortalWork: {
    salesman: {
      ordersCreated: number;
      visitsCompleted: number;
      totalCollection: number;
      pendingClosings: number;
      recentOrderIds: Array<{ id: string; label: string }>;
    };
    packer: {
      ordersClaimed: number;
      packingInProgress: number;
      packingCompleted: number;
      overdueWork: number;
      overdueOrderIds: Array<{ id: string; label: string }>;
    };
    biller: {
      awaitingBilling: number;
      billsGenerated: number;
      paymentEntries: number;
      pendingVerification: number;
      salaryPendingApprovals: number;
    };
    deliveryBoy: {
      assignedDeliveries: number;
      outForDelivery: number;
      completed: number;
      failed: number;
      pendingClosing: number;
    };
    shopkeeper: {
      pendingRegistration: number;
      approvedShops: number;
      totalOrders: number;
      totalOutstanding: number;
      openComplaints: number;
      restrictedShops: number;
    };
  };
}

interface AdminMasterControlPanelProps {
  onNavigate?: (section: string, subTab?: string) => void;
}

const ASSIGNABLE_ROLES: UserRole[] = [
  'ADMIN',
  'BILLER',
  'SALESMAN',
  'PACKER',
  'DELIVERY_BOY',
  'DESIGN_MANAGER',
];

export const AdminMasterControlPanel: React.FC<AdminMasterControlPanelProps> = ({ onNavigate }) => {
  const [subTab, setSubTab] = useState<'PORTALS' | 'ACCESS' | 'CROSS_PORTAL'>('PORTALS');
  const [data, setData] = useState<MasterControlPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [empSearch, setEmpSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');

  // Modals
  const [actionModal, setActionModal] = useState<{
    type: 'DEACTIVATE' | 'SUSPEND' | 'CHANGE_ROLE' | 'SECURE_PASSWORD_RESET';
    emp: EmployeeAccessRow;
  } | null>(null);
  const [reasonInput, setReasonInput] = useState('');
  const [newRoleInput, setNewRoleInput] = useState<UserRole>('SALESMAN');
  const [busy, setBusy] = useState(false);

  const [loginHistoryEmp, setLoginHistoryEmp] = useState<EmployeeAccessRow | null>(null);
  const [timelineOrderId, setTimelineOrderId] = useState<string | null>(null);

  // Safe Cancel Order modal
  const [showCancelOrder, setShowCancelOrder] = useState(false);
  const [cancelOrderIdInput, setCancelOrderIdInput] = useState('');
  const [cancelOrderReason, setCancelOrderReason] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await erpApiFetch<MasterControlPayload>('/api/admin/master-control/overview');
      setData(res);
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : 'Failed to load Master Control overview.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return (data?.employeesAccess || []).filter((e) => {
      if (roleFilter !== 'ALL' && e.role !== roleFilter) return false;
      if (!q) return true;
      return (
        e.name.toLowerCase().includes(q) ||
        e.employeeId.toLowerCase().includes(q) ||
        e.username.toLowerCase().includes(q) ||
        e.phone.includes(q) ||
        e.role.toLowerCase().includes(q)
      );
    });
  }, [data, empSearch, roleFilter]);

  const runEmployeeAction = async (
    payload: Record<string, unknown>,
    successMsgBuilder: (resData: Record<string, unknown>) => string
  ) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await erpApiFetch<Record<string, unknown>>('/api/admin/master-control/employee-action', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res?.success) {
        setFeedback({ ok: false, msg: String(res?.error || 'Action failed.') });
        return false;
      }
      setFeedback({ ok: true, msg: successMsgBuilder(res) });
      await loadOverview();
      return true;
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : 'Action failed.' });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitActionModal = async () => {
    if (!actionModal) return;
    if (['DEACTIVATE', 'SUSPEND', 'CHANGE_ROLE'].includes(actionModal.type) && !reasonInput.trim()) {
      setFeedback({ ok: false, msg: 'Reason is mandatory for this administrative action.' });
      return;
    }
    const ok = await runEmployeeAction(
      {
        action: actionModal.type,
        userId: actionModal.emp.id,
        reason: reasonInput.trim(),
        newRole: actionModal.type === 'CHANGE_ROLE' ? newRoleInput : undefined,
      },
      (resData) => {
        if (actionModal.type === 'SECURE_PASSWORD_RESET') {
          return `Secure reset initiated for ${actionModal.emp.name}. Active sessions revoked. One-time token issued (${String(
            resData.tokenIssuedPrefix || 'masked'
          )}), expires ${new Date(String(resData.expiresAt)).toLocaleString('en-IN')}.`;
        }
        return `${actionModal.type.replace(/_/g, ' ')} completed for ${actionModal.emp.name} and logged to immutable audit trail.`;
      }
    );
    if (ok) {
      setActionModal(null);
      setReasonInput('');
    }
  };

  const handleCancelOrder = async () => {
    if (!cancelOrderIdInput.trim() || !cancelOrderReason.trim()) {
      setFeedback({ ok: false, msg: 'Order Number/ID and mandatory cancellation reason are required.' });
      return;
    }
    const ok = await runEmployeeAction(
      {
        action: 'CANCEL_ORDER_WITH_REASON',
        orderId: cancelOrderIdInput.trim(),
        reason: cancelOrderReason.trim(),
      },
      (d) => `Order ${String(d.orderId)} cancelled (${String(d.oldStatus)} → CANCELLED) and recorded in Order Audit.`
    );
    if (ok) {
      setShowCancelOrder(false);
      setCancelOrderIdInput('');
      setCancelOrderReason('');
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Header & Sub-tabs */}
      <div className="mi-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-[var(--erp-text)] flex items-center gap-2">
              <Shield className="w-5 h-5 text-[#13A89E]" />
              <span>Admin Master Control Centre — All 7 Portals</span>
            </h2>
            <p className="text-[11px] text-[var(--erp-muted)] mt-0.5">
              Monitor live activity across Admin, Biller, Salesman, Packer, Delivery Boy, Shopkeeper, and Website Manager portals with audited employee access control.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCancelOrder(true)}
              className="px-3 py-2 rounded-xl border border-rose-300 text-rose-700 dark:text-rose-300 bg-rose-50/70 dark:bg-rose-950/20 font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Audited Order Cancel</span>
            </button>
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="px-3 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'PORTALS', label: 'All 7 Portals Overview' },
              { id: 'ACCESS', label: `Employee Access Control (${data?.employeesAccess.length || 0})` },
              { id: 'CROSS_PORTAL', label: 'Cross-Portal Work Monitoring' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-4 py-2 rounded-xl font-bold cursor-pointer transition ${
                subTab === t.id
                  ? 'bg-[#0B1F3A] text-white dark:bg-[#13A89E]'
                  : 'bg-[var(--erp-surface-2)] text-[var(--erp-muted)] border border-[var(--erp-border)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {feedback && (
          <div
            className={`p-3 rounded-xl border font-semibold flex items-center justify-between gap-2 ${
              feedback.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-200'
                : 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/30 dark:border-rose-800 dark:text-rose-200'
            }`}
          >
            <span>{feedback.msg}</span>
            <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: ALL 7 PORTALS OVERVIEW */}
      {subTab === 'PORTALS' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {(data?.portals || []).map((p) => (
            <div key={p.role} className="mi-card p-4 flex flex-col justify-between gap-3">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-[var(--erp-text)]">{p.title}</h3>
                    <div className="text-[10px] font-mono text-[var(--erp-muted)]">{p.role}</div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                      p.errorsAlerts > 0
                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                    }`}
                  >
                    {p.errorsAlerts > 0 ? `${p.errorsAlerts} Alert(s)` : 'Healthy'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="p-2 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)]">
                    <div className="text-[9px] font-bold uppercase text-[var(--erp-muted)]">Active / Inact.</div>
                    <div className="font-mono font-black text-sm mt-0.5">
                      <span className="text-emerald-600">{p.activeUsers}</span> / {p.inactiveUsers}
                    </div>
                  </div>
                  <div className="p-2 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)]">
                    <div className="text-[9px] font-bold uppercase text-[var(--erp-muted)]">Pending Work</div>
                    <div className="font-mono font-black text-sm text-amber-600 mt-0.5">{p.pendingWork}</div>
                  </div>
                  <div className="p-2 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)]">
                    <div className="text-[9px] font-bold uppercase text-[var(--erp-muted)]">Completed</div>
                    <div className="font-mono font-black text-sm text-[#13A89E] mt-0.5">{p.completedWork}</div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[10px] text-[var(--erp-muted)]">
                  <span>Pending Approvals: <strong className="text-[var(--erp-text)] font-mono">{p.pendingApprovals}</strong></span>
                  <span className="font-mono">
                    {p.lastActivity ? `Last: ${new Date(p.lastActivity).toLocaleDateString('en-IN')}` : 'No activity yet'}
                  </span>
                </div>
              </div>

              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate(p.targetSection, p.targetSubTab)}
                  className="w-full py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] hover:bg-[#13A89E] hover:text-white font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <span>Open Portal Controls</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* TAB 2: EMPLOYEE ACCESS CONTROL */}
      {subTab === 'ACCESS' && (
        <div className="mi-card p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2 justify-between">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--erp-muted)]" />
              <input
                type="text"
                value={empSearch}
                onChange={(e) => setEmpSearch(e.target.value)}
                placeholder="Search employee name, ID, username, mobile..."
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] font-bold"
            >
              <option value="ALL">All Staff Roles</option>
              {ASSIGNABLE_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-[10px] uppercase text-[var(--erp-muted)] border-b border-[var(--erp-border)]">
                  <th className="py-2 pr-3">Employee</th>
                  <th className="py-2 pr-3">Role &amp; Status</th>
                  <th className="py-2 pr-3">Sessions &amp; Last Login</th>
                  <th className="py-2 pr-3">Assigned Beats / Villages</th>
                  <th className="py-2">Admin Access Controls</th>
                </tr>
              </thead>
              <tbody>
                {filteredEmployees.map((emp) => (
                  <tr key={emp.id} className="border-b border-[var(--erp-border)]/60 hover:bg-[var(--erp-surface-2)]/50">
                    <td className="py-2.5 pr-3">
                      <div className="font-bold text-[var(--erp-text)]">{emp.name}</div>
                      <div className="text-[10px] font-mono text-[var(--erp-muted)]">
                        {emp.employeeId} · @{emp.username} · {emp.phone}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="font-bold">{emp.role}</div>
                      <span
                        className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold ${
                          emp.status === 'ACTIVE'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {emp.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[10px]">
                      <div>
                        Active Sessions: <strong>{emp.activeSessionsCount}</strong>
                      </div>
                      <div className="text-[var(--erp-muted)]">
                        Last Login: {emp.lastLoginAt ? new Date(emp.lastLoginAt).toLocaleString('en-IN') : 'Not recorded'}
                      </div>
                      {emp.lastActivityDesc && (
                        <div className="text-[10px] text-[var(--erp-muted)] truncate max-w-[200px]">
                          Activity: {emp.lastActivityDesc}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-[10px]">
                      <div>Beats: {emp.assignedBeats.length > 0 ? emp.assignedBeats.join(', ') : '—'}</div>
                      <div className="text-[var(--erp-muted)]">
                        Villages: {emp.assignedVillages.length > 0 ? emp.assignedVillages.slice(0, 3).join(', ') : '—'}
                      </div>
                    </td>
                    <td className="py-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        {emp.status !== 'ACTIVE' ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runEmployeeAction(
                                { action: 'ACTIVATE', userId: emp.id, reason: 'Reactivated by Admin' },
                                () => `Activated access for ${emp.name}.`
                              )
                            }
                            className="px-2 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <UserCheck className="w-3 h-3" />
                            <span>Activate</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setReasonInput('');
                              setActionModal({ type: 'SUSPEND', emp });
                            }}
                            className="px-2 py-1 rounded-lg bg-rose-600 text-white font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <UserX className="w-3 h-3" />
                            <span>Suspend</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setReasonInput('');
                            setNewRoleInput(emp.role);
                            setActionModal({ type: 'CHANGE_ROLE', emp });
                          }}
                          className="px-2 py-1 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <UserCog className="w-3 h-3 text-[#13A89E]" />
                          <span>Role</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReasonInput('');
                            setActionModal({ type: 'SECURE_PASSWORD_RESET', emp });
                          }}
                          className="px-2 py-1 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer"
                          title="Revoke sessions and issue one-time password reset token"
                        >
                          <KeyRound className="w-3 h-3 text-amber-600" />
                          <span>Reset</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setLoginHistoryEmp(emp)}
                          className="px-2 py-1 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Clock className="w-3 h-3" />
                          <span>Logins</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: CROSS-PORTAL WORK MONITORING */}
      {subTab === 'CROSS_PORTAL' && data && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Salesman Work */}
          <div className="mi-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm">Salesman Portal Work</h3>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('SEC_EMPLOYEES', 'EMPLOYEE_HISTORY')}
                  className="text-[#13A89E] font-bold text-[11px] cursor-pointer"
                >
                  Open Reports →
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)]">Orders Created: <strong className="font-mono">{data.crossPortalWork.salesman.ordersCreated}</strong></div>
              <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)]">Shop Visits: <strong className="font-mono">{data.crossPortalWork.salesman.visitsCompleted}</strong></div>
              <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)]">Collection: <strong className="font-mono">₹{data.crossPortalWork.salesman.totalCollection.toLocaleString('en-IN')}</strong></div>
              <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)]">Pending Closings: <strong className="font-mono text-amber-600">{data.crossPortalWork.salesman.pendingClosings}</strong></div>
            </div>
            {data.crossPortalWork.salesman.recentOrderIds.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] font-bold uppercase text-[var(--erp-muted)]">Recent Orders (Click for 12-Step Timeline)</div>
                <div className="flex flex-wrap gap-1.5">
                  {data.crossPortalWork.salesman.recentOrderIds.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setTimelineOrderId(o.id)}
                      className="px-2 py-1 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] hover:border-[#13A89E] font-mono text-[10px] cursor-pointer"
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Packer Work */}
          <div className="mi-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm">Packer Portal Work</h3>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('SEC_ORDERS', 'PACKER_CONTROL')}
                  className="text-[#13A89E] font-bold text-[11px] cursor-pointer"
                >
                  Open Packer Control →
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)]">Orders Claimed: <strong className="font-mono">{data.crossPortalWork.packer.ordersClaimed}</strong></div>
              <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)]">In Progress: <strong className="font-mono">{data.crossPortalWork.packer.packingInProgress}</strong></div>
              <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)]">Completed: <strong className="font-mono text-emerald-600">{data.crossPortalWork.packer.packingCompleted}</strong></div>
              <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)]">Overdue (&gt;48h): <strong className="font-mono text-rose-600">{data.crossPortalWork.packer.overdueWork}</strong></div>
            </div>
            {data.crossPortalWork.packer.overdueOrderIds.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] font-bold uppercase text-rose-600">Overdue Packing Orders</div>
                <div className="flex flex-wrap gap-1.5">
                  {data.crossPortalWork.packer.overdueOrderIds.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setTimelineOrderId(o.id)}
                      className="px-2 py-1 rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/30 font-mono text-[10px] cursor-pointer"
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Biller Work */}
          <div className="mi-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm">Biller Portal Work</h3>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('SEC_ORDERS', 'BILLING_SYNC')}
                  className="text-[#13A89E] font-bold text-[11px] cursor-pointer"
                >
                  Open Billing →
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)]">Awaiting Billing: <strong className="font-mono text-amber-600">{data.crossPortalWork.biller.awaitingBilling}</strong></div>
              <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)]">Bills Generated: <strong className="font-mono text-emerald-600">{data.crossPortalWork.biller.billsGenerated}</strong></div>
              <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)]">Pending Payment Verify: <strong className="font-mono">{data.crossPortalWork.biller.pendingVerification}</strong></div>
              <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)]">Salary Approvals Pending: <strong className="font-mono text-rose-600">{data.crossPortalWork.biller.salaryPendingApprovals}</strong></div>
            </div>
          </div>

          {/* Delivery & Shopkeeper Work */}
          <div className="mi-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm">Delivery Boy &amp; Shopkeeper Monitoring</h3>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('SEC_DELIVERY', 'DELIVERY_CONTROL')}
                  className="text-[#13A89E] font-bold text-[11px] cursor-pointer"
                >
                  Open Delivery Control →
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)]">
                Delivery: <strong className="font-mono">{data.crossPortalWork.deliveryBoy.outForDelivery}</strong> Out ·{' '}
                <strong className="font-mono text-emerald-600">{data.crossPortalWork.deliveryBoy.completed}</strong> Done ·{' '}
                <strong className="font-mono text-rose-600">{data.crossPortalWork.deliveryBoy.failed}</strong> Failed
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)]">
                Pending Delivery Closings: <strong className="font-mono">{data.crossPortalWork.deliveryBoy.pendingClosing}</strong>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)]">
                Shops: <strong className="font-mono">{data.crossPortalWork.shopkeeper.approvedShops}</strong> Approved ·{' '}
                <strong className="font-mono text-amber-600">{data.crossPortalWork.shopkeeper.pendingRegistration}</strong> Pending KYC
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)]">
                Open Complaints: <strong className="font-mono text-rose-600">{data.crossPortalWork.shopkeeper.openComplaints}</strong> · Restricted:{' '}
                <strong className="font-mono">{data.crossPortalWork.shopkeeper.restrictedShops}</strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Employee Action Modal */}
      {actionModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-[var(--erp-text)]">
                {actionModal.type.replace(/_/g, ' ')} — {actionModal.emp.name}
              </h3>
              <button type="button" onClick={() => setActionModal(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {actionModal.type === 'SECURE_PASSWORD_RESET' && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-200 flex items-start gap-2">
                <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  This immediately revokes all active login sessions, requires password change on next sign-in, and generates a one-time reset token. Existing passwords are never visible.
                </span>
              </div>
            )}

            {actionModal.type === 'CHANGE_ROLE' && (
              <div>
                <label className="text-[10px] font-bold uppercase text-[var(--erp-muted)] block mb-1">
                  New Role
                </label>
                <select
                  value={newRoleInput}
                  onChange={(e) => setNewRoleInput(e.target.value as UserRole)}
                  className="w-full px-3 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] font-bold"
                >
                  {ASSIGNABLE_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="text-[10px] font-bold uppercase text-[var(--erp-muted)] block mb-1">
                Audit Reason {actionModal.type !== 'SECURE_PASSWORD_RESET' ? '*' : '(Optional)'}
              </label>
              <textarea
                rows={3}
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                placeholder="Enter reason recorded in immutable Admin Audit Trail..."
                className="w-full px-3 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="px-3.5 py-2 rounded-xl border border-[var(--erp-border)] font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSubmitActionModal()}
                className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white font-black cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Applying...' : 'Confirm Action'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Login History Modal */}
      {loginHistoryEmp && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">{loginHistoryEmp.name} — Recent Login History</h3>
              <button type="button" onClick={() => setLoginHistoryEmp(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5 max-h-64 overflow-y-auto">
              {loginHistoryEmp.recentLogins.length === 0 ? (
                <div className="p-4 text-center text-[var(--erp-muted)]">No login entries recorded yet.</div>
              ) : (
                loginHistoryEmp.recentLogins.map((l, idx) => (
                  <div key={idx} className="p-2.5 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)] flex justify-between text-[11px]">
                    <div>
                      <span className="font-bold">{l.status}</span>
                      {l.device && <div className="text-[10px] text-[var(--erp-muted)]">{l.device}</div>}
                    </div>
                    <span className="font-mono text-[10px]">{new Date(l.timestamp).toLocaleString('en-IN')}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Audited Order Cancel Modal */}
      {showCancelOrder && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[var(--erp-border)] bg-[var(--erp-surface)] p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4" />
                <span>Cancel Order with Mandatory Audit Reason</span>
              </h3>
              <button type="button" onClick={() => setShowCancelOrder(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={cancelOrderIdInput}
              onChange={(e) => setCancelOrderIdInput(e.target.value)}
              placeholder="Order Number (e.g. ORD-2026-...) or Order ID"
              className="w-full px-3 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] font-mono"
            />
            <textarea
              rows={3}
              value={cancelOrderReason}
              onChange={(e) => setCancelOrderReason(e.target.value)}
              placeholder="Mandatory cancellation reason..."
              className="w-full px-3 py-2 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCancelOrder(false)}
                className="px-3.5 py-2 rounded-xl border border-[var(--erp-border)] font-bold cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCancelOrder()}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white font-black cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Cancelling...' : 'Confirm Order Cancellation'}
              </button>
            </div>
          </div>
        </div>
      )}

      <AdminOrderTimelineModal orderId={timelineOrderId} onClose={() => setTimelineOrderId(null)} />
    </div>
  );
};

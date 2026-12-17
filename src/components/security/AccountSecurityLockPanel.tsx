import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Copy,
  History,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  UserCheck,
  X,
} from 'lucide-react';
import { erpApiFetch } from '../../utils/erpApi';
import type { UserIdChangeHistoryRecord } from '../../types/designerStudio';

interface LockAccountRow {
  userId: string;
  name: string;
  shopName?: string;
  username: string;
  phone: string;
  email?: string;
  role: string;
  status: string;
  employmentStatus?: string;
  isLocked: boolean;
  lockedUntil?: string;
  lockedAt?: string;
  remainingSeconds: number;
  failedLoginAttempts: number;
  lockReason?: string;
  isSuspended: boolean;
  blockReason?: string;
  mustChangePassword: boolean;
  lastLoginAt?: string;
  activeSessions: number;
}

interface LockHistoryItem {
  id: string;
  userId: string;
  username?: string;
  userName?: string;
  userRole?: string;
  action: string;
  actorName?: string;
  actorRole?: string;
  reason: string;
  ipAddress?: string;
  lockedUntil?: string;
  failedAttemptsAtEvent: number;
  createdAt: string;
}

interface SecurityEventItem {
  id: string;
  userId?: string;
  username?: string;
  role?: string;
  attemptedIdentifier: string;
  eventType: string;
  ipAddress: string;
  deviceInfo: string;
  failureReason?: string;
  attemptNumber: number;
  createdAt: string;
}

interface OverviewPayload {
  viewerCapabilities: {
    isAdmin: boolean;
    canUnlock: boolean;
    canResetPassword: boolean;
    canSuspend: boolean;
  };
  policy: {
    maxLoginAttempts: number;
    lockoutMinutes: number;
    lockoutHours: number;
  };
  summary: {
    lockedCount: number;
    suspendedCount: number;
    failed24hCount: number;
    suspiciousAlerts24h: number;
    totalUnlocksLogged: number;
    activeSessionsCount: number;
  };
  accounts: LockAccountRow[];
  allManageableAccounts: LockAccountRow[];
  lockHistory: LockHistoryItem[];
  securityEvents: SecurityEventItem[];
}

function formatRemaining(seconds: number): string {
  if (seconds <= 0) return 'Expired';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
}

export const AccountSecurityLockPanel: React.FC<{ mode: 'ADMIN' | 'BILLER' }> = ({ mode }) => {
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [userIdHistory, setUserIdHistory] = useState<UserIdChangeHistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<'LOCKED' | 'LOCK_HISTORY' | 'FAILED_LOGS' | 'UID_HISTORY'>('LOCKED');
  const [search, setSearch] = useState('');
  const [showAllAccounts, setShowAllAccounts] = useState(false);

  // Action modal
  const [modalState, setModalState] = useState<{
    action: 'UNLOCK' | 'RESET_UNLOCK' | 'SUSPEND' | 'REACTIVATE';
    account: LockAccountRow;
  } | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [customPassword, setCustomPassword] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [issuedTempPass, setIssuedTempPass] = useState<{
    name: string;
    username: string;
    password: string;
    expiresAt: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const overview = await erpApiFetch<OverviewPayload>('/api/security/lock-management/overview');
      setData(overview);
      try {
        const uidHist = await erpApiFetch<{ history: UserIdChangeHistoryRecord[] }>('/api/user-ids/history');
        setUserIdHistory(uidHist.history || []);
      } catch {
        setUserIdHistory([]);
      }
    } catch (err: unknown) {
      setErrorMsg((err as Error)?.message || 'Unable to load account security lock overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleConfirmAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalState || actionReason.trim().length < 3) return;
    setActionBusy(true);
    setErrorMsg(null);
    try {
      const { action, account } = modalState;
      const endpoint =
        action === 'UNLOCK'
          ? `/api/security/accounts/${encodeURIComponent(account.userId)}/unlock`
          : action === 'RESET_UNLOCK'
          ? `/api/security/accounts/${encodeURIComponent(account.userId)}/reset-password-unlock`
          : action === 'SUSPEND'
          ? `/api/security/accounts/${encodeURIComponent(account.userId)}/suspend`
          : `/api/security/accounts/${encodeURIComponent(account.userId)}/reactivate`;

      const res = await erpApiFetch<{
        success: boolean;
        message: string;
        temporaryPassword?: string;
        tempPasswordExpiresAt?: string;
      }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          reason: actionReason.trim(),
          ...(action === 'RESET_UNLOCK' && customPassword.trim() ? { newPassword: customPassword.trim() } : {}),
        }),
      });

      if (action === 'RESET_UNLOCK' && res.temporaryPassword) {
        setIssuedTempPass({
          name: account.name,
          username: account.username,
          password: res.temporaryPassword,
          expiresAt: res.tempPasswordExpiresAt || '',
        });
      }
      setFeedback(res.message);
      setTimeout(() => setFeedback(null), 5000);
      setModalState(null);
      setActionReason('');
      setCustomPassword('');
      await loadData();
    } catch (err: unknown) {
      setErrorMsg((err as Error)?.message || 'Action failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const q = search.trim().toLowerCase();
  const visibleAccounts = (showAllAccounts ? data?.allManageableAccounts || [] : data?.accounts || []).filter((a) => {
    if (!q) return true;
    return (
      a.name.toLowerCase().includes(q) ||
      a.username.toLowerCase().includes(q) ||
      (a.shopName || '').toLowerCase().includes(q) ||
      a.phone.includes(q) ||
      a.role.toLowerCase().includes(q)
    );
  });

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-slate-800" />
            <span>
              {mode === 'ADMIN'
                ? 'Centralized Account Lockout, Recovery & User ID Audit Control'
                : 'Shopkeeper Account Lock & Security Recovery Desk'}
            </span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Automatic 24-hour backend lock after {data?.policy.maxLoginAttempts || 5} consecutive failed login attempts · Full audit trail
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 self-start sm:self-auto cursor-pointer whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {feedback && (
        <div className="mx-5 mt-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="mx-5 mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {issuedTempPass && (
        <div className="mx-5 mt-4 p-4 rounded-lg bg-slate-900 text-white text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold">Temporary Password Issued — {issuedTempPass.name}</span>
            <button
              type="button"
              onClick={() => setIssuedTempPass(null)}
              className="text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-4 font-mono">
            <span>User ID: {issuedTempPass.username}</span>
            <span>Temp Password: {issuedTempPass.password}</span>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(
                  `User ID: ${issuedTempPass.username}\nTemporary Password: ${issuedTempPass.password}`
                );
                setFeedback('Credentials copied to clipboard.');
              }}
              className="px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-white flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3 h-3" />
              <span>Copy</span>
            </button>
          </div>
          <p className="text-slate-300">
            User must change password immediately on next login. All prior sessions were revoked.
          </p>
        </div>
      )}

      {/* Summary KPIs */}
      {data && (
        <div className="grid grid-cols-2 md:grid-cols-5 divide-y md:divide-y-0 md:divide-x divide-slate-200 border-b border-slate-200">
          <div className="p-4">
            <div className="text-xs text-slate-500">24h Locked Accounts</div>
            <div className="text-xl font-bold text-rose-700 font-mono tabular-nums mt-1">{data.summary.lockedCount}</div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Suspended / Disabled</div>
            <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">{data.summary.suspendedCount}</div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Failed Logins (24h)</div>
            <div className="text-xl font-bold text-amber-700 font-mono tabular-nums mt-1">{data.summary.failed24hCount}</div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Suspicious Alerts (24h)</div>
            <div className="text-xl font-bold text-rose-700 font-mono tabular-nums mt-1">{data.summary.suspiciousAlerts24h}</div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Audited Unlocks</div>
            <div className="text-xl font-bold text-emerald-700 font-mono tabular-nums mt-1">{data.summary.totalUnlocksLogged}</div>
          </div>
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="px-5 pt-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-3">
          {(
            [
              { id: 'LOCKED', label: `Locked & Flagged (${data?.accounts.length || 0})` },
              { id: 'LOCK_HISTORY', label: `Lock / Unlock History (${data?.lockHistory.length || 0})` },
              { id: 'FAILED_LOGS', label: `Failed Login & Attack Logs (${data?.securityEvents.length || 0})` },
              { id: 'UID_HISTORY', label: `User ID Change Audit (${userIdHistory.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                subTab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {subTab === 'LOCKED' && (
          <div className="flex items-center gap-2 mb-3">
            <label className="text-xs text-slate-600 flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showAllAccounts}
                onChange={(e) => setShowAllAccounts(e.target.checked)}
              />
              <span>Show all permitted accounts</span>
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, User ID, phone..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-52 focus:outline-none focus:ring-2 focus:ring-slate-800"
              />
            </div>
          </div>
        )}
      </div>

      {/* Content */}
      <div className="p-5 overflow-x-auto">
        {loading && !data ? (
          <div className="py-8 text-center text-xs text-slate-500">Loading security lock records...</div>
        ) : subTab === 'LOCKED' ? (
          visibleAccounts.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 space-y-1">
              <ShieldCheck className="w-7 h-7 text-emerald-600 mx-auto" />
              <p className="font-semibold text-slate-700">No locked or flagged accounts right now</p>
              <p>Toggle "Show all permitted accounts" above to proactively reset passwords or suspend accounts.</p>
            </div>
          ) : (
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                  <th className="py-2.5 pr-3">Account & User ID</th>
                  <th className="py-2.5 px-3">Role</th>
                  <th className="py-2.5 px-3">Security Status</th>
                  <th className="py-2.5 px-3 text-right">Failed Tries</th>
                  <th className="py-2.5 pl-3 text-right">Recovery Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleAccounts.map((acc) => (
                  <tr key={acc.userId} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-slate-900">{acc.name}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {acc.username} · {acc.phone}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-slate-700 font-medium">{acc.role}</td>
                    <td className="py-3 px-3">
                      {acc.isSuspended ? (
                        <div className="text-rose-700 font-semibold">
                          Suspended / Disabled
                          {acc.blockReason && <div className="text-[11px] font-normal text-slate-500">{acc.blockReason}</div>}
                        </div>
                      ) : acc.isLocked ? (
                        <div className="text-rose-700 font-semibold">
                          24h Locked · {formatRemaining(acc.remainingSeconds)}
                          {acc.lockReason && <div className="text-[11px] font-normal text-slate-500">{acc.lockReason}</div>}
                        </div>
                      ) : acc.failedLoginAttempts > 0 ? (
                        <span className="text-amber-700 font-medium">Warning ({acc.failedLoginAttempts} failed)</span>
                      ) : (
                        <span className="text-emerald-700 font-medium">Active</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-slate-800">
                      {acc.failedLoginAttempts} / {data?.policy.maxLoginAttempts || 5}
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <div className="inline-flex items-center gap-1.5 flex-wrap justify-end">
                        {data?.viewerCapabilities.canUnlock && (acc.isLocked || acc.failedLoginAttempts > 0) && (
                          <button
                            type="button"
                            onClick={() => setModalState({ action: 'UNLOCK', account: acc })}
                            className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-700 text-white rounded-md hover:bg-emerald-800 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Unlock className="w-3 h-3" />
                            <span>Unlock</span>
                          </button>
                        )}
                        {data?.viewerCapabilities.canResetPassword && (
                          <button
                            type="button"
                            onClick={() => setModalState({ action: 'RESET_UNLOCK', account: acc })}
                            className="px-2.5 py-1 text-[11px] font-semibold bg-slate-900 text-white rounded-md hover:bg-slate-800 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <KeyRound className="w-3 h-3" />
                            <span>Reset Password & Unlock</span>
                          </button>
                        )}
                        {data?.viewerCapabilities.canSuspend && !acc.isSuspended && (
                          <button
                            type="button"
                            onClick={() => setModalState({ action: 'SUSPEND', account: acc })}
                            className="px-2.5 py-1 text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 rounded-md hover:bg-rose-100 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Ban className="w-3 h-3" />
                            <span>Suspend</span>
                          </button>
                        )}
                        {data?.viewerCapabilities.canSuspend && acc.isSuspended && (
                          <button
                            type="button"
                            onClick={() => setModalState({ action: 'REACTIVATE', account: acc })}
                            className="px-2.5 py-1 text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 rounded-md hover:bg-blue-100 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <UserCheck className="w-3 h-3" />
                            <span>Reactivate</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : subTab === 'LOCK_HISTORY' ? (
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                <th className="py-2.5 pr-3">Date & Time</th>
                <th className="py-2.5 px-3">Account</th>
                <th className="py-2.5 px-3">Action</th>
                <th className="py-2.5 px-3">Performed By</th>
                <th className="py-2.5 pl-3">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.lockHistory || []).map((h) => (
                <tr key={h.id}>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                    {new Date(h.createdAt).toLocaleString('en-IN')}
                  </td>
                  <td className="py-2.5 px-3">
                    <span className="font-semibold text-slate-900">{h.userName || h.userId}</span>
                    <span className="text-slate-500"> · {h.username} ({h.userRole})</span>
                  </td>
                  <td className="py-2.5 px-3 font-semibold text-slate-800">{h.action.replace(/_/g, ' ')}</td>
                  <td className="py-2.5 px-3 text-slate-700">
                    {h.actorName || 'System'} ({h.actorRole || 'SYSTEM'})
                  </td>
                  <td className="py-2.5 pl-3 text-slate-600">{h.reason}</td>
                </tr>
              ))}
              {(!data?.lockHistory || data.lockHistory.length === 0) && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    No lock or unlock history recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        ) : subTab === 'FAILED_LOGS' ? (
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                <th className="py-2.5 pr-3">Timestamp</th>
                <th className="py-2.5 px-3">Event</th>
                <th className="py-2.5 px-3">Identifier</th>
                <th className="py-2.5 px-3">IP Address</th>
                <th className="py-2.5 pl-3">Device / Browser & Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.securityEvents || []).map((ev) => (
                <tr key={ev.id}>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                    {new Date(ev.createdAt).toLocaleString('en-IN')}
                  </td>
                  <td
                    className={`py-2.5 px-3 font-semibold whitespace-nowrap ${
                      ev.eventType.includes('SUSPICIOUS') || ev.eventType.includes('LOCKED')
                        ? 'text-rose-700'
                        : ev.eventType.includes('FAILED') || ev.eventType.includes('RATE')
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                    }`}
                  >
                    {ev.eventType.replace(/_/g, ' ')}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-800">{ev.attemptedIdentifier}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-600">{ev.ipAddress}</td>
                  <td className="py-2.5 pl-3 text-slate-600 max-w-xs truncate" title={ev.deviceInfo}>
                    {ev.failureReason ? `${ev.failureReason} · ` : ''}
                    {ev.deviceInfo}
                  </td>
                </tr>
              ))}
              {(!data?.securityEvents || data.securityEvents.length === 0) && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    No authentication security events logged yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                <th className="py-2.5 pr-3">Date & Time</th>
                <th className="py-2.5 px-3">Account</th>
                <th className="py-2.5 px-3">Old User ID → New User ID</th>
                <th className="py-2.5 px-3">Changed By</th>
                <th className="py-2.5 pl-3">Reason & Notification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {userIdHistory.map((h) => (
                <tr key={h.id}>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                    {new Date(h.createdAt).toLocaleString('en-IN')}
                  </td>
                  <td className="py-2.5 px-3">
                    <span className="font-semibold text-slate-900">{h.accountName}</span>
                    <span className="text-slate-500"> · {h.accountRole} ({h.userId})</span>
                  </td>
                  <td className="py-2.5 px-3 font-mono">
                    <span className="line-through text-slate-400">{h.oldUserId}</span>
                    <span className="mx-1.5 text-slate-400">→</span>
                    <span className="font-bold text-slate-900">{h.newUserId}</span>
                  </td>
                  <td className="py-2.5 px-3 text-slate-700">
                    {h.changedByName} ({h.changedByRole})
                  </td>
                  <td className="py-2.5 pl-3 text-slate-600">
                    {h.reason} · <span className="text-slate-500">{h.notificationChannel}</span>
                  </td>
                </tr>
              ))}
              {userIdHistory.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    No User ID changes have been recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Action Confirmation Modal */}
      {modalState && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="font-bold text-sm text-slate-900 flex items-center gap-2">
                {modalState.action === 'UNLOCK' && <Unlock className="w-4 h-4 text-emerald-700" />}
                {modalState.action === 'RESET_UNLOCK' && <KeyRound className="w-4 h-4 text-slate-800" />}
                {modalState.action === 'SUSPEND' && <Lock className="w-4 h-4 text-rose-700" />}
                {modalState.action === 'REACTIVATE' && <History className="w-4 h-4 text-blue-700" />}
                <span>
                  {modalState.action === 'UNLOCK'
                    ? 'Unlock Account Immediately'
                    : modalState.action === 'RESET_UNLOCK'
                    ? 'Reset Password & Unlock Account'
                    : modalState.action === 'SUSPEND'
                    ? 'Suspend Account Permanently'
                    : 'Reactivate Account'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setModalState(null)}
                className="p-1 rounded text-slate-500 hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmAction} className="p-5 space-y-4">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                <div className="font-semibold text-slate-900">{modalState.account.name}</div>
                <div className="font-mono text-slate-600 mt-0.5">
                  {modalState.account.username} · {modalState.account.role}
                </div>
              </div>

              {modalState.action === 'RESET_UNLOCK' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Custom Temporary Password (Optional — leave blank to auto-generate strong password)
                  </label>
                  <input
                    type="text"
                    value={customPassword}
                    onChange={(e) => setCustomPassword(e.target.value)}
                    placeholder="Leave blank for secure auto-generated password"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-800"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mandatory Audit Reason (Who, When & Why)
                </label>
                <input
                  type="text"
                  value={actionReason}
                  onChange={(e) => setActionReason(e.target.value)}
                  placeholder="Enter verified reason for this security action"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-800"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalState(null)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionBusy || actionReason.trim().length < 3}
                  className={`px-4 py-2 text-xs font-semibold text-white rounded-lg disabled:opacity-45 cursor-pointer ${
                    modalState.action === 'SUSPEND'
                      ? 'bg-rose-700 hover:bg-rose-800'
                      : 'bg-slate-900 hover:bg-slate-800'
                  }`}
                >
                  {actionBusy ? 'Processing...' : 'Confirm Action'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, KeyRound, Lock, ShieldCheck, UserCheck, X } from 'lucide-react';
import { erpApiFetch } from '../../utils/erpApi';

export interface ChangeUserIdTarget {
  userId: string;
  name: string;
  role: string;
  currentUserId: string;
  email?: string;
  phone?: string;
}

interface ChangeUserIdModalProps {
  target: ChangeUserIdTarget | null;
  onClose: () => void;
  onSuccess: (result: { oldUserId: string; newUserId: string; message: string }) => void;
}

export const ChangeUserIdModal: React.FC<ChangeUserIdModalProps> = ({ target, onClose, onSuccess }) => {
  const [newUserId, setNewUserId] = useState('');
  const [reason, setReason] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [confirmed, setConfirmed] = useState(false);

  const [checking, setChecking] = useState(false);
  const [availability, setAvailability] = useState<{
    checkedValue: string;
    available: boolean;
    normalized: string;
    message: string;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setNewUserId('');
    setReason('');
    setConfirmPassword('');
    setConfirmed(false);
    setAvailability(null);
    setErrorMsg(null);
  }, [target?.userId]);

  useEffect(() => {
    if (!target) return;
    const trimmed = newUserId.trim();
    if (!trimmed) {
      setAvailability(null);
      setChecking(false);
      return;
    }
    let cancelled = false;
    setChecking(true);
    const timer = setTimeout(async () => {
      try {
        const res = await erpApiFetch<{ available: boolean; normalized: string; message: string }>(
          `/api/user-ids/check?userId=${encodeURIComponent(trimmed)}&excludeUserId=${encodeURIComponent(target.userId)}`
        );
        if (!cancelled) {
          setAvailability({
            checkedValue: trimmed,
            available: res.available,
            normalized: res.normalized,
            message: res.message,
          });
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setAvailability({
            checkedValue: trimmed,
            available: false,
            normalized: trimmed.toLowerCase(),
            message: (err as Error)?.message || 'Unable to verify User ID availability.',
          });
        }
      } finally {
        if (!cancelled) setChecking(false);
      }
    }, 260);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [newUserId, target]);

  if (!target) return null;

  const trimmedNew = newUserId.trim().toLowerCase();
  const sameAsCurrent = trimmedNew === target.currentUserId.trim().toLowerCase();
  const canSubmit =
    !submitting &&
    !checking &&
    trimmedNew.length >= 3 &&
    !sameAsCurrent &&
    availability?.available === true &&
    reason.trim().length >= 3 &&
    confirmPassword.length > 0 &&
    confirmed;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      const data = await erpApiFetch<{
        success: boolean;
        oldUserId: string;
        newUserId: string;
        message: string;
      }>(`/api/user-ids/${encodeURIComponent(target.userId)}/change`, {
        method: 'POST',
        body: JSON.stringify({
          newUserId: newUserId.trim(),
          reason: reason.trim(),
          confirmPassword,
        }),
      });
      onSuccess({
        oldUserId: data.oldUserId,
        newUserId: data.newUserId,
        message: data.message,
      });
      onClose();
    } catch (err: unknown) {
      setErrorMsg((err as Error)?.message || 'Failed to update User ID.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <UserCheck className="w-5 h-5 text-slate-800" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">Change Unique User ID</h3>
              <p className="text-xs text-slate-500">Preserves internal account key, orders, payments & full history</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Account Summary Strip */}
          <div className="grid grid-cols-2 gap-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
            <div>
              <div className="text-slate-500">User Name</div>
              <div className="font-semibold text-slate-900 mt-0.5 truncate">{target.name}</div>
            </div>
            <div>
              <div className="text-slate-500">Role</div>
              <div className="font-semibold text-slate-900 mt-0.5">{target.role}</div>
            </div>
            <div>
              <div className="text-slate-500">Existing User ID</div>
              <div className="font-mono font-bold text-slate-900 mt-0.5">{target.currentUserId}</div>
            </div>
            <div>
              <div className="text-slate-500">Account Key (Preserved)</div>
              <div className="font-mono text-slate-600 mt-0.5 truncate">{target.userId}</div>
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* New User ID with Live Availability Check */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              New User ID (Case-Insensitive, Unique Across All Roles)
            </label>
            <input
              type="text"
              value={newUserId}
              onChange={(e) => setNewUserId(e.target.value)}
              placeholder="e.g. shree.ganesh.sojat"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-800"
              autoComplete="off"
              required
            />
            <div className="mt-1.5 min-h-[18px] text-xs">
              {checking && <span className="text-slate-500">Checking global uniqueness...</span>}
              {!checking && sameAsCurrent && trimmedNew.length > 0 && (
                <span className="text-amber-700 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  New User ID must differ from the existing User ID.
                </span>
              )}
              {!checking && !sameAsCurrent && availability && (
                <span
                  className={`flex items-center gap-1 font-medium ${
                    availability.available ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {availability.available ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Available as <span className="font-mono font-bold">{availability.normalized}</span>
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{availability.message}</span>
                    </>
                  )}
                </span>
              )}
            </div>
          </div>

          {/* Mandatory Reason */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Reason for Change (Logged in Audit History)
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Shopkeeper requested cleaner login ID after name correction"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-800"
              required
            />
          </div>

          {/* Confirm Password / Re-authentication */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-slate-600" />
              <span>Confirm Your Password (Re-authentication Required)</span>
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Enter your own Admin/Biller login password"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-800"
              autoComplete="current-password"
              required
            />
          </div>

          {/* Explicit Confirmation */}
          <label className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50/70 border border-amber-200 text-xs text-amber-950 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-0.5 rounded border-amber-400"
            />
            <span>
              I confirm that the old User ID (<span className="font-mono font-semibold">{target.currentUserId}</span>) will stop working immediately, active sessions will be signed out, all orders/payments/history will remain attached to this account, and the user will be notified.
            </span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{submitting ? 'Updating User ID...' : 'Confirm & Change User ID'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

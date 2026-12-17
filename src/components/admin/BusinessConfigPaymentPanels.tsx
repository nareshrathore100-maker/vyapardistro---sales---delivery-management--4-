import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  CreditCard,
  QrCode,
  Building2,
  Plus,
  Edit3,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  RefreshCw,
  Upload,
  History,
  ArrowUp,
  ArrowDown,
  Power,
  Star,
  TestTube2,
  Eye,
  EyeOff,
  X,
  Lock,
} from 'lucide-react';
import { erpApiFetch, formatDateTime } from '../../utils/erpApi';
import type {
  BankAccountConfig,
  BankAccountNumberVisibility,
  BusinessConfigAuditEntry,
  PaymentGatewayConfigSafe,
  PaymentGatewayLog,
  PaymentGatewayProvider,
  PaymentQrConfigRecord,
} from '../../types';

// ============================================================================
// SHARED SENSITIVE ACTION CONFIRMATION MODAL (Confirmation + Mandatory Reason)
// ============================================================================
export interface SensitiveConfirmState {
  title: string;
  description: string;
  impactNote?: string;
  confirmLabel?: string;
  requireReason?: boolean;
  defaultReason?: string;
  onConfirm: (reason: string) => Promise<void>;
}

export const SensitiveConfirmModal: React.FC<{
  state: SensitiveConfirmState | null;
  onClose: () => void;
}> = ({ state, onClose }) => {
  const [reason, setReason] = useState('');
  const [checked, setChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (state) {
      setReason(state.defaultReason || '');
      setChecked(false);
      setErr('');
      setSubmitting(false);
    }
  }, [state]);

  if (!state) return null;

  const needReason = state.requireReason !== false;

  const handleConfirm = async () => {
    if (!checked) {
      setErr('Please tick the confirmation checkbox before proceeding.');
      return;
    }
    if (needReason && !reason.trim()) {
      setErr('Change reason is mandatory for audit logging.');
      return;
    }
    setSubmitting(true);
    setErr('');
    try {
      await state.onConfirm(reason.trim());
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Action failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="px-5 py-4 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">{state.title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/50 text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{state.description}</p>
          {state.impactNote && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-medium">
              {state.impactNote}
            </div>
          )}

          {needReason && (
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Change Reason <span className="text-red-500">*</span>
              </label>
              <textarea
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Explain why this business configuration is being changed..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          )}

          <label className="flex items-start gap-2.5 p-3 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/20 cursor-pointer">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span className="text-slate-700 dark:text-slate-200 font-medium">
              I confirm I want to apply this configuration change. This action will be permanently recorded in the Admin Configuration Audit Log.
            </span>
          </label>

          {err && (
            <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 font-medium">
              {err}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-700 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
          >
            {submitting ? 'Applying...' : state.confirmLabel || 'Confirm & Save'}
          </button>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 1. PAYMENT GATEWAY SETTINGS PANEL
// ============================================================================
const PROVIDERS: { value: PaymentGatewayProvider; label: string }[] = [
  { value: 'PHONEPE', label: 'PhonePe Business' },
  { value: 'RAZORPAY', label: 'Razorpay' },
  { value: 'PAYU', label: 'PayU Money / Biz' },
  { value: 'CASHFREE', label: 'Cashfree Payments' },
  { value: 'MANUAL_UPI', label: 'Manual UPI / QR' },
  { value: 'CUSTOM', label: 'Other / Custom Gateway' },
];

interface GatewayFormState {
  id?: string;
  displayName: string;
  provider: PaymentGatewayProvider;
  mode: 'TEST' | 'LIVE';
  isActive: boolean;
  isDefault: boolean;
  merchantId: string;
  clientId: string;
  merchantName: string;
  merchantAccountDetails: string;
  keyId: string;
  apiSecret: string;
  webhookUrl: string;
  webhookSecret: string;
  successUrl: string;
  failureUrl: string;
  notes: string;
}

const emptyGatewayForm = (): GatewayFormState => ({
  displayName: '',
  provider: 'PHONEPE',
  mode: 'TEST',
  isActive: false,
  isDefault: false,
  merchantId: '',
  clientId: '',
  merchantName: 'Monika Industries',
  merchantAccountDetails: '',
  keyId: '1',
  apiSecret: '',
  webhookUrl: '',
  webhookSecret: '',
  successUrl: '',
  failureUrl: '',
  notes: '',
});

export const PaymentGatewaySettingsPanel: React.FC<{
  onChanged?: () => void;
}> = ({ onChanged }) => {
  const [gateways, setGateways] = useState<PaymentGatewayConfigSafe[]>([]);
  const [logs, setLogs] = useState<PaymentGatewayLog[]>([]);
  const [auditHistory, setAuditHistory] = useState<BusinessConfigAuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [editing, setEditing] = useState<GatewayFormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [testResult, setTestResult] = useState<{
    gatewayId: string;
    ok: boolean;
    message: string;
    checks: { check: string; passed: boolean; detail: string }[];
  } | null>(null);
  const [confirmState, setConfirmState] = useState<SensitiveConfirmState | null>(null);

  const loadGateways = async () => {
    setLoading(true);
    try {
      const data = await erpApiFetch<{
        gateways: PaymentGatewayConfigSafe[];
        logs: PaymentGatewayLog[];
        auditHistory: BusinessConfigAuditEntry[];
      }>('/api/admin/business-config/gateways');
      setGateways(data.gateways || []);
      setLogs(data.logs || []);
      setAuditHistory(data.auditHistory || []);
    } catch (e) {
      setBanner({ type: 'err', msg: e instanceof Error ? e.message : 'Failed to load gateways' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadGateways();
  }, []);

  const openEdit = (gw: PaymentGatewayConfigSafe) => {
    setEditing({
      id: gw.id,
      displayName: gw.displayName || `${gw.provider} Gateway`,
      provider: gw.provider,
      mode: gw.mode,
      isActive: gw.isActive,
      isDefault: Boolean(gw.isDefault),
      merchantId: gw.merchantId || '',
      clientId: gw.clientId || '',
      merchantName: gw.merchantName || 'Monika Industries',
      merchantAccountDetails: gw.merchantAccountDetails || '',
      keyId: gw.keyId || '1',
      apiSecret: '',
      webhookUrl: gw.webhookUrl || '',
      webhookSecret: '',
      successUrl: gw.successUrl || '',
      failureUrl: gw.failureUrl || '',
      notes: '',
    });
  };

  const executeSaveGateway = async (form: GatewayFormState, confirmed: boolean, changeReason: string) => {
    setSaving(true);
    setBanner(null);
    try {
      const payload = {
        ...form,
        confirmed,
        changeReason: changeReason || (form.id ? 'Updated payment gateway configuration' : 'Added payment gateway'),
      };
      if (form.id) {
        await erpApiFetch(`/api/admin/business-config/gateways/${encodeURIComponent(form.id)}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setBanner({ type: 'ok', msg: `Gateway "${form.displayName || form.provider}" updated securely.` });
      } else {
        await erpApiFetch('/api/admin/business-config/gateways', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setBanner({ type: 'ok', msg: `Gateway "${form.displayName || form.provider}" added.` });
      }
      setEditing(null);
      await loadGateways();
      onChanged?.();
    } catch (e) {
      setBanner({ type: 'err', msg: e instanceof Error ? e.message : 'Failed to save gateway.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const existing = editing.id ? gateways.find((g) => g.id === editing.id) : null;
    const isSensitive = Boolean(existing && (existing.isActive || existing.isDefault || editing.isDefault));
    if (isSensitive) {
      setConfirmState({
        title: 'Confirm Payment Gateway Configuration Change',
        description: `You are modifying "${editing.displayName || editing.provider}" (${editing.provider} · ${editing.mode}).`,
        impactNote:
          'New payment requests will immediately use the updated active gateway configuration. Existing historical payments will keep their original gateway reference.',
        confirmLabel: 'Confirm & Update Gateway',
        onConfirm: async (reason) => {
          await executeSaveGateway(editing, true, reason);
        },
      });
    } else {
      void executeSaveGateway(editing, true, editing.id ? 'Updated inactive gateway config' : 'Added payment gateway');
    }
  };

  const handleSetDefault = (gw: PaymentGatewayConfigSafe) => {
    setConfirmState({
      title: `Switch Default Payment Gateway to ${gw.displayName || gw.provider}?`,
      description: `All new online payment checkout requests will route through ${gw.provider} (${gw.mode}).`,
      impactNote:
        'Historical transactions already recorded in the ERP will retain their original gateway provider and transaction IDs.',
      confirmLabel: 'Switch Default Gateway',
      onConfirm: async (reason) => {
        await erpApiFetch(`/api/admin/business-config/gateways/${encodeURIComponent(gw.id)}/set-default`, {
          method: 'POST',
          body: JSON.stringify({ confirmed: true, changeReason: reason }),
        });
        setBanner({ type: 'ok', msg: `${gw.displayName || gw.provider} is now the active default payment gateway.` });
        await loadGateways();
        onChanged?.();
      },
    });
  };

  const handleToggleStatus = (gw: PaymentGatewayConfigSafe) => {
    const nextActive = !gw.isActive;
    setConfirmState({
      title: `${nextActive ? 'Activate' : 'Deactivate'} Payment Gateway?`,
      description: `${nextActive ? 'Enable' : 'Disable'} "${gw.displayName || gw.provider}" (${gw.provider} · ${gw.mode}).`,
      impactNote: nextActive
        ? 'Once active, this gateway can be selected as the default gateway for live or sandbox payments.'
        : 'Deactivating this gateway prevents new payment requests from using it. If no active gateway remains, portals will honestly show gateway unavailable.',
      confirmLabel: nextActive ? 'Activate Gateway' : 'Deactivate Gateway',
      onConfirm: async (reason) => {
        await erpApiFetch(`/api/admin/business-config/gateways/${encodeURIComponent(gw.id)}/toggle-status`, {
          method: 'POST',
          body: JSON.stringify({ isActive: nextActive, confirmed: true, changeReason: reason }),
        });
        setBanner({ type: 'ok', msg: `Gateway ${nextActive ? 'activated' : 'deactivated'}.` });
        await loadGateways();
        onChanged?.();
      },
    });
  };

  const handleTestGateway = async (gw: PaymentGatewayConfigSafe) => {
    setBanner(null);
    try {
      const res = await erpApiFetch<{
        ok: boolean;
        message: string;
        checks: { check: string; passed: boolean; detail: string }[];
      }>(`/api/admin/business-config/gateways/${encodeURIComponent(gw.id)}/test`, {
        method: 'POST',
      });
      setTestResult({ gatewayId: gw.id, ...res });
      await loadGateways();
    } catch (e) {
      setBanner({ type: 'err', msg: e instanceof Error ? e.message : 'Test connection failed.' });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
        <div>
          <h3 className="font-bold text-base text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-blue-600" />
            Payment Gateway Settings
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure multiple providers (PhonePe, Razorpay, PayU, Cashfree, Manual UPI). Secrets are encrypted at rest and never exposed in browser responses.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            {showHistory ? 'Hide History' : `Config History (${auditHistory.length})`}
          </button>
          <button
            type="button"
            onClick={() => setEditing(emptyGatewayForm())}
            className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Gateway
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`p-3 rounded-xl text-xs font-semibold flex items-center justify-between border ${
            banner.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
          }`}
        >
          <span>{banner.msg}</span>
          <button type="button" onClick={() => setBanner(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Gateway List */}
      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
          Loading payment gateway configurations...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {gateways.map((gw) => (
            <div
              key={gw.id}
              className={`bg-white dark:bg-slate-900 rounded-xl border p-4 space-y-3 ${
                gw.isDefault && gw.isActive
                  ? 'border-blue-500 ring-1 ring-blue-500/30'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                      {gw.displayName || `${gw.provider} Gateway`}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-200">
                      {gw.provider}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        gw.mode === 'LIVE'
                          ? 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-200'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'
                      }`}
                    >
                      {gw.mode}
                    </span>
                    {gw.isDefault && (
                      <span className="px-2 py-0.5 rounded bg-blue-600 text-white text-[10px] font-bold flex items-center gap-1">
                        <Star className="w-2.5 h-2.5" /> DEFAULT
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        gw.isActive
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200'
                          : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {gw.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Merchant: <strong className="text-slate-700 dark:text-slate-200">{gw.merchantId || 'Not set'}</strong>
                    {gw.clientId ? ` · Client ID: ${gw.clientId}` : ''}
                  </p>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-1 rounded-lg ${
                    gw.isLiveReady
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                  }`}
                >
                  {gw.isLiveReady ? 'Ready' : 'Incomplete / Off'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-lg">
                <div>
                  <span className="text-slate-500 block">API Key / Secret</span>
                  <span className="font-semibold flex items-center gap-1 text-slate-800 dark:text-slate-200">
                    <Lock className="w-3 h-3 text-emerald-600" />
                    {gw.hasApiSecret ? '•••••••• (Encrypted)' : 'Not Configured'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Webhook Secret</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {gw.hasWebhookSecret ? '•••••••• (Encrypted)' : 'Not Configured'}
                  </span>
                </div>
                <div className="col-span-2 truncate">
                  <span className="text-slate-500">Webhook URL: </span>
                  <span className="font-mono text-[10px] text-slate-700 dark:text-slate-300">
                    {gw.webhookUrl || `/api/gateway/webhook/${gw.provider.toLowerCase()}`}
                  </span>
                </div>
                {gw.merchantAccountDetails && (
                  <div className="col-span-2 text-slate-600 dark:text-slate-300">
                    <span className="text-slate-500">Account Details: </span>
                    {gw.merchantAccountDetails}
                  </div>
                )}
              </div>

              {testResult && testResult.gatewayId === gw.id && (
                <div
                  className={`p-2.5 rounded-lg text-[11px] border space-y-1 ${
                    testResult.ok
                      ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                      : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <div className="font-bold">{testResult.message}</div>
                  {testResult.checks.map((c, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <span>{c.passed ? '✓' : '✗'}</span>
                      <span className="font-semibold">{c.check}:</span>
                      <span>{c.detail}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => openEdit(gw)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleTestGateway(gw)}
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <TestTube2 className="w-3 h-3" /> Test Connection
                </button>
                {!gw.isDefault && gw.isActive && (
                  <button
                    type="button"
                    onClick={() => handleSetDefault(gw)}
                    className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Star className="w-3 h-3" /> Set as Default
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleToggleStatus(gw)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer ml-auto ${
                    gw.isActive
                      ? 'bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-950/30 dark:text-red-300'
                      : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/30 dark:text-emerald-300'
                  }`}
                >
                  <Power className="w-3 h-3" /> {gw.isActive ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Gateway Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmitForm}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-2xl my-8 overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h4 className="font-bold text-sm">
                {editing.id ? 'Edit Payment Gateway Configuration' : 'Add New Payment Gateway'}
              </h4>
              <button type="button" onClick={() => setEditing(null)} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs max-h-[70vh] overflow-y-auto">
              <div>
                <label className="block font-semibold mb-1">Gateway Provider *</label>
                <select
                  value={editing.provider}
                  onChange={(e) => setEditing({ ...editing, provider: e.target.value as PaymentGatewayProvider })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {PROVIDERS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Display Label *</label>
                <input
                  required
                  value={editing.displayName}
                  onChange={(e) => setEditing({ ...editing, displayName: e.target.value })}
                  placeholder="e.g. PhonePe Live Production"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Environment *</label>
                <select
                  value={editing.mode}
                  onChange={(e) => setEditing({ ...editing, mode: e.target.value as 'TEST' | 'LIVE' })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="TEST">TEST / Sandbox</option>
                  <option value="LIVE">LIVE / Production</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Merchant Display Name</label>
                <input
                  value={editing.merchantName}
                  onChange={(e) => setEditing({ ...editing, merchantName: e.target.value })}
                  placeholder="Monika Industries"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Merchant ID</label>
                <input
                  value={editing.merchantId}
                  onChange={(e) => setEditing({ ...editing, merchantId: e.target.value })}
                  placeholder="Merchant ID / MID"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Client ID / Key ID / Salt Index</label>
                <input
                  value={editing.clientId}
                  onChange={(e) => setEditing({ ...editing, clientId: e.target.value, keyId: e.target.value || editing.keyId })}
                  placeholder="rzp_live_xxx or Client ID"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  API Key / Client Secret / Salt Key {editing.id ? '(Leave blank to keep existing)' : ''}
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={editing.apiSecret}
                  onChange={(e) => setEditing({ ...editing, apiSecret: e.target.value })}
                  placeholder={editing.id ? '•••••••• (unchanged if blank)' : 'Enter secret key'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  Webhook Secret {editing.id ? '(Leave blank to keep existing)' : ''}
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={editing.webhookSecret}
                  onChange={(e) => setEditing({ ...editing, webhookSecret: e.target.value })}
                  placeholder={editing.id ? '•••••••• (unchanged if blank)' : 'Enter webhook secret'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-semibold mb-1">Webhook URL (Optional — defaults to ERP webhook route)</label>
                <input
                  value={editing.webhookUrl}
                  onChange={(e) => setEditing({ ...editing, webhookUrl: e.target.value })}
                  placeholder="https://your-domain.com/api/gateway/webhook/phonepe"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-semibold mb-1">Merchant Settlement Account Details</label>
                <input
                  value={editing.merchantAccountDetails}
                  onChange={(e) => setEditing({ ...editing, merchantAccountDetails: e.target.value })}
                  placeholder="e.g. SBI Current A/c ending 4421 · Monika Industries"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="md:col-span-2 flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editing.isActive}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        isActive: e.target.checked,
                        isDefault: e.target.checked ? editing.isDefault : false,
                      })
                    }
                  />
                  Gateway Status: Active
                </label>
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!editing.isActive}
                    checked={editing.isDefault}
                    onChange={(e) => setEditing({ ...editing, isDefault: e.target.checked })}
                  />
                  Set as Default Gateway for New Payments
                </label>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Gateway'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Configuration & Transaction History */}
      {showHistory && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <h4 className="font-bold text-xs uppercase tracking-wider text-slate-500">
            Payment Gateway Configuration Audit History ({auditHistory.length})
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-3">Date &amp; Time</th>
                  <th className="py-2 pr-3">Admin</th>
                  <th className="py-2 pr-3">Action</th>
                  <th className="py-2 pr-3">Setting</th>
                  <th className="py-2">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {auditHistory.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-4 text-center text-slate-400">
                      No gateway configuration changes logged yet.
                    </td>
                  </tr>
                ) : (
                  auditHistory.map((h) => (
                    <tr key={h.id}>
                      <td className="py-2 pr-3 whitespace-nowrap">{formatDateTime(h.createdAt)}</td>
                      <td className="py-2 pr-3 font-semibold">{h.adminName}</td>
                      <td className="py-2 pr-3">
                        <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-bold text-[10px]">
                          {h.action}
                        </span>
                      </td>
                      <td className="py-2 pr-3">{h.settingName}</td>
                      <td className="py-2 text-slate-600 dark:text-slate-300">{h.changeReason || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {logs.length > 0 && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
              <h5 className="font-bold text-[11px] text-slate-500 mb-2">Recent Gateway Runtime Events ({logs.slice(0, 10).length})</h5>
              <div className="space-y-1 max-h-48 overflow-y-auto text-[11px]">
                {logs.slice(0, 10).map((lg) => (
                  <div key={lg.id} className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                    <span>
                      <strong>{lg.provider}</strong> · {lg.eventType} ·{' '}
                      <span className="text-slate-500">{lg.payloadSummary || lg.errorMessage || lg.status}</span>
                    </span>
                    <span className="text-[10px] text-slate-400">{formatDateTime(lg.createdAt)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <SensitiveConfirmModal state={confirmState} onClose={() => setConfirmState(null)} />
    </div>
  );
};

// ============================================================================
// 2. QR CODE MANAGEMENT PANEL
// ============================================================================
interface QrFormState {
  id?: string;
  mode: 'CREATE' | 'EDIT' | 'REPLACE';
  title: string;
  upiId: string;
  merchantName: string;
  sourceType: 'UPLOADED_IMAGE' | 'GENERATED_UPI';
  qrImageDataUrl: string;
  instructions: string;
  linkedBankAccountId: string;
  isActive: boolean;
  isDefault: boolean;
  showToShopkeeper: boolean;
  showOnPaymentPage: boolean;
  showOnReceipt: boolean;
  showOnInvoice: boolean;
}

const emptyQrForm = (): QrFormState => ({
  mode: 'CREATE',
  title: '',
  upiId: '',
  merchantName: 'Monika Industries',
  sourceType: 'GENERATED_UPI',
  qrImageDataUrl: '',
  instructions: 'Scan & Pay using any UPI app (PhonePe / GPay / Paytm), then submit UTR for Admin/Biller verification.',
  linkedBankAccountId: '',
  isActive: true,
  isDefault: false,
  showToShopkeeper: true,
  showOnPaymentPage: true,
  showOnReceipt: true,
  showOnInvoice: false,
});

export const QrCodeManagementPanel: React.FC<{
  onChanged?: () => void;
}> = ({ onChanged }) => {
  const [activeQrs, setActiveQrs] = useState<PaymentQrConfigRecord[]>([]);
  const [archivedQrs, setArchivedQrs] = useState<PaymentQrConfigRecord[]>([]);
  const [banks, setBanks] = useState<BankAccountConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [showArchive, setShowArchive] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [form, setForm] = useState<QrFormState | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [confirmState, setConfirmState] = useState<SensitiveConfirmState | null>(null);

  const loadQrs = async () => {
    setLoading(true);
    try {
      const [qrData, bankData] = await Promise.all([
        erpApiFetch<{ qrCodes: PaymentQrConfigRecord[]; history: PaymentQrConfigRecord[] }>(
          '/api/admin/business-config/qr-codes'
        ),
        erpApiFetch<{ bankAccounts: BankAccountConfig[] }>('/api/admin/business-config/bank-accounts'),
      ]);
      setActiveQrs(qrData.qrCodes || []);
      setArchivedQrs(qrData.history || []);
      setBanks(bankData.bankAccounts || []);
    } catch (e) {
      setBanner({ type: 'err', msg: e instanceof Error ? e.message : 'Failed to load QR codes.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadQrs();
  }, []);

  // Generate live preview before saving
  useEffect(() => {
    let cancelled = false;
    if (!form) {
      setPreviewUrl('');
      return;
    }
    if (form.sourceType === 'UPLOADED_IMAGE') {
      setPreviewUrl(form.qrImageDataUrl || '');
      return;
    }
    if (form.upiId.includes('@')) {
      const uri = `upi://pay?pa=${encodeURIComponent(form.upiId.trim())}&pn=${encodeURIComponent(
        form.merchantName.trim() || 'Monika Industries'
      )}&tn=${encodeURIComponent(form.title.trim() || 'Payment')}&cu=INR`;
      QRCode.toDataURL(uri, { width: 320, margin: 2, errorCorrectionLevel: 'H' })
        .then((url) => {
          if (!cancelled) setPreviewUrl(url);
        })
        .catch(() => {
          if (!cancelled) setPreviewUrl('');
        });
    } else {
      setPreviewUrl('');
    }
    return () => {
      cancelled = true;
    };
  }, [form?.sourceType, form?.qrImageDataUrl, form?.upiId, form?.merchantName, form?.title]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !form) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setBanner({ type: 'err', msg: 'Only PNG, JPG, or WEBP QR images are supported.' });
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setBanner({ type: 'err', msg: 'QR image must be under 3 MB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setForm({ ...form, sourceType: 'UPLOADED_IMAGE', qrImageDataUrl: String(reader.result || '') });
    };
    reader.readAsDataURL(file);
  };

  const submitQr = async (currentForm: QrFormState, changeReason: string) => {
    setSaving(true);
    setBanner(null);
    try {
      const payload = {
        displayTitle: currentForm.title,
        upiId: currentForm.upiId,
        merchantName: currentForm.merchantName,
        generateFromUpi: currentForm.sourceType === 'GENERATED_UPI',
        qrImageDataUrl: currentForm.sourceType === 'UPLOADED_IMAGE' ? currentForm.qrImageDataUrl : undefined,
        instructions: currentForm.instructions,
        linkedBankAccountId: currentForm.linkedBankAccountId || undefined,
        isActive: currentForm.isActive,
        isDefault: currentForm.isDefault,
        showToShopkeeper: currentForm.showToShopkeeper,
        showOnPaymentPage: currentForm.showOnPaymentPage,
        showOnReceipt: currentForm.showOnReceipt,
        showOnInvoice: currentForm.showOnInvoice,
        confirmed: true,
        changeReason,
      };
      if (currentForm.mode === 'REPLACE' && currentForm.id) {
        await erpApiFetch(`/api/admin/business-config/qr-codes/${encodeURIComponent(currentForm.id)}/replace`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setBanner({ type: 'ok', msg: 'QR code replaced! Previous QR has been archived in history and new QR is now active.' });
      } else if (currentForm.mode === 'EDIT' && currentForm.id) {
        await erpApiFetch(`/api/admin/business-config/qr-codes/${encodeURIComponent(currentForm.id)}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setBanner({ type: 'ok', msg: 'QR code settings updated.' });
      } else {
        await erpApiFetch('/api/admin/business-config/qr-codes', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setBanner({ type: 'ok', msg: 'New payment QR code added.' });
      }
      setForm(null);
      await loadQrs();
      onChanged?.();
    } catch (e) {
      setBanner({ type: 'err', msg: e instanceof Error ? e.message : 'Failed to save QR code.' });
    } finally {
      setSaving(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    if (form.mode === 'REPLACE') {
      setConfirmState({
        title: 'Confirm QR Code Replacement',
        description: `Replacing "${form.title}" will archive the existing QR in history and immediately display the new QR across enabled portals.`,
        impactNote: 'Inactive/archived QR codes are automatically hidden from Shopkeeper and Biller payment pages.',
        confirmLabel: 'Archive Old & Activate New QR',
        onConfirm: async (reason) => {
          await submitQr(form, reason);
        },
      });
    } else {
      void submitQr(form, form.mode === 'EDIT' ? 'Updated QR code settings' : 'Added payment QR code');
    }
  };

  const handleToggleActive = async (qr: PaymentQrConfigRecord) => {
    try {
      await erpApiFetch(`/api/admin/business-config/qr-codes/${encodeURIComponent(qr.id)}/toggle-status`, {
        method: 'POST',
        body: JSON.stringify({ isActive: !qr.isActive, changeReason: `Toggled QR ${qr.displayTitle}` }),
      });
      setBanner({ type: 'ok', msg: `QR "${qr.displayTitle}" ${!qr.isActive ? 'activated' : 'deactivated'}.` });
      await loadQrs();
      onChanged?.();
    } catch (e) {
      setBanner({ type: 'err', msg: e instanceof Error ? e.message : 'Failed to update QR status.' });
    }
  };

  const handleSetDefault = async (qr: PaymentQrConfigRecord) => {
    try {
      await erpApiFetch(`/api/admin/business-config/qr-codes/${encodeURIComponent(qr.id)}/set-default`, {
        method: 'POST',
        body: JSON.stringify({ changeReason: `Set default QR to ${qr.displayTitle}` }),
      });
      setBanner({ type: 'ok', msg: `"${qr.displayTitle}" set as default QR.` });
      await loadQrs();
      onChanged?.();
    } catch (e) {
      setBanner({ type: 'err', msg: e instanceof Error ? e.message : 'Failed to set default QR.' });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
        <div>
          <h3 className="font-bold text-base text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <QrCode className="w-5 h-5 text-emerald-600" />
            Payment QR Code Management
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Upload crisp PNG/JPG/WEBP QR images or auto-generate from UPI ID. Control visibility across Shopkeeper, Payment Page, Receipts, and Invoices.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowArchive((v) => !v)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            Previous QR History ({archivedQrs.length})
          </button>
          <button
            type="button"
            onClick={() => setForm(emptyQrForm())}
            className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add New QR
          </button>
        </div>
      </div>

      <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
        <ShieldCheck className="w-4 h-4 shrink-0 text-amber-600" />
        <span>
          <strong>Payment Verification Rule:</strong> Static QR codes never automatically confirm payment receipt. Shopkeepers submit UTR/reference after scanning, and Admin/Biller verification is required before updating ledger balances.
        </span>
      </div>

      {banner && (
        <div
          className={`p-3 rounded-xl text-xs font-semibold flex items-center justify-between border ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span>{banner.msg}</span>
          <button type="button" onClick={() => setBanner(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
          Loading QR codes...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {activeQrs.map((qr) => (
            <div
              key={qr.id}
              className={`bg-white dark:bg-slate-900 rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                qr.isDefault && qr.isActive
                  ? 'border-emerald-500 ring-1 ring-emerald-500/30'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm text-slate-900 dark:text-slate-100">{qr.displayTitle}</div>
                    <div className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">{qr.upiId}</div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    {qr.isDefault && (
                      <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">DEFAULT</span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        qr.isActive
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {qr.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-3 flex items-center justify-center">
                  {qr.qrImageUrl ? (
                    <img
                      src={qr.qrImageUrl}
                      alt={qr.displayTitle}
                      className="w-40 h-40 object-contain"
                    />
                  ) : (
                    <div className="w-40 h-40 flex items-center justify-center text-xs text-slate-400">No QR Image</div>
                  )}
                </div>

                <div className="flex flex-wrap gap-1 text-[10px] font-semibold">
                  {qr.showToShopkeeper && <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700">Shopkeeper</span>}
                  {qr.showOnPaymentPage && <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">Payment Page</span>}
                  {qr.showOnReceipt && <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-700">Receipt</span>}
                  {qr.showOnInvoice && <span className="px-2 py-0.5 rounded bg-purple-50 text-purple-700">Invoice</span>}
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600">v{qr.version}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      id: qr.id,
                      mode: 'EDIT',
                      title: qr.displayTitle,
                      upiId: qr.upiId,
                      merchantName: qr.merchantName,
                      sourceType: qr.qrImageUrl?.startsWith('/uploads/') ? 'UPLOADED_IMAGE' : 'GENERATED_UPI',
                      qrImageDataUrl: qr.qrImageUrl || '',
                      instructions: qr.instructions || '',
                      linkedBankAccountId: qr.linkedBankAccountId || '',
                      isActive: qr.isActive,
                      isDefault: qr.isDefault,
                      showToShopkeeper: qr.showToShopkeeper,
                      showOnPaymentPage: qr.showOnPaymentPage,
                      showOnReceipt: qr.showOnReceipt,
                      showOnInvoice: qr.showOnInvoice,
                    })
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold cursor-pointer"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      id: qr.id,
                      mode: 'REPLACE',
                      title: qr.displayTitle,
                      upiId: qr.upiId,
                      merchantName: qr.merchantName,
                      sourceType: 'GENERATED_UPI',
                      qrImageDataUrl: '',
                      instructions: qr.instructions || '',
                      linkedBankAccountId: qr.linkedBankAccountId || '',
                      isActive: true,
                      isDefault: qr.isDefault,
                      showToShopkeeper: qr.showToShopkeeper,
                      showOnPaymentPage: qr.showOnPaymentPage,
                      showOnReceipt: qr.showOnReceipt,
                      showOnInvoice: qr.showOnInvoice,
                    })
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-800 hover:bg-amber-100 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" /> Replace QR
                </button>
                {qr.isActive && !qr.isDefault && (
                  <button
                    type="button"
                    onClick={() => handleSetDefault(qr)}
                    className="px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-[11px] font-bold cursor-pointer"
                  >
                    Set Default
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleToggleActive(qr)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ml-auto cursor-pointer ${
                    qr.isActive ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {qr.isActive ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Archived QR History */}
      {showArchive && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <h4 className="font-bold text-xs uppercase tracking-wider text-slate-500">
            Previous / Replaced QR Code Archive ({archivedQrs.length})
          </h4>
          {archivedQrs.length === 0 ? (
            <p className="text-xs text-slate-400">No archived QR codes yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {archivedQrs.map((qr) => (
                <div key={qr.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-xs flex items-center gap-3">
                  {qr.qrImageUrl && (
                    <img src={qr.qrImageUrl} alt={qr.displayTitle} className="w-16 h-16 object-contain bg-white rounded-lg p-1 border opacity-75" />
                  )}
                  <div className="min-w-0">
                    <div className="font-bold truncate">{qr.displayTitle} (v{qr.version})</div>
                    <div className="font-mono text-[10px] text-slate-500 truncate">{qr.upiId}</div>
                    <div className="text-[10px] text-amber-700 mt-1">
                      Archived: {formatDateTime(qr.replacedAt || qr.updatedAt)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add / Edit / Replace QR Modal */}
      {form && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleFormSubmit}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-2xl my-8 overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h4 className="font-bold text-sm">
                {form.mode === 'REPLACE'
                  ? 'Replace Existing QR Code (Archives Previous Version)'
                  : form.mode === 'EDIT'
                  ? 'Edit QR Code Settings'
                  : 'Add New Payment QR Code'}
              </h4>
              <button type="button" onClick={() => setForm(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs max-h-[72vh] overflow-y-auto">
              <div className="md:col-span-2 space-y-3">
                <div>
                  <label className="block font-semibold mb-1">QR Display Title *</label>
                  <input
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="e.g. Monika Industries Official SBI QR"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold mb-1">UPI ID (VPA) *</label>
                    <input
                      required
                      value={form.upiId}
                      onChange={(e) => setForm({ ...form, upiId: e.target.value })}
                      placeholder="monikaindustries@sbi"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Payee Name</label>
                    <input
                      value={form.merchantName}
                      onChange={(e) => setForm({ ...form, merchantName: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold mb-1">QR Source Mode</label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, sourceType: 'GENERATED_UPI' })}
                      className={`flex-1 py-2 px-3 rounded-lg border font-semibold cursor-pointer ${
                        form.sourceType === 'GENERATED_UPI'
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      Auto-Generate from UPI ID
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, sourceType: 'UPLOADED_IMAGE' })}
                      className={`flex-1 py-2 px-3 rounded-lg border font-semibold cursor-pointer ${
                        form.sourceType === 'UPLOADED_IMAGE'
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      Upload QR Image (PNG/JPG/WEBP)
                    </button>
                  </div>
                </div>

                {form.sourceType === 'UPLOADED_IMAGE' && (
                  <div>
                    <label className="block font-semibold mb-1">Upload High-Res QR Image *</label>
                    <label className="flex items-center justify-center gap-2 p-3 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl cursor-pointer hover:border-emerald-500">
                      <Upload className="w-4 h-4 text-emerald-600" />
                      <span>Choose PNG / JPG / WEBP image (max 3 MB)</span>
                      <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleFileChange} />
                    </label>
                  </div>
                )}

                <div>
                  <label className="block font-semibold mb-1">Linked Bank Account (Optional)</label>
                  <select
                    value={form.linkedBankAccountId}
                    onChange={(e) => setForm({ ...form, linkedBankAccountId: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">— None —</option>
                    {banks.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.displayName} ({b.bankName} · {b.ifscCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Display Instructions</label>
                  <textarea
                    rows={2}
                    value={form.instructions}
                    onChange={(e) => setForm({ ...form, instructions: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 space-y-2">
                  <div className="font-bold text-[11px] text-slate-600 dark:text-slate-300">Visibility Placement Controls</div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.showToShopkeeper}
                        onChange={(e) => setForm({ ...form, showToShopkeeper: e.target.checked })}
                      />
                      Show to Shopkeeper Portal
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.showOnPaymentPage}
                        onChange={(e) => setForm({ ...form, showOnPaymentPage: e.target.checked })}
                      />
                      Show on Payment Page
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.showOnReceipt}
                        onChange={(e) => setForm({ ...form, showOnReceipt: e.target.checked })}
                      />
                      Show on Receipt
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.showOnInvoice}
                        onChange={(e) => setForm({ ...form, showOnInvoice: e.target.checked })}
                      />
                      Show on Invoice
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer font-semibold">
                      <input
                        type="checkbox"
                        checked={form.isActive}
                        onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                      />
                      Active QR
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer font-semibold">
                      <input
                        type="checkbox"
                        checked={form.isDefault}
                        onChange={(e) => setForm({ ...form, isDefault: e.target.checked })}
                      />
                      Default QR
                    </label>
                  </div>
                </div>
              </div>

              {/* Live Preview Column */}
              <div className="flex flex-col items-center justify-start bg-slate-50 dark:bg-slate-800/40 rounded-xl p-4 border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">Live QR Preview</div>
                <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs">
                  {previewUrl ? (
                    <img src={previewUrl} alt="QR Preview" className="w-44 h-44 object-contain" />
                  ) : (
                    <div className="w-44 h-44 flex items-center justify-center text-center text-[11px] text-slate-400 px-3">
                      {form.sourceType === 'UPLOADED_IMAGE'
                        ? 'Upload a PNG/JPG/WEBP QR image to preview'
                        : 'Enter a valid UPI ID (e.g. firm@sbi) to preview'}
                    </div>
                  )}
                </div>
                <div className="mt-2 text-center">
                  <div className="font-bold text-xs">{form.title || 'QR Display Title'}</div>
                  <div className="font-mono text-[10px] text-emerald-700">{form.upiId || 'upi@bank'}</div>
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button type="button" onClick={() => setForm(null)} className="px-3.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer">
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                {saving ? 'Saving...' : form.mode === 'REPLACE' ? 'Proceed to Replace QR' : 'Save QR Code'}
              </button>
            </div>
          </form>
        </div>
      )}

      <SensitiveConfirmModal state={confirmState} onClose={() => setConfirmState(null)} />
    </div>
  );
};

// ============================================================================
// 3. BANK ACCOUNT DISPLAY SETTINGS PANEL
// ============================================================================
interface BankFormState {
  id?: string;
  accountName: string;
  bankName: string;
  accountHolderName: string;
  accountNumber: string;
  confirmAccountNumber: string;
  ifscCode: string;
  branchName: string;
  accountType: 'CURRENT' | 'SAVINGS' | 'OD_CC';
  upiId: string;
  displayInstructions: string;
  accountNumberVisibility: BankAccountNumberVisibility;
  isActive: boolean;
  isDefault: boolean;
  showOnShopkeeperPayment: boolean;
  showOnShopkeeperDashboard: boolean;
  showOnPaymentInstructions: boolean;
  showOnReceipt: boolean;
  showOnInvoice: boolean;
  showOnAuthorizedPortals: boolean;
}

const emptyBankForm = (): BankFormState => ({
  accountName: '',
  bankName: '',
  accountHolderName: 'MONIKA INDUSTRIES',
  accountNumber: '',
  confirmAccountNumber: '',
  ifscCode: '',
  branchName: '',
  accountType: 'CURRENT',
  upiId: '',
  displayInstructions: 'Transfer via NEFT / RTGS / IMPS and submit UTR reference for verification.',
  accountNumberVisibility: 'MASKED',
  isActive: true,
  isDefault: false,
  showOnShopkeeperPayment: true,
  showOnShopkeeperDashboard: false,
  showOnPaymentInstructions: true,
  showOnReceipt: true,
  showOnInvoice: false,
  showOnAuthorizedPortals: true,
});

export const BankAccountDisplayPanel: React.FC<{
  onChanged?: () => void;
}> = ({ onChanged }) => {
  const [accounts, setAccounts] = useState<BankAccountConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [form, setForm] = useState<BankFormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmState, setConfirmState] = useState<SensitiveConfirmState | null>(null);

  const loadBanks = async () => {
    setLoading(true);
    try {
      const data = await erpApiFetch<{ bankAccounts: BankAccountConfig[] }>('/api/admin/business-config/bank-accounts');
      setAccounts(data.bankAccounts || []);
    } catch (e) {
      setBanner({ type: 'err', msg: e instanceof Error ? e.message : 'Failed to load bank accounts.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadBanks();
  }, []);

  const executeSaveBank = async (f: BankFormState, reason: string) => {
    setSaving(true);
    setBanner(null);
    try {
      const payload = {
        ...f,
        displayName: f.accountName,
        isPrimary: f.isDefault,
        confirmed: true,
        changeReason: reason,
      };
      if (f.id) {
        await erpApiFetch(`/api/admin/business-config/bank-accounts/${encodeURIComponent(f.id)}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setBanner({ type: 'ok', msg: `Bank account "${f.accountName}" updated.` });
      } else {
        await erpApiFetch('/api/admin/business-config/bank-accounts', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setBanner({ type: 'ok', msg: `Bank account "${f.accountName}" added.` });
      }
      setForm(null);
      await loadBanks();
      onChanged?.();
    } catch (e) {
      setBanner({ type: 'err', msg: e instanceof Error ? e.message : 'Failed to save bank account.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    if (form.id) {
      setConfirmState({
        title: 'Confirm Bank Account Display Update',
        description: `Save changes to "${form.accountName}" (${form.bankName}) with visibility mode ${form.accountNumberVisibility}.`,
        impactNote: 'Account number masking/hiding and placement settings are enforced server-side across all authorized portals immediately.',
        confirmLabel: 'Confirm & Update Bank Account',
        onConfirm: async (reason) => {
          await executeSaveBank(form, reason);
        },
      });
    } else {
      void executeSaveBank(form, 'Added firm bank account');
    }
  };

  const handleReorder = async (index: number, direction: -1 | 1) => {
    const nextIdx = index + direction;
    if (nextIdx < 0 || nextIdx >= accounts.length) return;
    const copy = [...accounts];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, moved);
    setAccounts(copy);
    try {
      await erpApiFetch('/api/admin/business-config/bank-accounts/reorder', {
        method: 'POST',
        body: JSON.stringify({ orderedIds: copy.map((c) => c.id) }),
      });
      await loadBanks();
    } catch (e) {
      setBanner({ type: 'err', msg: e instanceof Error ? e.message : 'Reorder failed.' });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
        <div>
          <h3 className="font-bold text-base text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-indigo-600" />
            Bank Account Display Settings
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Control which firm bank accounts appear on Shopkeeper Payment Page, Dashboard, Receipts, Invoices, and Authorized Portals — with server-enforced Full / Masked / Hidden account number rules.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setForm(emptyBankForm())}
          className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Add Bank Account
        </button>
      </div>

      {banner && (
        <div
          className={`p-3 rounded-xl text-xs font-semibold flex items-center justify-between border ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span>{banner.msg}</span>
          <button type="button" onClick={() => setBanner(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 rounded-xl border">
          Loading bank accounts...
        </div>
      ) : (
        <div className="space-y-3">
          {accounts.map((acc, idx) => (
            <div
              key={acc.id}
              className={`bg-white dark:bg-slate-900 rounded-xl border p-4 space-y-3 ${
                acc.isPrimary && acc.isActive ? 'border-indigo-500 ring-1 ring-indigo-500/30' : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-sm">{acc.displayName}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold">
                      {acc.bankName} · {acc.accountType}
                    </span>
                    {acc.isPrimary && (
                      <span className="px-2 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-bold">DEFAULT</span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        acc.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {acc.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold flex items-center gap-1">
                      {acc.accountNumberVisibility === 'HIDDEN' ? (
                        <EyeOff className="w-3 h-3" />
                      ) : (
                        <Eye className="w-3 h-3" />
                      )}
                      A/c Visibility: {acc.accountNumberVisibility || 'FULL'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    Holder: <strong>{acc.accountHolderName}</strong> · A/c: <span className="font-mono font-bold">{acc.accountNumber}</span> · IFSC: <span className="font-mono font-bold">{acc.ifscCode}</span> · Branch: {acc.branchName}
                  </div>
                  {acc.upiId && <div className="text-[11px] text-emerald-700 font-mono mt-0.5">UPI: {acc.upiId}</div>}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => handleReorder(idx, -1)}
                    title="Move Up"
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === accounts.length - 1}
                    onClick={() => handleReorder(idx, 1)}
                    title="Move Down"
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold">
                {acc.showOnShopkeeperPayment && <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700">Shopkeeper Payment Page</span>}
                {acc.showOnShopkeeperDashboard && <span className="px-2 py-0.5 rounded bg-cyan-50 text-cyan-700">Shopkeeper Dashboard</span>}
                {acc.showOnPaymentInstructions && <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">Payment Instructions</span>}
                {acc.showOnReceipt && <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-700">Receipt</span>}
                {acc.showOnInvoice && <span className="px-2 py-0.5 rounded bg-purple-50 text-purple-700">Invoice</span>}
                {acc.showOnAuthorizedPortals && <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">Authorized Portals</span>}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      id: acc.id,
                      accountName: acc.displayName,
                      bankName: acc.bankName,
                      accountHolderName: acc.accountHolderName,
                      accountNumber: acc.accountNumber,
                      confirmAccountNumber: acc.accountNumber,
                      ifscCode: acc.ifscCode,
                      branchName: acc.branchName,
                      accountType: acc.accountType,
                      upiId: acc.upiId || '',
                      displayInstructions: acc.displayInstructions || acc.remarks || '',
                      accountNumberVisibility: acc.accountNumberVisibility || 'FULL',
                      isActive: acc.isActive,
                      isDefault: acc.isPrimary,
                      showOnShopkeeperPayment: acc.showOnShopkeeperPayment ?? acc.showToShopkeeper,
                      showOnShopkeeperDashboard: Boolean(acc.showOnShopkeeperDashboard),
                      showOnPaymentInstructions: acc.showOnPaymentInstructions !== false,
                      showOnReceipt: acc.showOnReceipt !== false,
                      showOnInvoice: Boolean(acc.showOnInvoice),
                      showOnAuthorizedPortals: acc.showOnAuthorizedPortals !== false,
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold cursor-pointer"
                >
                  Edit Display &amp; Details
                </button>
                {acc.isActive && !acc.isPrimary && (
                  <button
                    type="button"
                    onClick={async () => {
                      await erpApiFetch(`/api/admin/business-config/bank-accounts/${encodeURIComponent(acc.id)}/set-default`, {
                        method: 'POST',
                        body: JSON.stringify({ changeReason: `Set default bank to ${acc.displayName}` }),
                      });
                      await loadBanks();
                      onChanged?.();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-bold cursor-pointer"
                  >
                    Set as Default
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    await erpApiFetch(`/api/admin/business-config/bank-accounts/${encodeURIComponent(acc.id)}/toggle-status`, {
                      method: 'POST',
                      body: JSON.stringify({ isActive: !acc.isActive, changeReason: `Toggled bank ${acc.displayName}` }),
                    });
                    await loadBanks();
                    onChanged?.();
                  }}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold ml-auto cursor-pointer ${
                    acc.isActive ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {acc.isActive ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Bank Form Modal */}
      {form && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmit}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-2xl my-8 overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h4 className="font-bold text-sm">{form.id ? 'Edit Bank Account Display Settings' : 'Add Firm Bank Account'}</h4>
              <button type="button" onClick={() => setForm(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs max-h-[72vh] overflow-y-auto">
              <div>
                <label className="block font-semibold mb-1">Display Name *</label>
                <input
                  required
                  value={form.accountName}
                  onChange={(e) => setForm({ ...form, accountName: e.target.value })}
                  placeholder="e.g. SBI Main Collection Account"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Bank Name *</label>
                <input
                  required
                  value={form.bankName}
                  onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                  placeholder="State Bank of India"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Account Holder Name *</label>
                <input
                  required
                  value={form.accountHolderName}
                  onChange={(e) => setForm({ ...form, accountHolderName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Account Type *</label>
                <select
                  value={form.accountType}
                  onChange={(e) => setForm({ ...form, accountType: e.target.value as 'CURRENT' | 'SAVINGS' | 'OD_CC' })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="CURRENT">Current Account</option>
                  <option value="SAVINGS">Savings Account</option>
                  <option value="OD_CC">OD / CC Account</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Account Number *</label>
                <input
                  required
                  value={form.accountNumber}
                  onChange={(e) => setForm({ ...form, accountNumber: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Confirm Account Number *</label>
                <input
                  required
                  value={form.confirmAccountNumber}
                  onChange={(e) => setForm({ ...form, confirmAccountNumber: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">IFSC Code *</label>
                <input
                  required
                  value={form.ifscCode}
                  onChange={(e) => setForm({ ...form, ifscCode: e.target.value.toUpperCase() })}
                  placeholder="SBIN0001234"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono uppercase"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Branch Name *</label>
                <input
                  required
                  value={form.branchName}
                  onChange={(e) => setForm({ ...form, branchName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Optional UPI ID</label>
                <input
                  value={form.upiId}
                  onChange={(e) => setForm({ ...form, upiId: e.target.value })}
                  placeholder="monikaindustries@sbi"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Account Number Visibility (Server-Enforced) *</label>
                <select
                  value={form.accountNumberVisibility}
                  onChange={(e) => setForm({ ...form, accountNumberVisibility: e.target.value as BankAccountNumberVisibility })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold"
                >
                  <option value="FULL">Full Account Number</option>
                  <option value="MASKED">Masked (e.g. XXXXXXXX4421)</option>
                  <option value="HIDDEN">Hidden from Non-Admin Portals</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block font-semibold mb-1">Display Instructions</label>
                <textarea
                  rows={2}
                  value={form.displayInstructions}
                  onChange={(e) => setForm({ ...form, displayInstructions: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="md:col-span-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 space-y-2">
                <div className="font-bold text-[11px] text-slate-600 dark:text-slate-300">Display Placement Controls</div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.showOnShopkeeperPayment}
                      onChange={(e) => setForm({ ...form, showOnShopkeeperPayment: e.target.checked })}
                    />
                    Shopkeeper Payment Page
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.showOnShopkeeperDashboard}
                      onChange={(e) => setForm({ ...form, showOnShopkeeperDashboard: e.target.checked })}
                    />
                    Shopkeeper Dashboard
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.showOnPaymentInstructions}
                      onChange={(e) => setForm({ ...form, showOnPaymentInstructions: e.target.checked })}
                    />
                    Payment Instructions
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.showOnReceipt}
                      onChange={(e) => setForm({ ...form, showOnReceipt: e.target.checked })}
                    />
                    Payment Receipt
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.showOnInvoice}
                      onChange={(e) => setForm({ ...form, showOnInvoice: e.target.checked })}
                    />
                    Invoice (If Enabled)
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.showOnAuthorizedPortals}
                      onChange={(e) => setForm({ ...form, showOnAuthorizedPortals: e.target.checked })}
                    />
                    Other Authorized Portals (Biller/Salesman/Delivery)
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer font-semibold">
                    <input
                      type="checkbox"
                      checked={form.isActive}
                      onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                    />
                    Active Account
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer font-semibold">
                    <input
                      type="checkbox"
                      checked={form.isDefault}
                      onChange={(e) => setForm({ ...form, isDefault: e.target.checked })}
                    />
                    Default Account
                  </label>
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button type="button" onClick={() => setForm(null)} className="px-3.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer">
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Bank Account'}
              </button>
            </div>
          </form>
        </div>
      )}

      <SensitiveConfirmModal state={confirmState} onClose={() => setConfirmState(null)} />
    </div>
  );
};

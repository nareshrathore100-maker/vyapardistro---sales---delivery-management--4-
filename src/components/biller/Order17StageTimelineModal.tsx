import React, { useEffect, useState } from 'react';
import {
  X,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Lock,
  User,
  Package,
  Truck,
  IndianRupee,
  RefreshCw,
  FileText,
  ExternalLink,
} from 'lucide-react';
import { erpApiFetch, formatDateTime, formatInr } from '../../utils/erpApi';

interface StageItem {
  stageNo: number;
  key: string;
  title: string;
  status: 'COMPLETED' | 'IN_PROGRESS' | 'PENDING' | 'SKIPPED' | 'ISSUE';
  timestamp?: string | null;
  responsiblePerson?: string | null;
  previousStatus?: string | null;
  currentStatus?: string | null;
  reasonOrNotes?: string | null;
  proofUrl?: string | null;
  durationFromPrevMinutes?: number | null;
}

interface OrderTimelinePayload {
  orderId: string;
  orderNumber: string;
  invoiceNumber?: string;
  shopName: string;
  village: string;
  totalAmount?: number;
  orderSource?: string;
  billerName?: string;
  deliveryBoyName?: string;
  receiverName?: string;
  deliveryOtpVerified?: boolean;
  currentStatus: string;
  stuckAtStage: string;
  currentResponsiblePerson: string;
  packingOwnership?: {
    packerId?: string;
    packerName?: string;
    claimedAt?: string;
    isSelfPacked?: boolean;
    isLocked?: boolean;
    correctionRequired?: boolean;
    correctionRemarks?: string;
  };
  stages: StageItem[];
  correctionHistory?: Array<{
    timestamp: string;
    actorName: string;
    reason?: string;
    remarks?: string;
  }>;
  auditEvents?: Array<{
    id: string;
    timestamp: string;
    actorName: string;
    actorRole: string;
    actionType: string;
    targetTitle: string;
    description: string;
  }>;
  payments?: Array<{
    id: string;
    receiptNumber: string;
    amount: number;
    mode: string;
    status: string;
    chequeStatus?: string;
    collectorName?: string;
    verifiedByName?: string;
    timestamp: string;
  }>;
}

interface Props {
  orderId: string | null;
  onClose: () => void;
}

export const Order17StageTimelineModal: React.FC<Props> = ({ orderId, onClose }) => {
  const [data, setData] = useState<OrderTimelinePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!orderId) return;
    let active = true;
    setLoading(true);
    setError('');
    setData(null);
    erpApiFetch<OrderTimelinePayload>(`/api/biller/orders/${encodeURIComponent(orderId)}/timeline`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load order timeline');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [orderId]);

  if (!orderId) return null;

  const stages = Array.isArray(data?.stages) ? data.stages : [];
  const completedCount = stages.filter((s) => s.status === 'COMPLETED').length;
  const correctionHistory = Array.isArray(data?.correctionHistory) ? data.correctionHistory : [];
  const auditEvents = Array.isArray(data?.auditEvents) ? data.auditEvents : [];
  const payments = Array.isArray(data?.payments) ? data.payments : [];
  const statusLabel = (data?.currentStatus || 'UNKNOWN').replace(/_/g, ' ');
  const packingOwnership = data?.packingOwnership;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-3 sm:p-4">
      <div className="w-full max-w-4xl bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh] text-xs">
        <div className="px-4 py-3 bg-[#111C35] text-white flex items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-sm flex items-center gap-2 flex-wrap">
              <Package className="w-4 h-4 text-[#0F9D91]" />
              <span>17-Stage Order Lifecycle Timeline</span>
              {data?.orderNumber && (
                <span className="px-2 py-0.5 rounded bg-white/15 font-mono text-[11px]">
                  {data.orderNumber}
                </span>
              )}
            </h3>
            {data && (
              <p className="text-slate-300 text-[11px] mt-0.5">
                {data.shopName || 'Shop'}
                {data.village ? ` · ${data.village}` : ''}
                {typeof data.totalAmount === 'number' && data.totalAmount > 0 ? ` · ${formatInr(data.totalAmount)}` : ''}
                {data.invoiceNumber ? ` · BUSY Bill: ${data.invoiceNumber}` : ''}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4 bg-[#F5F7FB] flex-1">
          {loading && (
            <div className="py-12 text-center text-slate-500 flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-[#315FEA]" />
              Loading full 17-stage order tracking timeline...
            </div>
          )}
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-medium">
              {error}
            </div>
          )}

          {data && !loading && (
            <>
              {/* Top Summary Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="bg-white rounded-lg border border-slate-200 p-2.5">
                  <div className="text-[11px] text-slate-500">Current Stage</div>
                  <div className="font-bold text-[#18243A] mt-0.5">{statusLabel}</div>
                  <div className="text-[10px] text-[#0F9D91] font-semibold mt-0.5">
                    {completedCount} / {stages.length} stages completed
                  </div>
                </div>
                <div className="bg-white rounded-lg border border-slate-200 p-2.5">
                  <div className="text-[11px] text-slate-500">Packing Ownership Lock</div>
                  {packingOwnership?.isLocked ? (
                    <div className="mt-0.5">
                      <span className="inline-flex items-center gap-1 font-bold text-blue-700">
                        <Lock className="w-3 h-3" /> {packingOwnership.packerName || 'Locked'}
                      </span>
                      <div className="text-[10px] text-slate-500">
                        {packingOwnership.isSelfPacked
                          ? 'Self-Packed'
                          : packingOwnership.correctionRequired
                          ? 'Correction Required'
                          : 'Locked to Packer'}
                      </div>
                    </div>
                  ) : (
                    <div className="font-semibold text-slate-700 mt-0.5">
                      {packingOwnership?.packerName || 'Unclaimed / Released'}
                    </div>
                  )}
                </div>
                <div className="bg-white rounded-lg border border-slate-200 p-2.5">
                  <div className="text-[11px] text-slate-500">Delivery & Receiver</div>
                  <div className="font-bold text-[#18243A] mt-0.5">
                    {data.deliveryBoyName || 'Not Assigned'}
                  </div>
                  <div className="text-[10px] text-slate-600">
                    Receiver: {data.receiverName || (data.currentStatus === 'DELIVERED' ? 'Pending Record' : 'Awaiting Delivery')}
                  </div>
                </div>
                <div className="bg-white rounded-lg border border-slate-200 p-2.5">
                  <div className="text-[11px] text-slate-500">Next Action / Owner</div>
                  <div className="font-bold text-[#18243A] mt-0.5 truncate" title={data.stuckAtStage}>
                    {data.stuckAtStage || 'Completed'}
                  </div>
                  <div className="text-[10px] text-slate-600 truncate">
                    Owner: {data.currentResponsiblePerson || data.billerName || 'Billing Desk'}
                  </div>
                </div>
              </div>

              {/* 17-Stage Vertical Stepper */}
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <h4 className="font-bold text-[#18243A] mb-3 flex items-center gap-1.5 text-xs uppercase tracking-wide">
                  <Truck className="w-3.5 h-3.5 text-[#315FEA]" />
                  Chronological 17-Stage Progression
                </h4>
                <div className="space-y-2">
                  {stages.map((st) => {
                    const isCompleted = st.status === 'COMPLETED';
                    const isInProgress = st.status === 'IN_PROGRESS';
                    const isIssue = st.status === 'ISSUE';
                    const isSkipped = st.status === 'SKIPPED';
                    return (
                      <div
                        key={st.key || st.stageNo}
                        className={`flex items-start gap-3 p-2.5 rounded-lg border transition-colors ${
                          isIssue
                            ? 'bg-rose-50/70 border-rose-300'
                            : isInProgress
                            ? 'bg-blue-50/70 border-[#315FEA]'
                            : isCompleted
                            ? 'bg-emerald-50/30 border-emerald-200/80'
                            : isSkipped
                            ? 'bg-slate-50/40 border-slate-200/50 opacity-60'
                            : 'bg-slate-50/60 border-slate-200/70 opacity-75'
                        }`}
                      >
                        <div
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 mt-0.5 ${
                            isIssue
                              ? 'bg-rose-600 text-white'
                              : isInProgress
                              ? 'bg-[#315FEA] text-white'
                              : isCompleted
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-200 text-slate-500'
                          }`}
                        >
                          {isIssue ? (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          ) : isCompleted ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            st.stageNo
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="font-bold text-[#18243A] flex items-center gap-1.5 flex-wrap">
                              <span>{st.title}</span>
                              {isInProgress && (
                                <span className="px-1.5 py-0.5 rounded bg-[#315FEA] text-white text-[10px] font-semibold">
                                  IN PROGRESS
                                </span>
                              )}
                              {isIssue && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-semibold">
                                  ATTENTION
                                </span>
                              )}
                              {isSkipped && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px] font-semibold">
                                  N/A
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500">
                              {typeof st.durationFromPrevMinutes === 'number' && st.durationFromPrevMinutes >= 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                                  +{st.durationFromPrevMinutes < 60
                                    ? `${st.durationFromPrevMinutes}m`
                                    : `${Math.floor(st.durationFromPrevMinutes / 60)}h ${st.durationFromPrevMinutes % 60}m`}
                                </span>
                              )}
                              {st.timestamp ? (
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3" />
                                  {formatDateTime(st.timestamp)}
                                </span>
                              ) : (
                                <span className="text-slate-400">{isSkipped ? 'Skipped' : 'Pending'}</span>
                              )}
                            </div>
                          </div>
                          {(st.responsiblePerson || st.previousStatus || st.currentStatus || st.reasonOrNotes || st.proofUrl) && (
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                              {st.responsiblePerson && st.responsiblePerson !== '-' && (
                                <span className="inline-flex items-center gap-1">
                                  <User className="w-3 h-3 text-slate-400" />
                                  <strong>{st.responsiblePerson}</strong>
                                </span>
                              )}
                              {st.previousStatus && st.currentStatus && (
                                <span className="text-slate-500">
                                  Status: <span className="font-mono">{st.previousStatus}</span> →{' '}
                                  <span className="font-mono font-semibold text-slate-800">{st.currentStatus}</span>
                                </span>
                              )}
                              {!st.previousStatus && st.currentStatus && st.currentStatus !== 'PENDING' && st.currentStatus !== 'NOT_APPLICABLE' && (
                                <span className="font-mono text-slate-700 font-semibold">{st.currentStatus}</span>
                              )}
                              {st.reasonOrNotes && (
                                <span className={isIssue ? 'text-rose-700 font-semibold' : 'text-slate-700'}>
                                  {st.reasonOrNotes}
                                </span>
                              )}
                              {st.proofUrl && (
                                <a
                                  href={st.proofUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-[#315FEA] hover:underline font-semibold"
                                >
                                  <ExternalLink className="w-3 h-3" /> View Proof
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Linked Payments */}
              {payments.length > 0 && (
                <div className="bg-white rounded-xl border border-emerald-200 p-3.5">
                  <h5 className="font-bold text-emerald-900 mb-2 flex items-center gap-1.5">
                    <IndianRupee className="w-3.5 h-3.5 text-emerald-600" />
                    Linked Payments & Receipts ({payments.length})
                  </h5>
                  <div className="space-y-1.5">
                    {payments.map((p) => (
                      <div key={p.id} className="p-2 rounded bg-emerald-50/50 border border-emerald-100 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono font-bold text-slate-900">{p.receiptNumber}</span>
                          <span className="ml-2 font-bold text-emerald-800">{formatInr(p.amount)}</span>
                          <span className="ml-2 text-slate-600">{p.mode}</span>
                          {p.collectorName && <span className="ml-2 text-slate-500">by {p.collectorName}</span>}
                        </div>
                        <div className="flex items-center gap-2 text-[11px]">
                          <span className="px-1.5 py-0.5 rounded bg-white border border-emerald-200 font-semibold text-emerald-800">
                            {p.status}
                          </span>
                          <span className="font-mono text-slate-500">{formatDateTime(p.timestamp)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Correction History & Detailed Audit Trail */}
              {(correctionHistory.length > 0 || auditEvents.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {correctionHistory.length > 0 && (
                    <div className="bg-white rounded-xl border border-purple-200 p-3.5">
                      <h5 className="font-bold text-purple-900 mb-2 flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5" />
                        Packing-to-Billing Correction History ({correctionHistory.length})
                      </h5>
                      <div className="space-y-2 max-h-44 overflow-y-auto">
                        {correctionHistory.map((c, idx) => (
                          <div key={idx} className="p-2 rounded bg-purple-50/70 border border-purple-100">
                            <div className="flex justify-between text-[11px]">
                              <span className="font-bold text-purple-950">{c.actorName}</span>
                              <span className="font-mono text-slate-500">{formatDateTime(c.timestamp)}</span>
                            </div>
                            <p className="text-slate-700 mt-0.5">{c.reason || c.remarks || 'Returned for correction'}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {auditEvents.length > 0 && (
                    <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                      <h5 className="font-bold text-[#18243A] mb-2 flex items-center gap-1.5">
                        <IndianRupee className="w-3.5 h-3.5 text-[#0F9D91]" />
                        Linked Audit Events ({auditEvents.length})
                      </h5>
                      <div className="space-y-1.5 max-h-44 overflow-y-auto">
                        {auditEvents.map((ev) => (
                          <div key={ev.id} className="p-2 rounded bg-slate-50 border border-slate-100">
                            <div className="flex justify-between gap-2">
                              <span className="font-semibold text-slate-900 truncate">{ev.targetTitle}</span>
                              <span className="font-mono text-[10px] text-slate-500 shrink-0">
                                {formatDateTime(ev.timestamp)}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600 mt-0.5">
                              {ev.actorName} ({ev.actorRole}) · {ev.description}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-4 py-2.5 bg-white border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[#111C35] text-white font-semibold hover:bg-slate-800 cursor-pointer"
          >
            Close Timeline
          </button>
        </div>
      </div>
    </div>
  );
};

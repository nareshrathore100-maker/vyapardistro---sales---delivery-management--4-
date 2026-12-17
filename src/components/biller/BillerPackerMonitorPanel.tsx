import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  Clock,
  Forward,
  History,
  Package,
  PackageCheck,
  PauseCircle,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Order } from '../../types';

interface BillerPackerMonitorPanelProps {
  onOpenSelfPackModal?: (order: Order) => void;
  onOpenOrderDetail?: (order: Order) => void;
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
  canSelfPack?: boolean;
  canReassign?: boolean;
  initialStatusFilter?: 'ALL' | 'ACTIVE' | 'HOLD' | 'FORWARDED' | 'CORRECTION' | 'COMPLETED' | 'OVERDUE_48H';
}

const getPackingElapsedHours = (o: Order): number => {
  const refIso =
    (o.packingHoldInfo && !o.packingHoldInfo.resumedAt ? o.packingHoldInfo.heldAt : undefined) ||
    o.packingStartedAt ||
    o.packingClaimedAt ||
    o.createdAt;
  if (!refIso) return 0;
  const ms = new Date(refIso).getTime();
  if (Number.isNaN(ms)) return 0;
  return Math.max(0, Math.floor((Date.now() - ms) / 3600000));
};

const isOrderOverdue48h = (o: Order): boolean => {
  if (isOrderCompletedPacking(o) || o.status === 'CANCELLED') return false;
  return getPackingElapsedHours(o) >= 48;
};

type BucketKey =
  | 'AVAILABLE'
  | 'ACTIVE'
  | 'HOLD'
  | 'FORWARDED'
  | 'CORRECTION'
  | 'COMPLETED';

const formatTime = (iso?: string) => {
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

const computePackingProgress = (o: Order): number => {
  if (
    o.status === 'PACKED' ||
    o.status === 'BILLED_DISPATCHED' ||
    o.status === 'BILLING_IN_PROGRESS' ||
    o.status === 'DELIVERY_SCHEDULED' ||
    o.status === 'OUT_FOR_DELIVERY' ||
    o.status === 'DELIVERED'
  ) {
    return 100;
  }
  const draft = o.packingProgressDraft as Record<string, any> | undefined;
  if (draft && typeof draft.progressPercent === 'number') {
    return Math.min(100, Math.max(0, Math.round(draft.progressPercent)));
  }
  const items = o.items || [];
  if (items.length === 0) return 0;
  const confirmedCount = items.filter((it) => {
    const rec = it as unknown as Record<string, unknown>;
    return Boolean(rec.isPacked || rec.packedQuantity !== undefined || rec.packedQty !== undefined || rec.packingStatus === 'PACKED');
  }).length;
  if (confirmedCount > 0) {
    return Math.min(100, Math.round((confirmedCount / items.length) * 100));
  }
  if (o.packingStartedAt || o.status === 'PACKING_IN_PROGRESS') return 15;
  if (o.packerId || o.packingClaimedAt) return 5;
  return 0;
};

const isOrderOnHold = (o: Order): boolean =>
  Boolean(o.packingHoldInfo && !o.packingHoldInfo.resumedAt) ||
  o.packingLockStatus === 'ON_HOLD' ||
  o.packingPriority === 'HOLD' ||
  Boolean(o.issueHoldState?.isBlocked && o.issueHoldState.issueType === 'PACKING_PROBLEM');

const isOrderForwarded = (o: Order): boolean =>
  Boolean(o.forwardedFromPackerId || o.forwardedToPackerId || o.forwardedToBiller) ||
  (o.packingForwardHistory && o.packingForwardHistory.length > 0) ||
  o.packingLockStatus === 'FORWARDED' ||
  o.packingForwardStatus === 'PENDING_ACCEPTANCE';

const isOrderCorrection = (o: Order): boolean =>
  Boolean(o.correctionRequired) ||
  Boolean(o.activeCorrectionQuery && o.activeCorrectionQuery.status === 'OPEN') ||
  Boolean(o.postBillCorrectionPending);

const isOrderCompletedPacking = (o: Order): boolean =>
  o.status === 'PACKED' ||
  o.status === 'BILLED_DISPATCHED' ||
  o.status === 'BILLING_IN_PROGRESS' ||
  o.status === 'DELIVERY_SCHEDULED' ||
  o.status === 'OUT_FOR_DELIVERY' ||
  o.status === 'DELIVERED';

const getLastActivityTime = (o: Order): string | undefined => {
  const candidates = [
    o.packingCompletedAt,
    o.packedAt,
    o.correctionResubmittedAt,
    o.forwardedAt,
    o.forwardedToBillerAt,
    o.packingHoldInfo?.heldAt,
    o.packingStartedAt,
    o.packingClaimedAt,
    o.statusTimeline && o.statusTimeline.length > 0 ? o.statusTimeline[o.statusTimeline.length - 1]?.timestamp : undefined,
    o.createdAt,
  ].filter(Boolean) as string[];
  candidates.sort((a, b) => b.localeCompare(a));
  return candidates[0];
};

export const BillerPackerMonitorPanel: React.FC<BillerPackerMonitorPanelProps> = ({
  onOpenSelfPackModal,
  onOpenOrderDetail,
  onNotify,
  canSelfPack = true,
  canReassign = true,
  initialStatusFilter = 'ALL',
}) => {
  const {
    orders,
    users,
    packingActivityLogs,
    reassignStuckPacker,
    openOrderDiscussionWithTargets,
  } = useApp();

  const [subView, setSubView] = useState<'CLAIMED_OVERVIEW' | 'PACKER_WISE'>('CLAIMED_OVERVIEW');
  const [searchQuery, setSearchQuery] = useState('');
  const [packerFilterId, setPackerFilterId] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'HOLD' | 'FORWARDED' | 'CORRECTION' | 'COMPLETED' | 'OVERDUE_48H'>(initialStatusFilter);
  const [selectedPackerId, setSelectedPackerId] = useState<string>('');
  const [activeBucket, setActiveBucket] = useState<BucketKey>('ACTIVE');

  React.useEffect(() => {
    setStatusFilter(initialStatusFilter);
  }, [initialStatusFilter]);

  // Modals
  const [timelineOrder, setTimelineOrder] = useState<Order | null>(null);
  const [reassignOrder, setReassignOrder] = useState<Order | null>(null);
  const [reassignTargetPackerId, setReassignTargetPackerId] = useState<string>('');
  const [reassignReason, setReassignReason] = useState<string>('');
  const [remindOrder, setRemindOrder] = useState<Order | null>(null);
  const [remindMessage, setRemindMessage] = useState<string>('');
  const [busy, setBusy] = useState(false);

  const packers = useMemo(
    () => users.filter((u) => u.role === 'PACKER' && !u.isDisabled),
    [users]
  );

  const packerMap = useMemo(() => {
    const m = new Map<string, { name: string; employeeId: string; phone?: string }>();
    users.forEach((u) => {
      m.set(u.id, { name: u.name, employeeId: u.employeeId || u.id, phone: u.phone });
    });
    return m;
  }, [users]);

  const activeSelectedPackerId = selectedPackerId || packers[0]?.id || '';

  const nonMergedOrders = useMemo(
    () => orders.filter((o) => !o.isMergedChild && o.status !== 'CANCELLED'),
    [orders]
  );

  const availableOrders = useMemo(
    () =>
      nonMergedOrders.filter(
        (o) =>
          o.status === 'PENDING_PACKING' &&
          !o.packerId &&
          !o.assignedPackerId &&
          !isOrderCompletedPacking(o)
      ),
    [nonMergedOrders]
  );

  const claimedOrders = useMemo(
    () =>
      nonMergedOrders
        .filter((o) => Boolean(o.packerId || o.assignedPackerId || o.packerName) || isOrderOverdue48h(o))
        .sort((a, b) => {
          const aOver = isOrderOverdue48h(a) ? 1 : 0;
          const bOver = isOrderOverdue48h(b) ? 1 : 0;
          if (aOver !== bOver) return bOver - aOver;
          return (getLastActivityTime(b) || '').localeCompare(getLastActivityTime(a) || '');
        }),
    [nonMergedOrders]
  );

  const filteredClaimedOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return claimedOrders.filter((o) => {
      const pid = o.packerId || o.assignedPackerId || '';
      const pName = (o.packerName || o.assignedPackerName || packerMap.get(pid)?.name || '').toLowerCase();
      const pEmpId = (o.packerEmployeeId || packerMap.get(pid)?.employeeId || pid).toLowerCase();
      if (packerFilterId !== 'ALL' && pid !== packerFilterId) return false;

      if (statusFilter === 'OVERDUE_48H' && !isOrderOverdue48h(o)) return false;
      if (statusFilter === 'ACTIVE' && (isOrderCompletedPacking(o) || isOrderOnHold(o) || isOrderCorrection(o) || !pid)) return false;
      if (statusFilter === 'HOLD' && !isOrderOnHold(o)) return false;
      if (statusFilter === 'FORWARDED' && !isOrderForwarded(o)) return false;
      if (statusFilter === 'CORRECTION' && !isOrderCorrection(o)) return false;
      if (statusFilter === 'COMPLETED' && !isOrderCompletedPacking(o)) return false;

      if (q) {
        const hit =
          o.orderNumber.toLowerCase().includes(q) ||
          o.retailerName.toLowerCase().includes(q) ||
          (o.village || '').toLowerCase().includes(q) ||
          pName.includes(q) ||
          pEmpId.includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [claimedOrders, packerFilterId, statusFilter, searchQuery, packerMap]);

  // KPI metrics
  const kpiCounts = useMemo(() => {
    const active = claimedOrders.filter((o) => Boolean(o.packerId || o.assignedPackerId) && !isOrderCompletedPacking(o) && !isOrderOnHold(o)).length;
    const hold = claimedOrders.filter((o) => isOrderOnHold(o) && !isOrderCompletedPacking(o)).length;
    const overdue48h = nonMergedOrders.filter((o) => isOrderOverdue48h(o)).length;
    const forwarded = claimedOrders.filter((o) => isOrderForwarded(o)).length;
    const correction = claimedOrders.filter((o) => isOrderCorrection(o)).length;
    const completed = claimedOrders.filter((o) => isOrderCompletedPacking(o)).length;
    return {
      available: availableOrders.length,
      active,
      hold,
      overdue48h,
      forwarded,
      correction,
      completed,
    };
  }, [availableOrders, claimedOrders, nonMergedOrders]);

  // Per-packer 6-bucket helper
  const getPackerBuckets = (packerId: string) => {
    const myOrders = nonMergedOrders.filter(
      (o) =>
        o.packerId === packerId ||
        o.assignedPackerId === packerId ||
        o.forwardedFromPackerId === packerId ||
        o.forwardedToPackerId === packerId ||
        o.packingForwardPendingToId === packerId
    );
    const active = myOrders.filter(
      (o) =>
        (o.packerId === packerId || o.assignedPackerId === packerId) &&
        !isOrderCompletedPacking(o) &&
        !isOrderOnHold(o) &&
        !isOrderCorrection(o)
    );
    const hold = myOrders.filter(
      (o) => (o.packerId === packerId || o.assignedPackerId === packerId) && isOrderOnHold(o) && !isOrderCompletedPacking(o)
    );
    const forwarded = myOrders.filter((o) => isOrderForwarded(o));
    const correction = myOrders.filter(
      (o) => (o.packerId === packerId || o.assignedPackerId === packerId) && isOrderCorrection(o)
    );
    const completed = myOrders.filter(
      (o) => (o.packerId === packerId || o.assignedPackerId === packerId) && isOrderCompletedPacking(o)
    );

    return {
      AVAILABLE: availableOrders,
      ACTIVE: active,
      HOLD: hold,
      FORWARDED: forwarded,
      CORRECTION: correction,
      COMPLETED: completed,
    };
  };

  const selectedPackerBuckets = useMemo(
    () => (activeSelectedPackerId ? getPackerBuckets(activeSelectedPackerId) : null),
    [activeSelectedPackerId, nonMergedOrders, availableOrders]
  );

  const handleConfirmReassign = async () => {
    if (!reassignOrder || !reassignTargetPackerId || !reassignReason.trim()) return;
    setBusy(true);
    const res = await reassignStuckPacker(reassignOrder.id, {
      packerId: reassignTargetPackerId,
      reason: reassignReason.trim(),
    });
    setBusy(false);
    if (!res.success) {
      onNotify(res.error || 'Packer reassign failed', 'err');
      return;
    }
    const targetName = packerMap.get(reassignTargetPackerId)?.name || 'Packer';
    onNotify(`Order ${reassignOrder.orderNumber} reassigned to ${targetName}!`);
    setReassignOrder(null);
    setReassignReason('');
  };

  const handleSendReminder = async () => {
    if (!remindOrder || !remindMessage.trim()) return;
    const pid = remindOrder.packerId || remindOrder.assignedPackerId;
    setBusy(true);
    const res = await openOrderDiscussionWithTargets(remindOrder.id, {
      initialMessage: `[Biller Reminder] ${remindMessage.trim()}`,
      targetRoles: ['PACKER'],
      targetEmployeeIds: pid ? [pid] : undefined,
    });
    setBusy(false);
    if (!res.success) {
      onNotify(res.error || 'Could not send reminder to Packer', 'err');
      return;
    }
    onNotify(`Packer reminder sent for ${remindOrder.orderNumber}!`);
    setRemindOrder(null);
    setRemindMessage('');
  };

  const renderPackingStatusBadge = (o: Order) => {
    if (isOrderCorrection(o)) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
          <Wrench className="w-2.5 h-2.5" /> Correction Req
        </span>
      );
    }
    if (isOrderOnHold(o)) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-orange-50 text-orange-700 border border-orange-200">
          <PauseCircle className="w-2.5 h-2.5" /> On Hold
        </span>
      );
    }
    if (isOrderCompletedPacking(o)) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <PackageCheck className="w-2.5 h-2.5" /> Completed ({o.status})
        </span>
      );
    }
    if (o.status === 'PACKING_IN_PROGRESS' || o.packingStartedAt) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-[#315FEA] border border-blue-200">
          <Package className="w-2.5 h-2.5" /> Packing Active
        </span>
      );
    }
    if (o.packerId || o.assignedPackerId) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
          <Clock className="w-2.5 h-2.5" /> Claimed
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
        Available
      </span>
    );
  };

  const renderOrdersTable = (list: Order[], emptyText: string) => (
    <div className="erp-table-wrap border border-[#E5EAF1] rounded-xl overflow-x-auto bg-white">
      <table className="w-full mi-table tabular-nums text-left">
        <thead>
          <tr>
            <th>Order / Shop / Village</th>
            <th>Created By &amp; Time</th>
            <th>Claimed By Packer (Name &amp; ID)</th>
            <th>Claim &amp; Start Time</th>
            <th>Packing &amp; Hold Status</th>
            <th>Progress</th>
            <th>Last Activity</th>
            <th className="text-right">Quick Actions</th>
          </tr>
        </thead>
        <tbody>
          {list.length === 0 ? (
            <tr>
              <td colSpan={8} className="text-center py-8 text-[#718096]">
                {emptyText}
              </td>
            </tr>
          ) : (
            list.map((o) => {
              const pid = o.packerId || o.assignedPackerId || '';
              const pInfo = pid ? packerMap.get(pid) : undefined;
              const pName = o.packerName || o.assignedPackerName || pInfo?.name || 'Unclaimed';
              const pEmpId = o.packerEmployeeId || pInfo?.employeeId || (pid ? pid : '—');
              const progress = computePackingProgress(o);
              const hold = isOrderOnHold(o);
              const fwd = isOrderForwarded(o);
              const lastAct = getLastActivityTime(o);
              const completed = isOrderCompletedPacking(o);
              const elapsedHours = getPackingElapsedHours(o);
              const overdue48h = isOrderOverdue48h(o);

              return (
                <tr
                  key={o.id}
                  className={`transition-colors ${
                    overdue48h ? 'bg-rose-50/90 hover:bg-rose-100/80' : 'hover:bg-[#F5F7FB]'
                  }`}
                >
                  <td>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenOrderDetail && onOpenOrderDetail(o)}
                        className={`font-mono font-bold hover:underline cursor-pointer ${
                          overdue48h ? 'text-rose-700' : 'text-[#315FEA]'
                        }`}
                      >
                        {o.orderNumber}
                      </button>
                      {overdue48h && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-bold tabular-nums">
                          OVER 48H ({elapsedHours}h)
                        </span>
                      )}
                      {o.isEmergency && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-700 text-white text-[9px] font-bold">URGENT</span>
                      )}
                    </div>
                    <div className="font-bold text-[#18243A]">{o.retailerName}</div>
                    <div className="text-[10px] text-[#718096]">{o.village} · {o.items.length} items</div>
                  </td>
                  <td>
                    <div className="font-semibold text-[#18243A]">
                      {o.orderSourceLabel || o.placedByRole || 'Salesman'}
                    </div>
                    <div className="text-[10px] text-[#718096]">{o.billerName || o.salesmanName || '—'}</div>
                    <div className="text-[10px] font-mono text-[#718096]">{formatTime(o.createdAt)}</div>
                  </td>
                  <td>
                    {pid ? (
                      <div>
                        <div className="font-bold text-[#18243A] flex items-center gap-1">
                          <UserCheck className="w-3.5 h-3.5 text-[#0F9D91]" />
                          <span>{pName}</span>
                        </div>
                        <div className="font-mono text-[10px] text-[#718096]">ID: {pEmpId}</div>
                        {fwd && (o.forwardedFromPackerName || o.forwardedToPackerName) && (
                          <div className="text-[10px] text-amber-700 font-semibold mt-0.5 flex items-center gap-1">
                            <Forward className="w-3 h-3" />
                            <span>
                              {o.forwardedFromPackerName || 'Prev'} → {o.forwardedToPackerName || pName}
                            </span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-[11px] font-semibold text-slate-400">Available (Not Claimed)</span>
                    )}
                  </td>
                  <td className="font-mono text-[10px]">
                    <div>
                      <span className="text-[#718096]">Claim: </span>
                      <strong className="text-[#18243A]">{formatTime(o.packingClaimedAt || o.packingStartedAt)}</strong>
                    </div>
                    <div>
                      <span className="text-[#718096]">Start: </span>
                      <strong className="text-[#18243A]">{formatTime(o.packingStartedAt)}</strong>
                    </div>
                  </td>
                  <td>
                    <div className="space-y-1">
                      {renderPackingStatusBadge(o)}
                      {hold && (
                        <div className="text-[10px] text-orange-700 font-semibold max-w-[160px] truncate" title={o.packingHoldInfo?.holdReason || o.holdReason || 'On Hold'}>
                          Hold: {o.packingHoldInfo?.holdReason || o.holdReason || 'Packing Hold'}
                        </div>
                      )}
                      {o.forwardedToBiller && (
                        <div className="text-[10px] text-rose-700 font-bold">Forwarded to Biller</div>
                      )}
                    </div>
                  </td>
                  <td className="min-w-[110px]">
                    <div className="flex items-center justify-between text-[10px] font-mono font-bold mb-1">
                      <span>{progress}%</span>
                      <span className="text-[#718096]">{o.items.length} sku</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          progress >= 100
                            ? 'bg-emerald-500'
                            : hold
                            ? 'bg-orange-500'
                            : 'bg-[#315FEA]'
                        }`}
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </td>
                  <td className="font-mono text-[10px] text-[#718096]">{formatTime(lastAct)}</td>
                  <td className="text-right">
                    <div className="flex flex-wrap items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setTimelineOrder(o)}
                        className="px-2 py-1 rounded-md border border-[#E5EAF1] bg-[#F5F7FB] hover:border-[#315FEA] text-[#18243A] font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer"
                        title="View Claim → Hold → Forward → Complete Timeline"
                      >
                        <History className="w-3 h-3" /> Timeline
                      </button>
                      {!completed && pid && (
                        <button
                          type="button"
                          onClick={() => {
                            setRemindOrder(o);
                            setRemindMessage(`कृपया ऑर्डर ${o.orderNumber} (${o.retailerName}) की पैकिंग प्राथमिकता से पूरी करें।`);
                          }}
                          className="px-2 py-1 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer"
                          title="Send Reminder to Packer"
                        >
                          <Bell className="w-3 h-3" /> Remind
                        </button>
                      )}
                      {!completed && canReassign && packers.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setReassignOrder(o);
                            const alt = packers.find((pk) => pk.id !== pid) || packers[0];
                            setReassignTargetPackerId(alt?.id || '');
                            setReassignReason('');
                          }}
                          className="px-2 py-1 rounded-md bg-[#315FEA] hover:bg-[#244FD4] text-white font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" /> Reassign
                        </button>
                      )}
                      {!completed && canSelfPack && onOpenSelfPackModal && (
                        <button
                          type="button"
                          onClick={() => onOpenSelfPackModal(o)}
                          className="px-2 py-1 rounded-md bg-[#0F9D91] hover:bg-[#0B8278] text-white font-bold text-[10px] cursor-pointer"
                        >
                          Self-Pack
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="space-y-4 text-xs mi-animate-in">
      {/* Header & Mode Switcher */}
      <div className="mi-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[#18243A] flex items-center gap-2">
            <Users className="w-4 h-4 text-[#315FEA]" />
            <span>Packer Order Claim Monitor &amp; Packer-wise Live Queue</span>
          </h2>
          <p className="text-[11px] text-[#718096]">
            बिना किसी ऑर्डर को खोले तुरंत देखें कि किस Packer ने कौन सा ऑर्डर Claim किया है, Packing Progress क्या है, और Hold / Forward / Correction स्थिति क्या है।
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-[#F5F7FB] p-1 border border-[#E5EAF1]">
          <button
            type="button"
            onClick={() => setSubView('CLAIMED_OVERVIEW')}
            className={`px-3 py-1.5 rounded-lg font-bold text-xs cursor-pointer transition-colors ${
              subView === 'CLAIMED_OVERVIEW'
                ? 'bg-[#315FEA] text-white shadow-xs'
                : 'text-[#18243A] hover:bg-white'
            }`}
          >
            Orders Claimed by Packers ({claimedOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('PACKER_WISE')}
            className={`px-3 py-1.5 rounded-lg font-bold text-xs cursor-pointer transition-colors ${
              subView === 'PACKER_WISE'
                ? 'bg-[#315FEA] text-white shadow-xs'
                : 'text-[#18243A] hover:bg-white'
            }`}
          >
            Packer-wise View ({packers.length} Packers)
          </button>
        </div>
      </div>

      {/* KPI Counters */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 font-mono tabular-nums">
        <button
          type="button"
          onClick={() => { setSubView('CLAIMED_OVERVIEW'); setStatusFilter('ALL'); }}
          className="mi-card p-3 text-left cursor-pointer hover:border-[#315FEA]"
        >
          <span className="text-[10px] font-sans font-semibold text-[#718096] block">Available (Unclaimed)</span>
          <strong className="text-lg text-[#18243A]">{kpiCounts.available}</strong>
        </button>
        <button
          type="button"
          onClick={() => { setSubView('CLAIMED_OVERVIEW'); setStatusFilter('ACTIVE'); }}
          className="mi-card p-3 text-left cursor-pointer hover:border-[#315FEA]"
        >
          <span className="text-[10px] font-sans font-semibold text-[#718096] block">Active Packing</span>
          <strong className="text-lg text-[#315FEA]">{kpiCounts.active}</strong>
        </button>
        <button
          type="button"
          onClick={() => { setSubView('CLAIMED_OVERVIEW'); setStatusFilter('HOLD'); }}
          className="mi-card p-3 text-left cursor-pointer hover:border-orange-400"
        >
          <span className="text-[10px] font-sans font-semibold text-[#718096] block">On Hold</span>
          <strong className="text-lg text-orange-600">{kpiCounts.hold}</strong>
        </button>
        <button
          type="button"
          onClick={() => { setSubView('CLAIMED_OVERVIEW'); setStatusFilter('OVERDUE_48H'); }}
          className={`rounded-xl border p-3 text-left cursor-pointer transition-colors ${
            kpiCounts.overdue48h > 0
              ? 'bg-rose-50 border-rose-300 hover:border-rose-500'
              : 'bg-white border-[#E5EAF1] hover:border-[#315FEA]'
          }`}
        >
          <span className={`text-[10px] font-sans font-bold block ${kpiCounts.overdue48h > 0 ? 'text-rose-700' : 'text-[#718096]'}`}>
            Over 48 Hours
          </span>
          <strong className={`text-lg ${kpiCounts.overdue48h > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
            {kpiCounts.overdue48h}
          </strong>
        </button>
        <button
          type="button"
          onClick={() => { setSubView('CLAIMED_OVERVIEW'); setStatusFilter('FORWARDED'); }}
          className="mi-card p-3 text-left cursor-pointer hover:border-amber-400"
        >
          <span className="text-[10px] font-sans font-semibold text-[#718096] block">Forwarded</span>
          <strong className="text-lg text-amber-700">{kpiCounts.forwarded}</strong>
        </button>
        <button
          type="button"
          onClick={() => { setSubView('CLAIMED_OVERVIEW'); setStatusFilter('CORRECTION'); }}
          className="mi-card p-3 text-left cursor-pointer hover:border-purple-400"
        >
          <span className="text-[10px] font-sans font-semibold text-[#718096] block">Correction Req</span>
          <strong className="text-lg text-purple-700">{kpiCounts.correction}</strong>
        </button>
        <button
          type="button"
          onClick={() => { setSubView('CLAIMED_OVERVIEW'); setStatusFilter('COMPLETED'); }}
          className="mi-card p-3 text-left cursor-pointer hover:border-emerald-400"
        >
          <span className="text-[10px] font-sans font-semibold text-[#718096] block">Completed Packing</span>
          <strong className="text-lg text-emerald-700">{kpiCounts.completed}</strong>
        </button>
      </div>

      {/* VIEW A: ORDERS CLAIMED BY PACKERS OVERVIEW */}
      {subView === 'CLAIMED_OVERVIEW' ? (
        <div className="space-y-3">
          <div className="mi-card p-3 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[#718096] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Order No, Shop, Village, Packer Name or ID..."
                className="mi-input pl-8 w-full"
              />
            </div>
            <select
              value={packerFilterId}
              onChange={(e) => setPackerFilterId(e.target.value)}
              className="mi-input font-semibold"
            >
              <option value="ALL">All Packers ({packers.length})</option>
              {packers.map((pk) => (
                <option key={pk.id} value={pk.id}>
                  {pk.name} ({pk.employeeId || pk.id})
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="mi-input font-semibold"
            >
              <option value="ALL">All Claimed Statuses</option>
              <option value="OVERDUE_48H">Over 48 Hours (RED Alert)</option>
              <option value="ACTIVE">Active Packing</option>
              <option value="HOLD">On Hold</option>
              <option value="FORWARDED">Forwarded</option>
              <option value="CORRECTION">Correction Required</option>
              <option value="COMPLETED">Completed Packing</option>
            </select>
          </div>

          {renderOrdersTable(
            filteredClaimedOrders,
            'इस फ़िल्टर में कोई Packer-Claimed ऑर्डर नहीं मिला।'
          )}
        </div>
      ) : (
        /* VIEW B: PACKER-WISE 6-BUCKET LIVE QUEUE */
        <div className="space-y-4">
          {packers.length === 0 ? (
            <div className="mi-card p-8 text-center text-[#718096]">कोई सक्रिय Packer स्टाफ पंजीकृत नहीं है।</div>
          ) : (
            <>
              {/* Packer Selector Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {packers.map((pk) => {
                  const b = getPackerBuckets(pk.id);
                  const isSelected = pk.id === activeSelectedPackerId;
                  return (
                    <button
                      key={pk.id}
                      type="button"
                      onClick={() => setSelectedPackerId(pk.id)}
                      className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#111C35] text-white border-[#111C35] shadow-md'
                          : 'bg-white border-[#E5EAF1] hover:border-[#315FEA] text-[#18243A]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-sm truncate">{pk.name}</div>
                        <span
                          className={`font-mono text-[10px] px-1.5 py-0.5 rounded font-bold ${
                            isSelected ? 'bg-white/15 text-white' : 'bg-[#F5F7FB] text-[#718096]'
                          }`}
                        >
                          {pk.employeeId || pk.id}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 mt-2.5 text-center font-mono text-[10px]">
                        <div className={`p-1 rounded ${isSelected ? 'bg-white/10' : 'bg-blue-50 text-[#315FEA]'}`}>
                          <div className="font-bold text-xs">{b.ACTIVE.length}</div>
                          <div>Act</div>
                        </div>
                        <div className={`p-1 rounded ${isSelected ? 'bg-white/10' : 'bg-orange-50 text-orange-700'}`}>
                          <div className="font-bold text-xs">{b.HOLD.length}</div>
                          <div>Hold</div>
                        </div>
                        <div className={`p-1 rounded ${isSelected ? 'bg-white/10' : 'bg-purple-50 text-purple-700'}`}>
                          <div className="font-bold text-xs">{b.CORRECTION.length}</div>
                          <div>Corr</div>
                        </div>
                        <div className={`p-1 rounded ${isSelected ? 'bg-white/10' : 'bg-emerald-50 text-emerald-700'}`}>
                          <div className="font-bold text-xs">{b.COMPLETED.length}</div>
                          <div>Done</div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* 6-Bucket Tabs for Selected Packer */}
              {selectedPackerBuckets && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        ['AVAILABLE', 'Available Orders', selectedPackerBuckets.AVAILABLE.length],
                        ['ACTIVE', 'My Active Packing', selectedPackerBuckets.ACTIVE.length],
                        ['HOLD', 'Hold Orders', selectedPackerBuckets.HOLD.length],
                        ['FORWARDED', 'Forwarded Orders', selectedPackerBuckets.FORWARDED.length],
                        ['CORRECTION', 'Correction Required', selectedPackerBuckets.CORRECTION.length],
                        ['COMPLETED', 'Completed Packing', selectedPackerBuckets.COMPLETED.length],
                      ] as const
                    ).map(([key, label, count]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setActiveBucket(key)}
                        className={`px-3 py-1.5 rounded-lg font-bold text-xs cursor-pointer transition-colors border ${
                          activeBucket === key
                            ? 'bg-[#315FEA] text-white border-[#315FEA]'
                            : 'bg-white text-[#18243A] border-[#E5EAF1] hover:bg-[#F5F7FB]'
                        }`}
                      >
                        {label} ({count})
                      </button>
                    ))}
                  </div>

                  {renderOrdersTable(
                    selectedPackerBuckets[activeBucket],
                    `इस श्रेणी (${activeBucket}) में अभी कोई ऑर्डर नहीं है।`
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TIMELINE MODAL (Claim -> Hold -> Forward [Old -> New] -> Complete) */}
      {timelineOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-xl mi-card overflow-hidden text-xs">
            <div className="px-5 py-3.5 bg-[#111C35] text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm">
                  Packer Assignment &amp; Activity Timeline — {timelineOrder.orderNumber}
                </h3>
                <p className="text-[11px] text-slate-300">
                  {timelineOrder.retailerName} ({timelineOrder.village}) · Current Packer: {timelineOrder.packerName || 'Unclaimed'}
                </p>
              </div>
              <button type="button" onClick={() => setTimelineOrder(null)} className="text-slate-300 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 max-h-[70vh] overflow-y-auto space-y-3">
              {/* Structured milestones */}
              <div className="space-y-2.5 border-l-2 border-[#315FEA]/30 pl-4">
                <div>
                  <span className="font-mono text-[10px] text-[#718096]">{formatTime(timelineOrder.createdAt)}</span>
                  <div className="font-bold text-[#18243A]">Order Created ({timelineOrder.orderSourceLabel || timelineOrder.placedByRole})</div>
                  <div className="text-[11px] text-[#718096]">By: {timelineOrder.billerName || timelineOrder.salesmanName}</div>
                </div>

                {(timelineOrder.packingClaimedAt || timelineOrder.packerName) && (
                  <div>
                    <span className="font-mono text-[10px] text-[#718096]">{formatTime(timelineOrder.packingClaimedAt || timelineOrder.packingStartedAt)}</span>
                    <div className="font-bold text-[#315FEA]">
                      Order Claimed by Packer: {timelineOrder.packerName} ({timelineOrder.packerEmployeeId || timelineOrder.packerId})
                    </div>
                  </div>
                )}

                {timelineOrder.packingStartedAt && (
                  <div>
                    <span className="font-mono text-[10px] text-[#718096]">{formatTime(timelineOrder.packingStartedAt)}</span>
                    <div className="font-bold text-[#18243A]">Packing Started</div>
                  </div>
                )}

                {timelineOrder.packingHoldInfo && !timelineOrder.packingHoldInfo.resumedAt && (
                  <div className="p-2.5 rounded-lg bg-orange-50 border border-orange-200">
                    <span className="font-mono text-[10px] text-orange-700">{formatTime(timelineOrder.packingHoldInfo.heldAt)}</span>
                    <div className="font-bold text-orange-900">Order Placed On Hold</div>
                    <div className="text-[11px] text-orange-800">Reason: {timelineOrder.packingHoldInfo.holdReason || timelineOrder.holdReason || '—'}</div>
                  </div>
                )}

                {(timelineOrder.packingForwardHistory || []).map((fw, idx) => (
                  <div key={idx} className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                    <span className="font-mono text-[10px] text-amber-800">{formatTime(fw.forwardedAt)}</span>
                    <div className="font-bold text-amber-950 flex items-center gap-1.5">
                      <span>Order Forwarded:</span>
                      <span>{fw.fromPackerName}</span>
                      <ArrowRight className="w-3 h-3" />
                      <span>{fw.toPackerName}</span>
                    </div>
                    {fw.reason && <div className="text-[11px] text-amber-900">Reason: {fw.reason}</div>}
                  </div>
                ))}

                {timelineOrder.forwardedFromPackerName && !(timelineOrder.packingForwardHistory && timelineOrder.packingForwardHistory.length > 0) && (
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                    <span className="font-mono text-[10px] text-amber-800">{formatTime(timelineOrder.forwardedAt)}</span>
                    <div className="font-bold text-amber-950 flex items-center gap-1.5">
                      <span>Order Forwarded:</span>
                      <span>{timelineOrder.forwardedFromPackerName}</span>
                      <ArrowRight className="w-3 h-3" />
                      <span>{timelineOrder.forwardedToPackerName || timelineOrder.packerName}</span>
                    </div>
                    {timelineOrder.forwardReason && <div className="text-[11px] text-amber-900">Reason: {timelineOrder.forwardReason}</div>}
                  </div>
                )}

                {(timelineOrder.correctionQueryHistory || []).map((cq) => (
                  <div key={cq.id} className="p-2.5 rounded-lg bg-purple-50 border border-purple-200">
                    <span className="font-mono text-[10px] text-purple-700">{formatTime(cq.raisedAt)}</span>
                    <div className="font-bold text-purple-900">Correction Query ({cq.status})</div>
                    <div className="text-[11px] text-purple-800">{cq.reason || cq.message}</div>
                  </div>
                ))}

                {(timelineOrder.packingCompletedAt || timelineOrder.packedAt) && (
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                    <span className="font-mono text-[10px] text-emerald-700">
                      {formatTime(timelineOrder.packingCompletedAt || timelineOrder.packedAt)}
                    </span>
                    <div className="font-bold text-emerald-900 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Packing Completed — Sent to Biller
                    </div>
                  </div>
                )}

                {packingActivityLogs
                  .filter((l) => l.orderId === timelineOrder.id)
                  .map((l) => (
                    <div key={l.id} className="p-2 rounded bg-[#F5F7FB] border border-[#E5EAF1]">
                      <span className="font-mono text-[10px] text-[#718096]">{formatTime(l.timestamp)} · {l.action}</span>
                      <div className="font-semibold text-[#18243A]">{l.actorName}: {l.details}</div>
                    </div>
                  ))}
              </div>
            </div>
            <div className="px-5 py-3 border-t border-[#E5EAF1] flex justify-end">
              <button type="button" onClick={() => setTimelineOrder(null)} className="mi-btn-primary px-4 py-1.5">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REASSIGN PACKER MODAL */}
      {reassignOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md mi-card overflow-hidden text-xs">
            <div className="px-5 py-3.5 bg-[#111C35] text-white flex items-center justify-between">
              <h3 className="font-bold text-sm">Reassign Packer — {reassignOrder.orderNumber}</h3>
              <button type="button" onClick={() => setReassignOrder(null)} className="text-slate-300 hover:text-white cursor-pointer">
                ✕
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="p-2.5 rounded-lg bg-[#F5F7FB] border border-[#E5EAF1]">
                <strong>Current Packer:</strong> {reassignOrder.packerName || 'Unclaimed'} · <strong>Shop:</strong> {reassignOrder.retailerName}
              </div>
              <div>
                <label className="block font-bold mb-1">Select New Packer *</label>
                <select
                  value={reassignTargetPackerId}
                  onChange={(e) => setReassignTargetPackerId(e.target.value)}
                  className="mi-input w-full font-semibold"
                >
                  <option value="">-- Choose Packer --</option>
                  {packers.map((pk) => (
                    <option key={pk.id} value={pk.id}>
                      {pk.name} ({pk.employeeId || pk.id})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Reassignment Reason *</label>
                <textarea
                  rows={2}
                  value={reassignReason}
                  onChange={(e) => setReassignReason(e.target.value)}
                  placeholder="Why is this order being reassigned? (Saved in Audit Log)"
                  className="mi-input w-full"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#E5EAF1]">
                <button type="button" onClick={() => setReassignOrder(null)} className="mi-btn-outline px-3 py-1.5">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy || !reassignTargetPackerId || !reassignReason.trim()}
                  onClick={handleConfirmReassign}
                  className="mi-btn-primary px-4 py-1.5 disabled:opacity-50"
                >
                  {busy ? 'Reassigning...' : 'Confirm Reassign'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SEND REMINDER MODAL */}
      {remindOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md mi-card overflow-hidden text-xs">
            <div className="px-5 py-3.5 bg-[#111C35] text-white flex items-center justify-between">
              <h3 className="font-bold text-sm">Send Packer Reminder — {remindOrder.orderNumber}</h3>
              <button type="button" onClick={() => setRemindOrder(null)} className="text-slate-300 hover:text-white cursor-pointer">
                ✕
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-950 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Packer: <strong>{remindOrder.packerName}</strong></span>
              </div>
              <div>
                <label className="block font-bold mb-1">Reminder Message *</label>
                <textarea
                  rows={3}
                  value={remindMessage}
                  onChange={(e) => setRemindMessage(e.target.value)}
                  className="mi-input w-full"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#E5EAF1]">
                <button type="button" onClick={() => setRemindOrder(null)} className="mi-btn-outline px-3 py-1.5">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy || !remindMessage.trim()}
                  onClick={handleSendReminder}
                  className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {busy ? 'Sending...' : 'Send Reminder'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

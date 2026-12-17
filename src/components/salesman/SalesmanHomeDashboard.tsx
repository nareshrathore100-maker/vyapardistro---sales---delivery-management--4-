import React, { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  IndianRupee,
  MapPin,
  Navigation,
  PhoneCall,
  Play,
  RefreshCw,
  ShoppingBag,
  Store,
  UserCheck,
  AlertTriangle,
  ChevronRight,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { captureForegroundLocation } from '../../services/androidPermissions';
import type { Retailer, SalesmanDaySession, ShopKycRequest } from '../../types';
import { formatInr, formatTimeShort } from './salesmanNavTypes';

interface SalesmanHomeDashboardProps {
  todaySession: SalesmanDaySession | null;
  assignedShops: Retailer[];
  beatNames: string[];
  villageNames: string[];
  onStartOrResumeSuccess: (msg: string, type?: 'ok' | 'err') => void;
  onGoToBeat: () => void;
  onGoToTakeOrder: () => void;
  onGoToHardBookPhoto: () => void;
  onGoToPayment: () => void;
  onGoToShopKyc: (shop?: Retailer, kycRequest?: ShopKycRequest) => void;
  onGoToCallbacks: () => void;
  onGoToDayClosing: () => void;
  onOpenShop: (shop: Retailer) => void;
}

export const SalesmanHomeDashboard: React.FC<SalesmanHomeDashboardProps> = ({
  todaySession,
  assignedShops,
  beatNames,
  villageNames,
  onStartOrResumeSuccess,
  onGoToBeat,
  onGoToTakeOrder,
  onGoToHardBookPhoto,
  onGoToPayment,
  onGoToShopKyc,
  onGoToCallbacks,
  onGoToDayClosing,
  onOpenShop,
}) => {
  const {
    currentUser,
    orders,
    shopVisits,
    followUps,
    salesmanCollectionEntries,
    shopKycRequests,
    retailers,
    companySettings,
    startOrResumeSalesmanDay,
    language,
  } = useApp();

  const isHi = language === 'hi';
  const [dayBusy, setDayBusy] = useState(false);
  const [gpsStatusLabel, setGpsStatusLabel] = useState<string | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);
  const perms = companySettings.rolePermissions;
  const canViewFinancials = perms?.salesmanCanViewFinancialDetails ?? true;

  const stats = useMemo(() => {
    const todayVisits = shopVisits.filter(
      (v) => v.salesmanId === currentUser.id && (v.visitDate === todayIso || (v.startTime || '').slice(0, 10) === todayIso)
    );
    const visitedIds = new Set(todayVisits.map((v) => v.retailerId));
    const visitedAssigned = assignedShops.filter((s) => visitedIds.has(s.id)).length;
    const pendingShops = Math.max(0, assignedShops.length - visitedAssigned);

    const todayOrders = orders.filter(
      (o) => o.salesmanId === currentUser.id && o.status !== 'CANCELLED' && (o.createdAt || '').slice(0, 10) === todayIso
    );
    const noOrderVisits = todayVisits.filter(
      (v) => !['ORDER_RECEIVED', 'ORDER_AND_PAYMENT', 'PAYMENT_COLLECTED'].includes(v.result)
    ).length;
    const shopClosed = todayVisits.filter((v) =>
      ['SHOP_CLOSED', 'TEMPORARILY_CLOSED', 'SHOP_PERMANENTLY_CLOSED'].includes(v.result)
    ).length;

    const myPendingCallbacks = followUps.filter(
      (f) => f.salesmanId === currentUser.id && f.status === 'PENDING'
    );
    const dueOrOverdueCallbacks = myPendingCallbacks.filter((f) => f.followUpDate <= todayIso);

    const todayCols = salesmanCollectionEntries.filter(
      (c) =>
        c.salesmanId === currentUser.id &&
        c.verificationStatus !== 'REJECTED' &&
        c.verificationStatus !== 'REVERSED' &&
        (c.collectedAt || '').slice(0, 10) === todayIso
    );
    const cash = todayCols.filter((c) => c.mode === 'CASH').reduce((s, c) => s + Number(c.amount || 0), 0);
    const online = todayCols
      .filter((c) => ['UPI', 'PHONEPE_QR', 'GPAY', 'PAYTM', 'NETBANKING', 'CARD'].includes(c.mode))
      .reduce((s, c) => s + Number(c.amount || 0), 0);
    const cheque = todayCols.filter((c) => c.mode === 'CHEQUE').reduce((s, c) => s + Number(c.amount || 0), 0);
    const totalCollection = cash + online + cheque;

    const progressPct =
      assignedShops.length > 0 ? Math.min(100, Math.round((visitedAssigned / assignedShops.length) * 100)) : 0;

    const openKycTasks = shopKycRequests
      .filter(
        (r) =>
          r.assignedSalesmanId === currentUser.id &&
          ['KYC_REQUESTED', 'IN_PROGRESS', 'REJECTED_CORRECTION_REQUIRED'].includes(r.status)
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    return {
      totalAssigned: assignedShops.length,
      visitedAssigned,
      pendingShops,
      ordersReceived: todayOrders.length,
      noOrderVisits,
      shopClosed,
      callbacksPending: dueOrOverdueCallbacks.length,
      totalPendingCallbacks: myPendingCallbacks.length,
      cash,
      online,
      cheque,
      totalCollection,
      progressPct,
      openKycTasks,
      dueOrOverdueCallbacks,
    };
  }, [shopVisits, orders, followUps, salesmanCollectionEntries, shopKycRequests, assignedShops, currentUser.id, todayIso]);

  const handleStartOrResume = async () => {
    setDayBusy(true);
    let gpsPayload: { lat: number; lng: number; accuracy?: number; address?: string } | undefined;
    try {
      const loc = await captureForegroundLocation({ timeoutMs: 5000, enableHighAccuracy: true });
      if (loc.ok && loc.position) {
        gpsPayload = {
          lat: loc.position.lat,
          lng: loc.position.lng,
          accuracy: loc.position.accuracy,
          address: `Live GPS (${loc.position.lat.toFixed(4)}, ${loc.position.lng.toFixed(4)})`,
        };
        setGpsStatusLabel(`GPS Locked (±${Math.round(loc.position.accuracy || 0)}m)`);
      } else {
        setGpsStatusLabel(isHi ? 'GPS वैकल्पिक' : 'GPS Optional');
      }
    } catch {
      // Continue gracefully without blocking Start Day
    }

    const res = await startOrResumeSalesmanDay(gpsPayload);
    setDayBusy(false);
    if (!res.success) {
      onStartOrResumeSuccess(res.error || 'Could not start field day', 'err');
      return;
    }
    onStartOrResumeSuccess(
      res.resumed
        ? isHi
          ? 'आज का फील्ड डे फिर से शुरू (Resume) हो गया — डुप्लिकेट रिकॉर्ड नहीं बना!'
          : 'Resumed your active field day — continuing the same beat session.'
        : isHi
        ? 'आज का फील्ड डे सफलतापूर्वक शुरू हो गया! आपकी बीट लोड हो गई है।'
        : 'Field day started! Server start time recorded & assigned beat loaded.',
      'ok'
    );
  };

  const quickActions = [
    {
      label: isHi ? 'विज़िट शुरू करें' : 'Start Visit',
      sub: isHi ? 'बीट की दुकानें' : 'Assigned Beat',
      icon: Store,
      tone: 'bg-[#1D4ED8] text-white',
      onClick: onGoToBeat,
    },
    {
      label: isHi ? 'ऑर्डर लें' : 'Take Order',
      sub: isHi ? 'नया / क्विक ऑर्डर' : 'New / Quick',
      icon: ShoppingBag,
      tone: 'bg-[#0D9488] text-white',
      onClick: onGoToTakeOrder,
    },
    {
      label: isHi ? 'हार्ड बुक फोटो' : 'Hard Book Photo',
      sub: isHi ? 'रजिस्टर पेज अपलोड' : 'Upload Pages',
      icon: Camera,
      tone: 'bg-[#0B1F3A] text-white',
      onClick: onGoToHardBookPhoto,
    },
    {
      label: isHi ? 'भुगतान वसूली' : 'Collect Payment',
      sub: isHi ? 'कैश / QR / चेक' : 'Cash / QR / Cheque',
      icon: IndianRupee,
      tone: 'bg-emerald-700 text-white',
      onClick: onGoToPayment,
    },
    {
      label: isHi ? 'सौंपे गए KYC अनुरोध' : 'KYC Requests',
      sub:
        stats.openKycTasks.length > 0
          ? `${stats.openKycTasks.length} ${isHi ? 'लंबित अनुरोध' : 'assigned'}`
          : isHi
          ? 'कोई लंबित नहीं'
          : 'No open requests',
      icon: UserCheck,
      tone: 'bg-indigo-700 text-white',
      onClick: () => onGoToShopKyc(),
    },
    {
      label: isHi ? 'फॉलो-अप कॉल्स' : 'Follow-up Calls',
      sub: `${stats.callbacksPending} ${isHi ? 'आज लंबित' : 'due now'}`,
      icon: PhoneCall,
      tone: 'bg-amber-600 text-white',
      onClick: onGoToCallbacks,
    },
    {
      label: isHi ? 'डे क्लोज़िंग' : 'Day Closing',
      sub: isHi ? 'दैनिक रिपोर्ट व कैश' : 'Report & Handover',
      icon: ClipboardCheck,
      tone: 'bg-slate-800 text-white',
      onClick: onGoToDayClosing,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Top Salesman Hero Banner (Deep Navy + Royal Blue + Teal) */}
      <section className="rounded-2xl bg-gradient-to-br from-[#0B1F3A] via-[#102B52] to-[#0D3A4F] text-white p-4 sm:p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-14 h-14 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center text-lg font-bold text-white shrink-0 overflow-hidden">
              {currentUser.avatar ? (
                <img
                  src={currentUser.avatar}
                  alt={currentUser.name}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                (currentUser.name || 'SM').slice(0, 2).toUpperCase()
              )}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white truncate">
                  {currentUser.name}
                </h1>
                <span className="text-xs font-mono text-teal-200">
                  {currentUser.employeeId || currentUser.username}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-200">
                <span>{new Date().toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {isHi ? 'बीट' : 'Beat'}: <strong className="text-white">{beatNames.join(', ') || 'Assigned Route'}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {isHi ? 'ड्यूटी' : 'Duty'}:{' '}
                  <strong className={todaySession?.status === 'ACTIVE' ? 'text-teal-300' : 'text-amber-300'}>
                    {todaySession?.status === 'CLOSED'
                      ? isHi
                        ? 'दिन समाप्त (Closed)'
                        : 'Closed'
                      : todaySession
                      ? `${isHi ? 'सक्रिय' : 'Active'} (${formatTimeShort(todaySession.startedAt)})`
                      : isHi
                      ? 'प्रारंभ नहीं'
                      : 'Not Started'}
                  </strong>
                </span>
              </div>
              <p className="text-xs text-slate-300 truncate">
                {isHi ? 'निर्धारित गांव' : 'Assigned Villages'}:{' '}
                {villageNames.length > 0 ? villageNames.slice(0, 8).join(', ') : isHi ? 'सभी निर्धारित दुकानें' : 'All Assigned Route Shops'}
              </p>
              {(gpsStatusLabel || currentUser.currentLocation?.address) && (
                <p className="text-[11px] text-teal-200 flex items-center gap-1">
                  <Navigation className="w-3 h-3 shrink-0" />
                  <span className="truncate">{gpsStatusLabel || currentUser.currentLocation?.address}</span>
                </p>
              )}
            </div>
          </div>

          {/* Prominent Start Day / Resume Day CTA */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={dayBusy || todaySession?.status === 'CLOSED'}
              onClick={handleStartOrResume}
              className="w-full sm:w-auto min-h-[48px] px-5 py-3 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md transition-colors cursor-pointer whitespace-nowrap"
            >
              {dayBusy ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : todaySession ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4" />
              )}
              <span>
                {todaySession?.status === 'CLOSED'
                  ? isHi
                    ? 'आज की डे क्लोज़िंग पूर्ण'
                    : 'Day Closed'
                  : todaySession
                  ? isHi
                    ? 'दिन जारी रखें (Resume Day)'
                    : 'Resume Day'
                  : isHi
                  ? 'दिन शुरू करें (Start Day)'
                  : 'Start Day'}
              </span>
            </button>
          </div>
        </div>

        {/* Today's Beat Progress Bar */}
        <div className="mt-5 pt-4 border-t border-white/15 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-200 font-medium">
              {isHi ? 'आज की बीट प्रगति (Beat Progress)' : "Today's Beat Progress"}
            </span>
            <span className="font-mono font-bold tabular-nums text-white">
              {stats.visitedAssigned} / {stats.totalAssigned} {isHi ? 'दुकानें' : 'Shops'} ({stats.progressPct}%)
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-white/15 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#0D9488] to-sky-400 transition-all duration-300"
              style={{ width: `${stats.progressPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* Priority Quick Actions (One-Hand Thumb Friendly) */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            {isHi ? 'त्वरित फील्ड कार्य (Quick Actions)' : 'Quick Field Actions'}
          </h2>
          <button
            type="button"
            onClick={onGoToBeat}
            className="text-xs font-semibold text-[#1D4ED8] dark:text-sky-400 hover:underline cursor-pointer"
          >
            {isHi ? 'बीट खोलें →' : 'Open My Beat →'}
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
          {quickActions.map((qa) => {
            const Icon = qa.icon;
            return (
              <button
                key={qa.label}
                type="button"
                onClick={qa.onClick}
                className="min-h-[82px] p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#1D4ED8] dark:hover:border-sky-500 text-left flex flex-col justify-between gap-2 transition-colors cursor-pointer"
              >
                <div className={`w-9 h-9 rounded-xl ${qa.tone} flex items-center justify-center shrink-0`}>
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{qa.label}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{qa.sub}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Daily Summary KPI Grid (Tabular Numerals) */}
      <section className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-4 gap-2.5">
        {[
          {
            label: isHi ? 'कुल निर्धारित दुकानें' : 'Assigned Shops',
            val: String(stats.totalAssigned),
            sub: `${stats.visitedAssigned} ${isHi ? 'विज़िट' : 'visited'} · ${stats.pendingShops} ${isHi ? 'लंबित' : 'pending'}`,
            tone: 'text-[#0B1F3A] dark:text-white',
            onClick: onGoToBeat,
          },
          {
            label: isHi ? 'आज के ऑर्डर' : 'Orders Received',
            val: String(stats.ordersReceived),
            sub: `${stats.noOrderVisits} ${isHi ? 'नो-ऑर्डर' : 'no-order'} · ${stats.shopClosed} ${isHi ? 'बंद' : 'closed'}`,
            tone: 'text-emerald-700 dark:text-emerald-400',
            onClick: onGoToTakeOrder,
          },
          {
            label: isHi ? 'लंबित कॉलबैक' : 'Callbacks Pending',
            val: String(stats.callbacksPending),
            sub: `${stats.totalPendingCallbacks} ${isHi ? 'कुल सक्रिय' : 'total open'}`,
            tone: stats.callbacksPending > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-800 dark:text-slate-200',
            onClick: onGoToCallbacks,
          },
          {
            label: isHi ? 'आज की कुल वसूली' : 'Total Collection',
            val: canViewFinancials ? formatInr(stats.totalCollection) : '—',
            sub: canViewFinancials
              ? `Cash ${formatInr(stats.cash)} · Online ${formatInr(stats.online)} · Chq ${formatInr(stats.cheque)}`
              : isHi
              ? 'सीमित दृश्य'
              : 'Restricted',
            tone: 'text-[#1D4ED8] dark:text-sky-400',
            onClick: onGoToPayment,
          },
        ].map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={kpi.onClick}
            className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-left hover:border-[#1D4ED8] transition-colors cursor-pointer space-y-1"
          >
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</p>
            <p className={`text-xl sm:text-2xl font-bold font-mono tabular-nums ${kpi.tone}`}>{kpi.val}</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{kpi.sub}</p>
          </button>
        ))}
      </section>

      {/* Two-Column Actionable Feed on Tablet & Desktop: Due Callbacks + Re-verification KYC Tasks */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Pending Callbacks Today / Overdue */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600" />
              <span>{isHi ? 'आज के व बकाया कॉलबैक' : 'Due & Overdue Callbacks'}</span>
            </h3>
            <button
              type="button"
              onClick={onGoToCallbacks}
              className="text-xs font-semibold text-[#1D4ED8] dark:text-sky-400 hover:underline cursor-pointer"
            >
              {isHi ? 'सभी देखें' : 'View All'}
            </button>
          </div>
          {stats.dueOrOverdueCallbacks.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
              {isHi ? 'आज कोई लंबित कॉलबैक नहीं है।' : 'No pending or overdue callbacks right now.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {stats.dueOrOverdueCallbacks.slice(0, 4).map((fu) => (
                <div key={fu.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{fu.retailerName}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {fu.followUpDate} {fu.followUpTime} · {fu.reason}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onGoToCallbacks}
                    className="min-h-[36px] px-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    {isHi ? 'कॉल / ऑर्डर' : 'Action'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Assigned Shop KYC Tasks (Only when Admin/Biller assigned) OR Next Unvisited Beat Shops */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              {stats.openKycTasks.length > 0 ? (
                <AlertTriangle className="w-4 h-4 text-amber-600" />
              ) : (
                <MapPin className="w-4 h-4 text-[#0D9488]" />
              )}
              <span>
                {stats.openKycTasks.length > 0
                  ? isHi
                    ? `सौंपे गए KYC अनुरोध (${stats.openKycTasks.length})`
                    : `Assigned KYC Requests (${stats.openKycTasks.length})`
                  : isHi
                  ? 'आज की अगली दुकानें'
                  : 'Next Shops on Your Beat'}
              </span>
            </h3>
            <button
              type="button"
              onClick={stats.openKycTasks.length > 0 ? () => onGoToShopKyc() : onGoToBeat}
              className="text-xs font-semibold text-[#1D4ED8] dark:text-sky-400 hover:underline cursor-pointer"
            >
              {isHi ? 'सूची खोलें' : 'Open List'}
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {stats.openKycTasks.length > 0
              ? stats.openKycTasks.slice(0, 4).map((req) => {
                  const shop = retailers.find((r) => r.id === req.retailerId);
                  return (
                    <button
                      key={req.id}
                      type="button"
                      onClick={() => (shop ? onGoToShopKyc(shop, req) : onGoToShopKyc())}
                      className="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-lg px-1 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {req.shopName} · <span className="font-mono text-[#1D4ED8]">{req.requestNumber}</span>
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {req.village || '—'} · {req.reason}
                        </p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  );
                })
              : assignedShops.slice(0, 4).map((shop) => (
                  <button
                    key={shop.id}
                    type="button"
                    onClick={() => onOpenShop(shop)}
                    className="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-lg px-1 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{shop.shopName}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {shop.village} · {shop.ownerName}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                ))}
            {stats.openKycTasks.length === 0 && assignedShops.length === 0 && (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                {isHi ? 'अभी कोई बीट दुकान असाइन नहीं है।' : 'No assigned beat shops found for today.'}
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

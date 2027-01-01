import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  IndianRupee,
  Lock,
  MapPin,
  Phone,
  PhoneCall,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Store,
  UserCheck,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  captureForegroundLocation,
  isNativeAndroidApp,
  openSafeMapsNavigation,
  openSafePhoneDialer,
} from '../../services/androidPermissions';
import { enqueueSalesmanOfflineRecord } from '../../utils/salesmanOfflineQueue';
import type { FollowUpCompletionResult, FollowUpEntry, FollowUpMethod, Retailer, VisitResultType } from '../../types';
import {
  ALL_VISIT_OUTCOME_OPTIONS,
  formatDateShort,
  formatInr,
  formatTimeShort,
  getKycRequestStatusMeta,
} from './salesmanNavTypes';
import type { SalesmanPortalBeatPayload } from '../common/beatSystemTypes';
import { SalesmanBeatChangeRequestModal } from './SalesmanBeatChangeRequestModal';

export type BeatFilter =
  | 'ALL'
  | 'NOT_VISITED'
  | 'VISITED'
  | 'ORDER_RECEIVED'
  | 'NO_ORDER'
  | 'SHOP_CLOSED'
  | 'CALLBACK_PENDING'
  | 'PAYMENT_PENDING';

export interface ShopListPersistedState {
  beatSearch: string;
  beatFilter: BeatFilter;
  allSearch: string;
  allVillageId: string;
  allAreaId: string;
  allBeatId: string;
}

interface SalesmanBeatAndShopsViewProps {
  mode: 'MY_BEAT' | 'ALL_SHOPS' | 'FOLLOW_UPS' | 'VISIT_HISTORY';
  assignedShops: Retailer[];
  beatNames: string[];
  villageNames: string[];
  beatPortalData?: SalesmanPortalBeatPayload | null;
  onRefreshBeatPortal?: () => Promise<void>;
  persistedFilters?: ShopListPersistedState;
  onUpdateFilters?: (patch: Partial<ShopListPersistedState>) => void;
  onNotify: (text: string, type?: 'ok' | 'err') => void;
  onOpenShop: (
    shop: Retailer,
    initialTab?: 'OVERVIEW' | 'PROFILE_UPDATE' | 'KYC_DOCS' | 'SALE_ORDER' | 'PAYMENT_COLLECTION' | 'VISIT_HISTORY',
    inTodayBeat?: boolean
  ) => void;
  onOpenShopKyc: (shop: Retailer) => void;
  onTakePhoneOrderForCallback: (shop: Retailer, callbackId: string) => void;
}

export const SalesmanBeatAndShopsView: React.FC<SalesmanBeatAndShopsViewProps> = ({
  mode,
  assignedShops,
  beatNames,
  villageNames,
  beatPortalData,
  onRefreshBeatPortal,
  persistedFilters,
  onUpdateFilters,
  onNotify,
  onOpenShop,
  onOpenShopKyc,
  onTakePhoneOrderForCallback,
}) => {
  const {
    currentUser,
    retailers,
    areas,
    beats,
    villages,
    orders,
    shopVisits,
    followUps,
    shopKycRequests,
    companySettings,
    fetchSalesmanAllShops,
    recordShopVisit,
    createFollowUp,
    completeFollowUp,
    offlineSync,
    language,
  } = useApp();

  const isHi = language === 'hi';
  const todayIso = new Date().toISOString().slice(0, 10);
  const canViewFinancials = companySettings.rolePermissions?.salesmanCanViewFinancialDetails ?? true;

  // My Beat state (persisted via parent so Back restores exact Search & Filter)
  const [localBeatSearch, setLocalBeatSearch] = useState(persistedFilters?.beatSearch || '');
  const [localBeatFilter, setLocalBeatFilter] = useState<BeatFilter>(persistedFilters?.beatFilter || 'ALL');
  const beatSearch = persistedFilters ? persistedFilters.beatSearch : localBeatSearch;
  const beatFilter = persistedFilters ? persistedFilters.beatFilter : localBeatFilter;
  const setBeatSearch = (val: string) => {
    setLocalBeatSearch(val);
    onUpdateFilters?.({ beatSearch: val });
  };
  const setBeatFilter = (val: BeatFilter) => {
    setLocalBeatFilter(val);
    onUpdateFilters?.({ beatFilter: val });
  };

  // Multi-Beat & Multi-Village interactive filters + Beat Change Request Modal
  const [selectedAssignedBeatId, setSelectedAssignedBeatId] = useState<string>('ALL');
  const [selectedAssignedVillageId, setSelectedAssignedVillageId] = useState<string>('ALL');
  const [changeReqModalOpen, setChangeReqModalOpen] = useState(false);

  // All Shops state (persisted via parent so Back restores exact Search, Area/Beat/Village & Scroll)
  const [allShopsList, setAllShopsList] = useState<
    Array<
      Retailer & {
        inTodayBeat?: boolean;
        lastVisitedBy?: string;
        lastVisitOutcome?: string;
        lastVisitRemark?: string;
        lastOrderDate?: string;
        currentOrderStatus?: string;
        currentOrderNumber?: string;
      }
    >
  >([]);
  const [allShopsLoading, setAllShopsLoading] = useState(false);
  const [allShopsDisabledMsg, setAllShopsDisabledMsg] = useState<string | null>(null);
  const [localAllSearch, setLocalAllSearch] = useState(persistedFilters?.allSearch || '');
  const [localAllVillageId, setLocalAllVillageId] = useState(persistedFilters?.allVillageId || '');
  const [localAllAreaId, setLocalAllAreaId] = useState(persistedFilters?.allAreaId || '');
  const [localAllBeatId, setLocalAllBeatId] = useState(persistedFilters?.allBeatId || '');
  const allSearch = persistedFilters ? persistedFilters.allSearch : localAllSearch;
  const allVillageId = persistedFilters ? persistedFilters.allVillageId : localAllVillageId;
  const allAreaId = persistedFilters ? persistedFilters.allAreaId : localAllAreaId;
  const allBeatId = persistedFilters ? persistedFilters.allBeatId : localAllBeatId;
  const setAllSearch = (val: string) => {
    setLocalAllSearch(val);
    onUpdateFilters?.({ allSearch: val });
  };
  const setAllVillageId = (val: string) => {
    setLocalAllVillageId(val);
    onUpdateFilters?.({ allVillageId: val });
  };
  const setAllAreaId = (val: string) => {
    setLocalAllAreaId(val);
    onUpdateFilters?.({ allAreaId: val });
  };
  const setAllBeatId = (val: string) => {
    setLocalAllBeatId(val);
    onUpdateFilters?.({ allBeatId: val });
  };

  // Active Visit Bottom Sheet / Modal (Records start time + GPS consent + end time + outcome)
  const [activeVisitShop, setActiveVisitShop] = useState<{
    shop: Retailer;
    inBeat: boolean;
    startTime: string;
    gps?: { lat: number; lng: number; accuracy?: number };
    gpsStatus: string;
  } | null>(null);
  const [visitOutcome, setVisitOutcome] = useState<VisitResultType>('ORDER_RECEIVED');
  const [visitRemark, setVisitRemark] = useState('');
  const [scheduleCallback, setScheduleCallback] = useState(false);
  const [cbDate, setCbDate] = useState(todayIso);
  const [cbTime, setCbTime] = useState('17:30');
  const [cbMethod, setCbMethod] = useState<FollowUpMethod>('PHONE_CALL');
  const [visitSaving, setVisitSaving] = useState(false);

  // Follow-ups state
  const [cbTab, setCbTab] = useState<'DUE_TODAY' | 'OVERDUE' | 'UPCOMING' | 'ORDER_PROMISED' | 'COMPLETED'>('DUE_TODAY');
  const [newCbModal, setNewCbModal] = useState(false);
  const [newCbShopId, setNewCbShopId] = useState(assignedShops[0]?.id || retailers[0]?.id || '');
  const [newCbDate, setNewCbDate] = useState(todayIso);
  const [newCbTime, setNewCbTime] = useState('18:00');
  const [newCbMethod, setNewCbMethod] = useState<FollowUpMethod>('PHONE_CALL');
  const [newCbReason, setNewCbReason] = useState('Shaam ko phone karna, tab order dunga');
  const [newCbNotes, setNewCbNotes] = useState('');

  const [completingCb, setCompletingCb] = useState<FollowUpEntry | null>(null);
  const [compOutcome, setCompOutcome] = useState<FollowUpCompletionResult>('ORDER_RECEIVED');
  const [compNote, setCompNote] = useState('');
  const [compNextDate, setCompNextDate] = useState('');
  const [compNextTime, setCompNextTime] = useState('18:00');
  const [compBusy, setCompBusy] = useState(false);

  // Visit History filters
  const [histDate, setHistDate] = useState('');
  const [histSearch, setHistSearch] = useState('');
  const [histType, setHistType] = useState<'ALL' | 'BEAT' | 'OUTSIDE_BEAT'>('ALL');

  const loadAllShops = async () => {
    setAllShopsLoading(true);
    setAllShopsDisabledMsg(null);
    const res = await fetchSalesmanAllShops({
      search: allSearch.trim() || undefined,
      villageId: allVillageId || undefined,
      areaId: allAreaId || undefined,
      beatId: allBeatId || undefined,
    });
    setAllShopsLoading(false);
    if (!res) {
      setAllShopsList([]);
      return;
    }
    if (res.accessDisabled) {
      setAllShopsDisabledMsg(res.error || 'All Shops access is currently disabled by Admin.');
      setAllShopsList([]);
      return;
    }
    setAllShopsList(res.shops || []);
  };

  useEffect(() => {
    if (mode === 'ALL_SHOPS') {
      void loadAllShops();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, allVillageId, allAreaId, allBeatId]);

  const enrichShop = (shop: Retailer) => {
    const allVisits = shopVisits
      .filter((v) => v.retailerId === shop.id)
      .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());
    const todayVisit = allVisits.find(
      (v) => v.salesmanId === currentUser.id && (v.visitDate === todayIso || (v.startTime || '').slice(0, 10) === todayIso)
    );
    const lastVisit = allVisits[0];
    const shopOrders = orders
      .filter((o) => o.retailerId === shop.id && o.status !== 'CANCELLED')
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const todayOrder = shopOrders.find((o) => (o.createdAt || '').slice(0, 10) === todayIso);
    const pendingCb = followUps.find((f) => f.retailerId === shop.id && f.status === 'PENDING');
    return {
      todayVisit,
      lastVisit,
      lastOrder: shopOrders[0],
      todayOrder,
      pendingCb,
    };
  };

  const visibleAssignedVillages = useMemo(() => {
    if (!beatPortalData) return [];
    if (selectedAssignedBeatId === 'ALL') return beatPortalData.assignedVillages;
    return beatPortalData.assignedVillages.filter((v) =>
      v.beatIds.includes(selectedAssignedBeatId)
    );
  }, [beatPortalData, selectedAssignedBeatId]);

  const filteredBeatShops = useMemo(() => {
    const q = beatSearch.trim().toLowerCase();
    const beatAllowedVillageIds =
      selectedAssignedBeatId !== 'ALL' && beatPortalData
        ? new Set(
            beatPortalData.assignedVillages
              .filter((v) => v.beatIds.includes(selectedAssignedBeatId))
              .map((v) => v.id)
          )
        : null;
    const beatAllowedVillageNames =
      selectedAssignedBeatId !== 'ALL' && beatPortalData
        ? new Set(
            beatPortalData.assignedVillages
              .filter((v) => v.beatIds.includes(selectedAssignedBeatId))
              .map((v) => v.name.trim().toLowerCase())
          )
        : null;
    const selectedVillageRecord =
      selectedAssignedVillageId !== 'ALL' && beatPortalData
        ? beatPortalData.assignedVillages.find((v) => v.id === selectedAssignedVillageId) || null
        : null;

    return assignedShops.filter((shop) => {
      if (selectedAssignedBeatId !== 'ALL' && beatAllowedVillageIds && beatAllowedVillageNames) {
        const matchBeat =
          shop.beatId === selectedAssignedBeatId ||
          (shop.villageId && beatAllowedVillageIds.has(shop.villageId)) ||
          (shop.village && beatAllowedVillageNames.has(shop.village.trim().toLowerCase()));
        if (!matchBeat) return false;
      }
      if (selectedVillageRecord) {
        const matchVillage =
          shop.villageId === selectedVillageRecord.id ||
          (shop.village && shop.village.trim().toLowerCase() === selectedVillageRecord.name.trim().toLowerCase());
        if (!matchVillage) return false;
      }
      if (q) {
        const hay = `${shop.shopName} ${shop.ownerName} ${shop.phone} ${shop.village} ${shop.retailerCode || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const info = enrichShop(shop);
      if (beatFilter === 'NOT_VISITED') return !info.todayVisit;
      if (beatFilter === 'VISITED') return Boolean(info.todayVisit);
      if (beatFilter === 'ORDER_RECEIVED')
        return Boolean(info.todayOrder || info.todayVisit?.result === 'ORDER_RECEIVED' || info.todayVisit?.result === 'ORDER_AND_PAYMENT');
      if (beatFilter === 'NO_ORDER')
        return Boolean(
          info.todayVisit && !['ORDER_RECEIVED', 'ORDER_AND_PAYMENT', 'PAYMENT_COLLECTED'].includes(info.todayVisit.result)
        );
      if (beatFilter === 'SHOP_CLOSED')
        return Boolean(
          info.todayVisit && ['SHOP_CLOSED', 'TEMPORARILY_CLOSED', 'SHOP_PERMANENTLY_CLOSED'].includes(info.todayVisit.result)
        );
      if (beatFilter === 'CALLBACK_PENDING') return Boolean(info.pendingCb);
      if (beatFilter === 'PAYMENT_PENDING') return Number(shop.currentDue || 0) > 0;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignedShops, beatSearch, beatFilter, shopVisits, orders, followUps, selectedAssignedBeatId, selectedAssignedVillageId, beatPortalData]);

  const handleStartVisitFlow = (shop: Retailer, inBeat: boolean) => {
    const startTime = new Date().toISOString();
    setVisitOutcome('ORDER_RECEIVED');
    setVisitRemark('');
    setScheduleCallback(false);
    setCbDate(todayIso);
    setCbTime('17:30');
    setCbMethod('PHONE_CALL');
    setActiveVisitShop({
      shop,
      inBeat,
      startTime,
      gpsStatus: isHi ? 'GPS लोकेशन प्राप्त हो रही है...' : 'Capturing GPS (with permission)...',
    });

    void captureForegroundLocation({ timeoutMs: 6000, enableHighAccuracy: true }).then((res) => {
      setActiveVisitShop((prev) => {
        if (!prev || prev.shop.id !== shop.id) return prev;
        if (res.ok && res.position) {
          return {
            ...prev,
            gps: { lat: res.position.lat, lng: res.position.lng, accuracy: res.position.accuracy },
            gpsStatus: `GPS: ${res.position.lat.toFixed(5)}, ${res.position.lng.toFixed(5)} (±${Math.round(res.position.accuracy || 0)}m)`,
          };
        }
        return {
          ...prev,
          gpsStatus: isHi ? 'GPS अनुमति नहीं / वैकल्पिक' : 'GPS optional (not captured)',
        };
      });
    });
  };

  const handleCompleteVisit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeVisitShop) return;
    if (visitOutcome === 'OTHER' && !visitRemark.trim()) {
      onNotify(isHi ? 'अन्य (Other) चुनने पर टिप्पणी लिखना अनिवार्य है।' : 'Please enter remarks when selecting Other.', 'err');
      return;
    }

    const endTime = new Date().toISOString();
    const visitPayload = {
      retailerId: activeVisitShop.shop.id,
      retailerName: activeVisitShop.shop.shopName,
      village: activeVisitShop.shop.village,
      beatId: activeVisitShop.shop.beatId || '',
      visitDate: todayIso,
      visitType: activeVisitShop.inBeat ? ('BEAT' as const) : ('OUTSIDE_BEAT' as const),
      startTime: activeVisitShop.startTime,
      endTime,
      gpsLocation: activeVisitShop.gps,
      result: visitOutcome,
      reason: ALL_VISIT_OUTCOME_OPTIONS.find((x) => x.value === visitOutcome)?.labelEn || visitOutcome,
      notes: visitRemark.trim() || ALL_VISIT_OUTCOME_OPTIONS.find((x) => x.value === visitOutcome)?.labelEn,
      nextFollowUpDate: scheduleCallback ? cbDate : undefined,
      nextFollowUpTime: scheduleCallback ? cbTime : undefined,
      followUpMethod: scheduleCallback ? cbMethod : undefined,
    };

    setVisitSaving(true);
    if (!offlineSync.isOnline) {
      enqueueSalesmanOfflineRecord({
        salesmanId: currentUser.id,
        type: 'VISIT',
        retailerId: activeVisitShop.shop.id,
        shopName: activeVisitShop.shop.shopName,
        payload: visitPayload,
      });
      setVisitSaving(false);
      setActiveVisitShop(null);
      onNotify(
        isHi
          ? 'ऑफ़लाइन विज़िट सुरक्षित रूप से सेव हो गई — इंटरनेट जुड़ते ही सिंक होगी।'
          : 'Visit saved locally (offline queue) and will auto-sync on reconnection.',
        'ok'
      );
      return;
    }

    try {
      await recordShopVisit(visitPayload);
      setVisitSaving(false);
      setActiveVisitShop(null);
      onNotify(
        isHi
          ? `${activeVisitShop.shop.shopName} की विज़िट (${visitOutcome.replace(/_/g, ' ')}) सफलतापूर्वक दर्ज हुई!`
          : `Visit recorded for ${activeVisitShop.shop.shopName} (${formatTimeShort(activeVisitShop.startTime)} → ${formatTimeShort(endTime)}).`,
        'ok'
      );
    } catch (err) {
      setVisitSaving(false);
      onNotify(err instanceof Error ? err.message : 'Failed to save visit', 'err');
    }
  };

  // Follow-ups buckets
  const myFollowUps = useMemo(
    () => followUps.filter((f) => f.salesmanId === currentUser.id),
    [followUps, currentUser.id]
  );

  const followUpBuckets = useMemo(() => {
    const dueToday = myFollowUps.filter((f) => f.status === 'PENDING' && f.followUpDate === todayIso);
    const overdue = myFollowUps.filter((f) => f.status === 'PENDING' && f.followUpDate < todayIso);
    const upcoming = myFollowUps.filter((f) => f.status === 'PENDING' && f.followUpDate > todayIso);
    const orderPromised = myFollowUps.filter(
      (f) =>
        f.status === 'PENDING' &&
        /order|evening|shaam|शाम|ऑर्डर/i.test(`${f.reason} ${f.notes || ''}`)
    );
    const completed = myFollowUps.filter((f) => f.status === 'COMPLETED');
    return { dueToday, overdue, upcoming, orderPromised, completed };
  }, [myFollowUps, todayIso]);

  const activeFollowList =
    cbTab === 'DUE_TODAY'
      ? followUpBuckets.dueToday
      : cbTab === 'OVERDUE'
      ? followUpBuckets.overdue
      : cbTab === 'UPCOMING'
      ? followUpBuckets.upcoming
      : cbTab === 'ORDER_PROMISED'
      ? followUpBuckets.orderPromised
      : followUpBuckets.completed;

  const handleCreateCallback = async (e: React.FormEvent) => {
    e.preventDefault();
    const shop = retailers.find((r) => r.id === newCbShopId);
    if (!shop) return;
    const payload = {
      retailerId: shop.id,
      retailerName: shop.shopName,
      contactPerson: shop.ownerName,
      phone: shop.phone,
      village: shop.village,
      followUpDate: newCbDate,
      followUpTime: newCbTime,
      method: newCbMethod,
      reason: newCbReason.trim() || 'Evening callback for order',
      notes: newCbNotes.trim() || undefined,
      priority: 'HIGH' as const,
    };
    if (!offlineSync.isOnline) {
      enqueueSalesmanOfflineRecord({
        salesmanId: currentUser.id,
        type: 'FOLLOW_UP',
        retailerId: shop.id,
        shopName: shop.shopName,
        payload,
      });
      setNewCbModal(false);
      onNotify(isHi ? 'कॉलबैक ऑफ़लाइन सेव हुआ।' : 'Callback saved offline for auto-sync.', 'ok');
      return;
    }
    try {
      await createFollowUp(payload);
      setNewCbModal(false);
      setNewCbNotes('');
      onNotify(isHi ? `${shop.shopName} का कॉलबैक शेड्यूल हो गया!` : `Callback scheduled for ${shop.shopName}.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create callback', 'err');
    }
  };

  const handleCompleteCallback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completingCb) return;
    setCompBusy(true);
    try {
      await completeFollowUp(completingCb.id, {
        completionResult: compOutcome,
        completionNote: compNote.trim() || compOutcome.replace(/_/g, ' '),
        nextFollowUpDate: compOutcome === 'CALL_AGAIN' || compOutcome === 'RESCHEDULED' ? compNextDate || todayIso : undefined,
        nextFollowUpTime: compOutcome === 'CALL_AGAIN' || compOutcome === 'RESCHEDULED' ? compNextTime : undefined,
      });
      setCompBusy(false);
      setCompletingCb(null);
      setCompNote('');
      onNotify(isHi ? 'कॉलबैक परिणाम रिकॉर्ड हो गया!' : 'Callback outcome recorded.', 'ok');
    } catch (err) {
      setCompBusy(false);
      onNotify(err instanceof Error ? err.message : 'Failed to update callback', 'err');
    }
  };

  const renderShopCard = (
    shop: Retailer & {
      inTodayBeat?: boolean;
      lastVisitedBy?: string;
      lastVisitOutcome?: string;
      lastVisitRemark?: string;
      lastOrderDate?: string;
      currentOrderStatus?: string;
    },
    inBeat: boolean
  ) => {
    const info = enrichShop(shop);
    const assignedKycReq = shopKycRequests.find(
      (r) => r.retailerId === shop.id && r.assignedSalesmanId === currentUser.id
    );
    const assignedKycMeta = assignedKycReq ? getKycRequestStatusMeta(assignedKycReq.status) : null;
    const todayStatusLabel = info.todayVisit
      ? info.todayVisit.result.replace(/_/g, ' ')
      : isHi
      ? 'विज़िट बाकी'
      : 'Not Visited Today';
    const visitedDone = Boolean(info.todayVisit);
    const lastVisitedBy = shop.lastVisitedBy || info.lastVisit?.salesmanName || '—';
    const lastVisitDateStr = shop.lastVisitDate || info.lastVisit?.visitDate;
    const prevRemark = shop.lastVisitRemark || info.lastVisit?.notes || info.lastVisit?.reason;
    const lastOrderDateStr = shop.lastOrderDate || info.lastOrder?.createdAt;

    return (
      <article
        key={shop.id}
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3 hover:border-[#1D4ED8]/50 transition-colors"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => onOpenShop(shop, 'OVERVIEW', inBeat)}
              className="text-left group cursor-pointer max-w-full"
            >
              <h3 className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-[#1D4ED8] dark:group-hover:text-blue-400 truncate transition-colors">
                {shop.shopName}
              </h3>
            </button>
            <p className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
              {shop.ownerName} · {shop.phone} · {shop.village}
            </p>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              <span className={visitedDone ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-amber-700 dark:text-amber-400 font-semibold'}>
                {todayStatusLabel}
              </span>
              {assignedKycMeta && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className={`font-semibold ${assignedKycMeta.tone}`}>
                    {isHi ? `KYC: ${assignedKycMeta.labelHi}` : `KYC: ${assignedKycMeta.labelEn}`}
                  </span>
                </>
              )}
              {!inBeat && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-indigo-700 dark:text-indigo-400 font-semibold">Outside Assigned Beat</span>
                </>
              )}
            </div>
          </div>

          {canViewFinancials && (
            <div className="text-right shrink-0">
              <p className="text-[10px] text-slate-500 dark:text-slate-400">{isHi ? 'बकाया' : 'Due'}</p>
              <p className="text-sm font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400">
                {formatInr(shop.currentDue)}
              </p>
            </div>
          )}
        </div>

        {/* Previous Visit & Order Metadata (clean unboxed text) */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5">
          <p className="truncate">
            {isHi ? 'अंतिम विज़िट' : 'Last Visit'}: <strong className="text-slate-700 dark:text-slate-200">{formatDateShort(lastVisitDateStr)}</strong>
            {' · '}
            {isHi ? 'द्वारा' : 'By'}: <strong className="text-slate-700 dark:text-slate-200">{lastVisitedBy}</strong>
          </p>
          <p className="truncate">
            {isHi ? 'अंतिम ऑर्डर' : 'Last Order'}: <strong className="text-slate-700 dark:text-slate-200">{formatDateShort(lastOrderDateStr)}</strong>
            {(shop.currentOrderStatus || info.lastOrder?.status) && (
              <span> · {(shop.currentOrderStatus || info.lastOrder?.status || '').replace(/_/g, ' ')}</span>
            )}
          </p>
          {prevRemark && <p className="truncate italic">{isHi ? 'पिछली टिप्पणी' : 'Prev Remark'}: {prevRemark}</p>}
          {shop.reverificationReason && (
            <p className="text-amber-700 dark:text-amber-400 font-semibold truncate">
              Re-verification Task: {shop.reverificationReason}
            </p>
          )}
        </div>

        {/* Quick Touch-Friendly Action Buttons (44px height) */}
        {/* IMPORTANT WORKFLOW: Visit Click -> Shop Details Auto Open -> Start Visit starts Visit Recording */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => onOpenShop(shop, 'OVERVIEW', inBeat)}
            className="min-h-[42px] px-2 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5 shrink-0" />
            <span>{isHi ? 'विज़िट' : 'Visit'}</span>
          </button>
          <a
            href={`tel:${shop.phone}`}
            onClick={(e) => {
              if (isNativeAndroidApp()) {
                e.preventDefault();
                void openSafePhoneDialer(shop.phone);
              }
            }}
            className="min-h-[42px] px-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <Phone className="w-3.5 h-3.5 text-[#0D9488] shrink-0" />
            <span>{isHi ? 'कॉल' : 'Call'}</span>
          </a>
          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
              shop.lat && shop.lng ? `${shop.lat},${shop.lng}` : `${shop.shopName} ${shop.address} ${shop.village}`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              if (isNativeAndroidApp()) {
                e.preventDefault();
                void openSafeMapsNavigation({
                  lat: shop.lat,
                  lng: shop.lng,
                  query: `${shop.shopName} ${shop.address} ${shop.village}`,
                  label: shop.shopName,
                });
              }
            }}
            className="min-h-[42px] px-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <MapPin className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            <span>{isHi ? 'मैप' : 'Map'}</span>
          </a>
          <button
            type="button"
            onClick={() => onOpenShop(shop, 'SALE_ORDER', inBeat)}
            className="min-h-[42px] px-2 rounded-xl bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
            <span>{isHi ? 'ऑर्डर' : 'Order'}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenShop(shop, 'PAYMENT_COLLECTION', inBeat)}
            className="min-h-[42px] px-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <IndianRupee className="w-3.5 h-3.5 shrink-0" />
            <span>{isHi ? 'भुगतान' : 'Pay'}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenShop(shop, 'OVERVIEW', inBeat)}
            className="min-h-[42px] px-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Store className="w-3.5 h-3.5 shrink-0" />
            <span>{isHi ? 'प्रोफ़ाइल' : 'Details'}</span>
          </button>
        </div>

        {/* Always-available Profile Update link + Conditional Assigned KYC Request link */}
        <div className="flex flex-wrap items-center justify-end gap-4">
          <button
            type="button"
            onClick={() => onOpenShop(shop, 'PROFILE_UPDATE', inBeat)}
            className="text-xs font-semibold text-indigo-700 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>{isHi ? 'प्रोफ़ाइल अपडेट' : 'Profile Update'}</span>
          </button>
          {assignedKycReq && (
            <button
              type="button"
              onClick={() => onOpenShop(shop, 'KYC_DOCS', inBeat)}
              className="text-xs font-bold text-amber-700 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>{isHi ? 'KYC अनुरोध खोलें' : 'Open KYC Request'}</span>
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-4">
      {/* ================================================================= */}
      {/* MODE 1: MY BEAT — ASSIGNED SHOPS VISIT MANAGEMENT                 */}
      {/* ================================================================= */}
      {mode === 'MY_BEAT' && (
        <>
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {isHi ? 'मेरी बीट — आवंटित बीट व गाँव' : 'My Assigned Beats & Villages'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {beatPortalData
                    ? `${beatPortalData.assignedBeats.length} ${isHi ? 'बीट' : 'Beat(s)'} · ${beatPortalData.totalAssignedVillages} ${isHi ? 'गाँव' : 'Village(s)'} · ${assignedShops.length} ${isHi ? 'दुकानें' : 'Shop(s)'}`
                    : `${beatNames.join(', ') || 'Assigned Route'} · ${villageNames.join(', ') || 'Route Villages'}`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {beatPortalData && (
                  <button
                    type="button"
                    onClick={() => setChangeReqModalOpen(true)}
                    className="min-h-[38px] px-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>{isHi ? 'बीट परिवर्तन अनुरोध' : 'Beat Change Request'}</span>
                    {beatPortalData.changeRequests.filter((r) => r.status === 'PENDING').length > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-600 text-white text-[10px] font-mono">
                        {beatPortalData.changeRequests.filter((r) => r.status === 'PENDING').length}
                      </span>
                    )}
                  </button>
                )}
                {onRefreshBeatPortal && (
                  <button
                    type="button"
                    onClick={() => void onRefreshBeatPortal()}
                    className="min-h-[38px] px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    title="Refresh Beat Assignment"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Today's Visit & Next Scheduled Beat Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 p-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  {isHi ? 'पूर्ण विज़िट (आज)' : 'Completed Visits'}
                </div>
                <div className="text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  {assignedShops.filter((s) => enrichShop(s).todayVisit).length}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 p-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  {isHi ? 'बाकी विज़िट (आज)' : 'Pending Visits'}
                </div>
                <div className="text-base font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
                  {assignedShops.filter((s) => !enrichShop(s).todayVisit).length}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 p-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  {isHi ? 'आवंटित गाँव' : 'Assigned Villages'}
                </div>
                <div className="text-base font-bold font-mono tabular-nums text-[#1D4ED8] dark:text-blue-400">
                  {beatPortalData ? beatPortalData.totalAssignedVillages : villageNames.length}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 p-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  {isHi ? 'अगली निर्धारित बीट' : 'Next Scheduled Beat'}
                </div>
                <div className="text-xs font-bold text-slate-900 dark:text-white truncate mt-0.5">
                  {beatPortalData?.nextScheduledBeat
                    ? `${beatPortalData.nextScheduledBeat.beatName} (${beatPortalData.nextScheduledBeat.nextScheduledDate || 'Manual'})`
                    : beatNames[0] || '—'}
                </div>
              </div>
            </div>

            {/* Multi-Beat Selector Cards */}
            {beatPortalData && beatPortalData.assignedBeats.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  {isHi ? 'मेरी आवंटित बीट (चुनें)' : 'Assigned Beats (Filter by Beat)'}
                </div>
                <div className="flex overflow-x-auto gap-2 pb-1 no-scrollbar">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAssignedBeatId('ALL');
                      setSelectedAssignedVillageId('ALL');
                    }}
                    className={`min-h-[42px] px-3 py-2 rounded-xl border text-left shrink-0 cursor-pointer transition-colors ${
                      selectedAssignedBeatId === 'ALL'
                        ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-bold">
                      {isHi ? 'सभी बीट' : 'All Assigned Beats'} ({beatPortalData.assignedBeats.length})
                    </div>
                    <div className={`text-[10px] ${selectedAssignedBeatId === 'ALL' ? 'text-slate-300' : 'text-slate-500'}`}>
                      {beatPortalData.totalAssignedVillages} {isHi ? 'गाँव' : 'villages'}
                    </div>
                  </button>
                  {beatPortalData.assignedBeats.map((b) => {
                    const active = selectedAssignedBeatId === b.id;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setSelectedAssignedBeatId(b.id);
                          setSelectedAssignedVillageId('ALL');
                        }}
                        className={`min-h-[42px] px-3 py-2 rounded-xl border text-left shrink-0 cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                            : 'bg-white dark:bg-slate-800/80 text-slate-800 dark:text-slate-100 border-slate-200 dark:border-slate-700 hover:border-[#1D4ED8]/50'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-bold">
                          <span>{b.name}</span>
                          <span className={`font-mono text-[10px] ${active ? 'text-blue-100' : 'text-slate-400'}`}>
                            {b.beatCode}
                          </span>
                          {b.isActiveToday && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                active ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              TODAY
                            </span>
                          )}
                        </div>
                        <div className={`text-[10px] mt-0.5 ${active ? 'text-blue-100' : 'text-slate-500'}`}>
                          {b.villages.length} villages · {b.scheduleSummary}
                          {b.nextScheduledDate ? ` · Next: ${b.nextScheduledDate}` : ''}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Assigned Villages Selector Bar (Strict Assigned Village Filtering) */}
            {visibleAssignedVillages.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  {isHi
                    ? `आवंटित गाँव (${visibleAssignedVillages.length}) — गाँव चुनकर दुकानें देखें`
                    : `Assigned Villages (${visibleAssignedVillages.length}) — Select a village to filter shops`}
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                  <button
                    type="button"
                    onClick={() => setSelectedAssignedVillageId('ALL')}
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                      selectedAssignedVillageId === 'ALL'
                        ? 'bg-[#0D9488] text-white border-[#0D9488]'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {isHi ? 'सभी गाँव' : 'All Villages'} ({visibleAssignedVillages.length})
                  </button>
                  {visibleAssignedVillages.map((v) => {
                    const active = selectedAssignedVillageId === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setSelectedAssignedVillageId(v.id)}
                        className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold border flex items-center gap-1 cursor-pointer ${
                          active
                            ? 'bg-[#0D9488] text-white border-[#0D9488]'
                            : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-[#0D9488]/60'
                        }`}
                      >
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span>{v.name}</span>
                        {v.pincode && (
                          <span className={`font-mono text-[10px] ${active ? 'text-teal-100' : 'text-slate-400'}`}>
                            {v.pincode}
                          </span>
                        )}
                        <span className={`font-mono text-[10px] ${active ? 'text-teal-100' : 'text-slate-500'}`}>
                          ({v.shops.length})
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={beatSearch}
                onChange={(e) => setBeatSearch(e.target.value)}
                placeholder={isHi ? 'दुकान, मालिक, मोबाइल या गांव खोजें...' : 'Search shop, owner, mobile or village...'}
                className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div className="flex overflow-x-auto gap-1.5 pb-1 no-scrollbar">
              {(
                [
                  ['ALL', isHi ? 'सभी' : 'All'],
                  ['NOT_VISITED', isHi ? 'बाकी' : 'Not Visited'],
                  ['VISITED', isHi ? 'विज़िट पूर्ण' : 'Visited'],
                  ['ORDER_RECEIVED', isHi ? 'ऑर्डर मिला' : 'Order Received'],
                  ['NO_ORDER', isHi ? 'नो ऑर्डर' : 'No Order'],
                  ['SHOP_CLOSED', isHi ? 'दुकान बंद' : 'Shop Closed'],
                  ['CALLBACK_PENDING', isHi ? 'कॉलबैक बाकी' : 'Callback Pending'],
                  ['PAYMENT_PENDING', isHi ? 'भुगतान बकाया' : 'Payment Pending'],
                ] as Array<[BeatFilter, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setBeatFilter(key)}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    beatFilter === key
                      ? 'bg-[#0B1F3A] text-white dark:bg-[#1D4ED8]'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredBeatShops.map((shop) => renderShopCard(shop, true))}
          </div>
          {filteredBeatShops.length === 0 && (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500">
              {isHi ? 'इस फ़िल्टर में कोई दुकान नहीं मिली।' : 'No assigned beat shops match this filter.'}
            </div>
          )}

          {changeReqModalOpen && beatPortalData && (
            <SalesmanBeatChangeRequestModal
              portal={beatPortalData}
              isHi={isHi}
              onClose={() => setChangeReqModalOpen(false)}
              onSubmitted={async () => {
                if (onRefreshBeatPortal) await onRefreshBeatPortal();
              }}
              onNotify={onNotify}
            />
          )}
        </>
      )}

      {/* ================================================================= */}
      {/* MODE 2: ALL SHOPS — OUTSIDE BEAT ACCESS                           */}
      {/* ================================================================= */}
      {mode === 'ALL_SHOPS' && (
        <>
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {isHi ? 'सभी दुकानें (आउटसाइड बीट एक्सेस)' : 'All Shops (Outside Beat Access)'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isHi
                    ? 'अन्य बीट की स्वीकृत दुकानों पर विज़िट या ऑर्डर "Outside Assigned Beat" के रूप में टैग होंगे।'
                    : 'Visits & orders outside your assigned beat are automatically tagged as Outside Assigned Beat without altering beat assignment.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadAllShops()}
                className="min-h-[40px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${allShopsLoading ? 'animate-spin' : ''}`} />
                <span>{isHi ? 'खोजें' : 'Refresh'}</span>
              </button>
            </div>

            {allShopsDisabledMsg ? (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
                <Lock className="w-4 h-4 shrink-0" />
                <span>{allShopsDisabledMsg}</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <div className="relative sm:col-span-2 lg:col-span-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={allSearch}
                    onChange={(e) => setAllSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void loadAllShops();
                    }}
                    placeholder={isHi ? 'नाम, मालिक, मोबाइल, गांव, बीट...' : 'Shop, owner, mobile, village...'}
                    className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                  />
                </div>
                <select
                  value={allVillageId}
                  onChange={(e) => setAllVillageId(e.target.value)}
                  className="min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                >
                  <option value="">{isHi ? 'सभी गांव (Village)' : 'All Villages'}</option>
                  {villages.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
                <select
                  value={allAreaId}
                  onChange={(e) => setAllAreaId(e.target.value)}
                  className="min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                >
                  <option value="">{isHi ? 'सभी एरिया (Area)' : 'All Areas'}</option>
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.areaName}
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <select
                    value={allBeatId}
                    onChange={(e) => setAllBeatId(e.target.value)}
                    className="flex-1 min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                  >
                    <option value="">{isHi ? 'सभी बीट (Beat)' : 'All Beats'}</option>
                    {beats.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void loadAllShops()}
                    className="min-h-[44px] px-4 rounded-xl bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer shrink-0"
                  >
                    {isHi ? 'खोजें' : 'Go'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {!allShopsDisabledMsg && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {allShopsList.map((shop) => renderShopCard(shop, Boolean(shop.inTodayBeat)))}
            </div>
          )}
        </>
      )}

      {/* ================================================================= */}
      {/* MODE 3: EVENING CALLBACKS & FOLLOW-UP SYSTEM                      */}
      {/* ================================================================= */}
      {mode === 'FOLLOW_UPS' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {isHi ? 'शाम के कॉलबैक एवं फॉलो-अप' : 'Evening Callbacks & Follow-ups'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isHi
                    ? 'अधूरे कॉलबैक अगले दिन स्वतः आगे बढ़ जाते हैं। फोन ऑर्डर लेने पर कॉलबैक ऑर्डर से लिंक होता है।'
                    : 'Unresolved callbacks automatically carry forward. Taking a phone order links directly to the callback.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNewCbModal(true)}
                className="min-h-[44px] px-4 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>{isHi ? 'नया कॉलबैक जोड़ें' : 'Add Callback'}</span>
              </button>
            </div>

            <div className="flex overflow-x-auto gap-1.5 pb-1 no-scrollbar">
              {(
                [
                  ['DUE_TODAY', `${isHi ? 'आज के' : 'Due Today'} (${followUpBuckets.dueToday.length})`],
                  ['OVERDUE', `${isHi ? 'ओवरड्यू' : 'Overdue'} (${followUpBuckets.overdue.length})`],
                  ['UPCOMING', `${isHi ? 'आगामी' : 'Upcoming'} (${followUpBuckets.upcoming.length})`],
                  ['ORDER_PROMISED', `${isHi ? 'ऑर्डर वादा' : 'Order Promised'} (${followUpBuckets.orderPromised.length})`],
                  ['COMPLETED', `${isHi ? 'पूर्ण इतिहास' : 'Completed'} (${followUpBuckets.completed.length})`],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setCbTab(k)}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    cbTab === k
                      ? 'bg-[#0B1F3A] text-white dark:bg-[#1D4ED8]'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {activeFollowList.map((fu) => {
              const linkedShop = retailers.find((r) => r.id === fu.retailerId);
              return (
                <div
                  key={fu.id}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">{fu.retailerName}</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {fu.contactPerson} · {fu.phone} · {fu.village}
                      </p>
                      <p className="text-xs text-slate-700 dark:text-slate-200 mt-1 font-medium">
                        {fu.followUpDate} · {fu.followUpTime} · {fu.method.replace(/_/g, ' ')}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{fu.reason}</p>
                      {fu.completionResult && (
                        <p className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold mt-1">
                          Outcome: {fu.completionResult.replace(/_/g, ' ')} {fu.relatedOrderId ? `· Linked Order` : ''}
                        </p>
                      )}
                    </div>
                  </div>

                  {fu.status === 'PENDING' && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <a
                        href={`tel:${fu.phone}`}
                        onClick={(e) => {
                          if (isNativeAndroidApp()) {
                            e.preventDefault();
                            void openSafePhoneDialer(fu.phone);
                          }
                        }}
                        className="min-h-[40px] px-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold flex items-center justify-center gap-1"
                      >
                        <Phone className="w-3.5 h-3.5 text-[#0D9488]" />
                        <span>{isHi ? 'कॉल' : 'Call'}</span>
                      </a>
                      {linkedShop && (
                        <button
                          type="button"
                          onClick={() => onTakePhoneOrderForCallback(linkedShop, fu.id)}
                          className="min-h-[40px] px-2 rounded-xl bg-[#0D9488] text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                          <span>{isHi ? 'फोन ऑर्डर' : 'Phone Order'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setCompletingCb(fu);
                          setCompOutcome('RESCHEDULED');
                          setCompNextDate(todayIso);
                        }}
                        className="min-h-[40px] px-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-semibold cursor-pointer"
                      >
                        {isHi ? 'री-शेड्यूल' : 'Reschedule'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCompletingCb(fu);
                          setCompOutcome('ORDER_RECEIVED');
                        }}
                        className="min-h-[40px] px-2 rounded-xl bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer"
                      >
                        {isHi ? 'पूर्ण करें' : 'Complete'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {activeFollowList.length === 0 && (
              <div className="md:col-span-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500">
                {isHi ? 'इस श्रेणी में कोई कॉलबैक नहीं है।' : 'No callbacks in this tab.'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODE 4: PERMANENT VISIT HISTORY                                   */}
      {/* ================================================================= */}
      {mode === 'VISIT_HISTORY' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {isHi ? 'स्थायी शॉप विज़िट इतिहास' : 'Permanent Shop Visit History'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="date"
                value={histDate}
                onChange={(e) => setHistDate(e.target.value)}
                className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              />
              <input
                type="text"
                value={histSearch}
                onChange={(e) => setHistSearch(e.target.value)}
                placeholder={isHi ? 'दुकान या गांव खोजें...' : 'Filter by shop or village...'}
                className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              />
              <select
                value={histType}
                onChange={(e) => setHistType(e.target.value as 'ALL' | 'BEAT' | 'OUTSIDE_BEAT')}
                className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              >
                <option value="ALL">All Visits</option>
                <option value="BEAT">Assigned Beat Only</option>
                <option value="OUTSIDE_BEAT">Outside Beat Only</option>
              </select>
            </div>
          </div>

          <div className="space-y-2.5">
            {shopVisits
              .filter((v) => v.salesmanId === currentUser.id)
              .filter((v) => (!histDate || v.visitDate === histDate))
              .filter((v) => (histType === 'ALL' ? true : (v.visitType || 'BEAT') === histType))
              .filter((v) =>
                !histSearch.trim()
                  ? true
                  : `${v.retailerName} ${v.village} ${v.result} ${v.notes || ''}`
                      .toLowerCase()
                      .includes(histSearch.trim().toLowerCase())
              )
              .slice(0, 60)
              .map((v) => (
                <div
                  key={v.id}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      {v.retailerName} · <span className="font-normal text-slate-500">{v.village}</span>
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      Visited By: <strong>{v.salesmanName}</strong>
                      {v.actualBeatName ? ` · Beat: ${v.actualBeatName}` : ''}
                      {v.actualRouteName ? ` · Route: ${v.actualRouteName}` : ''}
                      {v.visitPurpose ? ` · ${v.visitPurpose}` : ''}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {v.visitDate} · {formatTimeShort(v.startTime)} → {formatTimeShort(v.endTime)} ({v.durationMinutes || 1}m)
                      {' · '}
                      <strong className="text-slate-700 dark:text-slate-200">{v.result.replace(/_/g, ' ')}</strong>
                      {v.orderReference ? ` · Order ${v.orderReference}` : ''}
                      {v.visitType === 'OUTSIDE_BEAT' && ' · Dynamic / Outside Beat'}
                    </p>
                    {(v.remarks || v.notes) && <p className="text-[11px] text-slate-500 italic">{v.remarks || v.notes}</p>}
                  </div>
                  {v.gpsLocation && (
                    <span className="text-[11px] font-mono text-[#5A3828] dark:text-[#E8D0A8]">
                      GPS {v.gpsLocation.lat.toFixed(4)}, {v.gpsLocation.lng.toFixed(4)}
                    </span>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* ACTIVE VISIT SHEET / MODAL (START TIME + GPS + OUTCOME + CALLBACK)*/}
      {/* ================================================================= */}
      {activeVisitShop && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold text-[#0D9488]">
                  {isHi ? 'विज़िट प्रारंभ समय रिकॉर्ड किया गया' : 'Visit Started'} · {formatTimeShort(activeVisitShop.startTime)}
                  {!activeVisitShop.inBeat && ' · Outside Assigned Beat'}
                </p>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{activeVisitShop.shop.shopName}</h3>
                <p className="text-xs text-slate-500">{activeVisitShop.shop.ownerName} · {activeVisitShop.shop.village}</p>
                <p className="text-[11px] text-slate-500 font-mono mt-0.5">{activeVisitShop.gpsStatus}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveVisitShop(null)}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick In-Visit Actions */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  const s = activeVisitShop.shop;
                  setActiveVisitShop(null);
                  onOpenShop(s, 'SALE_ORDER');
                }}
                className="min-h-[42px] px-2 rounded-xl bg-[#0D9488]/10 text-[#0D9488] border border-[#0D9488]/30 text-xs font-bold cursor-pointer"
              >
                {isHi ? 'ऑर्डर लें' : 'Take Order'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const s = activeVisitShop.shop;
                  setActiveVisitShop(null);
                  onOpenShop(s, 'PAYMENT_COLLECTION');
                }}
                className="min-h-[42px] px-2 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-xs font-bold cursor-pointer"
              >
                {isHi ? 'भुगतान लें' : 'Collect Pay'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const s = activeVisitShop.shop;
                  setActiveVisitShop(null);
                  onOpenShopKyc(s);
                }}
                className="min-h-[42px] px-2 rounded-xl bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 text-xs font-bold cursor-pointer"
              >
                {isHi ? 'शॉप KYC' : 'Shop KYC'}
              </button>
            </div>

            <form onSubmit={handleCompleteVisit} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                  {isHi ? 'विज़िट परिणाम / नो-ऑर्डर कारण चुनें' : 'Select Visit Outcome / No-Order Reason'}
                </label>
                <select
                  value={visitOutcome}
                  onChange={(e) => {
                    const next = e.target.value as VisitResultType;
                    setVisitOutcome(next);
                    const opt = ALL_VISIT_OUTCOME_OPTIONS.find((x) => x.value === next);
                    if (opt?.suggestCallback) setScheduleCallback(true);
                  }}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium"
                >
                  {ALL_VISIT_OUTCOME_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {isHi ? `${opt.labelHi} (${opt.labelEn})` : `${opt.labelEn} (${opt.labelHi})`}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  {isHi ? 'विज़िट टिप्पणी (Remarks)' : 'Visit Remarks'} {visitOutcome === 'OTHER' ? '*' : ''}
                </label>
                <textarea
                  rows={2}
                  value={visitRemark}
                  onChange={(e) => setVisitRemark(e.target.value)}
                  placeholder={isHi ? 'दुकानदार से हुई बातचीत या विशेष जानकारी लिखें...' : 'Enter visit notes or shopkeeper feedback...'}
                  className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={scheduleCallback}
                  onChange={(e) => setScheduleCallback(e.target.checked)}
                />
                <span>{isHi ? 'शाम का कॉलबैक / अगला फॉलो-अप शेड्यूल करें' : 'Schedule Evening Callback / Follow-up'}</span>
              </label>

              {scheduleCallback && (
                <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <input
                    type="date"
                    value={cbDate}
                    onChange={(e) => setCbDate(e.target.value)}
                    className="min-h-[40px] px-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                  />
                  <input
                    type="time"
                    value={cbTime}
                    onChange={(e) => setCbTime(e.target.value)}
                    className="min-h-[40px] px-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                  />
                  <select
                    value={cbMethod}
                    onChange={(e) => setCbMethod(e.target.value as FollowUpMethod)}
                    className="min-h-[40px] px-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                  >
                    <option value="PHONE_CALL">Phone Call</option>
                    <option value="PHYSICAL_VISIT">Physical Visit</option>
                    <option value="WHATSAPP">WhatsApp</option>
                  </select>
                </div>
              )}

              <button
                type="submit"
                disabled={visitSaving}
                className="w-full min-h-[48px] rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{visitSaving ? 'Saving...' : isHi ? 'विज़िट पूर्ण कर सेव करें' : 'Complete & Save Visit'}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ADD CALLBACK MODAL */}
      {newCbModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleCreateCallback}
            className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {isHi ? 'नया कॉलबैक शेड्यूल करें' : 'Schedule Evening Callback'}
              </h3>
              <button type="button" onClick={() => setNewCbModal(false)} className="p-2 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <select
              value={newCbShopId}
              onChange={(e) => setNewCbShopId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
            >
              {retailers.filter((r) => r.status === 'APPROVED').map((r) => (
                <option key={r.id} value={r.id}>
                  {r.shopName} ({r.village})
                </option>
              ))}
            </select>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="date"
                value={newCbDate}
                onChange={(e) => setNewCbDate(e.target.value)}
                className="min-h-[42px] px-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              />
              <input
                type="time"
                value={newCbTime}
                onChange={(e) => setNewCbTime(e.target.value)}
                className="min-h-[42px] px-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              />
              <select
                value={newCbMethod}
                onChange={(e) => setNewCbMethod(e.target.value as FollowUpMethod)}
                className="min-h-[42px] px-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              >
                <option value="PHONE_CALL">Phone</option>
                <option value="PHYSICAL_VISIT">Physical Visit</option>
              </select>
            </div>
            <input
              type="text"
              value={newCbReason}
              onChange={(e) => setNewCbReason(e.target.value)}
              placeholder="Reason (e.g. Shaam ko phone karna, tab order dunga)"
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
            />
            <textarea
              rows={2}
              value={newCbNotes}
              onChange={(e) => setNewCbNotes(e.target.value)}
              placeholder="Remarks..."
              className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
            />
            <button
              type="submit"
              className="w-full min-h-[46px] rounded-xl bg-[#1D4ED8] text-white font-bold text-sm cursor-pointer"
            >
              {isHi ? 'कॉलबैक सेव करें' : 'Save Callback'}
            </button>
          </form>
        </div>
      )}

      {/* COMPLETE / RESCHEDULE CALLBACK MODAL */}
      {completingCb && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleCompleteCallback}
            className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {completingCb.retailerName}
              </h3>
              <button type="button" onClick={() => setCompletingCb(null)} className="p-2 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <select
              value={compOutcome}
              onChange={(e) => setCompOutcome(e.target.value as FollowUpCompletionResult)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
            >
              <option value="ORDER_RECEIVED">Order Received (ऑर्डर मिला)</option>
              <option value="ORDER_REFUSED">No Order (ऑर्डर नहीं मिला)</option>
              <option value="CALL_AGAIN">Call Again (फिर कॉल करें)</option>
              <option value="CUSTOMER_NOT_RESPONDING">Shopkeeper Not Available</option>
              <option value="RESCHEDULED">Reschedule Callback</option>
              <option value="PAYMENT_PROMISED">Payment Promised / Other</option>
            </select>
            {(compOutcome === 'CALL_AGAIN' || compOutcome === 'RESCHEDULED') && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={compNextDate}
                  onChange={(e) => setCompNextDate(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                />
                <input
                  type="time"
                  value={compNextTime}
                  onChange={(e) => setCompNextTime(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>
            )}
            <textarea
              rows={2}
              value={compNote}
              onChange={(e) => setCompNote(e.target.value)}
              placeholder="Call outcome remarks..."
              className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
            />
            <button
              type="submit"
              disabled={compBusy}
              className="w-full min-h-[46px] rounded-xl bg-[#1D4ED8] text-white font-bold text-sm cursor-pointer"
            >
              {compBusy ? 'Saving...' : isHi ? 'कॉलबैक परिणाम सेव करें' : 'Save Callback Outcome'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Bell, CheckCircle2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Retailer, ShopKycRequest } from '../../types';
import { SalesmanFieldShell } from './SalesmanFieldShell';
import { SalesmanHomeDashboard } from './SalesmanHomeDashboard';
import { SalesmanBeatAndShopsView, type ShopListPersistedState } from './SalesmanBeatAndShopsView';
import { SalesmanShopKycModal, SalesmanShopKycQueueView } from './SalesmanShopKycModal';
import { SalesmanIssuesAndExpiryView } from './SalesmanIssuesAndExpiryView';
import { SalesmanOrdersHubView } from './SalesmanOrdersHubView';
import { SalesmanDayClosingAndReportsView } from './SalesmanDayClosingAndReportsView';
import { SalesmanMoreHubView, SalesmanPaymentsView } from './SalesmanPaymentsAndMoreView';
import { SalesmanShopDetailView, type ShopProfileTab } from './SalesmanShopDetailView';
import { CatalogueViewerModal } from '../common/CatalogueViewerModal';
import {
  loadSalesmanOfflineQueue,
  removeSalesmanOfflineItem,
  updateSalesmanOfflineItem,
  type OfflineFieldQueueItem,
} from '../../utils/salesmanOfflineQueue';
import { erpApiFetch } from '../../utils/erpApi';
import type { SalesmanPortalBeatPayload } from '../common/beatSystemTypes';
import {
  formatDateShort,
  type SalesmanOrderSubTab,
  type SalesmanPrimaryTab,
  type SalesmanSubSection,
} from './salesmanNavTypes';

export const SalesmanModule: React.FC = () => {
  const {
    currentUser,
    retailers,
    beats,
    villages,
    salesmanAreaAssignments,
    salesmanDaySessions,
    followUps,
    notifications,
    cataloguePdfs,
    shopKycRequests,
    markNotificationRead,
    recordShopVisit,
    createFollowUp,
    submitShopKycUpdate,
    submitShopProductIssue,
    submitShopExpiryReport,
    offlineSync,
    language,
  } = useApp();

  const isHi = language === 'hi';
  const todayIso = new Date().toISOString().slice(0, 10);

  // Navigation state
  const [primaryTab, setPrimaryTab] = useState<SalesmanPrimaryTab>('HOME');
  const [subSection, setSubSection] = useState<SalesmanSubSection>('NONE');
  const [orderSubTab, setOrderSubTab] = useState<SalesmanOrderSubTab>('NEW_ORDER');
  const [preselectedShopId, setPreselectedShopId] = useState<string | undefined>(undefined);
  const [linkedCallbackId, setLinkedCallbackId] = useState<string | undefined>(undefined);

  // Modals & Shop Details Navigation (with persisted list filters, scroll restore & Browser Back support)
  const [selectedShopDetail, setSelectedShopDetail] = useState<{
    shopId: string;
    shop: Retailer;
    initialTab: ShopProfileTab;
    inTodayBeat: boolean;
    returnScrollKey: string;
  } | null>(null);
  const [shopListFilters, setShopListFilters] = useState<ShopListPersistedState>({
    beatSearch: '',
    beatFilter: 'ALL',
    allSearch: '',
    allVillageId: '',
    allAreaId: '',
    allBeatId: '',
  });
  const savedScrollPositionsRef = useRef<Record<string, number>>({});
  const pushedShopHistoryRef = useRef<boolean>(false);
  const [kycModalTarget, setKycModalTarget] = useState<{
    shop: Retailer;
    kycRequest?: ShopKycRequest;
  } | null>(null);
  const [cataloguesOpen, setCataloguesOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; type: 'ok' | 'err' } | null>(null);
  const [checkins, setCheckins] = useState<Record<string, { photo: string; time: string }>>({});

  // Offline Field Queue state
  const [offlineQueue, setOfflineQueue] = useState<OfflineFieldQueueItem[]>(() =>
    loadSalesmanOfflineQueue(currentUser.id)
  );
  const [syncingOffline, setSyncingOffline] = useState(false);

  const showToast = useCallback((text: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ text, type });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  }, []);

  // Normalized multi-beat / multi-village portal sync from SQLite backend
  const [beatPortal, setBeatPortal] = useState<SalesmanPortalBeatPayload | null>(null);
  const loadBeatPortal = useCallback(async () => {
    try {
      const data = await erpApiFetch<SalesmanPortalBeatPayload>('/api/beat-system/salesman-portal');
      if (data && Array.isArray(data.assignedBeats)) {
        setBeatPortal(data);
      }
    } catch {
      // Fall back cleanly to bootstrap state if offline
    }
  }, []);

  useEffect(() => {
    void loadBeatPortal();
  }, [loadBeatPortal, currentUser.id, beats.length, salesmanAreaAssignments.length, villages.length, retailers.length]);

  // Compute today's assigned Beats, Villages, and Shops (strictly read-only for Salesman)
  const assignedBeatIds = useMemo(() => {
    const ids = new Set<string>();
    (beatPortal?.assignedBeats || []).forEach((b) => ids.add(b.id));
    beats
      .filter((b) => b.assignedSalesmanId === currentUser.id && b.isActive !== false)
      .forEach((b) => ids.add(b.id));
    salesmanAreaAssignments
      .filter((a) => a.salesmanId === currentUser.id && a.status === 'ACTIVE')
      .forEach((a) => {
        (a.beatIds || []).forEach((bid) => ids.add(bid));
      });
    return Array.from(ids);
  }, [beatPortal, beats, salesmanAreaAssignments, currentUser.id]);

  const assignedBeats = useMemo(() => {
    const idSet = new Set(assignedBeatIds);
    return beats.filter((b) => idSet.has(b.id));
  }, [beats, assignedBeatIds]);

  const assignedVillageIds = useMemo(() => {
    const ids = new Set<string>();
    (beatPortal?.assignedVillages || []).forEach((v) => ids.add(v.id));
    salesmanAreaAssignments
      .filter((a) => a.salesmanId === currentUser.id && a.status === 'ACTIVE')
      .forEach((a) => {
        (a.villageIds || []).forEach((vid) => ids.add(vid));
      });
    villages
      .filter((v) => v.assignedSalesmanId === currentUser.id || (v.beatId && assignedBeatIds.includes(v.beatId)))
      .forEach((v) => ids.add(v.id));
    return ids;
  }, [beatPortal, salesmanAreaAssignments, villages, currentUser.id, assignedBeatIds]);

  const assignedVillageNameSet = useMemo(() => {
    const names = new Set<string>();
    (beatPortal?.assignedVillages || []).forEach((v) => names.add(v.name.trim().toLowerCase()));
    villages
      .filter((v) => assignedVillageIds.has(v.id))
      .forEach((v) => names.add(v.name.trim().toLowerCase()));
    return names;
  }, [beatPortal, villages, assignedVillageIds]);

  const assignedShops = useMemo(() => {
    return retailers.filter((r) => {
      if (r.status === 'BLOCKED') return false;
      if (r.assignedSalesmanId === currentUser.id) return true;
      if (r.beatId && assignedBeatIds.includes(r.beatId)) return true;
      if (r.villageId && assignedVillageIds.has(r.villageId)) return true;
      if (r.village && assignedVillageNameSet.has(r.village.trim().toLowerCase())) return true;
      return false;
    });
  }, [retailers, currentUser.id, assignedBeatIds, assignedVillageIds, assignedVillageNameSet]);

  // All shops available in dropdowns (assigned first, then others so outside-beat selections work cleanly)
  const selectableShops = useMemo(() => {
    const assignedSet = new Set(assignedShops.map((s) => s.id));
    const others = retailers.filter((r) => !assignedSet.has(r.id) && r.status !== 'BLOCKED');
    return [...assignedShops, ...others];
  }, [assignedShops, retailers]);

  const beatNames = useMemo(() => {
    if (beatPortal && beatPortal.assignedBeats.length > 0) {
      return beatPortal.assignedBeats.map((b) => b.name);
    }
    return assignedBeats.map((b) => b.name);
  }, [beatPortal, assignedBeats]);

  const villageNames = useMemo(() => {
    const names = new Set<string>();
    (beatPortal?.assignedVillages || []).forEach((v) => names.add(v.name));
    villages.filter((v) => assignedVillageIds.has(v.id)).forEach((v) => names.add(v.name));
    assignedShops.forEach((s) => {
      if (s.village) names.add(s.village);
    });
    return Array.from(names);
  }, [beatPortal, villages, assignedVillageIds, assignedShops]);

  const todaySession = useMemo(
    () =>
      salesmanDaySessions.find(
        (s) => s.salesmanId === currentUser.id && s.date === todayIso
      ) || null,
    [salesmanDaySessions, currentUser.id, todayIso]
  );

  // Counters for badges
  const myNotifications = useMemo(
    () =>
      notifications
        .filter((n) => !n.targetUserId || n.targetUserId === currentUser.id)
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
    [notifications, currentUser.id]
  );
  const unreadNotifCount = useMemo(
    () => myNotifications.filter((n) => !n.isRead).length,
    [myNotifications]
  );
  const pendingCallbacksCount = useMemo(
    () =>
      followUps.filter(
        (f) =>
          f.salesmanId === currentUser.id &&
          f.status === 'PENDING' &&
          f.followUpDate <= todayIso
      ).length,
    [followUps, currentUser.id, todayIso]
  );
  const pendingKycTasksCount = useMemo(
    () =>
      shopKycRequests.filter(
        (r) =>
          r.assignedSalesmanId === currentUser.id &&
          ['KYC_REQUESTED', 'IN_PROGRESS', 'REJECTED_CORRECTION_REQUIRED'].includes(r.status)
      ).length,
    [shopKycRequests, currentUser.id]
  );
  const offlinePendingCount = useMemo(
    () =>
      (offlineSync.pendingCount || 0) +
      offlineQueue.filter((q) => q.status === 'PENDING_SYNC').length,
    [offlineSync.pendingCount, offlineQueue]
  );

  // Sync local offline field queue automatically on reconnect or button click
  const syncOfflineFieldQueue = useCallback(async () => {
    const current = loadSalesmanOfflineQueue(currentUser.id);
    setOfflineQueue(current);
    const pending = current.filter((item) => item.status === 'PENDING_SYNC');
    if (pending.length === 0) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    setSyncingOffline(true);
    let syncedCount = 0;
    for (const item of pending) {
      try {
        if (item.type === 'VISIT') {
          await recordShopVisit(item.payload as any);
          removeSalesmanOfflineItem(item.localId);
          syncedCount += 1;
        } else if (item.type === 'FOLLOW_UP') {
          await createFollowUp(item.payload as any);
          removeSalesmanOfflineItem(item.localId);
          syncedCount += 1;
        } else if (item.type === 'KYC_UPDATE') {
          const res = await submitShopKycUpdate(item.retailerId, item.payload as any);
          if (res.success) {
            removeSalesmanOfflineItem(item.localId);
            syncedCount += 1;
          } else {
            updateSalesmanOfflineItem(item.localId, { status: 'ERROR', errorMessage: res.error });
          }
        } else if (item.type === 'PRODUCT_ISSUE') {
          const res = await submitShopProductIssue(item.payload as any);
          if (res.success) {
            removeSalesmanOfflineItem(item.localId);
            syncedCount += 1;
          } else {
            updateSalesmanOfflineItem(item.localId, { status: 'ERROR', errorMessage: res.error });
          }
        } else if (item.type === 'EXPIRY_REPORT') {
          const res = await submitShopExpiryReport(item.payload as any);
          if (res.success) {
            removeSalesmanOfflineItem(item.localId);
            syncedCount += 1;
          } else {
            updateSalesmanOfflineItem(item.localId, { status: 'ERROR', errorMessage: res.error });
          }
        }
      } catch (err) {
        updateSalesmanOfflineItem(item.localId, {
          status: 'ERROR',
          errorMessage: err instanceof Error ? err.message : 'Sync failed',
        });
      }
    }
    setSyncingOffline(false);
    setOfflineQueue(loadSalesmanOfflineQueue(currentUser.id));
    if (syncedCount > 0) {
      showToast(
        isHi
          ? `${syncedCount} ऑफ़लाइन फ़ील्ड रिकॉर्ड सफलतापूर्वक सिंक हो गए।`
          : `${syncedCount} offline field record(s) synced automatically.`
      );
    }
  }, [
    currentUser.id,
    recordShopVisit,
    createFollowUp,
    submitShopKycUpdate,
    submitShopProductIssue,
    submitShopExpiryReport,
    showToast,
    isHi,
  ]);

  useEffect(() => {
    const onOnline = () => {
      void syncOfflineFieldQueue();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [syncOfflineFieldQueue]);

  // Listen for global ERP deep-link navigation
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail) return;
      if (detail.section === 'team_chat' || detail.section === 'chat') {
        setPrimaryTab('MORE');
        setSubSection('TEAM_CHAT');
      } else if (detail.section === 'orders') {
        setPrimaryTab('ORDERS');
        setSubSection('NONE');
        setOrderSubTab('TRACK_ORDERS');
      }
    };
    window.addEventListener('erp:navigate', handler);
    return () => window.removeEventListener('erp:navigate', handler);
  }, []);

  const updateShopListFilters = useCallback((patch: Partial<ShopListPersistedState>) => {
    setShopListFilters((prev) => ({ ...prev, ...patch }));
  }, []);

  const restoreScrollPosition = useCallback((key: string) => {
    const savedY = savedScrollPositionsRef.current[key] ?? 0;
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: savedY, behavior: 'auto' });
      });
    });
  }, []);

  const closeShopDetailDirectly = useCallback(
    (returnScrollKey?: string) => {
      pushedShopHistoryRef.current = false;
      setSelectedShopDetail(null);
      if (returnScrollKey) {
        restoreScrollPosition(returnScrollKey);
      }
    },
    [restoreScrollPosition]
  );

  // Browser Back & Android Hardware Back listener when Shop Details is open
  useEffect(() => {
    const onPopState = () => {
      setSelectedShopDetail((curr) => {
        if (!curr) return null;
        pushedShopHistoryRef.current = false;
        restoreScrollPosition(curr.returnScrollKey);
        return null;
      });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [restoreScrollPosition]);

  // Navigation helpers
  const handleSelectPrimary = (tab: SalesmanPrimaryTab) => {
    pushedShopHistoryRef.current = false;
    setSelectedShopDetail(null);
    setPrimaryTab(tab);
    setSubSection('NONE');
    setOfflineQueue(loadSalesmanOfflineQueue(currentUser.id));
  };

  const handleSelectSubSection = (sub: SalesmanSubSection) => {
    pushedShopHistoryRef.current = false;
    setSelectedShopDetail(null);
    setPrimaryTab('MORE');
    setSubSection(sub);
    setOfflineQueue(loadSalesmanOfflineQueue(currentUser.id));
  };

  const handleOpenShop = (
    shop: Retailer,
    initialTab: ShopProfileTab = 'OVERVIEW',
    inTodayBeatOverride?: boolean
  ) => {
    const scrollKey = `${primaryTab}:${subSection}`;
    savedScrollPositionsRef.current[scrollKey] = window.scrollY || document.documentElement.scrollTop || 0;
    const isInBeat =
      typeof inTodayBeatOverride === 'boolean'
        ? inTodayBeatOverride
        : assignedShops.some((s) => s.id === shop.id);

    try {
      window.history.pushState(
        { miSalesmanShopId: shop.id, miSalesmanShopTab: initialTab, miReturnKey: scrollKey },
        '',
        window.location.href
      );
      pushedShopHistoryRef.current = true;
    } catch {
      pushedShopHistoryRef.current = false;
    }

    setSelectedShopDetail({
      shopId: shop.id,
      shop,
      initialTab,
      inTodayBeat: isInBeat,
      returnScrollKey: scrollKey,
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleBackFromShop = () => {
    const returnKey = selectedShopDetail?.returnScrollKey;
    if (pushedShopHistoryRef.current) {
      pushedShopHistoryRef.current = false;
      window.history.back();
      return;
    }
    closeShopDetailDirectly(returnKey);
  };

  const handleTakePhoneOrderForCallback = (shop: Retailer, callbackId: string) => {
    setPreselectedShopId(shop.id);
    setLinkedCallbackId(callbackId);
    setOrderSubTab('NEW_ORDER');
    setPrimaryTab('ORDERS');
    setSubSection('NONE');
  };

  // Sub-section title bar when deep inside More
  const subSectionBackBar =
    primaryTab === 'MORE' && subSection !== 'NONE' && !selectedShopDetail ? (
      <div className="mb-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setSubSection('NONE')}
          className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 hover:bg-slate-50"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{isHi ? 'सभी विकल्प (More)' : 'Back to More'}</span>
        </button>
      </div>
    ) : null;

  return (
    <SalesmanFieldShell
      primaryTab={primaryTab}
      subSection={subSection}
      onSelectPrimary={handleSelectPrimary}
      onSelectSubSection={handleSelectSubSection}
      onOpenNotifications={() => setNotificationsOpen(true)}
      unreadCount={unreadNotifCount}
      pendingCallbacksCount={pendingCallbacksCount}
      pendingKycTasksCount={pendingKycTasksCount}
      offlinePendingCount={offlinePendingCount}
    >
      {/* Floating Feedback Toast */}
      {toast && (
        <div
          className={`mb-3 rounded-xl px-4 py-3 text-xs font-semibold border flex items-center justify-between gap-2 shadow-sm ${
            toast.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toast.text}</span>
          </div>
          <button type="button" onClick={() => setToast(null)} className="p-1" aria-label="Dismiss">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {selectedShopDetail ? (
        <SalesmanShopDetailView
          key={selectedShopDetail.shopId}
          shopId={selectedShopDetail.shopId}
          shop={
            retailers.find((r) => r.id === selectedShopDetail.shopId) || selectedShopDetail.shop
          }
          initialTab={selectedShopDetail.initialTab}
          inTodayBeat={selectedShopDetail.inTodayBeat}
          checkinInfo={checkins[selectedShopDetail.shopId]}
          onCheckinSuccess={(photoUrl) =>
            setCheckins((prev) => ({
              ...prev,
              [selectedShopDetail.shopId]: {
                photo: photoUrl,
                time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
              },
            }))
          }
          onBack={handleBackFromShop}
        />
      ) : (
        <>
          {subSectionBackBar}

          {primaryTab === 'HOME' && (
            <SalesmanHomeDashboard
              todaySession={todaySession}
              assignedShops={assignedShops}
              beatNames={beatNames}
              villageNames={villageNames}
              onStartOrResumeSuccess={showToast}
              onGoToBeat={() => handleSelectPrimary('MY_BEAT')}
              onGoToTakeOrder={() => {
                setOrderSubTab('NEW_ORDER');
                handleSelectPrimary('ORDERS');
              }}
              onGoToHardBookPhoto={() => {
                setOrderSubTab('HARD_BOOK_PHOTO');
                handleSelectPrimary('ORDERS');
              }}
              onGoToPayment={() => handleSelectSubSection('PAYMENTS')}
              onGoToShopKyc={(shop, req) => {
                if (shop && req) setKycModalTarget({ shop, kycRequest: req });
                else if (shop) handleOpenShop(shop, 'KYC_DOCS');
                else handleSelectSubSection('SHOP_KYC_LIST');
              }}
              onGoToCallbacks={() => handleSelectSubSection('FOLLOW_UPS')}
              onGoToDayClosing={() => handleSelectSubSection('DAY_CLOSING')}
              onOpenShop={(shop) => handleOpenShop(shop, 'OVERVIEW')}
            />
          )}

          {primaryTab === 'MY_BEAT' && (
            <SalesmanBeatAndShopsView
              mode="MY_BEAT"
              assignedShops={assignedShops}
              beatNames={beatNames}
              villageNames={villageNames}
              beatPortalData={beatPortal}
              onRefreshBeatPortal={loadBeatPortal}
              persistedFilters={shopListFilters}
              onUpdateFilters={updateShopListFilters}
              onNotify={showToast}
              onOpenShop={handleOpenShop}
              onOpenShopKyc={(shop) => handleOpenShop(shop, 'PROFILE_UPDATE')}
              onTakePhoneOrderForCallback={handleTakePhoneOrderForCallback}
            />
          )}

          {primaryTab === 'ALL_SHOPS' && (
            <SalesmanBeatAndShopsView
              mode="ALL_SHOPS"
              assignedShops={assignedShops}
              beatNames={beatNames}
              villageNames={villageNames}
              persistedFilters={shopListFilters}
              onUpdateFilters={updateShopListFilters}
              onNotify={showToast}
              onOpenShop={handleOpenShop}
              onOpenShopKyc={(shop) => handleOpenShop(shop, 'PROFILE_UPDATE')}
              onTakePhoneOrderForCallback={handleTakePhoneOrderForCallback}
            />
          )}

          {primaryTab === 'ORDERS' && (
            <SalesmanOrdersHubView
              shops={selectableShops}
              assignedBeatIds={assignedBeatIds}
              initialSubTab={orderSubTab}
              preselectedShopId={preselectedShopId}
              linkedCallbackId={linkedCallbackId}
              onClearCallbackLink={() => setLinkedCallbackId(undefined)}
              onOpenChatTab={() => handleSelectSubSection('TEAM_CHAT')}
            />
          )}

          {primaryTab === 'MORE' && subSection === 'PAYMENTS' && (
            <SalesmanPaymentsView
              shops={selectableShops}
              preselectedShopId={preselectedShopId}
            />
          )}

          {primaryTab === 'MORE' && subSection === 'FOLLOW_UPS' && (
            <SalesmanBeatAndShopsView
              mode="FOLLOW_UPS"
              assignedShops={assignedShops}
              beatNames={beatNames}
              villageNames={villageNames}
              onNotify={showToast}
              onOpenShop={handleOpenShop}
              onOpenShopKyc={(shop) => handleOpenShop(shop, 'PROFILE_UPDATE')}
              onTakePhoneOrderForCallback={handleTakePhoneOrderForCallback}
            />
          )}

          {primaryTab === 'MORE' && subSection === 'VISIT_HISTORY' && (
            <SalesmanBeatAndShopsView
              mode="VISIT_HISTORY"
              assignedShops={assignedShops}
              beatNames={beatNames}
              villageNames={villageNames}
              onNotify={showToast}
              onOpenShop={handleOpenShop}
              onOpenShopKyc={(shop) => handleOpenShop(shop, 'PROFILE_UPDATE')}
              onTakePhoneOrderForCallback={handleTakePhoneOrderForCallback}
            />
          )}

          {primaryTab === 'MORE' && subSection === 'SHOP_KYC_LIST' && (
            <SalesmanShopKycQueueView
              assignedShops={selectableShops}
              onOpenKycModal={(shop, kycRequest) => setKycModalTarget({ shop, kycRequest })}
              onOpenShop={(shop, tab) => handleOpenShop(shop, tab || 'KYC_DOCS')}
            />
          )}

          {primaryTab === 'MORE' &&
            (subSection === 'PRODUCT_ISSUES' || subSection === 'EXPIRY_REPORTS') && (
              <SalesmanIssuesAndExpiryView
                mode={subSection}
                shops={selectableShops}
                preselectedShopId={preselectedShopId}
              />
            )}

          {primaryTab === 'MORE' &&
            (subSection === 'DAY_CLOSING' || subSection === 'REPORTS') && (
              <SalesmanDayClosingAndReportsView
                mode={subSection}
                assignedShops={assignedShops}
                beatNames={beatNames}
                villageNames={villageNames}
              />
            )}

          {primaryTab === 'MORE' &&
            ![
              'PAYMENTS',
              'FOLLOW_UPS',
              'VISIT_HISTORY',
              'SHOP_KYC_LIST',
              'PRODUCT_ISSUES',
              'EXPIRY_REPORTS',
              'DAY_CLOSING',
              'REPORTS',
            ].includes(subSection) && (
              <SalesmanMoreHubView
                activeSubSection={subSection}
                onSelectSubSection={handleSelectSubSection}
                onOpenCatalogues={() => setCataloguesOpen(true)}
                assignedShops={assignedShops}
                offlineQueue={offlineQueue}
                onSyncOfflineFieldQueue={syncOfflineFieldQueue}
                syncingOffline={syncingOffline}
              />
            )}
        </>
      )}

      {/* Assigned Shop KYC Modal */}
      {kycModalTarget && (
        <SalesmanShopKycModal
          shop={retailers.find((r) => r.id === kycModalTarget.shop.id) || kycModalTarget.shop}
          kycRequest={kycModalTarget.kycRequest}
          onClose={() => setKycModalTarget(null)}
          onSubmitted={(msg) => {
            setOfflineQueue(loadSalesmanOfflineQueue(currentUser.id));
            showToast(msg, 'ok');
          }}
        />
      )}

      {/* Brand Catalogues PDF Modal */}
      <CatalogueViewerModal
        isOpen={cataloguesOpen}
        onClose={() => setCataloguesOpen(false)}
        catalogues={cataloguePdfs}
        language={language}
      />

      {/* Notifications Drawer */}
      {notificationsOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex justify-end">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 h-full flex flex-col shadow-2xl border-l border-slate-200 dark:border-slate-800">
            <div className="px-4 py-3.5 bg-[#0B1F3A] text-white flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Bell className="w-4 h-4 text-teal-400" />
                <span>{isHi ? 'सूचनाएं (Notifications)' : 'Notifications'}</span>
              </div>
              <button
                type="button"
                onClick={() => setNotificationsOpen(false)}
                className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center"
                aria-label="Close notifications"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 p-3 space-y-1">
              {myNotifications.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">
                  {isHi ? 'कोई सूचना नहीं है।' : 'No notifications right now.'}
                </p>
              ) : (
                myNotifications.slice(0, 30).map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      if (!n.isRead) markNotificationRead(n.id);
                    }}
                    className={`w-full text-left p-3 rounded-xl transition-colors ${
                      n.isRead
                        ? 'bg-transparent text-slate-600 dark:text-slate-400'
                        : 'bg-blue-50/70 dark:bg-blue-950/30 text-slate-900 dark:text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold">{n.title}</span>
                      <span className="text-[10px] text-slate-400 tabular-nums">
                        {formatDateShort(n.timestamp)}
                      </span>
                    </div>
                    <p className="text-xs mt-1 leading-relaxed">{n.message}</p>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </SalesmanFieldShell>
  );
};

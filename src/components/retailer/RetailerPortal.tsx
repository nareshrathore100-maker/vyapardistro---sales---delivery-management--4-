import React, { useEffect, useMemo, useState } from 'react';
import {
  FileText,
  ShieldCheck,
  X,
  CheckCircle2,
  AlertTriangle,
  MessageSquare,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type {
  CataloguePdfItem,
  Order,
  ShopkeeperDeliveryQueryCategory,
  SmartNotification,
} from '../../types';
import { getProductFlags } from '../../utils/productVisibility';
import { InvoiceViewModal } from '../common/InvoiceViewModal';
import { DeliveryProofViewerModal } from '../common/DeliveryProofViewerModal';
import { CatalogueViewerModal } from '../common/CatalogueViewerModal';
import { OfflineOrdersWorkspace } from '../common/OfflineOrdersWorkspace';
import { OrderEditBeforeLockModal } from '../common/OrderLockUtils';
import { ShopkeeperProfileModal } from './ShopkeeperProfileModal';
import { ShopkeeperPhotoOrderModal } from './ShopkeeperPhotoOrderModal';
import {
  RetailerComplaintsView,
  RetailerPaymentsView,
  RetailerSchemesAndContact,
} from './RetailerSupportPayments';
import { ShopkeeperShell } from './ShopkeeperShell';
import { ShopkeeperHomeView } from './ShopkeeperHomeView';
import { ShopkeeperContactDisplayWidget } from './ShopkeeperContactDisplayWidget';
import type { DesignerStudioConfig, ManagedTermsDocument } from '../../types/designerStudio';
import { ShopkeeperCatalogueAndCartView } from './ShopkeeperCatalogueAndCartView';
import { ShopkeeperOrdersView } from './ShopkeeperOrdersView';
import { ShopkeeperRepeatOrderView } from './ShopkeeperRepeatOrderView';
import { ShopkeeperMoreAndSettingsView } from './ShopkeeperMoreAndSettingsView';
import { ShopkeeperRestrictionLoginNotice } from '../biller/ShopkeeperRestrictionCentre';
import {
  DEFAULT_SHOPKEEPER_NOTIF_PREFS,
  type ShopkeeperOrderFilter,
  type ShopkeeperTab,
  formatInr,
  formatShortDate,
} from './shopkeeperNavTypes';

export const RetailerPortal: React.FC = () => {
  const {
    currentUser,
    retailers,
    products,
    orders,
    payments,
    returns,
    complaints,
    schemes,
    websiteBanners,
    companySettings,
    contactSettings,
    smartNotifications,
    notificationReads,
    shopkeeperRestrictions,
    termsVersions,
    termsAcceptances,
    deliveryProofs,
    deliveryStatusHistory,
    orderModificationRequests,
    productSubstitutionRequests,
    language,
    setLanguage,
    themePreference,
    resolvedThemeMode,
    toggleUserTheme,
    setUserThemePreference,
    updateShopkeeperPreferences,
    createOrder,
    markSmartNotificationRead,
    acceptTermsVersion,
    editLockedOrder,
    effectiveProductVisibility,
    cataloguePdfs,
    liveOtpPopup,
    dismissLiveOtpPopup,
    shopkeeperDeliveryQueries,
    submitDeliveryQuery,
    replyDeliveryQuery,
    outstandingSummary,
    offlineSync,
    logout,
  } = useApp();

  const isHi = language === 'hi';
  const shopVisFlags = getProductFlags(effectiveProductVisibility);

  const currentRetailer = useMemo(
    () => retailers.find((r) => r.id === currentUser.retailerId) || retailers[0],
    [retailers, currentUser.retailerId]
  );

  // Admin-controlled Easy Mode availability + Backend-persisted user preference
  const portalSettings = companySettings.shopkeeperPortalSettings;
  const [publishedStudio, setPublishedStudio] = useState<DesignerStudioConfig | null>(null);
  const [publishedTerms, setPublishedTerms] = useState<ManagedTermsDocument[]>([]);

  useEffect(() => {
    let mounted = true;
    fetch('/api/designer-studio/public')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!mounted || !data) return;
        if (data.published) setPublishedStudio(data.published);
        if (Array.isArray(data.managedTerms)) setPublishedTerms(data.managedTerms);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);
  const easyModeAvailable = portalSettings?.easyModeAvailable !== false;
  const effectiveUiMode: 'EASY' | 'STANDARD' = !easyModeAvailable
    ? 'STANDARD'
    : currentUser.shopkeeperUiMode || portalSettings?.defaultUiMode || 'STANDARD';
  const isEasyMode = effectiveUiMode === 'EASY';

  const notifPrefs = useMemo(
    () => ({ ...DEFAULT_SHOPKEEPER_NOTIF_PREFS, ...(currentUser.shopkeeperNotifPrefs || {}) }),
    [currentUser.shopkeeperNotifPrefs]
  );

  // Navigation State
  const [activeTab, setActiveTab] = useState<ShopkeeperTab>('home');
  const [orderFilter, setOrderFilter] = useState<ShopkeeperOrderFilter>('ALL');
  const [catalogCompanyFilter, setCatalogCompanyFilter] = useState<string>('ALL');
  const [isCartDrawerOpen, setIsCartDrawerOpen] = useState(false);

  // Cart & Favorites (Favorites stored per retailer in localStorage)
  const [cart, setCart] = useState<Record<string, number>>({});
  const favStorageKey = `mi_shopkeeper_favs_${currentRetailer?.id || currentUser.id}`;
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(favStorageKey);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(favStorageKey, JSON.stringify(favorites));
    } catch {
      // ignore storage errors
    }
  }, [favStorageKey, favorites]);

  // Modals & Overlays
  const [selectedOrderDetail, setSelectedOrderDetail] = useState<Order | null>(null);
  const [editOrderTarget, setEditOrderTarget] = useState<Order | null>(null);
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [proofViewerOrder, setProofViewerOrder] = useState<Order | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [photoOrderModal, setPhotoOrderModal] = useState<{ mode: 'UPLOAD' | 'CONVERT'; order?: Order } | null>(null);
  const [catalogueViewerOpen, setCatalogueViewerOpen] = useState(false);
  const [catalogueViewerInitialId, setCatalogueViewerInitialId] = useState<string | undefined>(undefined);
  const [toastMsg, setToastMsg] = useState<string>('');

  // 48-Hour Delivery Query Modal State
  const [deliveryQueryTarget, setDeliveryQueryTarget] = useState<{ order: Order; expired: boolean } | null>(null);
  const [dqCategory, setDqCategory] = useState<ShopkeeperDeliveryQueryCategory>('ITEM_QUANTITY_SHORT');
  const [dqDescription, setDqDescription] = useState('');
  const [dqBusy, setDqBusy] = useState(false);
  const [dqFeedback, setDqFeedback] = useState('');
  const [queryReplyMap, setQueryReplyMap] = useState<Record<string, string>>({});
  const [queryReplyBusyId, setQueryReplyBusyId] = useState<string | null>(null);

  // Terms Acceptance State
  const [termsChecked, setTermsChecked] = useState(false);
  const [termsSaving, setTermsSaving] = useState(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((prev) => (prev === msg ? '' : prev)), 4000);
  };

  // Global navigation events (e.g. from Ctrl+K search)
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      const target = String(detail?.targetTab || '').toLowerCase();
      if (target.includes('order')) setActiveTab('orders');
      else if (target.includes('pay')) setActiveTab('payments');
      else if (target.includes('catalog') || target.includes('product')) setActiveTab('catalogue');
      else if (target.includes('scheme')) setActiveTab('schemes');
      else if (target.includes('complaint') || target.includes('support')) setActiveTab('complaints');
    };
    window.addEventListener('erp:navigate', handler);
    return () => window.removeEventListener('erp:navigate', handler);
  }, []);

  // Scoped Data
  const myOrders = useMemo(
    () =>
      orders
        .filter((o) => !currentRetailer || o.retailerId === currentRetailer.id)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    [orders, currentRetailer]
  );

  const myPayments = useMemo(
    () => payments.filter((p) => !currentRetailer || p.retailerId === currentRetailer.id),
    [payments, currentRetailer]
  );

  const accessibleCatalogues = useMemo(
    () =>
      (cataloguePdfs || []).filter(
        (c) =>
          c.isActive &&
          c.isPublished &&
          c.approvalStatus === 'PUBLISHED' &&
          (c.accessLevel === 'PUBLIC' ||
            c.accessLevel === 'LOGIN_REQUIRED' ||
            (c.accessLevel === 'SELECTED_ROLES' && (c.allowedRoles || []).includes('RETAILER')))
      ),
    [cataloguePdfs]
  );

  // Ordering restriction check
  const activeOrderRestriction = useMemo(() => {
    if (!currentRetailer) return undefined;
    const today = new Date().toISOString().slice(0, 10);
    return (shopkeeperRestrictions || []).find(
      (r) =>
        r.retailerId === currentRetailer.id &&
        r.isActive &&
        (r.rightKey === 'ORDER_BOOKING' || r.rightKey === 'ACCOUNT_RESTRICTED' || r.rightKey === 'NEW_ORDER_TEMP') &&
        (!r.expiryDate || r.expiryDate >= today)
    );
  }, [shopkeeperRestrictions, currentRetailer]);

  const selfOrderAllowedByAdmin = companySettings.orderWorkflowSettings?.shopkeeperSelfOrderEnabled !== false;
  const canPlaceOrder = Boolean(
    currentRetailer &&
      currentRetailer.status !== 'BLOCKED' &&
      selfOrderAllowedByAdmin &&
      !activeOrderRestriction
  );

  const restrictionReason = !selfOrderAllowedByAdmin
    ? isHi
      ? 'ऑनलाइन सेल्फ़-ऑर्डर वर्तमान में एडमिन द्वारा बंद है।'
      : 'Self-ordering is currently paused by Monika Industries Admin.'
    : currentRetailer?.status === 'BLOCKED'
    ? isHi
      ? 'आपका खाता वर्तमान में होल्ड पर है। कृपया कार्यालय से संपर्क करें।'
      : 'Your account is currently on hold. Please contact Monika Industries office.'
    : activeOrderRestriction?.reason;

  // Pending order discussions set
  const discussionOrderIds = useMemo(() => {
    const ids = new Set<string>();
    (orderModificationRequests || []).forEach((r) => {
      if (r.status === 'PENDING') ids.add(r.orderId);
    });
    (productSubstitutionRequests || []).forEach((r) => {
      if (r.status === 'PENDING_SHOPKEEPER') ids.add(r.orderId);
    });
    return ids;
  }, [orderModificationRequests, productSubstitutionRequests]);

  // Smart Notifications & Unread Counter
  const mySmartNotifications = useMemo(() => {
    return [...(smartNotifications || [])].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }, [smartNotifications]);

  const readNotifIds = useMemo(() => {
    const set = new Set<string>();
    (notificationReads || []).forEach((r) => {
      if (!currentRetailer || r.retailerId === currentRetailer.id) set.add(r.notificationId);
    });
    return set;
  }, [notificationReads, currentRetailer]);

  const unreadNotifCount = useMemo(
    () => mySmartNotifications.filter((n) => !readNotifIds.has(n.id)).length,
    [mySmartNotifications, readNotifIds]
  );

  const pendingOrdersCount = useMemo(
    () =>
      myOrders.filter(
        (o) => !o.isMergedChild && !['DELIVERED', 'CANCELLED'].includes(o.status)
      ).length,
    [myOrders]
  );

  const cartItemCount = useMemo(
    () => Object.values(cart).reduce((sum, q) => sum + (q > 0 ? 1 : 0), 0),
    [cart]
  );

  // Active Mandatory Terms Gate Check
  const activeTerms = useMemo(
    () =>
      (termsVersions || []).find(
        (tv) => tv.status === 'PUBLISHED' && (tv.targetRole === 'RETAILER' || !tv.targetRole)
      ),
    [termsVersions]
  );
  const termsAccepted = useMemo(() => {
    if (!activeTerms || (!activeTerms.requireAcceptanceOnLogin && !activeTerms.requireAcceptanceBeforeOrder)) {
      return true;
    }
    return (termsAcceptances || []).some(
      (ta) =>
        ta.termsVersionId === activeTerms.id &&
        (ta.userId === currentUser.id || (currentRetailer && ta.retailerId === currentRetailer.id))
    );
  }, [activeTerms, termsAcceptances, currentUser.id, currentRetailer]);

  // Cart Actions
  const handleUpdateCartQty = (productId: string, delta: number) => {
    setCart((prev) => {
      const nextQty = Math.max(0, (prev[productId] || 0) + delta);
      const next = { ...prev };
      if (nextQty <= 0) delete next[productId];
      else next[productId] = nextQty;
      return next;
    });
  };

  const handleSetCartQty = (productId: string, qty: number) => {
    setCart((prev) => {
      const next = { ...prev };
      if (qty <= 0) delete next[productId];
      else next[productId] = qty;
      return next;
    });
  };

  const handleToggleFavorite = (productId: string) => {
    setFavorites((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  };

  const handleSubmitOrder = async (
    remarks: string
  ): Promise<{ ok: boolean; order?: Order; offlineSaved?: boolean; error?: string }> => {
    if (!currentRetailer) {
      return { ok: false, error: isHi ? 'दुकान प्रोफ़ाइल नहीं मिली।' : 'Shop profile not loaded.' };
    }
    if (!canPlaceOrder) {
      return { ok: false, error: restrictionReason || 'Ordering restricted.' };
    }

    const prodMap = new Map(products.map((p) => [p.id, p]));
    const itemsPayload = Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([productId, quantity]) => {
        const p = prodMap.get(productId);
        if (!p) return null;
        return {
          productId: p.id,
          productName: p.name,
          company: p.company,
          unit: p.unit || 'Case',
          casePack: p.casePack,
          quantity,
          rate: 0,
          total: 0,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    if (itemsPayload.length === 0) {
      return { ok: false, error: isHi ? 'कृपया कम से कम एक आइटम चुनें।' : 'Please select at least one item.' };
    }

    if (!offlineSync.isOnline) {
      try {
        await offlineSync.saveOfflineDraft({
          retailerId: currentRetailer.id,
          retailerName: currentRetailer.shopName,
          village: currentRetailer.village,
          source: 'RETAILER_SELF',
          items: itemsPayload.map((it) => ({
            productId: it.productId,
            productName: it.productName,
            unit: it.unit,
            quantity: it.quantity,
            unitRate: it.rate,
            total: 0,
          })),
          estimatedTotal: 0,
          syncStatus: 'PENDING_SYNC',
          paymentType: 'CREDIT',
          deliveryNotes: remarks,
        });
        setCart({});
        return { ok: true, offlineSaved: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Offline save failed' };
      }
    }

    try {
      const created = await createOrder({
        retailerId: currentRetailer.id,
        retailerName: currentRetailer.shopName,
        retailerPhone: currentRetailer.phone,
        village: currentRetailer.village,
        beatId: currentRetailer.beatId || '',
        salesmanId: currentUser.id,
        salesmanName: currentUser.name,
        placedByRole: 'RETAILER',
        items: itemsPayload,
        subtotal: 0,
        schemeDiscount: 0,
        taxAmount: 0,
        totalAmount: 0,
        paymentType: 'CREDIT',
        isEmergency: false,
        deliveryNotes: remarks,
      });
      setCart({});
      return { ok: true, order: created || undefined };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Order submission failed' };
    }
  };

  const handleNavigate = (tab: ShopkeeperTab, nextOrderFilter?: ShopkeeperOrderFilter) => {
    if (nextOrderFilter) setOrderFilter(nextOrderFilter);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleQuickToggleEasyMode = async () => {
    if (!easyModeAvailable) return;
    const next: 'EASY' | 'STANDARD' = isEasyMode ? 'STANDARD' : 'EASY';
    const res = await updateShopkeeperPreferences({ shopkeeperUiMode: next });
    if (res.ok) {
      showToast(
        next === 'EASY'
          ? isHi
            ? 'सरल मोड चालू हो गया (आपके खाते में सेव)'
            : 'Easy Mode enabled & saved to your account'
          : isHi
          ? 'स्टैंडर्ड मोड चालू हो गया'
          : 'Switched to Standard Mode'
      );
    } else if (res.error) {
      showToast(res.error);
    }
  };

  const handleNavigateFromNotification = (n: SmartNotification) => {
    const hay = `${n.category || ''} ${n.titleEn || ''} ${n.contentEn || ''}`.toUpperCase();
    if (n.ctaTargetType === 'SCHEME' || hay.includes('SCHEME') || hay.includes('OFFER')) {
      setActiveTab('schemes');
    } else if (n.ctaTargetType === 'COMPANY' && n.company) {
      setCatalogCompanyFilter(n.company);
      setActiveTab('catalogue');
    } else if (n.ctaTargetType === 'PRODUCT') {
      setActiveTab('catalogue');
    } else if (hay.includes('PAY') || hay.includes('UPI') || hay.includes('RECEIPT')) {
      setActiveTab('payments');
    } else if (hay.includes('COMPLAINT') || hay.includes('QUERY')) {
      setActiveTab('complaints');
    } else if (hay.includes('ORDER') || hay.includes('PACK') || hay.includes('DELIVER') || hay.includes('BILL')) {
      setActiveTab('orders');
    }
  };

  const handleLoadRepeatItemsIntoCart = (
    items: Array<{ productId: string; quantity: number }>,
    openCartImmediately: boolean
  ) => {
    setCart((prev) => {
      const next = { ...prev };
      items.forEach((it) => {
        next[it.productId] = (next[it.productId] || 0) + it.quantity;
      });
      return next;
    });
    setActiveTab('catalogue');
    if (openCartImmediately) {
      setIsCartDrawerOpen(true);
    } else {
      showToast(
        isHi
          ? `${items.length} आइटम कार्ट में जोड़े गए। आप और आइटम जोड़ सकते हैं।`
          : `${items.length} items loaded into your cart. Add more or review to submit.`
      );
    }
  };

  // Blocking Terms Acceptance Gate (preserves legal compliance workflow)
  if (!termsAccepted && activeTerms) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] dark:bg-[#07111F] flex items-center justify-center p-4">
        <div className="w-full max-w-lg bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl p-6 space-y-4 shadow-xl">
          <div className="flex items-center gap-3">
            <img src="/icon.svg" alt="Monika Industries" className="w-10 h-10 rounded-lg border border-[#E2E8F0] bg-white p-0.5" />
            <div>
              <h1 className="text-base font-bold text-[#0B1B34] dark:text-white">{activeTerms.title}</h1>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                {isHi ? 'जारी रखने के लिए कृपया नियम व शर्तें स्वीकार करें' : 'Please review and accept terms to continue'}
              </p>
            </div>
          </div>
          <div className="max-h-64 overflow-y-auto p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-[#13233C] text-xs text-[#334155] dark:text-[#CBD5E1] whitespace-pre-line leading-relaxed">
            {activeTerms.content}
          </div>
          <label className="flex items-start gap-2.5 text-xs text-[#0B1B34] dark:text-white cursor-pointer">
            <input
              type="checkbox"
              checked={termsChecked}
              onChange={(e) => setTermsChecked(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#0F9D8A]"
            />
            <span>
              {isHi
                ? 'मैंने मोनिका इंडस्ट्रीज की उपरोक्त नियम और शर्तें पढ़ ली हैं और उनसे सहमत हूँ।'
                : 'I have read and accept the Monika Industries Retailer Terms & Conditions.'}
            </span>
          </label>
          <button
            type="button"
            disabled={!termsChecked || termsSaving}
            onClick={async () => {
              setTermsSaving(true);
              await acceptTermsVersion(activeTerms.id);
              setTermsSaving(false);
            }}
            className="w-full h-11 rounded-xl bg-[#0F9D8A] hover:bg-[#0D8A79] text-white text-sm font-bold disabled:opacity-50 cursor-pointer"
          >
            {termsSaving ? '...' : isHi ? 'स्वीकार करें और आगे बढ़ें' : 'Accept & Continue'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <ShopkeeperShell
      activeTab={activeTab}
      onSelectTab={(tab) => handleNavigate(tab)}
      shopName={currentRetailer?.shopName || currentUser.name}
      ownerName={currentRetailer?.ownerName || currentUser.name}
      village={currentRetailer?.village || ''}
      shopPhotoUrl={currentRetailer?.photoUrl}
      language={language}
      onToggleLanguage={() => setLanguage(language === 'hi' ? 'en' : 'hi')}
      resolvedThemeMode={resolvedThemeMode}
      onToggleTheme={toggleUserTheme}
      isEasyMode={isEasyMode}
      easyModeAvailable={easyModeAvailable}
      unreadNotifications={unreadNotifCount}
      cartItemCount={cartItemCount}
      pendingOrdersCount={pendingOrdersCount}
      onOpenCart={() => {
        setActiveTab('catalogue');
        setIsCartDrawerOpen(true);
      }}
      onOpenPhotoOrder={() => setPhotoOrderModal({ mode: 'UPLOAD' })}
      onLogout={logout}
    >
      {/* Shopkeeper Granular Restriction Login Popup & Persistent Notice Banner */}
      <ShopkeeperRestrictionLoginNotice onGoToPayments={() => setActiveTab('payments')} />

      {/* Inline Non-Intrusive Toast Banner */}
      {toastMsg && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-[#0B1B34] dark:bg-[#1D4ED8] text-white text-xs font-semibold flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#5EEAD4] shrink-0" />
            <span>{toastMsg}</span>
          </span>
          <button type="button" onClick={() => setToastMsg('')} className="text-white/75 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Live Designer Studio Shopkeeper Contact Display Widget */}
      {activeTab === 'home' && publishedStudio && (
        <ShopkeeperContactDisplayWidget
          studio={publishedStudio}
          managedTerms={publishedTerms}
          language={language}
        />
      )}

      {/* 1. HOME DASHBOARD (Easy Mode & Standard Mode) */}
      {activeTab === 'home' && (
        <ShopkeeperHomeView
          language={language}
          isEasyMode={isEasyMode}
          easyModeAvailable={easyModeAvailable}
          onQuickToggleEasyMode={() => void handleQuickToggleEasyMode()}
          retailer={currentRetailer}
          ownerName={currentRetailer?.ownerName || currentUser.name}
          outstandingSummary={outstandingSummary}
          companySettings={companySettings}
          contactSettings={contactSettings}
          orders={myOrders}
          products={products}
          schemes={schemes}
          banners={websiteBanners || []}
          notices={mySmartNotifications}
          pendingDiscussionsCount={discussionOrderIds.size}
          cart={cart}
          onAddToCart={handleUpdateCartQty}
          onNavigate={handleNavigate}
          onOpenPhotoOrder={() => setPhotoOrderModal({ mode: 'UPLOAD' })}
          onOpenCategoryInCatalogue={(cat) => {
            setCatalogCompanyFilter(cat);
            setActiveTab('catalogue');
          }}
          onOpenOrderDetail={(ord) => {
            setActiveTab('orders');
            setSelectedOrderDetail(ord);
          }}
          canPlaceOrder={canPlaceOrder}
          shopVisFlags={shopVisFlags}
        />
      )}

      {/* 2. SMART PRODUCT CATALOGUE & FAST ORDER PLACEMENT */}
      {activeTab === 'catalogue' && (
        <ShopkeeperCatalogueAndCartView
          language={language}
          isEasyMode={isEasyMode}
          products={products}
          orders={myOrders}
          cart={cart}
          onUpdateCartQty={handleUpdateCartQty}
          onSetCartQty={handleSetCartQty}
          onClearCart={() => setCart({})}
          favorites={favorites}
          onToggleFavorite={handleToggleFavorite}
          initialCompanyFilter={catalogCompanyFilter}
          shopVisFlags={shopVisFlags}
          canPlaceOrder={canPlaceOrder}
          restrictionReason={restrictionReason}
          isCartDrawerOpen={isCartDrawerOpen}
          onSetCartDrawerOpen={setIsCartDrawerOpen}
          onSubmitOrder={handleSubmitOrder}
          onOpenPhotoOrder={() => setPhotoOrderModal({ mode: 'UPLOAD' })}
          onTrackOrder={(ord) => {
            setActiveTab('orders');
            setSelectedOrderDetail(ord);
          }}
          onGoToOrders={() => handleNavigate('orders', 'ALL')}
        />
      )}

      {/* 3. MY ORDERS & 7-STAGE TIMELINE */}
      {(activeTab === 'orders' || activeTab === 'image_orders') && (
        <ShopkeeperOrdersView
          language={language}
          isEasyMode={isEasyMode}
          orders={myOrders}
          discussionOrderIds={discussionOrderIds}
          activeFilter={activeTab === 'image_orders' ? 'IMAGE_ORDERS' : orderFilter}
          onChangeFilter={(f) => {
            setOrderFilter(f);
            if (activeTab === 'image_orders') setActiveTab('orders');
          }}
          selectedOrderForDetail={selectedOrderDetail}
          onSelectOrderDetail={setSelectedOrderDetail}
          onEditOrder={(ord) => setEditOrderTarget(ord)}
          onConvertPhotoOrder={(ord) => setPhotoOrderModal({ mode: 'CONVERT', order: ord })}
          onRepeatOrder={(ord) => {
            const items = ord.items.map((i) => ({ productId: i.productId, quantity: Math.max(1, i.quantity || 1) }));
            handleLoadRepeatItemsIntoCart(items, true);
          }}
          onOpenInvoice={(ord) => setInvoiceOrder(ord)}
          onOpenDeliveryProof={(ord) => setProofViewerOrder(ord)}
          onOpenPhotoOrderModal={() => setPhotoOrderModal({ mode: 'UPLOAD' })}
          onRaiseDeliveryQuery={(ord, expired) => {
            setDqFeedback('');
            setDqDescription('');
            setDqCategory('ITEM_QUANTITY_SHORT');
            setDeliveryQueryTarget({ order: ord, expired });
          }}
          shopVisFlags={shopVisFlags}
        />
      )}

      {/* 4. REPEAT PREVIOUS ORDER */}
      {activeTab === 'repeat_order' && (
        <ShopkeeperRepeatOrderView
          language={language}
          orders={myOrders}
          products={products}
          canPlaceOrder={canPlaceOrder}
          onLoadItemsIntoCart={handleLoadRepeatItemsIntoCart}
          onGoToCatalogue={() => handleNavigate('catalogue')}
        />
      )}

      {/* 5. PAYMENTS & ACCOUNT (Preserves PhonePe Gateway, Zero Manual UTR, Zero Self-Cash, Shows Advance Balance) */}
      {activeTab === 'payments' && currentRetailer && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl p-4 sm:p-5">
            <h1 className="text-lg sm:text-xl font-bold text-[#0B1B34] dark:text-white">
              {isHi ? 'पेमेंट और खाता विवरण' : 'Payments & Account Summary'}
            </h1>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
              {isHi
                ? 'अधिकृत PhonePe पेमेंट गेटवे से सुरक्षित भुगतान करें। सत्यापन के बाद ही बकाया अपडेट होता है।'
                : 'Pay securely via official PhonePe gateway. Outstanding updates only after office verification.'}
            </p>
          </div>
          <RetailerPaymentsView
            retailer={currentRetailer}
            orders={myOrders}
            payments={myPayments}
            isHindi={isHi}
            onOpenContact={() => handleNavigate('complaints')}
          />
        </div>
      )}

      {/* 6. BILLS & INVOICES */}
      {activeTab === 'invoices' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl p-4 sm:p-5">
            <h1 className="text-lg sm:text-xl font-bold text-[#0B1B34] dark:text-white">
              {isHi ? 'मेरे बिल और इनवॉइस' : 'My Bills & Invoices'}
            </h1>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
              {isHi ? 'BUSY ERP द्वारा जारी आधिकारिक बिल डाउनलोड व देखें' : 'View and download official BUSY invoices'}
            </p>
          </div>
          {(() => {
            const billedOrders = myOrders.filter((o) => !o.isMergedChild && (o.busyInvoiceNumber || o.invoicePdfUrl));
            if (billedOrders.length === 0) {
              return (
                <div className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl p-10 text-center">
                  <FileText className="w-9 h-9 text-[#94A3B8] mx-auto mb-2" />
                  <p className="text-sm font-bold text-[#0B1B34] dark:text-white">
                    {isHi ? 'अभी कोई बिल जारी नहीं हुआ है' : 'No bills generated yet'}
                  </p>
                </div>
              );
            }
            return (
              <div className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl divide-y divide-[#F1F5F9] dark:divide-[#1A2C47]">
                {billedOrders.map((ord) => (
                  <div key={ord.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-[#0B1B34] dark:text-white">
                        {ord.busyInvoiceNumber || ord.orderNumber}
                      </p>
                      <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                        {isHi ? 'ऑर्डर:' : 'Order:'} {ord.orderNumber} ·{' '}
                        {formatShortDate(ord.busyInvoiceDate || ord.createdAt, language)}
                        {ord.busyInvoiceAmount ? ` · ${formatInr(ord.busyInvoiceAmount)}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setInvoiceOrder(ord)}
                      className="h-9 px-4 rounded-xl bg-[#0B1B34] dark:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{isHi ? 'बिल देखें / PDF' : 'View Bill / PDF'}</span>
                    </button>
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      )}

      {/* 7. SCHEMES & OFFERS */}
      {activeTab === 'schemes' && currentRetailer && (
        <RetailerSchemesAndContact
          schemes={schemes}
          companySettings={companySettings}
          isHindi={isHi}
          mode="SCHEMES"
          retailer={currentRetailer}
          onOrderScheme={(company) => {
            setCatalogCompanyFilter(company || 'ALL');
            setActiveTab('catalogue');
          }}
        />
      )}

      {/* 8. COMPLAINTS, 48-HOUR DELIVERY QUERIES & SUPPORT */}
      {activeTab === 'complaints' && currentRetailer && (
        <div className="space-y-5">
          {/* 48-Hour Delivery Queries Status & Follow-up */}
          <section className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#0B1B34] dark:text-white">
                  {isHi ? `48-घंटे डिलीवरी क्वेरी (${shopkeeperDeliveryQueries.length})` : `48-Hour Delivery Queries (${shopkeeperDeliveryQueries.length})`}
                </h2>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                  {isHi
                    ? 'डिलीवरी के 48 घंटे के भीतर किसी भी कमी, डैमेज या बिल त्रुटि की स्थिति और जवाब देखें।'
                    : 'Track status & office responses for post-delivery shortage, damage, or bill queries.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleNavigate('orders', 'DELIVERED')}
                className="h-9 px-3.5 rounded-xl bg-[#0B1B34] dark:bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer shrink-0 self-start sm:self-auto"
              >
                {isHi ? 'डिलीवर्ड ऑर्डर पर क्वेरी दर्ज करें' : 'Raise Query on Delivered Order'}
              </button>
            </div>

            {shopkeeperDeliveryQueries.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] py-3">
                {isHi ? 'अभी कोई डिलीवरी क्वेरी दर्ज नहीं है।' : 'No delivery queries submitted yet.'}
              </p>
            ) : (
              <div className="space-y-3">
                {shopkeeperDeliveryQueries.map((q) => (
                  <div
                    key={q.id}
                    className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#13233C] border border-[#E2E8F0] dark:border-[#1E2F49] space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-bold text-[#0B1B34] dark:text-white">
                        {q.queryNumber} · {q.orderNumber}
                      </span>
                      <span className="font-bold text-[#1D4ED8] dark:text-[#60A5FA]">
                        {q.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-[#334155] dark:text-[#CBD5E1]">
                      <strong>{q.category.replace(/_/g, ' ')}</strong>: {q.description}
                    </p>
                    {q.resolutionRemarks && (
                      <p className="text-[#047857] dark:text-[#34D399] font-semibold">
                        {isHi ? 'समाधान:' : 'Resolution:'} {q.resolutionRemarks}
                      </p>
                    )}
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={queryReplyMap[q.id] || ''}
                        onChange={(e) => setQueryReplyMap((m) => ({ ...m, [q.id]: e.target.value }))}
                        placeholder={isHi ? 'जवाब लिखें...' : 'Send follow-up reply...'}
                        className="flex-1 h-9 px-3 rounded-lg bg-white dark:bg-[#0B172A] border border-[#CBD5E1] dark:border-[#243957] text-xs"
                      />
                      <button
                        type="button"
                        disabled={queryReplyBusyId === q.id || !(queryReplyMap[q.id] || '').trim()}
                        onClick={async () => {
                          const msg = (queryReplyMap[q.id] || '').trim();
                          if (!msg) return;
                          setQueryReplyBusyId(q.id);
                          const r = await replyDeliveryQuery(q.id, msg);
                          setQueryReplyBusyId(null);
                          if (r.success) setQueryReplyMap((m) => ({ ...m, [q.id]: '' }));
                        }}
                        className="h-9 px-3.5 rounded-lg bg-[#0F9D8A] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {isHi ? 'भेजें' : 'Send'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <RetailerComplaintsView
            retailer={currentRetailer}
            orders={myOrders}
            complaints={complaints}
            returns={returns}
            isHindi={isHi}
          />

          <RetailerSchemesAndContact
            schemes={schemes}
            companySettings={companySettings}
            isHindi={isHi}
            mode="CONTACT"
            retailer={currentRetailer}
          />
        </div>
      )}

      {/* 9. OFFLINE QUEUE */}
      {activeTab === 'offline' && currentRetailer && (
        <OfflineOrdersWorkspace
          role="RETAILER"
          currentRetailer={currentRetailer}
          canViewRates={shopVisFlags.showSellingRate}
        />
      )}

      {/* 10. MORE HUB, SETTINGS, NOTIFICATIONS CENTRE & APP PERMISSIONS */}
      {(activeTab === 'more' ||
        activeTab === 'settings' ||
        activeTab === 'notifications' ||
        activeTab === 'permissions') && (
        <ShopkeeperMoreAndSettingsView
          mode={activeTab}
          language={language}
          onSetLanguage={setLanguage}
          themePreference={themePreference}
          onSetTheme={(th) => setUserThemePreference(th)}
          isEasyMode={isEasyMode}
          easyModeAvailable={easyModeAvailable}
          onChangeUiMode={(nextMode) => updateShopkeeperPreferences({ shopkeeperUiMode: nextMode })}
          notifPrefs={notifPrefs}
          onUpdateNotifPrefs={(patch) => updateShopkeeperPreferences({ shopkeeperNotifPrefs: patch })}
          retailer={currentRetailer}
          ownerName={currentRetailer?.ownerName || currentUser.name}
          companySettings={companySettings}
          contactSettings={contactSettings}
          catalogues={accessibleCatalogues}
          notifications={mySmartNotifications}
          readNotifIds={readNotifIds}
          onMarkNotifRead={(id) => void markSmartNotificationRead(id)}
          onNavigateFromNotification={handleNavigateFromNotification}
          orders={myOrders}
          activeTerms={activeTerms}
          offlinePendingCount={offlineSync.pendingCount}
          onNavigate={handleNavigate}
          onOpenProfileEdit={() => setProfileOpen(true)}
          onOpenPhotoOrder={() => setPhotoOrderModal({ mode: 'UPLOAD' })}
          onOpenCataloguePdf={(cat: CataloguePdfItem) => {
            setCatalogueViewerInitialId(cat.id);
            setCatalogueViewerOpen(true);
          }}
          onLogout={logout}
        />
      )}

      {/* ================================================================= */}
      {/* PRESERVED EXISTING WORKFLOW MODALS                                 */}
      {/* ================================================================= */}
      {currentRetailer && (
        <ShopkeeperProfileModal
          isOpen={profileOpen}
          onClose={() => setProfileOpen(false)}
          retailer={currentRetailer}
        />
      )}

      <InvoiceViewModal
        order={invoiceOrder}
        isOpen={Boolean(invoiceOrder)}
        onClose={() => setInvoiceOrder(null)}
      />

      <DeliveryProofViewerModal
        order={proofViewerOrder}
        proof={proofViewerOrder ? deliveryProofs.find((p) => p.orderId === proofViewerOrder.id) || null : null}
        history={proofViewerOrder ? deliveryStatusHistory.filter((h) => h.orderId === proofViewerOrder.id) : []}
        isOpen={Boolean(proofViewerOrder)}
        onClose={() => setProofViewerOrder(null)}
      />

      {editOrderTarget && (
        <OrderEditBeforeLockModal
          order={editOrderTarget}
          products={products}
          onClose={() => setEditOrderTarget(null)}
          onSaveEdit={editLockedOrder}
          onOpenCorrectionRequest={() => {
            setEditOrderTarget(null);
            setActiveTab('complaints');
          }}
        />
      )}

      <CatalogueViewerModal
        isOpen={catalogueViewerOpen}
        onClose={() => setCatalogueViewerOpen(false)}
        catalogues={accessibleCatalogues}
        initialCatalogueId={catalogueViewerInitialId}
        language={language}
      />

      {photoOrderModal && currentRetailer && (
        <ShopkeeperPhotoOrderModal
          mode={photoOrderModal.mode}
          order={photoOrderModal.order}
          retailerId={currentRetailer.id}
          retailerName={currentRetailer.shopName}
          onClose={() => setPhotoOrderModal(null)}
          onSuccess={(msg) => showToast(msg)}
        />
      )}

      {/* 48-Hour Post-Delivery Query Submission Modal */}
      {deliveryQueryTarget && (
        <div className="fixed inset-0 z-50 bg-[#07111F]/65 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-[#1E2F49] flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B1B34] dark:text-white flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#1D4ED8]" />
                <span>
                  {deliveryQueryTarget.expired
                    ? isHi
                      ? 'एडमिन सहायता अनुरोध'
                      : 'Admin Support Request'
                    : isHi
                    ? '48-घंटे डिलीवरी क्वेरी दर्ज करें'
                    : 'Submit 48-Hour Delivery Query'}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setDeliveryQueryTarget(null)}
                className="text-[#64748B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="font-semibold text-[#0B1B34] dark:text-white">
                {isHi ? 'ऑर्डर:' : 'Order:'} {deliveryQueryTarget.order.orderNumber}
              </p>
              {deliveryQueryTarget.expired && (
                <div className="p-3 rounded-xl bg-[#FFFBEB] dark:bg-[#2E2414] text-[#92400E] dark:text-[#FCD34D] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {isHi
                      ? '48 घंटे की नियमित डिलीवरी क्वेरी अवधि समाप्त हो गई है। आप सामान्य शिकायत / सहायता सेक्शन में जाकर एडमिन को अनुरोध भेज सकते हैं।'
                      : 'The 48-hour post-delivery query window has expired. Please use the Complaints & Support section to submit a special Admin request.'}
                  </span>
                </div>
              )}

              {!deliveryQueryTarget.expired && (
                <>
                  <div>
                    <label className="block font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1">
                      {isHi ? 'समस्या का प्रकार' : 'Issue Category'}
                    </label>
                    <select
                      value={dqCategory}
                      onChange={(e) => setDqCategory(e.target.value as ShopkeeperDeliveryQueryCategory)}
                      className="w-full h-10 px-3 rounded-xl bg-[#F8FAFC] dark:bg-[#13233C] border border-[#CBD5E1] dark:border-[#243957]"
                    >
                      <option value="ITEM_QUANTITY_SHORT">{isHi ? 'सामान कम मिला (Shortage)' : 'Item Quantity Short'}</option>
                      <option value="ITEM_NOT_RECEIVED">{isHi ? 'आइटम नहीं मिला (Not Received)' : 'Item Not Received'}</option>
                      <option value="DAMAGED_ITEM">{isHi ? 'क्षतिग्रस्त माल (Damaged)' : 'Damaged Item'}</option>
                      <option value="WRONG_ITEM_RECEIVED">{isHi ? 'गलत आइटम (Wrong Item)' : 'Wrong Item Received'}</option>
                      <option value="PACKING_ISSUE">{isHi ? 'पैकिंग समस्या (Packing Issue)' : 'Packing Issue'}</option>
                      <option value="OTHER_DELIVERY_PROBLEM">{isHi ? 'अन्य डिलीवरी समस्या (Other)' : 'Other Delivery Problem'}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1">
                      {isHi ? 'विस्तृत विवरण' : 'Describe the issue'}
                    </label>
                    <textarea
                      rows={3}
                      value={dqDescription}
                      onChange={(e) => setDqDescription(e.target.value)}
                      placeholder={isHi ? 'कृपया आइटम का नाम और कमी/समस्या स्पष्ट लिखें...' : 'Mention item name and shortage or damage details...'}
                      className="w-full p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#13233C] border border-[#CBD5E1] dark:border-[#243957]"
                    />
                  </div>
                  {dqFeedback && <p className="text-[#BE123C] dark:text-[#FB7185] font-semibold">{dqFeedback}</p>}
                </>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeliveryQueryTarget(null)}
                  className="h-10 px-4 rounded-xl border border-[#CBD5E1] dark:border-[#243957] font-semibold cursor-pointer"
                >
                  {isHi ? 'बंद करें' : 'Close'}
                </button>
                {deliveryQueryTarget.expired ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDeliveryQueryTarget(null);
                      setActiveTab('complaints');
                    }}
                    className="h-10 px-4 rounded-xl bg-[#0B1B34] dark:bg-[#1D4ED8] text-white font-semibold cursor-pointer"
                  >
                    {isHi ? 'सपोर्ट सेक्शन खोलें' : 'Open Support Section'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={dqBusy || !dqDescription.trim()}
                    onClick={async () => {
                      setDqBusy(true);
                      setDqFeedback('');
                      const res = await submitDeliveryQuery({
                        orderId: deliveryQueryTarget.order.id,
                        category: dqCategory,
                        description: dqDescription.trim(),
                      });
                      setDqBusy(false);
                      if (res.success) {
                        setDeliveryQueryTarget(null);
                        showToast(
                          isHi
                            ? 'आपकी 48-घंटे डिलीवरी क्वेरी सफलतापूर्वक दर्ज हो गई है।'
                            : 'Your 48-hour delivery query has been submitted.'
                        );
                        setActiveTab('complaints');
                      } else {
                        setDqFeedback(res.error || 'Could not submit query.');
                      }
                    }}
                    className="h-10 px-4 rounded-xl bg-[#0F9D8A] text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    {dqBusy ? '...' : isHi ? 'क्वेरी भेजें' : 'Submit Query'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Real-Time Daily Delivery OTP Popup */}
      {liveOtpPopup && (
        <div className="fixed inset-0 z-50 bg-[#07111F]/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0F1D32] border border-[#0F9D8A] rounded-2xl overflow-hidden shadow-2xl">
            <div className="p-4 bg-[#0B1B34] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#5EEAD4]" />
                <span className="text-sm font-bold">{isHi ? 'डिलीवरी OTP कोड' : 'Delivery Verification OTP'}</span>
              </div>
              <button type="button" onClick={dismissLiveOtpPopup} className="text-white/75 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 text-center space-y-3">
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                {isHi
                  ? 'कृपया सामान प्राप्त होने पर ही यह OTP डिलीवरी बॉय को बताएं:'
                  : 'Share this OTP with the delivery partner only after receiving your goods:'}
              </p>
              <p className="text-3xl font-extrabold tracking-[0.25em] text-[#0B1B34] dark:text-white font-mono">
                {liveOtpPopup.otp}
              </p>
              <p className="text-xs font-semibold text-[#0F766E] dark:text-[#2DD4BF]">
                {liveOtpPopup.orderNumber}
              </p>
              <button
                type="button"
                onClick={dismissLiveOtpPopup}
                className="w-full h-10 rounded-xl bg-[#0F9D8A] text-white text-xs font-bold cursor-pointer"
              >
                {isHi ? 'ठीक है' : 'Got It'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ShopkeeperShell>
  );
};

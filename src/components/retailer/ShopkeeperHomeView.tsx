import React, { useEffect, useMemo, useState } from 'react';
import {
  ShoppingBag,
  Camera,
  Package,
  RotateCcw,
  CreditCard,
  Truck,
  FileDown,
  PhoneCall,
  ArrowRight,
  Sparkles,
  Megaphone,
  Tag,
  Plus,
  Minus,
  ChevronRight,
  Clock,
  CheckCircle2,
  ShieldCheck,
  MessageSquare,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  CompanySettings,
  ContactSettings,
  Order,
  Product,
  PromoScheme,
  Retailer,
  ShopkeeperOutstandingSummary,
  SmartNotification,
  VisibilityRoleFlags,
  WebsiteBannerItem,
  PortalPaymentDisplayPayload,
} from '../../types';
import { erpApiFetch } from '../../utils/erpApi';
import { SafeImage } from '../common/SafeImage';
import {
  type ShopkeeperOrderFilter,
  type ShopkeeperTab,
  formatInr,
  formatShortDate,
  getShopInitials,
} from './shopkeeperNavTypes';

interface ShopkeeperHomeViewProps {
  language: 'hi' | 'en';
  isEasyMode: boolean;
  easyModeAvailable: boolean;
  onQuickToggleEasyMode: () => void;
  retailer?: Retailer;
  ownerName: string;
  outstandingSummary?: ShopkeeperOutstandingSummary;
  companySettings: CompanySettings;
  contactSettings: ContactSettings;
  orders: Order[];
  products: Product[];
  schemes: PromoScheme[];
  banners: WebsiteBannerItem[];
  notices: SmartNotification[];
  pendingDiscussionsCount: number;
  cart: Record<string, number>;
  onAddToCart: (productId: string, delta: number) => void;
  onNavigate: (tab: ShopkeeperTab, orderFilter?: ShopkeeperOrderFilter) => void;
  onOpenPhotoOrder: () => void;
  onOpenCategoryInCatalogue: (category: string) => void;
  onOpenOrderDetail: (order: Order) => void;
  canPlaceOrder: boolean;
  shopVisFlags: VisibilityRoleFlags;
}

export const ShopkeeperHomeView: React.FC<ShopkeeperHomeViewProps> = ({
  language,
  isEasyMode,
  easyModeAvailable,
  onQuickToggleEasyMode,
  retailer,
  ownerName,
  outstandingSummary,
  companySettings,
  contactSettings,
  orders,
  products,
  schemes,
  banners,
  notices,
  pendingDiscussionsCount,
  cart,
  onAddToCart,
  onNavigate,
  onOpenPhotoOrder,
  onOpenCategoryInCatalogue,
  onOpenOrderDetail,
  canPlaceOrder,
  shopVisFlags,
}) => {
  const isHi = language === 'hi';
  const portalCfg = companySettings.shopkeeperPortalSettings;
  const showDue = companySettings.shopkeeperCreditPolicy?.showPaymentDueToShopkeeper !== false;
  const [dashboardPaymentCfg, setDashboardPaymentCfg] = useState<PortalPaymentDisplayPayload | null>(null);

  useEffect(() => {
    let active = true;
    erpApiFetch<PortalPaymentDisplayPayload>('/api/business-config/payment-display?placement=DASHBOARD')
      .then((d) => {
        if (active) setDashboardPaymentCfg(d);
      })
      .catch(() => {
        // non-fatal
      });
    return () => {
      active = false;
    };
  }, []);

  const todayFormatted = useMemo(() => {
    return new Date().toLocaleDateString(isHi ? 'hi-IN' : 'en-IN', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }, [isHi]);

  const welcomeMsg = isHi
    ? portalCfg?.homeWelcomeMessageHi || 'मोनिका इंडस्ट्रीज, सोजत सिटी से सीधे असली FMCG स्टॉक ऑर्डर करें।'
    : portalCfg?.homeWelcomeMessageEn || 'Order genuine FMCG stock directly from Monika Industries, Sojat City.';

  const currentOutstanding = outstandingSummary?.currentOutstanding ?? retailer?.currentDue ?? 0;
  const advanceBalance = outstandingSummary?.advanceBalance ?? 0;
  const pendingVerification = outstandingSummary?.pendingVerificationAmount ?? 0;
  const lastPayAmt = outstandingSummary?.lastVerifiedPaymentAmount;
  const lastPayDate = outstandingSummary?.lastVerifiedPaymentDate;

  // Accurate Order Summary Counters
  const orderStats = useMemo(() => {
    const visible = orders.filter((o) => !o.isMergedChild);
    const pending = visible.filter((o) =>
      ['PENDING_APPROVAL', 'APPROVED', 'PENDING_PACKING', 'PENDING_BILLING'].includes(o.status)
    ).length;
    const packing = visible.filter(
      (o) => o.status === 'PACKING_IN_PROGRESS' || o.status === 'PACKING_CORRECTION_PENDING'
    ).length;
    const packed = visible.filter(
      (o) => o.status === 'PACKED' || o.status === 'BILLING_IN_PROGRESS'
    ).length;
    const readyDelivery = visible.filter(
      (o) => o.status === 'BILLED_DISPATCHED' || o.status === 'DELIVERY_SCHEDULED'
    ).length;
    const outForDelivery = visible.filter((o) => o.status === 'OUT_FOR_DELIVERY').length;
    const delivered = visible.filter(
      (o) => o.status === 'DELIVERED' || o.status === 'PARTIALLY_DELIVERED'
    ).length;
    return {
      total: visible.length,
      pending,
      packing,
      packed,
      readyDelivery,
      outForDelivery,
      delivered,
      discussions: pendingDiscussionsCount,
    };
  }, [orders, pendingDiscussionsCount]);

  // Active Delivery OTP orders
  const otpOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          !o.isMergedChild &&
          o.status === 'OUT_FOR_DELIVERY' &&
          Boolean(o.deliveryOtp) &&
          !o.deliveryOtpVerified
      ),
    [orders]
  );

  // Recent, Frequent, Featured & New Launches strictly from real catalog & order history
  const { recentProducts, frequentProducts, newLaunches, featuredProducts, featuredCategories } =
    useMemo(() => {
      const activeProds = products.filter(
        (p) => p.isActive !== false && p.isArchived !== true && p.showToShopkeeper !== false
      );
      const prodById = new Map(activeProds.map((p) => [p.id, p]));
      const freqMap = new Map<string, number>();
      const recentIds: string[] = [];
      const seenRecent = new Set<string>();

      const sortedOrders = [...orders]
        .filter((o) => !o.isMergedChild && o.status !== 'CANCELLED')
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

      for (const ord of sortedOrders) {
        for (const it of ord.items || []) {
          if (!prodById.has(it.productId)) continue;
          freqMap.set(it.productId, (freqMap.get(it.productId) || 0) + (it.quantity || 1));
          if (!seenRecent.has(it.productId) && recentIds.length < 8) {
            seenRecent.add(it.productId);
            recentIds.push(it.productId);
          }
        }
      }

      const recent = recentIds.map((id) => prodById.get(id)!).filter(Boolean);
      const frequent = [...freqMap.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([id]) => prodById.get(id)!)
        .filter(Boolean);

      const launches = activeProds.filter((p) => p.isNewLaunch).slice(0, 6);
      const recentAdded = [...activeProds]
        .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''))
        .slice(0, 6);

      const configuredFeatIds = portalCfg?.featuredProductIds || [];
      const feat =
        configuredFeatIds.length > 0
          ? configuredFeatIds.map((id) => prodById.get(id)!).filter(Boolean)
          : activeProds.slice(0, 6);

      const allCats = Array.from(new Set(activeProds.map((p) => p.company || p.category).filter(Boolean)));
      const cfgCats = portalCfg?.featuredCategoryNames || [];
      const cats = cfgCats.length > 0 ? cfgCats.filter((c) => allCats.includes(c)) : allCats.slice(0, 8);

      return {
        recentProducts: recent,
        frequentProducts: frequent,
        newLaunches: launches.length > 0 ? launches : recentAdded,
        featuredProducts: feat,
        featuredCategories: cats,
      };
    }, [products, orders, portalCfg?.featuredCategoryNames, portalCfg?.featuredProductIds]);

  const activeSchemes = useMemo(
    () => schemes.filter((s) => s.isActive).slice(0, 4),
    [schemes]
  );

  const activeBanners = useMemo(
    () =>
      banners
        .filter((b) => b.isActive && b.approvalStatus === 'PUBLISHED')
        .slice(0, 3),
    [banners]
  );

  const activeOrdersPreview = useMemo(
    () =>
      orders
        .filter((o) => !o.isMergedChild && !['DELIVERED', 'CANCELLED'].includes(o.status))
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .slice(0, 4),
    [orders]
  );

  const primaryPhone = contactSettings.callButtonNumber || contactSettings.companyPhone || '';
  const whatsappNumber = (contactSettings.whatsappButtonNumber || contactSettings.whatsappNumber || primaryPhone).replace(
    /[^0-9]/g,
    ''
  );

  const renderProductMiniCard = (p: Product) => {
    const qty = cart[p.id] || 0;
    const showRate = Boolean(shopVisFlags?.showSellingRate && typeof p.sellingRate === 'number' && p.sellingRate > 0);
    const showMrp = Boolean(shopVisFlags?.showMrp && typeof p.mrp === 'number' && p.mrp > 0);
    const unavailable =
      p.isActive === false ||
      p.availability === 'DISCONTINUED' ||
      p.availability === 'TEMPORARILY_UNAVAILABLE' ||
      p.availability === 'HIDDEN_FROM_SHOPKEEPER';

    return (
      <div
        key={p.id}
        className="w-[186px] sm:w-[205px] shrink-0 bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-xl p-3 flex flex-col justify-between gap-2.5"
      >
        <div>
          <div className="relative aspect-[4/3] w-full rounded-lg bg-[#F8FAFC] dark:bg-[#13233C] overflow-hidden mb-2.5 flex items-center justify-center">
            <SafeImage
              src={p.imageUrl}
              alt={p.name}
              className="w-full h-full object-contain p-2"
              fallbackText={p.company || p.name}
            />
          </div>
          <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] truncate">
            {p.company || p.brand || p.category}
          </p>
          <h4 className="text-[13px] font-semibold text-[#0B1B34] dark:text-white line-clamp-2 leading-snug mt-0.5 min-h-[34px]">
            {isHi && p.hindiName ? p.hindiName : p.name}
          </h4>
          <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-1 truncate">
            {[p.packingSize || p.unit, shopVisFlags?.showCartonQuantity && p.casePack ? `${p.casePack} pcs/box` : null]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {(showRate || showMrp) && (
            <div className="flex items-baseline gap-2 mt-1.5">
              {showRate && (
                <span className="text-sm font-bold text-[#0B1B34] dark:text-white tabular-nums">
                  {formatInr(p.sellingRate!)}
                </span>
              )}
              {showMrp && (
                <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                  MRP {formatInr(p.mrp!)}
                </span>
              )}
            </div>
          )}
        </div>

        {unavailable ? (
          <div className="text-center py-2 rounded-lg bg-[#F1F5F9] dark:bg-[#162843] text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
            {isHi ? 'अभी उपलब्ध नहीं' : 'Unavailable'}
          </div>
        ) : !canPlaceOrder ? (
          <div className="text-center py-2 rounded-lg bg-[#F1F5F9] dark:bg-[#162843] text-[11px] font-medium text-[#64748B]">
            {isHi ? 'ऑर्डर बंद है' : 'Ordering paused'}
          </div>
        ) : qty > 0 ? (
          <div className="flex items-center justify-between bg-[#0B1B34] dark:bg-[#1D4ED8] text-white rounded-lg h-9 px-1">
            <button
              type="button"
              onClick={() => onAddToCart(p.id, -1)}
              className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-white/15 cursor-pointer"
              aria-label="Decrease quantity"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="text-xs font-bold tabular-nums">{qty}</span>
            <button
              type="button"
              onClick={() => onAddToCart(p.id, 1)}
              className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-white/15 cursor-pointer"
              aria-label="Increase quantity"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onAddToCart(p.id, 1)}
            className="w-full h-9 rounded-lg border border-[#0F9D8A] text-[#0F766E] dark:text-[#2DD4BF] dark:border-[#0F9D8A]/60 hover:bg-[#0F9D8A] hover:text-white text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isHi ? 'जोड़ें' : 'Add'}</span>
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {(retailer?.kycStatus === 'INCOMPLETE_DOCUMENTS' || retailer?.applicationStatus === 'MORE_INFO_REQUIRED') && (
        <div className="p-4 rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black text-amber-900 dark:text-amber-200 uppercase">
              {isHi ? 'KYC / आवेदन सुधार आवश्यक (Admin Correction Requested)' : 'KYC / Application Correction Requested by Admin'}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="px-3 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-bold cursor-pointer"
            >
              {isHi ? 'प्रोफ़ाइल / दस्तावेज़ अपडेट करें' : 'Update Profile / Docs'}
            </button>
          </div>
          {retailer.reviewNote && (
            <p className="text-xs text-amber-900 dark:text-amber-200">{retailer.reviewNote}</p>
          )}
          {(retailer.missingDocumentsRequested || []).length > 0 && (
            <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
              {isHi ? 'आवश्यक दस्तावेज़: ' : 'Documents requested: '}
              {retailer.missingDocumentsRequested!.join(', ')}
            </p>
          )}
        </div>
      )}

      {/* 1. Compact Welcome Header + Outstanding & Account Summary Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5">
        {/* Welcome Identity Card */}
        <div className="lg:col-span-7 bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl p-4 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              {retailer?.photoUrl ? (
                <img
                  src={retailer.photoUrl}
                  alt={retailer.shopName}
                  className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl object-cover border border-[#E2E8F0] dark:border-[#243957] shrink-0"
                />
              ) : (
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-[#0B1B34] dark:bg-[#1D4ED8] text-white font-bold text-base sm:text-lg flex items-center justify-center shrink-0">
                  {getShopInitials(retailer?.shopName, ownerName)}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                  {isHi ? `नमस्ते, ${ownerName}` : `Welcome back, ${ownerName}`} · {todayFormatted}
                </p>
                <h1 className="text-lg sm:text-xl font-bold text-[#0B1B34] dark:text-white truncate mt-0.5">
                  {retailer?.shopName || ownerName}
                </h1>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8] truncate mt-0.5">
                  {[retailer?.village, retailer?.areaName, retailer?.gstNumber ? `GST: ${retailer.gstNumber}` : null]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
            </div>

            {easyModeAvailable && (
              <button
                type="button"
                onClick={onQuickToggleEasyMode}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  isEasyMode
                    ? 'bg-[#ECFDF5] border-[#0F9D8A]/40 text-[#0F766E] dark:bg-[#0F9D8A]/15 dark:border-[#0F9D8A]/40 dark:text-[#2DD4BF]'
                    : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#334155] dark:bg-[#13233C] dark:border-[#243957] dark:text-[#CBD5E1] hover:border-[#1D4ED8]'
                }`}
                title={isHi ? 'सरल मोड / स्टैंडर्ड मोड बदलें' : 'Switch Easy Mode / Standard Mode'}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isEasyMode ? (isHi ? 'सरल मोड चालू' : 'Easy Mode On') : (isHi ? 'सरल मोड' : 'Easy Mode')}</span>
              </button>
            )}
          </div>

          <p className="text-xs sm:text-[13px] text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
            {welcomeMsg}
          </p>

          <div className="pt-3 border-t border-[#F1F5F9] dark:border-[#1A2C47] flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
            <span className="inline-flex items-center gap-1.5 text-[#0F766E] dark:text-[#2DD4BF] font-medium">
              <ShieldCheck className="w-4 h-4" />
              {isHi ? 'सत्यापित मोनिका रिटेलर खाता' : 'Verified Monika Retailer Account'}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex items-center gap-1 text-[#1D4ED8] dark:text-[#60A5FA] font-semibold hover:underline cursor-pointer"
            >
              <span>{isHi ? 'शॉप प्रोफ़ाइल व सेटिंग्स' : 'Shop Profile & Settings'}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 2. Prominent Account & Outstanding Summary Card */}
        <div className="lg:col-span-5 bg-gradient-to-br from-[#0B1B34] via-[#102547] to-[#163360] text-white rounded-2xl p-4 sm:p-6 flex flex-col justify-between gap-4 border border-[#1E3A66]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-[#93C5FD] tracking-wide uppercase">
                {isHi ? 'खाता एवं बकाया सारांश' : 'Account & Outstanding'}
              </p>
              {showDue ? (
                <div className="mt-1.5 flex items-baseline gap-2.5 flex-wrap">
                  <span className="text-2xl sm:text-3xl font-bold tracking-tight tabular-nums">
                    {formatInr(currentOutstanding)}
                  </span>
                  <span className="text-xs text-[#CBD5E1]">
                    {currentOutstanding === 0
                      ? isHi
                        ? 'कोई बकाया नहीं'
                        : 'All clear'
                      : isHi
                      ? 'वर्तमान बकाया'
                      : 'Current due'}
                  </span>
                </div>
              ) : (
                <p className="text-sm font-semibold text-[#E2E8F0] mt-2">
                  {isHi ? 'आधिकारिक खाते के लिए मोनिका कार्यालय से संपर्क करें' : 'Account ledger managed by Monika Industries'}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('payments')}
              className="shrink-0 h-10 px-4 rounded-xl bg-[#0F9D8A] hover:bg-[#0D8A79] text-white text-xs sm:text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <CreditCard className="w-4 h-4" />
              <span>{isHi ? 'पेमेंट करें' : 'Pay Now'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-3 border-t border-white/12 text-xs">
            {advanceBalance > 0 && (
              <div>
                <p className="text-[#94A3B8] text-[11px]">{isHi ? 'एडवांस बैलेंस' : 'Advance Balance'}</p>
                <p className="font-bold text-[#34D399] tabular-nums mt-0.5">{formatInr(advanceBalance)}</p>
              </div>
            )}
            <div>
              <p className="text-[#94A3B8] text-[11px]">{isHi ? 'सत्यापन लंबित' : 'Pending Verification'}</p>
              <p className="font-bold text-[#FBBF24] tabular-nums mt-0.5">
                {pendingVerification > 0 ? formatInr(pendingVerification) : '₹0'}
              </p>
            </div>
            <div className={advanceBalance > 0 ? '' : 'col-span-1 sm:col-span-2'}>
              <p className="text-[#94A3B8] text-[11px]">{isHi ? 'अंतिम सत्यापित पेमेंट' : 'Last Verified Payment'}</p>
              <p className="font-semibold text-white tabular-nums mt-0.5 truncate">
                {lastPayAmt
                  ? `${formatInr(lastPayAmt)} · ${formatShortDate(lastPayDate, language)}`
                  : isHi
                  ? 'अभी कोई रिकॉर्ड नहीं'
                  : 'No payment yet'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Active Delivery OTP Strip */}
      {otpOrders.length > 0 && (
        <section className="bg-[#ECFDF5] dark:bg-[#0F2F2A] border border-[#10B981]/30 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Truck className="w-5 h-5 text-[#047857] dark:text-[#34D399] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-[#065F46] dark:text-[#A7F3D0]">
                {isHi
                  ? `आपका ऑर्डर डिलीवरी के लिए निकल चुका है (${otpOrders.length})`
                  : `Your order is Out for Delivery (${otpOrders.length})`}
              </p>
              <p className="text-xs text-[#047857] dark:text-[#6EE7B7] mt-0.5">
                {otpOrders.map((o) => `${o.orderNumber} — OTP: ${o.deliveryOtp}`).join('  ·  ')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('orders', 'OUT_FOR_DELIVERY')}
            className="h-10 px-4 rounded-xl bg-[#047857] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            <span>{isHi ? 'डिलीवरी देखें' : 'Track Delivery'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </section>
      )}

      {/* GENUINE EASY MODE vs STANDARD MODE */}
      {isEasyMode ? (
        <div className="space-y-6">
          <section aria-label={isHi ? 'मुख्य कार्य' : 'Main Actions'}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-bold text-[#0B1B34] dark:text-white">
                {isHi ? 'क्या करना चाहते हैं?' : 'What would you like to do?'}
              </h2>
              <span className="text-xs text-[#0F766E] dark:text-[#2DD4BF] font-semibold">
                {isHi ? 'सरल मोड' : 'Easy Mode'}
              </span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
              <button
                type="button"
                onClick={() => onNavigate('catalogue')}
                className="min-h-[104px] p-4 sm:p-5 rounded-2xl bg-[#0B1B34] dark:bg-[#1D4ED8] text-white text-left flex flex-col justify-between gap-3 hover:opacity-95 transition-opacity cursor-pointer"
              >
                <ShoppingBag className="w-7 h-7 text-[#5EEAD4]" />
                <div>
                  <p className="text-base font-bold leading-tight">
                    {isHi ? 'नया ऑर्डर करें' : 'Place New Order'}
                  </p>
                  <p className="text-xs text-white/75 mt-1">
                    {isHi ? 'सामान चुनें और तुरंत ऑर्डर भेजें' : 'Browse items & submit order'}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={onOpenPhotoOrder}
                className="min-h-[104px] p-4 sm:p-5 rounded-2xl bg-[#0F9D8A] text-white text-left flex flex-col justify-between gap-3 hover:opacity-95 transition-opacity cursor-pointer"
              >
                <Camera className="w-7 h-7 text-white" />
                <div>
                  <p className="text-base font-bold leading-tight">
                    {isHi ? 'पर्ची फोटो भेजें' : 'Upload Order Photo'}
                  </p>
                  <p className="text-xs text-white/85 mt-1">
                    {isHi ? 'हाथ से लिखी लिस्ट की फोटो अपलोड करें' : 'Send handwritten order list'}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('orders', 'ALL')}
                className="min-h-[104px] p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] text-left flex flex-col justify-between gap-3 hover:border-[#1D4ED8] transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between w-full">
                  <Package className="w-7 h-7 text-[#1D4ED8] dark:text-[#60A5FA]" />
                  {orderStats.pending + orderStats.packing + orderStats.outForDelivery > 0 && (
                    <span className="text-xs font-bold text-[#1D4ED8] dark:text-[#60A5FA]">
                      {orderStats.pending + orderStats.packing + orderStats.outForDelivery}{' '}
                      {isHi ? 'सक्रिय' : 'active'}
                    </span>
                  )}
                </div>
                <div>
                  <p className="text-base font-bold text-[#0B1B34] dark:text-white leading-tight">
                    {isHi ? 'मेरे ऑर्डर देखें' : 'My Orders'}
                  </p>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
                    {isHi ? 'पैकिंग और डिलीवरी स्टेटस जानें' : 'Check packing & delivery'}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('payments')}
                className="min-h-[104px] p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] text-left flex flex-col justify-between gap-3 hover:border-[#0F9D8A] transition-colors cursor-pointer"
              >
                <CreditCard className="w-7 h-7 text-[#0F9D8A]" />
                <div>
                  <p className="text-base font-bold text-[#0B1B34] dark:text-white leading-tight">
                    {isHi ? 'पेमेंट करें' : 'Make Payment'}
                  </p>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
                    {isHi ? 'UPI / QR से सुरक्षित भुगतान' : 'Pay safely via UPI / QR'}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('repeat_order')}
                className="min-h-[104px] p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] text-left flex flex-col justify-between gap-3 hover:border-[#1D4ED8] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-7 h-7 text-[#D97706] dark:text-[#FBBF24]" />
                <div>
                  <p className="text-base font-bold text-[#0B1B34] dark:text-white leading-tight">
                    {isHi ? 'पिछला ऑर्डर दोहराएँ' : 'Repeat Last Order'}
                  </p>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
                    {isHi ? 'पुराने ऑर्डर से जल्दी सामान मंगाएँ' : 'Quickly re-order past items'}
                  </p>
                </div>
              </button>

              <a
                href={primaryPhone ? `tel:${primaryPhone}` : undefined}
                onClick={(e) => {
                  if (!primaryPhone) {
                    e.preventDefault();
                    onNavigate('complaints');
                  }
                }}
                className="min-h-[104px] p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] text-left flex flex-col justify-between gap-3 hover:border-[#0F9D8A] transition-colors cursor-pointer"
              >
                <PhoneCall className="w-7 h-7 text-[#0F766E] dark:text-[#2DD4BF]" />
                <div>
                  <p className="text-base font-bold text-[#0B1B34] dark:text-white leading-tight">
                    {isHi ? 'मोनिका से बात करें' : 'Call Monika Office'}
                  </p>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
                    {primaryPhone || (isHi ? 'सहायता और संपर्क' : 'Help & Support')}
                  </p>
                </div>
              </a>
            </div>
          </section>

          {activeOrdersPreview.length > 0 && (
            <section className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-[#0B1B34] dark:text-white">
                  {isHi ? 'आपके चालू ऑर्डर' : 'Your Active Orders'}
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('orders', 'ALL')}
                  className="text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA] cursor-pointer"
                >
                  {isHi ? 'सभी देखें' : 'View All'}
                </button>
              </div>
              <div className="divide-y divide-[#F1F5F9] dark:divide-[#1A2C47]">
                {activeOrdersPreview.slice(0, 3).map((ord) => (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => onOpenOrderDetail(ord)}
                    className="w-full py-3 flex items-center justify-between gap-3 text-left hover:opacity-85 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0B1B34] dark:text-white truncate">
                        {ord.orderNumber}
                      </p>
                      <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                        {formatShortDate(ord.createdAt, language)} ·{' '}
                        {ord.items.length > 0
                          ? `${ord.items.length} ${isHi ? 'आइटम' : 'items'}`
                          : isHi
                          ? 'फोटो ऑर्डर'
                          : 'Photo Order'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                        {ord.status.replace(/_/g, ' ')}
                      </span>
                      <ChevronRight className="w-4 h-4 text-[#94A3B8]" />
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          <div className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <SlidersHorizontal className="w-5 h-5 text-[#1D4ED8] dark:text-[#60A5FA]" />
              <div>
                <p className="text-sm font-semibold text-[#0B1B34] dark:text-white">
                  {isHi ? 'अन्य विकल्प (स्कीम, बिल, शिकायत, सेटिंग्स)' : 'More Options (Schemes, Bills, Support, Settings)'}
                </p>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  {isHi
                    ? 'आप सेटिंग्स से कभी भी स्टैंडर्ड मोड पर जा सकते हैं।'
                    : 'Switch to Standard Mode anytime from Settings.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('more')}
              className="h-10 px-4 rounded-xl border border-[#CBD5E1] dark:border-[#243957] text-xs font-semibold text-[#0B1B34] dark:text-white hover:bg-[#F8FAFC] dark:hover:bg-[#13233C] cursor-pointer shrink-0"
            >
              {isHi ? 'अन्य विकल्प खोलें' : 'Open More Options'}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* 3. Prioritized Quick Actions Grid */}
          <section aria-label={isHi ? 'त्वरित कार्य' : 'Quick Actions'}>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 sm:gap-3">
              {[
                {
                  label: isHi ? 'नया ऑर्डर' : 'New Order',
                  icon: <ShoppingBag className="w-5 h-5 text-white" />,
                  iconBg: 'bg-[#0B1B34] dark:bg-[#1D4ED8]',
                  onClick: () => onNavigate('catalogue'),
                },
                {
                  label: isHi ? 'पर्ची फोटो' : 'Upload Photo',
                  icon: <Camera className="w-5 h-5 text-white" />,
                  iconBg: 'bg-[#0F9D8A]',
                  onClick: onOpenPhotoOrder,
                },
                {
                  label: isHi ? 'मेरे ऑर्डर' : 'My Orders',
                  icon: <Package className="w-5 h-5 text-[#1D4ED8] dark:text-[#60A5FA]" />,
                  iconBg: 'bg-[#EFF6FF] dark:bg-[#172C4D]',
                  onClick: () => onNavigate('orders', 'ALL'),
                },
                {
                  label: isHi ? 'रिपीट ऑर्डर' : 'Repeat Order',
                  icon: <RotateCcw className="w-5 h-5 text-[#D97706] dark:text-[#FBBF24]" />,
                  iconBg: 'bg-[#FFFBEB] dark:bg-[#2E2414]',
                  onClick: () => onNavigate('repeat_order'),
                },
                {
                  label: isHi ? 'पेमेंट करें' : 'Make Payment',
                  icon: <CreditCard className="w-5 h-5 text-[#0F766E] dark:text-[#2DD4BF]" />,
                  iconBg: 'bg-[#ECFDF5] dark:bg-[#0F2F2A]',
                  onClick: () => onNavigate('payments'),
                },
                {
                  label: isHi ? 'डिलीवरी ट्रैक' : 'Track Delivery',
                  icon: <Truck className="w-5 h-5 text-[#2563EB] dark:text-[#60A5FA]" />,
                  iconBg: 'bg-[#EFF6FF] dark:bg-[#172C4D]',
                  onClick: () => onNavigate('orders', 'OUT_FOR_DELIVERY'),
                },
                {
                  label: isHi ? 'कैटलॉग PDF' : 'Catalogues',
                  icon: <FileDown className="w-5 h-5 text-[#475569] dark:text-[#CBD5E1]" />,
                  iconBg: 'bg-[#F1F5F9] dark:bg-[#182942]',
                  onClick: () => onNavigate('more'),
                },
                {
                  label: isHi ? 'मोनिका संपर्क' : 'Contact Us',
                  icon: <PhoneCall className="w-5 h-5 text-[#0F766E] dark:text-[#2DD4BF]" />,
                  iconBg: 'bg-[#ECFDF5] dark:bg-[#0F2F2A]',
                  onClick: () => onNavigate('complaints'),
                },
              ].map((qa) => (
                <button
                  key={qa.label}
                  type="button"
                  onClick={qa.onClick}
                  className="min-h-[82px] p-3 rounded-xl bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] hover:border-[#1D4ED8]/50 flex flex-col items-center justify-center gap-2 text-center transition-colors cursor-pointer"
                >
                  <span className={`w-10 h-10 rounded-xl flex items-center justify-center ${qa.iconBg}`}>
                    {qa.icon}
                  </span>
                  <span className="text-xs font-semibold text-[#0B1B34] dark:text-[#E2E8F0] leading-tight">
                    {qa.label}
                  </span>
                </button>
              ))}
            </div>
          </section>

          {/* 4. Compact Interactive Order Summary Strip */}
          {orderStats.total > 0 && (
            <section className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-[#0B1B34] dark:text-white">
                  {isHi ? 'ऑर्डर स्थिति सारांश' : 'Order Status Summary'}
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('orders', 'ALL')}
                  className="text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA] inline-flex items-center gap-1 hover:underline cursor-pointer"
                >
                  <span>{isHi ? 'सभी ऑर्डर' : 'All Orders'}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                {[
                  {
                    label: isHi ? 'लंबित' : 'Pending',
                    count: orderStats.pending,
                    filter: 'PENDING' as ShopkeeperOrderFilter,
                    accent: 'text-[#B45309] dark:text-[#FBBF24]',
                  },
                  {
                    label: isHi ? 'पैकिंग जारी' : 'Packing',
                    count: orderStats.packing,
                    filter: 'PACKING' as ShopkeeperOrderFilter,
                    accent: 'text-[#1D4ED8] dark:text-[#60A5FA]',
                  },
                  {
                    label: isHi ? 'पैक / बिल' : 'Packed',
                    count: orderStats.packed,
                    filter: 'PACKED' as ShopkeeperOrderFilter,
                    accent: 'text-[#0F766E] dark:text-[#2DD4BF]',
                  },
                  {
                    label: isHi ? 'डिस्पैच तैयार' : 'Ready',
                    count: orderStats.readyDelivery,
                    filter: 'READY_FOR_DELIVERY' as ShopkeeperOrderFilter,
                    accent: 'text-[#0369A1] dark:text-[#38BDF8]',
                  },
                  {
                    label: isHi ? 'रास्ते में' : 'Out for Delivery',
                    count: orderStats.outForDelivery,
                    filter: 'OUT_FOR_DELIVERY' as ShopkeeperOrderFilter,
                    accent: 'text-[#047857] dark:text-[#34D399]',
                  },
                  {
                    label: isHi ? 'डिलीवर्ड' : 'Delivered',
                    count: orderStats.delivered,
                    filter: 'DELIVERED' as ShopkeeperOrderFilter,
                    accent: 'text-[#0F172A] dark:text-white',
                  },
                  ...(orderStats.discussions > 0
                    ? [
                        {
                          label: isHi ? 'चर्चा लंबित' : 'Discussions',
                          count: orderStats.discussions,
                          filter: 'DISCUSSIONS' as ShopkeeperOrderFilter,
                          accent: 'text-[#BE123C] dark:text-[#FB7185]',
                        },
                      ]
                    : []),
                ].map((st) => (
                  <button
                    key={st.filter}
                    type="button"
                    onClick={() => onNavigate('orders', st.filter)}
                    className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#13233C] hover:bg-[#EFF6FF] dark:hover:bg-[#193052] text-left transition-colors cursor-pointer"
                  >
                    <p className={`text-xl font-bold tabular-nums ${st.accent}`}>{st.count}</p>
                    <p className="text-[11px] font-medium text-[#475569] dark:text-[#94A3B8] mt-0.5 truncate">
                      {st.label}
                    </p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Admin-Controlled Banners */}
          {activeBanners.length > 0 && (
            <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {activeBanners.map((b) => {
                const title = isHi ? b.titleHi || b.titleEn : b.titleEn || b.titleHi;
                const sub = isHi ? b.subtitleHi || b.subtitleEn : b.subtitleEn || b.subtitleHi;
                return (
                  <div
                    key={b.id}
                    className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl overflow-hidden flex flex-col"
                  >
                    {b.imageUrl && (
                      <div className="aspect-[16/7] w-full bg-[#0B1B34] overflow-hidden">
                        <SafeImage
                          src={b.imageUrl}
                          alt={title}
                          className="w-full h-full object-cover"
                          fallbackText={title}
                        />
                      </div>
                    )}
                    <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-[#0B1B34] dark:text-white">{title}</h3>
                        {sub && (
                          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1 line-clamp-2">{sub}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('catalogue')}
                        className="text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA] inline-flex items-center gap-1 cursor-pointer self-start mt-1"
                      >
                        <span>{b.ctaLabel || (isHi ? 'कैटलॉग देखें' : 'Explore Catalogue')}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          {/* Featured Categories */}
          {portalCfg?.showFeaturedProductsOnHome !== false && featuredCategories.length > 0 && (
            <section>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm sm:text-base font-bold text-[#0B1B34] dark:text-white">
                  {isHi ? 'कंपनी और श्रेणी अनुसार खरीदारी' : 'Shop by Company & Category'}
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('catalogue')}
                  className="text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
                >
                  {isHi ? 'पूरा कैटलॉग' : 'Full Catalogue'}
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {featuredCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => onOpenCategoryInCatalogue(cat)}
                    className="h-10 px-4 rounded-xl bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] hover:border-[#1D4ED8] text-xs font-semibold text-[#0B1B34] dark:text-[#E2E8F0] transition-colors cursor-pointer"
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Frequently Ordered Products */}
          {portalCfg?.showFrequentProductsOnHome !== false && frequentProducts.length > 0 && (
            <section>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm sm:text-base font-bold text-[#0B1B34] dark:text-white">
                  {isHi ? 'आपके नियमित (बार-बार मंगाए जाने वाले) प्रोडक्ट्स' : 'Your Frequently Ordered Products'}
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('repeat_order')}
                  className="text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
                >
                  {isHi ? 'रिपीट ऑर्डर' : 'Repeat Order'}
                </button>
              </div>
              <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1">
                {frequentProducts.map(renderProductMiniCard)}
              </div>
            </section>
          )}

          {/* Recently Ordered Products */}
          {portalCfg?.showRecentProductsOnHome !== false && recentProducts.length > 0 && (
            <section>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm sm:text-base font-bold text-[#0B1B34] dark:text-white">
                  {isHi ? 'हाल ही में ऑर्डर किए गए प्रोडक्ट्स' : 'Recently Ordered Products'}
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('orders', 'ALL')}
                  className="text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
                >
                  {isHi ? 'ऑर्डर इतिहास' : 'Order History'}
                </button>
              </div>
              <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1">
                {recentProducts.map(renderProductMiniCard)}
              </div>
            </section>
          )}

          {/* Featured Products & New Launches */}
          {portalCfg?.showFeaturedProductsOnHome !== false && featuredProducts.length > 0 && (
            <section>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm sm:text-base font-bold text-[#0B1B34] dark:text-white">
                  {isHi ? 'प्रमुख एवं नए प्रोडक्ट्स' : 'Featured Products & New Launches'}
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('catalogue')}
                  className="text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
                >
                  {isHi ? 'सभी देखें' : 'Browse All'}
                </button>
              </div>
              <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1">
                {(portalCfg?.showNewLaunchesOnHome !== false && newLaunches.length > 0
                  ? Array.from(new Map([...featuredProducts, ...newLaunches].map((p) => [p.id, p])).values()).slice(0, 8)
                  : featuredProducts
                ).map(renderProductMiniCard)}
              </div>
            </section>
          )}

          {/* Schemes & Notices */}
          {((portalCfg?.showSchemesOnHome !== false && activeSchemes.length > 0) ||
            (portalCfg?.showNoticesOnHome !== false && notices.length > 0)) && (
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {portalCfg?.showSchemesOnHome !== false && activeSchemes.length > 0 && (
                <div className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl p-4 sm:p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-bold text-[#0B1B34] dark:text-white flex items-center gap-2">
                      <Tag className="w-4 h-4 text-[#0F9D8A]" />
                      <span>{isHi ? 'ताज़ा स्कीम और ऑफ़र' : 'Latest Schemes & Offers'}</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => onNavigate('schemes')}
                      className="text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
                    >
                      {isHi ? 'सभी स्कीम' : 'View All'}
                    </button>
                  </div>
                  <div className="divide-y divide-[#F1F5F9] dark:divide-[#1A2C47]">
                    {activeSchemes.map((s) => (
                      <div key={s.id} className="py-3 first:pt-0 last:pb-0">
                        <p className="text-sm font-semibold text-[#0B1B34] dark:text-white">{s.title}</p>
                        {s.description && (
                          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5 line-clamp-2">
                            {s.description}
                          </p>
                        )}
                        <p className="text-[11px] text-[#0F766E] dark:text-[#2DD4BF] mt-1 font-medium">
                          {[
                            s.company ? s.company : null,
                            s.endDate ? `${isHi ? 'मान्य' : 'Valid till'} ${formatShortDate(s.endDate, language)}` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {portalCfg?.showNoticesOnHome !== false && notices.length > 0 && (
                <div className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl p-4 sm:p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-bold text-[#0B1B34] dark:text-white flex items-center gap-2">
                      <Megaphone className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
                      <span>{isHi ? 'मोनिका इंडस्ट्रीज से ज़रूरी सूचनाएँ' : 'Important Notices'}</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => onNavigate('notifications')}
                      className="text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
                    >
                      {isHi ? 'सूचना केंद्र' : 'All Notices'}
                    </button>
                  </div>
                  <div className="divide-y divide-[#F1F5F9] dark:divide-[#1A2C47]">
                    {notices.slice(0, 4).map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => onNavigate('notifications')}
                        className="w-full py-3 first:pt-0 last:pb-0 text-left hover:opacity-85 cursor-pointer"
                      >
                        <p className="text-sm font-semibold text-[#0B1B34] dark:text-white truncate">
                          {isHi ? n.titleHi || n.titleEn : n.titleEn || n.titleHi}
                        </p>
                        <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5 line-clamp-2">
                          {isHi ? n.contentHi || n.contentEn : n.contentEn || n.contentHi}
                        </p>
                        <p className="text-[11px] text-[#94A3B8] mt-1 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>{formatShortDate(n.createdAt, language)}</span>
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Quick Contact Support Footer Strip */}
          {dashboardPaymentCfg && dashboardPaymentCfg.bankAccounts.length > 0 && (
            <section className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#0B1B34] dark:text-white">
                    {isHi ? 'आधिकारिक भुगतान व बैंक विवरण' : 'Official Payment & Bank Details'}
                  </h3>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                    {isHi
                      ? 'मोनिका इंडस्ट्रीज के अधिकृत खाते में ही भुगतान करें'
                      : 'Transfer only to verified Monika Industries official accounts'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('payments')}
                  className="text-xs font-bold text-[#0F9D8A] hover:underline cursor-pointer"
                >
                  {isHi ? 'पेमेंट पेज खोलें' : 'Open Payment Page'} →
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {dashboardPaymentCfg.bankAccounts.map((ba) => (
                  <div
                    key={ba.id}
                    className="p-3 rounded-xl border border-[#E2E8F0] dark:border-[#1E2F49] bg-[#F8FAFC] dark:bg-[#0B1526] text-xs space-y-1"
                  >
                    <div className="font-bold text-[#0B1B34] dark:text-white">{ba.displayName}</div>
                    <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                      {ba.bankName} · {ba.branchName} ({ba.accountHolderName})
                    </div>
                    <div className="font-mono text-[11px] text-[#0B1B34] dark:text-slate-200 flex flex-wrap gap-x-3">
                      {ba.accountNumberVisibility !== 'HIDDEN' && ba.accountNumberDisplay && (
                        <span>A/c: <strong>{ba.accountNumberDisplay}</strong></span>
                      )}
                      <span>IFSC: <strong>{ba.ifscCode}</strong></span>
                      {ba.upiId && <span>UPI: <strong>{ba.upiId}</strong></span>}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {portalCfg?.showQuickSupportOnHome !== false && (
            <section className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold text-[#0B1B34] dark:text-white">
                  {isHi ? 'मदद चाहिए? मोनिका इंडस्ट्रीज टीम से जुड़ें' : 'Need Help? Connect with Monika Industries'}
                </h3>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                  {[
                    isHi ? contactSettings.officeAddressHi || contactSettings.officeAddress : contactSettings.officeAddress || companySettings.address,
                    isHi ? contactSettings.businessHoursHi || contactSettings.businessHours : contactSettings.businessHours,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {primaryPhone && (
                  <a
                    href={`tel:${primaryPhone}`}
                    className="h-10 px-4 rounded-xl bg-[#0B1B34] dark:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    <span>{primaryPhone}</span>
                  </a>
                )}
                {whatsappNumber && (
                  <a
                    href={`https://wa.me/${whatsappNumber.length === 10 ? `91${whatsappNumber}` : whatsappNumber}`}
                    target="_blank"
                    rel="noreferrer"
                    className="h-10 px-4 rounded-xl bg-[#0F9D8A] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>WhatsApp</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('complaints')}
                  className="h-10 px-4 rounded-xl border border-[#CBD5E1] dark:border-[#243957] text-xs font-semibold text-[#0B1B34] dark:text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>{isHi ? 'शिकायत / क्वेरी' : 'Raise Query'}</span>
                </button>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};

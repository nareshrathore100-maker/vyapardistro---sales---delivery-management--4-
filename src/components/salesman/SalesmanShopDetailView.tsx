import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  ArrowLeft,
  MapPin,
  Phone,
  MessageSquare,
  IndianRupee,
  Clock,
  ShoppingBag,
  RotateCcw,
  PhoneCall,
  Camera,
  CheckCircle2,
  Search,
  Sparkles,
  Plus,
  Minus,
  QrCode,
  Tag,
  Building2,
  Calendar,
  StickyNote,
  MessageSquareWarning,
  RefreshCw,
  Upload,
  Lock,
  Play,
  Flag,
  Loader2,
  UserCheck,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  Retailer,
  PaymentMode,
  VisitResultType,
  FollowUpMethod,
  FollowUpCompletionResult,
  FollowUpOutcome,
  Order,
  ComplaintCategory,
  PhotoOrderPage,
  ShopProductIssueType,
} from '../../types';
import { PhotoCaptureModal } from '../common/PhotoCaptureModal';
import { HandwrittenPhotoOrderCapture } from '../common/HandwrittenPhotoOrderCapture';
import { PhotoOrderViewerModal } from '../common/PhotoOrderViewerModal';
import { SafeImage } from '../common/SafeImage';
import {
  captureForegroundLocation,
  isNativeAndroidApp,
  openSafeMapsNavigation,
  openSafePhoneDialer,
} from '../../services/androidPermissions';
import { SmartCatalogExplorer } from '../common/SmartCatalogExplorer';
import { SmartReorderSection } from '../common/SmartReorderSection';
import { getProductFlags } from '../../utils/productVisibility';
import { t } from '../../utils/i18n';

import { SalesmanShopKycModal } from './SalesmanShopKycModal';
import { ShopProfileUpdateTab } from './ShopProfileUpdateTab';
import {
  formatDateShort,
  getKycRequestStatusMeta,
  getProfileUpdateStatusMeta,
} from './salesmanNavTypes';

interface SalesmanShopDetailViewProps {
  shopId?: string;
  shop: Retailer;
  onBack: () => void;
  checkinInfo?: { photo: string; time: string };
  onCheckinSuccess: (photoUrl: string) => void;
  initialTab?: ShopProfileTab;
  inTodayBeat?: boolean;
}

export type ShopProfileTab =
  | 'OVERVIEW'
  | 'PROFILE_UPDATE'
  | 'KYC_DOCS'
  | 'SALE_ORDER'
  | 'OUTSTANDING'
  | 'PAYMENT_COLLECTION'
  | 'ORDER_HISTORY'
  | 'PAYMENT_HISTORY'
  | 'VISIT_HISTORY'
  | 'FOLLOW_UPS'
  | 'PRODUCT_ISSUES'
  | 'EXPIRY_REPORTS'
  | 'RETURNS'
  | 'COMPLAINTS'
  | 'NOTES';

const VISIT_RESULT_OPTIONS: { value: VisitResultType; label: string }[] = [
  { value: 'ORDER_RECEIVED', label: 'Order Received (ऑर्डर मिला)' },
  { value: 'PAYMENT_COLLECTED', label: 'Payment Collected (वसूली प्राप्त)' },
  { value: 'ORDER_AND_PAYMENT', label: 'Order & Payment Collected (ऑर्डर व वसूली दोनों)' },
  { value: 'SHOP_CLOSED', label: 'Shop Closed (दुकान बंद)' },
  { value: 'OWNER_NOT_AVAILABLE', label: 'Owner Not Available (मालिक अनुपस्थित)' },
  { value: 'CUSTOMER_BUSY', label: 'Owner Busy (मालिक व्यस्त)' },
  { value: 'NO_STOCK_REQUIREMENT', label: 'Stock Already Available / No Requirement' },
  { value: 'PRODUCT_SCHEME_INQUIRY', label: 'Rate / Product Scheme Inquiry' },
  { value: 'CREDIT_REQUIRED', label: 'Credit Limit Issue / Required' },
  { value: 'OUTSTANDING_PAYMENT_ISSUE', label: 'Outstanding Payment Issue' },
  { value: 'WILL_GIVE_ORDER_LATER', label: 'Customer Asked to Order Later' },
  { value: 'CALL_BACK_REQUIRED', label: 'Asked for Call Back (कॉल करने को कहा)' },
  { value: 'ORDER_ON_PHONE_LATER', label: 'Will Send Order on Phone / WhatsApp' },
  { value: 'PURCHASED_FROM_OTHER', label: 'Competitor Stock Purchased (दूसरी कंपनी)' },
  { value: 'CUSTOMER_NOT_INTERESTED', label: 'Customer Not Interested' },
  { value: 'TEMPORARILY_CLOSED', label: 'Temporarily Closed (अस्थायी बंद)' },
  { value: 'SHOP_PERMANENTLY_CLOSED', label: 'Permanently Closed / Wrong Address' },
  { value: 'OTHER', label: 'Other (अन्य)' },
];

export const SalesmanShopDetailView: React.FC<SalesmanShopDetailViewProps> = ({
  shopId,
  shop: propShop,
  onBack,
  checkinInfo,
  onCheckinSuccess,
  initialTab = 'OVERVIEW',
  inTodayBeat: propInTodayBeat = true,
}) => {
  const {
    currentUser,
    users,
    beats,
    products,
    schemes,
    orders,
    payments,
    returns,
    complaints,
    shopVisits,
    followUps,
    shopNotes,
    shopkeeperNotices,
    shopkeeperRestrictions,
    followUpTasks,
    companySettings,
    createOrder,
    recordPayment,
    recordReturn,
    createComplaint,
    recommendProfileEdit,
    recordShopVisit,
    createFollowUp,
    completeFollowUp,
    updateFollowUpTask,
    addShopNote,
    calculateAppliedSchemes,
    effectiveProductVisibility,
    openOrderDiscussion,
    offlineSync,
    shopKycUpdateRequests,
    shopKycRequests,
    shopProfileUpdateRequests,
    shopProductIssues,
    shopExpiryReports,
    fetchSalesmanShopProfile,
    markKycRequestInProgress,
    submitShopProductIssue,
    submitShopExpiryReport,
    language,
  } = useApp();

  const resolvedShopId = shopId || propShop.id;
  const isHi = language === 'hi';

  // Fresh Shop-ID API Profile state with stale-response protection (zero cross-shop mixing!)
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [profileData, setProfileData] = useState<
    Exclude<Awaited<ReturnType<typeof fetchSalesmanShopProfile>>, { error: string }> | null
  >(null);
  const profileReqSeqRef = useRef(0);

  const loadShopProfile = useCallback(
    async (silent = false) => {
      const seq = ++profileReqSeqRef.current;
      if (!silent) {
        setProfileLoading(true);
        setProfileError(null);
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (seq === profileReqSeqRef.current) {
          setOfflineFallback(true);
          setProfileLoading(false);
        }
        return;
      }
      const res = await fetchSalesmanShopProfile(resolvedShopId);
      if (seq !== profileReqSeqRef.current) return; // Guard against stale responses from previous Shop ID
      if ('error' in res) {
        if (res.accessDisabled) {
          setProfileError(res.error);
          setProfileData(null);
        } else {
          // Graceful fallback to context data if transient network error
          setOfflineFallback(true);
        }
        setProfileLoading(false);
        return;
      }
      if (res.shop.id === resolvedShopId) {
        setProfileData(res);
        setOfflineFallback(false);
        setProfileError(null);
      }
      setProfileLoading(false);
    },
    [fetchSalesmanShopProfile, resolvedShopId]
  );

  useEffect(() => {
    setProfileData(null);
    void loadShopProfile(false);
  }, [loadShopProfile]);

  // Always resolve strictly to the exact requested Shop ID
  const shop = profileData && profileData.shop.id === resolvedShopId ? profileData.shop : propShop;
  const inTodayBeat = profileData && profileData.shop.id === resolvedShopId ? profileData.inTodayBeat : propInTodayBeat;

  const [showShopKycModal, setShowShopKycModal] = useState(false);

  // Quick Inline Product Issue & Expiry Form States
  const [quickIssueProductId, setQuickIssueProductId] = useState(products[0]?.id || '');
  const [quickIssueType, setQuickIssueType] = useState<ShopProductIssueType>('DAMAGED_ITEM');
  const [quickIssueQty, setQuickIssueQty] = useState(1);
  const [quickIssueDesc, setQuickIssueDesc] = useState('');
  const [quickIssueSaving, setQuickIssueSaving] = useState(false);

  const [quickExpProductId, setQuickExpProductId] = useState(products[0]?.id || '');
  const [quickExpQty, setQuickExpQty] = useState(1);
  const [quickExpBatch, setQuickExpBatch] = useState('');
  const [quickExpDate, setQuickExpDate] = useState(() => new Date(Date.now() + 25 * 86400000).toISOString().slice(0, 10));
  const [quickExpSaving, setQuickExpSaving] = useState(false);

  const perms = companySettings.rolePermissions;
  const visFlags = getProductFlags(effectiveProductVisibility);
  const canViewRates = visFlags.showSellingRate;
  const canCollectCash = perms?.salesmanCanCollectCash ?? true;
  const canViewFinancials = (perms?.salesmanCanViewFinancialDetails ?? true) && visFlags.showCollectionAmount;
  const [photoOrderPages, setPhotoOrderPages] = useState<PhotoOrderPage[]>([]);
  const [photoOrderRemarks, setPhotoOrderRemarks] = useState('');

  const todayStr = new Date().toISOString().slice(0, 10);
  const effectiveRestrictions =
    profileData && profileData.shop.id === resolvedShopId ? profileData.restrictions : shopkeeperRestrictions;
  const shopOrderRestriction = useMemo(
    () =>
      effectiveRestrictions.find(
        (r) =>
          r.retailerId === shop.id &&
          r.isActive &&
          (!r.expiryDate || r.expiryDate >= todayStr) &&
          ['ORDER_BOOKING', 'NEW_ORDER_TEMP', 'ACCOUNT_RESTRICTED'].includes(r.rightKey)
      ),
    [effectiveRestrictions, shop.id, todayStr]
  );
  const isShopOrderLocked = Boolean(shop.orderLocked || shop.manualHold || shopOrderRestriction);

  const [activeTab, setActiveTab] = useState<ShopProfileTab>(initialTab);
  const [bannerMsg, setBannerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showReorderAssistant, setShowReorderAssistant] = useState(false);

  const notify = (text: string, type: 'ok' | 'err' = 'ok') => {
    setBannerMsg({ type, text });
    setTimeout(() => setBannerMsg(null), 5000);
  };

  // Sale Order State (Manual vs Handwritten Photo Order)
  const [orderBookingMode, setOrderBookingMode] = useState<'MANUAL' | 'PHOTO'>('MANUAL');
  const [orderCategory, setOrderCategory] = useState<'BEAT_ORDER' | 'OUTSIDE_BEAT' | 'DIRECT_CALL'>(
    inTodayBeat ? 'BEAT_ORDER' : 'OUTSIDE_BEAT'
  );
  const [photoSubmitBusy, setPhotoSubmitBusy] = useState(false);
  const [viewingPhotoOrder, setViewingPhotoOrder] = useState<Order | null>(null);
  const [itemQuantities, setItemQuantities] = useState<
    Record<string, { cartons: number; pieces: number }>
  >({});
  const [isEmergency, setIsEmergency] = useState(false);
  const [deliveryNotes, setDeliveryNotes] = useState('');

  // Payment Collection State
  const [payAmount, setPayAmount] = useState<number>(Math.min(shop.currentDue || 2000, 50000));
  const [payMode, setPayMode] = useState<PaymentMode>('CASH');
  const [payDate, setPayDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [payChequeNo, setPayChequeNo] = useState('');
  const [payBank, setPayBank] = useState('');
  const [payUpiRef, setPayUpiRef] = useState('');
  const [payScreenshot, setPayScreenshot] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [selectedAllocInvoices, setSelectedAllocInvoices] = useState<Record<string, number>>({});

  // Order History Date Filter
  const [orderRange, setOrderRange] = useState<'7D' | '30D' | '3M' | '6M' | 'CUSTOM' | 'ALL'>('ALL');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  // Active Visit Tracking (STRICTLY starts ONLY when Start Visit is clicked, NEVER on page open!)
  const [activeVisitStartTime, setActiveVisitStartTime] = useState<string | null>(null);
  const [activeVisitElapsedSec, setActiveVisitElapsedSec] = useState(0);
  const [activeVisitGps, setActiveVisitGps] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const [activeVisitGpsStatus, setActiveVisitGpsStatus] = useState<string>('');
  const [visitResult, setVisitResult] = useState<VisitResultType>('ORDER_RECEIVED');
  const [visitNotes, setVisitNotes] = useState('');
  const [visitFeedback, setVisitFeedback] = useState('');
  const [visitPhoto, setVisitPhoto] = useState('');
  const [visitFollowDate, setVisitFollowDate] = useState('');
  const [visitFollowTime, setVisitFollowTime] = useState('11:00 AM');
  const [visitFollowMethod, setVisitFollowMethod] = useState<FollowUpMethod>('PHONE_CALL');
  const [photoModalTarget, setPhotoModalTarget] = useState<'CHECKIN' | 'VISIT' | null>(null);

  // Live elapsed timer when Visit Recording is active
  useEffect(() => {
    if (!activeVisitStartTime) {
      setActiveVisitElapsedSec(0);
      return;
    }
    const tick = () => {
      const secs = Math.max(0, Math.floor((Date.now() - new Date(activeVisitStartTime).getTime()) / 1000));
      setActiveVisitElapsedSec(secs);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [activeVisitStartTime]);

  const formatElapsedTimer = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  // Follow-ups State
  const [newFollowDate, setNewFollowDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
  });
  const [newFollowTime, setNewFollowTime] = useState('11:30 AM');
  const [newFollowMethod, setNewFollowMethod] = useState<FollowUpMethod>('PHONE_CALL');
  const [newFollowReason, setNewFollowReason] = useState('');
  const [completingFollowId, setCompletingFollowId] = useState<string | null>(null);
  const [compResult, setCompResult] = useState<FollowUpCompletionResult>('CALL_AGAIN');
  const [compNote, setCompNote] = useState('');
  const [compNextDate, setCompNextDate] = useState('');

  // Returns, Complaints, Notes, Edit Recommend State
  const [returnProductId, setReturnProductId] = useState(products[0]?.id || '');
  const [returnQty, setReturnQty] = useState(2);
  const [returnReason, setReturnReason] = useState<
    'DAMAGE' | 'EXPIRY' | 'SEAL_LEAK' | 'WRONG_ITEM' | 'EXCESS_STOCK'
  >('SEAL_LEAK');
  const [complaintType, setComplaintType] = useState<ComplaintCategory>('DAMAGED_LEAKAGE');
  const [complaintDesc, setComplaintDesc] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [recNote, setRecNote] = useState('');

  // Derived data strictly scoped to THIS shop.id (preferring fresh API profile when loaded)
  const hasFreshProfile = Boolean(profileData && profileData.shop.id === resolvedShopId);
  const shopBeatName =
    (hasFreshProfile ? profileData!.beatName : null) ||
    beats.find((b) => b.id === shop.beatId)?.name ||
    shop.beatId ||
    'Unassigned';
  const assignedSalesmanName =
    (hasFreshProfile ? profileData!.assignedSalesmanName : null) ||
    users.find((u) => u.id === shop.assignedSalesmanId)?.name ||
    currentUser.name;

  const shopOrders = useMemo(
    () =>
      (hasFreshProfile ? profileData!.orders : orders)
        .filter((o) => o.retailerId === shop.id)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [hasFreshProfile, profileData, orders, shop.id]
  );

  const shopPayments = useMemo(
    () =>
      (hasFreshProfile ? profileData!.payments : payments)
        .filter((p) => p.retailerId === shop.id)
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()),
    [hasFreshProfile, profileData, payments, shop.id]
  );

  const shopVisitsList = useMemo(
    () =>
      (hasFreshProfile ? profileData!.visits : shopVisits)
        .filter((v) => v.retailerId === shop.id)
        .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime()),
    [hasFreshProfile, profileData, shopVisits, shop.id]
  );

  const shopFollowUps = useMemo(
    () =>
      (hasFreshProfile ? profileData!.followUps : followUps)
        .filter((f) => f.retailerId === shop.id)
        .sort((a, b) => a.followUpDate.localeCompare(b.followUpDate)),
    [hasFreshProfile, profileData, followUps, shop.id]
  );

  const shopReturns = useMemo(
    () => (hasFreshProfile ? profileData!.returns : returns).filter((r) => r.retailerId === shop.id),
    [hasFreshProfile, profileData, returns, shop.id]
  );
  const shopComplaints = useMemo(
    () => (hasFreshProfile ? profileData!.complaints : complaints).filter((c) => c.retailerId === shop.id),
    [hasFreshProfile, profileData, complaints, shop.id]
  );
  const myShopNotes = useMemo(
    () =>
      (hasFreshProfile ? profileData!.notes : shopNotes)
        .filter((n) => n.retailerId === shop.id)
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()),
    [hasFreshProfile, profileData, shopNotes, shop.id]
  );

  // Invoice-wise outstanding & Aging Buckets (linked strictly to BUSY reference invoices)
  const invoiceOutstandingData = useMemo(() => {
    const validOrders = shopOrders.filter((o) => o.status !== 'CANCELLED' && (o.busyInvoiceAmount || 0) > 0);
    const verifiedPaidTotal = shopPayments
      .filter((p) => p.status === 'VERIFIED')
      .reduce((s, p) => s + p.amount, 0);

    // Direct invoice allocation sum
    const allocatedByOrder: Record<string, number> = {};
    let unallocatedPaidPool = 0;
    shopPayments
      .filter((p) => p.status === 'VERIFIED')
      .forEach((p) => {
        if (p.allocatedInvoices && p.allocatedInvoices.length > 0) {
          p.allocatedInvoices.forEach((al) => {
            if (al.orderId) {
              allocatedByOrder[al.orderId] = (allocatedByOrder[al.orderId] || 0) + al.amount;
            }
          });
        } else {
          unallocatedPaidPool += p.amount;
        }
      });

    // Apply unallocated pool FIFO (oldest first)
    const oldestFirst = [...validOrders].reverse();
    let remainingPool = unallocatedPaidPool;
    type AgingBucket = '0-7 Days' | '8-15 Days' | '16-30 Days' | '30+ Days';
    const rows = oldestFirst.map((o) => {
      const invRefAmt = o.busyInvoiceAmount || 0;
      const directPaid = allocatedByOrder[o.id] || 0;
      const baseRem = Math.max(0, invRefAmt - directPaid);
      const fifoApplied = Math.min(baseRem, remainingPool);
      remainingPool = Math.max(0, remainingPool - fifoApplied);
      const totalPaidForOrder = directPaid + fifoApplied;
      const remaining = Math.max(0, invRefAmt - totalPaidForOrder);
      const dueDays = Math.max(
        0,
        Math.floor((Date.now() - new Date(o.createdAt).getTime()) / (1000 * 60 * 60 * 24))
      );
      const bucket: AgingBucket =
        dueDays <= 7
          ? '0-7 Days'
          : dueDays <= 15
          ? '8-15 Days'
          : dueDays <= 30
          ? '16-30 Days'
          : '30+ Days';
      return {
        order: o,
        invoiceNo: o.busyInvoiceNumber || o.orderNumber,
        invoiceAmount: invRefAmt,
        paidAmount: totalPaidForOrder,
        remaining,
        dueDays,
        bucket,
      };
    });

    const buckets: Record<AgingBucket, number> = {
      '0-7 Days': 0,
      '8-15 Days': 0,
      '16-30 Days': 0,
      '30+ Days': 0,
    };
    rows.forEach((r) => {
      buckets[r.bucket] += r.remaining;
    });

    const overdueAmount = rows
      .filter((r) => r.dueDays > 15 && r.remaining > 0)
      .reduce((s, r) => s + r.remaining, 0);

    return {
      rows: rows.reverse(),
      buckets,
      overdueAmount,
      totalBusyBilled: validOrders.reduce((s, o) => s + (o.busyInvoiceAmount || 0), 0),
      lastInvoice: validOrders[0],
      lastPayment: shopPayments[0],
      verifiedPaidTotal,
    };
  }, [shopOrders, shopPayments]);

  // Order History Filter & Purchased Products summary
  const filteredShopOrders = useMemo(() => {
    const now = Date.now();
    return shopOrders.filter((o) => {
      const ts = new Date(o.createdAt).getTime();
      if (orderRange === '7D') return now - ts <= 7 * 86400000;
      if (orderRange === '30D') return now - ts <= 30 * 86400000;
      if (orderRange === '3M') return now - ts <= 90 * 86400000;
      if (orderRange === '6M') return now - ts <= 180 * 86400000;
      if (orderRange === 'CUSTOM') {
        const dStr = o.createdAt.split('T')[0];
        if (customStartDate && dStr < customStartDate) return false;
        if (customEndDate && dStr > customEndDate) return false;
      }
      return true;
    });
  }, [shopOrders, orderRange, customStartDate, customEndDate]);

  const previouslyPurchasedProducts = useMemo(() => {
    const map = new Map<string, { name: string; totalQty: number; lastDate: string }>();
    shopOrders.forEach((o) => {
      o.items.forEach((it) => {
        const cur = map.get(it.productId);
        if (!cur) {
          map.set(it.productId, {
            name: it.productName,
            totalQty: it.quantity,
            lastDate: o.createdAt,
          });
        } else {
          cur.totalQty += it.quantity;
        }
      });
    });
    return Array.from(map.entries()).map(([productId, val]) => ({ productId, ...val }));
  }, [shopOrders]);

  const handleRepeatOrder = (o: Order) => {
    const nextQty: Record<string, { cartons: number; pieces: number }> = {};
    o.items.forEach((it) => {
      const prod = products.find((p) => p.id === it.productId);
      const pack = prod?.casePack || 12;
      const cartons = it.cartons ?? Math.floor(it.quantity / pack);
      const pieces = it.pieces ?? it.quantity % pack;
      if (cartons > 0 || pieces > 0) {
        nextQty[it.productId] = { cartons, pieces };
      }
    });
    setItemQuantities(nextQty);
    setActiveTab('SALE_ORDER');
    notify(`ऑर्डर ${o.orderNumber} के सभी उत्पाद Repeat Order के लिए लोड कर दिए गए!`);
  };

  const shopAssignedTasks = useMemo(
    () => followUpTasks.filter((t) => t.retailerId === shop.id),
    [followUpTasks, shop.id]
  );

  const [taskDrafts, setTaskDrafts] = useState<
    Record<string, { outcome: FollowUpOutcome; resultNote: string; nextFollowUpDate: string }>
  >({});

  const calculatedOrderItems = useMemo(() => {
    const list: { productId: string; quantity: number }[] = [];
    Object.entries(itemQuantities).forEach(([prodId, q]) => {
      const prod = products.find((p) => p.id === prodId);
      if (!prod) return;
      const totalUnits = (q.cartons || 0) * (prod.casePack || 1) + (q.pieces || 0);
      if (totalUnits > 0) list.push({ productId: prodId, quantity: totalUnits });
    });
    return list;
  }, [itemQuantities, products]);

  const appliedSchemes = useMemo(
    () => calculateAppliedSchemes(calculatedOrderItems, shop.category),
    [calculatedOrderItems, shop.category, calculateAppliedSchemes]
  );

  const handlePlaceSaleOrder = async () => {
    if (calculatedOrderItems.length === 0) return;
    try {
      const formattedItems = calculatedOrderItems.map((i) => {
        const p = products.find((prod) => prod.id === i.productId)!;
        const q = itemQuantities[p.id] || { cartons: 0, pieces: 0 };
        const freeItemMatch = appliedSchemes.freeItems.find((f) => f.productId === i.productId);
        return {
          productId: i.productId,
          productName: p.name,
          unit: p.unit,
          cartons: q.cartons,
          pieces: q.pieces,
          quantity: i.quantity,
          rate: 0,
          total: 0,
          freeQuantity: freeItemMatch ? freeItemMatch.quantity : 0,
          freeItemName: freeItemMatch ? freeItemMatch.name : undefined,
        };
      });

      if (!offlineSync.isOnline) {
        await offlineSync.saveOfflineDraft({
          retailerId: shop.id,
          retailerName: shop.shopName,
          village: shop.village,
          source: 'SALESMAN',
          paymentType: 'CREDIT',
          items: formattedItems.map((fi) => ({
            productId: fi.productId,
            productName: fi.productName,
            unit: fi.unit,
            quantity: fi.quantity,
            unitRate: fi.rate,
            total: fi.total,
          })),
          estimatedTotal: formattedItems.reduce((sum, fi) => sum + Number(fi.total || 0), 0),
          syncStatus: 'PENDING_SYNC',
          deliveryNotes: [isEmergency ? '[URGENT]' : '', deliveryNotes || ''].filter(Boolean).join(' ') || undefined,
        });
        notify(t(language, 'offline.offlineOrderNotReceived'));
        setItemQuantities({});
        setIsEmergency(false);
        setDeliveryNotes('');
        return;
      }

      await createOrder({
        retailerId: shop.id,
        retailerName: shop.shopName,
        retailerPhone: shop.phone,
        village: shop.village,
        beatId: shop.beatId || '',
        salesmanId: currentUser.id,
        salesmanName: currentUser.name,
        orderMode: 'MANUAL',
        orderSource: 'SALESMAN_MANUAL',
        orderCategory,
        items: formattedItems,
        subtotal: 0,
        schemeDiscount: 0,
        taxAmount: 0,
        totalAmount: 0,
        isEmergency,
        deliveryNotes: deliveryNotes || undefined,
      });

      notify(`${shop.shopName} का मैन्युअल ऑर्डर सफलतापूर्वक दर्ज हुआ!`);
      setItemQuantities({});
      setIsEmergency(false);
      setDeliveryNotes('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'सेल ऑर्डर दर्ज नहीं हो सका', 'err');
    }
  };

  function pCasePack(pid: string): number {
    return products.find((pr) => pr.id === pid)?.casePack || 1;
  }

  const handleSubmitPhotoOrder = async (pages: PhotoOrderPage[], remarks: string) => {
    if (pages.length === 0 || isShopOrderLocked) return;
    setPhotoSubmitBusy(true);
    try {
      const created = await createOrder({
        retailerId: shop.id,
        retailerName: shop.shopName,
        retailerPhone: shop.phone,
        village: shop.village,
        beatId: shop.beatId || '',
        salesmanId: currentUser.id,
        salesmanName: currentUser.name,
        orderMode: 'PHOTO',
        orderSource: 'SALESMAN_PHOTO',
        orderCategory,
        photoPages: pages,
        orderRemarks: remarks || undefined,
        items: [],
        subtotal: 0,
        schemeDiscount: 0,
        taxAmount: 0,
        totalAmount: 0,
        isEmergency,
        deliveryNotes: deliveryNotes || remarks || undefined,
      });
      notify(
        `${shop.shopName} का हस्तलिखित फोटो ऑर्डर (${created?.orderNumber || 'Order'}, ${pages.length} पेज) सफलतापूर्वक सबमिट हुआ!`
      );
      setIsEmergency(false);
      setDeliveryNotes('');
      setActiveTab('ORDER_HISTORY');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'फोटो ऑर्डर सबमिट नहीं हो सका', 'err');
      throw err;
    } finally {
      setPhotoSubmitBusy(false);
    }
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (payAmount <= 0) return;
    try {
      const allocatedInvoices = Object.entries(selectedAllocInvoices)
        .filter(([, amt]) => amt > 0)
        .map(([orderId, amount]) => {
          const ord = shopOrders.find((o) => o.id === orderId);
          return {
            orderId,
            invoiceNumber: ord?.busyInvoiceNumber || ord?.orderNumber || orderId,
            amount,
          };
        });

      await recordPayment({
        retailerId: shop.id,
        retailerName: shop.shopName,
        village: shop.village,
        amount: payAmount,
        mode: payMode,
        paymentDate: payDate,
        allocatedInvoices: allocatedInvoices.length > 0 ? allocatedInvoices : undefined,
        collectedByRole: 'SALESMAN',
        collectorId: currentUser.id,
        collectorName: currentUser.name,
        chequeNumber: payMode === 'CHEQUE' ? payChequeNo : undefined,
        chequeBank: payMode === 'CHEQUE' ? payBank : undefined,
        upiTxnId:
          payMode === 'UPI' || payMode === 'PHONEPE_QR' || payMode === 'GPAY'
            ? payUpiRef || `TXN-${Date.now().toString().slice(-6)}`
            : undefined,
        screenshotUrl: payScreenshot || undefined,
        notes: payNotes || `Field collection by ${currentUser.name}`,
      });
      notify(`₹${payAmount.toLocaleString('en-IN')} का भुगतान दर्ज व डिजिटल रसीद जारी!`);
      setSelectedAllocInvoices({});
      setPayUpiRef('');
      setPayChequeNo('');
      setPayScreenshot('');
      setPayNotes('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'भुगतान दर्ज नहीं हो सका', 'err');
    }
  };

  // Visit Start & Complete (STRICTLY triggered only when clicking Start Visit; GPS recorded ONLY when permission granted)
  const handleStartVisit = () => {
    const startTs = new Date().toISOString();
    setActiveVisitStartTime(startTs);
    setActiveVisitGps(null);
    setActiveVisitGpsStatus(isHi ? 'GPS लोकेशन प्राप्त हो रही है...' : 'Requesting GPS location...');
    setActiveTab('VISIT_HISTORY');
    void captureForegroundLocation({ timeoutMs: 6000, enableHighAccuracy: true }).then((res) => {
      if (res.ok && res.position) {
        setActiveVisitGps({
          lat: res.position.lat,
          lng: res.position.lng,
          accuracy: res.position.accuracy,
        });
        setActiveVisitGpsStatus(
          `GPS: ${res.position.lat.toFixed(5)}, ${res.position.lng.toFixed(5)} (±${Math.round(res.position.accuracy || 0)}m)`
        );
        notify(isHi ? 'विज़िट रिकॉर्डिंग शुरू — GPS लोकेशन कैप्चर हो गई!' : 'Visit recording started — GPS captured!');
      } else {
        setActiveVisitGps(null);
        setActiveVisitGpsStatus(
          isHi ? 'GPS अनुमति नहीं मिली (बिना GPS विज़िट जारी)' : 'GPS permission not granted (recording without GPS)'
        );
        notify(isHi ? 'विज़िट रिकॉर्डिंग शुरू हो गई! (GPS वैकल्पिक)' : 'Visit recording started! (GPS optional)');
      }
    });
  };

  const handleCompleteVisitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeVisitStartTime) {
      notify(
        isHi
          ? 'कृपया पहले "Start Visit" बटन दबाकर विज़िट रिकॉर्डिंग शुरू करें।'
          : 'Please click "Start Visit" first to start Visit Recording.',
        'err'
      );
      return;
    }
    try {
      const endTs = new Date().toISOString();
      const selectedOutcomeLabel =
        VISIT_RESULT_OPTIONS.find((opt) => opt.value === visitResult)?.label || visitResult;
      await recordShopVisit({
        retailerId: shop.id,
        retailerName: shop.shopName,
        village: shop.village,
        beatId: shop.beatId || '',
        visitDate: new Date().toISOString().split('T')[0],
        visitType: inTodayBeat ? 'BEAT' : 'OUTSIDE_BEAT',
        startTime: activeVisitStartTime,
        endTime: endTs,
        gpsLocation: activeVisitGps ? { lat: activeVisitGps.lat, lng: activeVisitGps.lng } : undefined,
        result: visitResult,
        reason: selectedOutcomeLabel,
        notes: visitNotes.trim() || selectedOutcomeLabel,
        shopkeeperFeedback: visitFeedback || undefined,
        photoUrl: visitPhoto || undefined,
        nextFollowUpDate: visitFollowDate || undefined,
        nextFollowUpTime: visitFollowTime || undefined,
        followUpMethod: visitFollowMethod,
      });
      notify(
        isHi
          ? `विज़िट (${visitResult.replace(/_/g, ' ')}) सफलतापूर्वक Visit History में सेव हो गई!`
          : `Visit (${visitResult.replace(/_/g, ' ')}) saved to Visit History!`
      );
      setActiveVisitStartTime(null);
      setActiveVisitGps(null);
      setActiveVisitGpsStatus('');
      setVisitNotes('');
      setVisitFeedback('');
      setVisitPhoto('');
      setVisitFollowDate('');
      void loadShopProfile(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'विज़िट सेव नहीं हो सकी', 'err');
    }
  };

  const handleScreenshotUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setPayScreenshot(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const shopKycRequestsList = useMemo(
    () => (hasFreshProfile ? profileData!.kycRequests : shopKycUpdateRequests).filter((r) => r.retailerId === shop.id),
    [hasFreshProfile, profileData, shopKycUpdateRequests, shop.id]
  );

  // Backend-driven Conditional KYC Tab Visibility (Strictly hidden unless Admin/Biller sent KYC Request)
  const assignedShopKycRequests = useMemo(() => {
    if (hasFreshProfile && profileData?.kycVisibility) {
      return profileData.kycVisibility.assignedKycRequests || [];
    }
    return shopKycRequests
      .filter((r) => r.retailerId === shop.id && r.assignedSalesmanId === currentUser.id)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [hasFreshProfile, profileData, shopKycRequests, shop.id, currentUser.id]);

  const activeKycRequest = useMemo(() => {
    if (hasFreshProfile && profileData?.kycVisibility) {
      return profileData.kycVisibility.activeKycRequest || null;
    }
    return assignedShopKycRequests.find((r) => r.status !== 'APPROVED') || assignedShopKycRequests[0] || null;
  }, [hasFreshProfile, profileData, assignedShopKycRequests]);

  const showKycTab = useMemo(() => {
    if (hasFreshProfile && profileData?.kycVisibility) {
      return Boolean(profileData.kycVisibility.showKycTab);
    }
    return assignedShopKycRequests.length > 0;
  }, [hasFreshProfile, profileData, assignedShopKycRequests.length]);

  const shopProfileUpdateList = useMemo(() => {
    if (hasFreshProfile && profileData?.profileUpdateRequests) {
      return profileData.profileUpdateRequests;
    }
    return shopProfileUpdateRequests
      .filter((r) => r.retailerId === shop.id && r.salesmanId === currentUser.id)
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  }, [hasFreshProfile, profileData, shopProfileUpdateRequests, shop.id, currentUser.id]);

  const [kycProgressBusy, setKycProgressBusy] = useState(false);

  // Enforce: if KYC tab is not allowed/visible, never leave activeTab on KYC_DOCS
  useEffect(() => {
    if (activeTab === 'KYC_DOCS' && !showKycTab) {
      setActiveTab('OVERVIEW');
    }
  }, [activeTab, showKycTab]);

  const shopProductIssuesList = useMemo(
    () => (hasFreshProfile ? profileData!.productIssues : shopProductIssues).filter((r) => r.retailerId === shop.id),
    [hasFreshProfile, profileData, shopProductIssues, shop.id]
  );
  const shopExpiryReportsList = useMemo(
    () => (hasFreshProfile ? profileData!.expiryReports : shopExpiryReports).filter((r) => r.retailerId === shop.id),
    [hasFreshProfile, profileData, shopExpiryReports, shop.id]
  );

  // Exact requested Tab Order:
  // Without KYC Request: Overview, Profile Update, Sale Order, Outstanding, Payment Collection, Order History, Payment History, Visit History, Follow-ups, Product Issues, Expiry Reports (+ Returns, Complaints, Notes)
  // With KYC Request: Includes KYC & Docs tab cleanly
  const tabs: { key: ShopProfileTab; label: string }[] = [
    { key: 'OVERVIEW', label: 'Overview' },
    {
      key: 'PROFILE_UPDATE',
      label:
        shopProfileUpdateList.length > 0
          ? `Profile Update (${shopProfileUpdateList.length})`
          : 'Profile Update',
    },
    ...(showKycTab
      ? [
          {
            key: 'KYC_DOCS' as ShopProfileTab,
            label: `KYC & Docs (${assignedShopKycRequests.length})`,
          },
        ]
      : []),
    { key: 'SALE_ORDER', label: 'Sale Order' },
    { key: 'OUTSTANDING', label: 'Outstanding' },
    { key: 'PAYMENT_COLLECTION', label: 'Payment Collection' },
    { key: 'ORDER_HISTORY', label: `Order History (${shopOrders.length})` },
    { key: 'PAYMENT_HISTORY', label: `Payment History (${shopPayments.length})` },
    { key: 'VISIT_HISTORY', label: `Visit History (${shopVisitsList.length})` },
    { key: 'FOLLOW_UPS', label: `Follow-ups (${shopFollowUps.length})` },
    { key: 'PRODUCT_ISSUES', label: `Product Issues (${shopProductIssuesList.length})` },
    { key: 'EXPIRY_REPORTS', label: `Expiry Reports (${shopExpiryReportsList.length})` },
    { key: 'RETURNS', label: 'Returns' },
    { key: 'COMPLAINTS', label: 'Complaints' },
    { key: 'NOTES', label: `Notes (${myShopNotes.length})` },
  ];

  // Loading Indicator while fetching Shop Details by Shop ID from API
  if (profileLoading && !hasFreshProfile && !offlineFallback) {
    return (
      <div className="space-y-4 text-[var(--erp-text)] mi-animate-in">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="mi-btn-outline min-h-[44px] px-4 py-2 text-xs flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>दुकान सूची पर वापस जाएं</span>
          </button>
        </div>
        <div className="mi-card p-8 flex flex-col items-center justify-center text-center gap-3">
          <Loader2 className="w-8 h-8 text-[#1D4ED8] animate-spin" />
          <div>
            <p className="text-sm font-bold text-[var(--erp-text)]">
              {isHi ? 'दुकान की पूरी जानकारी लोड हो रही है...' : 'Loading complete shop details...'}
            </p>
            <p className="text-xs text-[var(--erp-muted)] mt-0.5 font-mono">
              {propShop.shopName} ({propShop.retailerCode || resolvedShopId})
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="h-16 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  // Access denied / Not found error state
  if (profileError && !hasFreshProfile) {
    return (
      <div className="space-y-4 text-[var(--erp-text)] mi-animate-in">
        <button
          type="button"
          onClick={onBack}
          className="mi-btn-outline min-h-[44px] px-4 py-2 text-xs flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>दुकान सूची पर वापस जाएं</span>
        </button>
        <div className="mi-card p-6 border-rose-300 dark:border-rose-800 space-y-3 text-center">
          <AlertTriangle className="w-8 h-8 text-rose-600 mx-auto" />
          <p className="text-sm font-bold text-rose-700 dark:text-rose-300">{profileError}</p>
          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={() => void loadShopProfile(false)}
              className="mi-btn-primary min-h-[42px] px-4 text-xs"
            >
              {isHi ? 'पुनः प्रयास करें' : 'Retry'}
            </button>
            <button type="button" onClick={onBack} className="mi-btn-outline min-h-[42px] px-4 text-xs">
              {isHi ? 'वापस जाएं' : 'Back to List'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-[var(--erp-text)] mi-animate-in">
      {/* Top Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="mi-btn-outline min-h-[44px] px-4 py-2 text-xs flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>दुकान सूची पर वापस जाएं</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {!activeVisitStartTime ? (
            <button
              type="button"
              onClick={handleStartVisit}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
            >
              <Play className="w-4 h-4" />
              <span>Start Visit</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveTab('VISIT_HISTORY')}
              className="min-h-[44px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Flag className="w-4 h-4" />
              <span>
                विज़िट चालू ({formatElapsedTimer(activeVisitElapsedSec)}) — Complete करें
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('PROFILE_UPDATE')}
            className="mi-btn-secondary min-h-[44px] px-3.5 py-2 text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Camera className="w-4 h-4" />
            <span>{checkinInfo ? `Profile Update (${checkinInfo.time})` : isHi ? 'प्रोफ़ाइल / फोटो अपडेट' : 'Profile Update'}</span>
          </button>
          {showKycTab && activeKycRequest && (
            <button
              type="button"
              onClick={() => setActiveTab('KYC_DOCS')}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 border border-amber-500/35 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{isHi ? 'KYC अनुरोध' : 'KYC Request'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Active Visit Status Strip (Visible ONLY after clicking Start Visit) */}
      {activeVisitStartTime && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-emerald-900 dark:text-emerald-200">
            <Clock className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-bold">
              {isHi ? 'विज़िट रिकॉर्डिंग चालू' : 'Visit Recording Active'}:{' '}
              <span className="font-mono">{formatElapsedTimer(activeVisitElapsedSec)}</span>
            </span>
            <span className="text-[11px] opacity-80">
              ({isHi ? 'शुरू' : 'Started'}: {new Date(activeVisitStartTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })})
            </span>
            {activeVisitGpsStatus && (
              <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300">
                · {activeVisitGpsStatus}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('VISIT_HISTORY')}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer"
          >
            {isHi ? 'विज़िट पूर्ण करें' : 'Complete Visit'}
          </button>
        </div>
      )}

      {offlineFallback && (
        <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 px-3.5 py-2 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
          <span>
            {isHi
              ? 'ऑफ़लाइन / कैश स्नैपशॉट दिखाया जा रहा है। नेटवर्क मिलने पर रिफ्रेश करें।'
              : 'Showing cached snapshot. Tap Refresh when online for latest server data.'}
          </span>
          <button
            type="button"
            onClick={() => void loadShopProfile(false)}
            className="px-2.5 py-1 rounded-lg bg-amber-200/70 dark:bg-amber-900/60 font-bold text-[11px] cursor-pointer"
          >
            {isHi ? 'रिफ्रेश' : 'Refresh'}
          </button>
        </div>
      )}

      {/* Shop Profile Header Card */}
      <div className="mi-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <button
              type="button"
              onClick={() => setActiveTab('PROFILE_UPDATE')}
              title={isHi ? 'दुकान की फोटो व प्रोफ़ाइल अपडेट करें' : 'Update shop photo & profile'}
              className="relative group shrink-0 cursor-pointer"
            >
              <SafeImage
                src={checkinInfo?.photo || shop.photoUrl}
                alt={shop.shopName}
                fallbackText={shop.shopName}
                className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-2xl object-cover ring-1 ring-[var(--erp-border)]"
              />
              <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-[#1D4ED8] text-white flex items-center justify-center shadow-sm">
                <Camera className="w-3 h-3" />
              </span>
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <h2 className="text-lg font-bold text-[var(--erp-text)] leading-snug">{shop.shopName}</h2>
                <span className="font-mono text-[11px] font-bold text-[#0D9488]">
                  {shop.retailerCode || shop.id}
                </span>
                {!inTodayBeat && (
                  <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-400">
                    · Outside Assigned Beat
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--erp-text)] font-semibold mt-0.5">
                मालिक: {shop.ownerName} · मोबाइल: <span className="font-mono">{shop.phone}</span>
              </p>
              <p className="text-xs text-[var(--erp-muted)] mt-0.5 flex items-start gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#D95757] shrink-0 mt-0.5" />
                <span>
                  {shop.address ? `${shop.address}, ` : ''}
                  {shop.village} · बीट: {shopBeatName} · सेल्समैन: {assignedSalesmanName}
                </span>
              </p>
              {showKycTab && activeKycRequest && (
                <p className={`text-[11px] font-semibold mt-1 ${getKycRequestStatusMeta(activeKycRequest.status).tone}`}>
                  {isHi ? 'KYC अनुरोध: ' : 'KYC Request: '}
                  {isHi
                    ? getKycRequestStatusMeta(activeKycRequest.status).labelHi
                    : getKycRequestStatusMeta(activeKycRequest.status).labelEn}
                  {activeKycRequest.dueDate ? ` · Due ${activeKycRequest.dueDate}` : ''}
                </p>
              )}
              {shopProfileUpdateList[0] && (
                <p className={`text-[11px] font-semibold mt-0.5 ${getProfileUpdateStatusMeta(shopProfileUpdateList[0].status).tone}`}>
                  {isHi ? 'नवीनतम प्रोफ़ाइल अपडेट: ' : 'Latest Profile Update: '}
                  {isHi
                    ? getProfileUpdateStatusMeta(shopProfileUpdateList[0].status).labelHi
                    : getProfileUpdateStatusMeta(shopProfileUpdateList[0].status).labelEn}
                </p>
              )}
            </div>
          </div>

          {/* Call, WhatsApp & Maps Route Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`tel:${shop.phone}`}
              onClick={(e) => {
                if (isNativeAndroidApp()) {
                  e.preventDefault();
                  void openSafePhoneDialer(shop.phone);
                }
              }}
              className="mi-btn-outline min-h-[44px] px-3.5 py-2 text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Phone className="w-4 h-4 text-[#0D9488]" />
              <span>Call ({shop.phone})</span>
            </a>
            <a
              href={`https://wa.me/91${(shop.whatsappNumber || shop.phone).replace(/\D/g, '')}`}
              target="_blank"
              rel="noreferrer"
              className="min-h-[44px] px-3.5 py-2 rounded-[10px] bg-emerald-500/10 hover:bg-emerald-500/18 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <MessageSquare className="w-4 h-4" />
              <span>WhatsApp</span>
            </a>
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
                shop.lat && shop.lng ? `${shop.lat},${shop.lng}` : `${shop.shopName} ${shop.address} ${shop.village}`
              )}`}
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
              target="_blank"
              rel="noopener noreferrer"
              className="mi-btn-secondary min-h-[44px] px-3.5 py-2 text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <MapPin className="w-4 h-4" />
              <span>Maps Route</span>
            </a>
          </div>
        </div>

        {/* 5 Summary Cards (Permission Gated, BUSY Reference Only) */}
        {canViewFinancials ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 pt-3 border-t border-[var(--erp-border)] text-xs font-mono tabular-nums">
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25">
              <span className="text-[10px] text-rose-700 dark:text-rose-300 font-sans block">कुल बकाया (BUSY Ledger)</span>
              <span className="font-bold text-sm text-rose-700 dark:text-rose-200 mt-0.5 block">
                ₹{Number(shop.currentDue || 0).toLocaleString('en-IN')}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)]">
              <span className="text-[10px] text-[var(--erp-muted)] font-sans block">कुल ऑर्डर संख्या</span>
              <span className="font-bold text-sm text-[var(--erp-text)] mt-0.5 block">
                {shopOrders.filter((o) => o.status !== 'CANCELLED').length} Orders
              </span>
            </div>
            <div className="p-3 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)]">
              <span className="text-[10px] text-[var(--erp-muted)] font-sans block">आखिरी BUSY बिल की स्थिति</span>
              <span className="font-bold text-[#0D9488] truncate block mt-0.5">
                {invoiceOutstandingData.lastInvoice?.busyInvoiceNumber || 'Pending'}
                {invoiceOutstandingData.lastInvoice?.busyInvoiceAmount
                  ? ` (₹${invoiceOutstandingData.lastInvoice.busyInvoiceAmount.toLocaleString('en-IN')})`
                  : ''}
              </span>
              {invoiceOutstandingData.lastInvoice?.status && (
                <span className="text-[10px] text-[var(--erp-muted)] font-sans block truncate">
                  {invoiceOutstandingData.lastInvoice.status.replace(/_/g, ' ')}
                </span>
              )}
            </div>
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
              <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-sans block">आखिरी भुगतान</span>
              <span className="font-bold text-sm text-emerald-700 dark:text-emerald-200 mt-0.5 block">
                ₹{(invoiceOutstandingData.lastPayment?.amount || 0).toLocaleString('en-IN')}
              </span>
              {invoiceOutstandingData.lastPayment?.timestamp && (
                <span className="text-[10px] text-emerald-700/80 dark:text-emerald-300/80 font-sans block">
                  {formatDateShort(invoiceOutstandingData.lastPayment.timestamp)}
                </span>
              )}
            </div>
            <div className="col-span-2 sm:col-span-1 p-3 rounded-xl bg-[#E5B86B]/18 border border-[#E5B86B]/40">
              <span className="text-[10px] text-[#8E6114] dark:text-[#E5B86B] font-sans block">15 दिन से अधिक का बकाया</span>
              <span className="font-bold text-sm text-[#142B3B] dark:text-[#E5B86B] mt-0.5 block">
                ₹{invoiceOutstandingData.overdueAmount.toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)] text-xs text-[var(--erp-muted)] flex items-center gap-2">
            <Lock className="w-4 h-4 text-[var(--erp-muted)] shrink-0" />
            <span>दुकानदार की वित्तीय सीमा व बकाया विवरण एडमिन द्वारा गोपनीय रखा गया है।</span>
          </div>
        )}
        {(shop.orderLocked || shop.manualHold || shopOrderRestriction) && (
          <div className="p-3 rounded-xl bg-[#E5B86B]/18 border border-[#E5B86B]/45 text-[var(--erp-text)] text-xs space-y-0.5">
            <p className="font-bold text-[#8E6114] dark:text-[#E5B86B]">
              ऑर्डर लॉक / अधिकार प्रतिबंधित (Ordering Restricted):{' '}
              {shopOrderRestriction?.reason || shop.manualHoldReason || shop.orderLockReason || 'भुगतान लंबित'}
            </p>
            {(shop.manualHoldReleaseCondition || shop.orderUnlockCondition || shop.unlockCondition || shopOrderRestriction?.expiryDate) && (
              <p className="text-[11px] text-[var(--erp-muted)]">
                {shopOrderRestriction?.expiryDate ? `Valid till ${shopOrderRestriction.expiryDate}` : ''}
                {(shop.manualHoldReleaseCondition || shop.orderUnlockCondition || shop.unlockCondition)
                  ? ` · अनलॉक शर्त: ${shop.manualHoldReleaseCondition || shop.orderUnlockCondition || shop.unlockCondition}`
                  : ''}
              </p>
            )}
          </div>
        )}
      </div>

      {bannerMsg && (
        <div
          className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
            bannerMsg.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-700 dark:text-rose-300'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{bannerMsg.text}</span>
        </div>
      )}

      {/* 11-Tab Navigation Strip */}
      <div className="flex overflow-x-auto gap-1.5 pb-1 no-scrollbar">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setActiveTab(t.key)}
            className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition cursor-pointer ${
              activeTab === t.key
                ? 'bg-[#142B3B] text-white border-[#142B3B] dark:bg-[#13A89E] dark:border-[#13A89E] shadow-xs'
                : 'bg-[var(--erp-surface)] text-[var(--erp-muted)] border-[var(--erp-border)] hover:text-[var(--erp-text)] hover:border-[#13A89E]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 1. OVERVIEW TAB — 6 Quick Actions + Shop Details + Profile/KYC Update */}
      {activeTab === 'OVERVIEW' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="mi-card p-4 sm:p-5 space-y-4">
            <h3 className="font-bold text-[var(--erp-text)] text-sm">
              दुकान व त्वरित कार्रवाई (Quick Actions)
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => setActiveTab('SALE_ORDER')}
                className="min-h-[46px] p-3 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white font-semibold flex items-center gap-2 cursor-pointer text-left"
              >
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span className="leading-tight">Create Sale Order</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('PAYMENT_COLLECTION')}
                className="min-h-[46px] p-3 rounded-xl bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 font-semibold flex items-center gap-2 cursor-pointer text-left"
              >
                <IndianRupee className="w-4 h-4 shrink-0" />
                <span className="leading-tight">Collect Payment</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('FOLLOW_UPS')}
                className="min-h-[46px] p-3 rounded-xl bg-[#E5B86B]/20 hover:bg-[#E5B86B]/30 text-[#142B3B] dark:text-[#E5B86B] border border-[#E5B86B]/45 font-semibold flex items-center gap-2 cursor-pointer text-left"
              >
                <PhoneCall className="w-4 h-4 shrink-0" />
                <span className="leading-tight">Add Follow-up</span>
              </button>
              <button
                type="button"
                onClick={handleStartVisit}
                className="min-h-[46px] p-3 rounded-xl bg-[#0D9488] hover:bg-teal-700 text-white font-semibold flex items-center gap-2 cursor-pointer text-left"
              >
                <Play className="w-4 h-4 shrink-0" />
                <span className="leading-tight">
                  {activeVisitStartTime ? 'Visit Active...' : 'Start Shop Visit'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('PROFILE_UPDATE')}
                className="min-h-[46px] p-3 rounded-xl bg-indigo-500/12 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-500/25 font-semibold flex items-center gap-2 cursor-pointer text-left"
              >
                <UserCheck className="w-4 h-4 shrink-0" />
                <span className="leading-tight">Profile Update</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('PROFILE_UPDATE')}
                className="min-h-[46px] p-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[var(--erp-text)] border border-[var(--erp-border)] font-semibold flex items-center gap-2 cursor-pointer text-left"
              >
                <Camera className="w-4 h-4 text-[#1D4ED8] shrink-0" />
                <span className="leading-tight">Shop Photo Upload</span>
              </button>
              {showKycTab && activeKycRequest && (
                <button
                  type="button"
                  onClick={() => setActiveTab('KYC_DOCS')}
                  className="sm:col-span-2 min-h-[46px] p-3 rounded-xl bg-amber-500/12 hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/30 font-bold flex items-center gap-2 cursor-pointer text-left"
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span className="leading-tight">
                    {isHi ? 'सौंपा गया KYC अनुरोध खोलें' : 'Open Assigned KYC Request'} ({activeKycRequest.requestNumber})
                  </span>
                </button>
              )}
            </div>

            {/* Shop Category, GST Status, Location GPS & Last Visit */}
            <div className="pt-3 border-t border-[var(--erp-border)] grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[var(--erp-text)]">
              <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)]">
                <span className="text-[10px] text-[var(--erp-muted)] block">Shop Category (श्रेणी)</span>
                <strong className="text-xs">{shop.category || 'RETAILER'}</strong>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)]">
                <span className="text-[10px] text-[var(--erp-muted)] block">GST Status (जीएसटी स्थिति)</span>
                <strong className="text-xs font-mono">{shop.gstNumber || 'Unregistered'}</strong>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)]">
                <span className="text-[10px] text-[var(--erp-muted)] block">Location GPS (लोकेशन GPS)</span>
                <strong className="text-xs font-mono">
                  {shop.lat && shop.lng ? `${shop.lat.toFixed(5)}, ${shop.lng.toFixed(5)}` : 'Not pinned yet'}
                </strong>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)]">
                <span className="text-[10px] text-[var(--erp-muted)] block">Last Visit (आखिरी विज़िट)</span>
                <strong className="text-xs">
                  {shopVisitsList[0]
                    ? `${formatDateShort(shopVisitsList[0].startTime)} · ${(shopVisitsList[0].result || '').replace(/_/g, ' ')}`
                    : 'No recorded visit yet'}
                </strong>
              </div>
            </div>

            {(hasFreshProfile ? profileData!.notices : shopkeeperNotices).filter(
              (n) => n.retailerId === shop.id && (!n.expiryDate || n.expiryDate >= todayStr)
            ).length > 0 && (
              <div className="pt-3 border-t border-[var(--erp-border)] space-y-2">
                <p className="font-bold text-[#0D9488]">सक्रिय कंपनी / बिलिंग नोटिस:</p>
                {(hasFreshProfile ? profileData!.notices : shopkeeperNotices)
                  .filter((n) => n.retailerId === shop.id && (!n.expiryDate || n.expiryDate >= todayStr))
                  .map((n) => (
                    <div key={n.id} className="p-2.5 rounded-xl bg-[#0D9488]/10 border border-[#0D9488]/25 space-y-0.5">
                      <p className="font-bold text-[var(--erp-text)]">
                        {n.title} ({n.category.replace(/_/g, ' ')})
                      </p>
                      <p className="text-[var(--erp-muted)]">{n.message}</p>
                    </div>
                  ))}
              </div>
            )}
          </div>

          <div className="mi-card p-4 sm:p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-bold text-[var(--erp-text)] text-sm flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-[#1D4ED8]" />
                  <span>दुकान प्रोफ़ाइल अपडेट (Admin/Biller Approval)</span>
                </h3>
                <p className="text-[var(--erp-muted)] mt-1">
                  दुकान का नाम, मालिक का नाम, मोबाइल नंबर, पता, गांव, GST, समय, नई फोटो और GPS लोकेशन अपडेट करने के लिए अनुमोदन अनुरोध भेजें। स्वीकृति से पहले आधिकारिक रिकॉर्ड नहीं बदलता।
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('PROFILE_UPDATE')}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#142B4F] dark:bg-[#1D4ED8] text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <UserCheck className="w-4 h-4" />
              <span>Open Shop Profile, Photo &amp; GPS Update Form</span>
            </button>

            <div className="pt-3 border-t border-[var(--erp-border)] space-y-2">
              <p className="font-bold text-[var(--erp-text)] text-xs">
                त्वरित संशोधन नोट (Quick Edit Note to Admin)
              </p>
              <textarea
                rows={2}
                value={recNote}
                onChange={(e) => setRecNote(e.target.value)}
                placeholder="उदा. ग्राहक ने नई दुकान पास के बाजार में शिफ्ट कर ली है, फोन भी अपडेट करें..."
                className="mi-input w-full"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!recNote.trim()) return;
                  await recommendProfileEdit(shop.id, recNote.trim());
                  setRecNote('');
                  notify('संशोधन अनुशंसा एडमिन को भेज दी गई!');
                }}
                className="mi-btn-secondary min-h-[42px] px-4 py-2 text-xs whitespace-nowrap shrink-0"
              >
                एडमिन को भेजें
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. SALE ORDER TAB (MODE 1: MANUAL ENTRY | MODE 2: HANDWRITTEN PHOTO ORDER) */}
      {activeTab === 'SALE_ORDER' && (
        <div className="space-y-4 text-xs">
          {/* Booking Mode Selector */}
          <div className="mi-card p-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setOrderBookingMode('MANUAL')}
                className={`min-h-[44px] px-4 py-2 rounded-xl font-semibold cursor-pointer transition whitespace-nowrap shrink-0 ${
                  orderBookingMode === 'MANUAL'
                    ? 'bg-[#142B3B] text-white dark:bg-[#13A89E] shadow-xs'
                    : 'bg-[var(--erp-surface-2)] text-[var(--erp-muted)] hover:text-[var(--erp-text)]'
                }`}
              >
                1. Manual Order Entry
              </button>
              <button
                type="button"
                onClick={() => setOrderBookingMode('PHOTO')}
                className={`min-h-[44px] px-4 py-2 rounded-xl font-bold cursor-pointer flex items-center gap-1.5 transition whitespace-nowrap shrink-0 ${
                  orderBookingMode === 'PHOTO'
                    ? 'bg-[#E5B86B] text-[#142B3B] shadow-xs ring-2 ring-[#E5B86B]/50'
                    : 'bg-[#E5B86B]/20 text-[#142B3B] dark:text-[#E5B86B] border border-[#E5B86B]/50 hover:bg-[#E5B86B]/30'
                }`}
              >
                <Camera className="w-4 h-4" />
                <span>2. Upload Handwritten Order Photo</span>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={orderCategory}
                onChange={(e) => setOrderCategory(e.target.value as 'BEAT_ORDER' | 'OUTSIDE_BEAT' | 'DIRECT_CALL')}
                className="mi-input font-semibold"
                title="Order Category"
              >
                <option value="BEAT_ORDER">Beat Order (आज की बीट)</option>
                <option value="OUTSIDE_BEAT">Outside Beat Order</option>
                <option value="DIRECT_CALL">Direct Call / Phone Order</option>
              </select>
              <label className="inline-flex items-center gap-2 font-bold text-[#D95757] cursor-pointer px-2">
                <input
                  type="checkbox"
                  checked={isEmergency}
                  onChange={(e) => setIsEmergency(e.target.checked)}
                />
                <span>Emergency / Priority Dispatch</span>
              </label>
            </div>
          </div>

          {orderBookingMode === 'PHOTO' ? (
            <div className="space-y-3">
              <HandwrittenPhotoOrderCapture
                pages={photoOrderPages}
                onChange={setPhotoOrderPages}
                remarks={photoOrderRemarks}
                onRemarksChange={setPhotoOrderRemarks}
                disabled={isShopOrderLocked || photoSubmitBusy}
              />
              <div className="flex items-center justify-end">
                <button
                  type="button"
                  disabled={isShopOrderLocked || photoSubmitBusy || photoOrderPages.length === 0}
                  onClick={async () => {
                    await handleSubmitPhotoOrder(photoOrderPages, photoOrderRemarks);
                    setPhotoOrderPages([]);
                    setPhotoOrderRemarks('');
                  }}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#E5B86B] hover:opacity-90 disabled:opacity-40 text-[#142B3B] font-bold text-xs cursor-pointer whitespace-nowrap shrink-0"
                >
                  {photoSubmitBusy
                    ? 'Submitting Photo Order...'
                    : `Submit Photo Order (${photoOrderPages.length} Pages)`}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="mi-card p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowReorderAssistant(false)}
                    className={`min-h-[42px] px-3.5 py-2 rounded-xl font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                      !showReorderAssistant
                        ? 'bg-[#142B3B] text-white dark:bg-[#13A89E]'
                        : 'bg-[var(--erp-surface-2)] text-[var(--erp-muted)] hover:text-[var(--erp-text)]'
                    }`}
                  >
                    Product Catalog & Quick Search
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowReorderAssistant(true)}
                    className={`min-h-[42px] px-3.5 py-2 rounded-xl font-semibold cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      showReorderAssistant
                        ? 'bg-[#142B3B] text-white dark:bg-[#13A89E]'
                        : 'bg-[var(--erp-surface-2)] text-[var(--erp-muted)] hover:text-[var(--erp-text)]'
                    }`}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Smart Reorder Suggestions</span>
                  </button>
                </div>
                <span className="font-mono font-bold text-[var(--erp-text)] tabular-nums">
                  Selected: {calculatedOrderItems.length} item(s)
                </span>
              </div>

              {showReorderAssistant ? (
                <SmartReorderSection
                  retailer={shop}
                  mode="SALESMAN"
                  canViewRates={canViewRates}
                  isOrderLocked={isShopOrderLocked}
                  onAddReorderItems={(items) => {
                    setItemQuantities((prev) => {
                      const next = { ...prev };
                      items.forEach((it) => {
                        const cur = next[it.product.id] || { cartons: 0, pieces: 0 };
                        next[it.product.id] = {
                          cartons: cur.cartons + it.cartons,
                          pieces: cur.pieces + it.pieces,
                        };
                      });
                      return next;
                    });
                    setShowReorderAssistant(false);
                    notify(`${items.length} Smart Reorder आइटम्स ऑर्डर सूची में लोड हो गए!`);
                  }}
                />
              ) : (
                <SmartCatalogExplorer
                  mode="SALESMAN"
                  retailer={shop}
                  canViewRates={canViewRates}
                  isOrderLocked={isShopOrderLocked}
                  qtyInputs={itemQuantities}
                  onChangeQty={(prodId, cartons, pieces) => {
                    setItemQuantities((prev) => {
                      if (cartons <= 0 && pieces <= 0) {
                        const copy = { ...prev };
                        delete copy[prodId];
                        return copy;
                      }
                      return { ...prev, [prodId]: { cartons, pieces } };
                    });
                  }}
                />
              )}

              <div className="mi-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1.5 flex-1">
                  <input
                    type="text"
                    value={deliveryNotes}
                    onChange={(e) => setDeliveryNotes(e.target.value)}
                    placeholder="ऑर्डर / डिलीवरी निर्देश (Optional)..."
                    className="mi-input w-full min-h-[44px]"
                  />
                  {appliedSchemes.freeItems.length > 0 && (
                    <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                      Eligible Free Items: {appliedSchemes.freeItems.map((f) => `${f.name} × ${f.quantity}`).join(', ')}
                    </p>
                  )}
                </div>

                <div className="bg-gradient-to-r from-[#142B3B] to-[#203F52] text-white rounded-xl p-3.5 flex items-center justify-between gap-5">
                  <div>
                    <span className="text-[10px] text-[#C8D8E2] block">
                      {calculatedOrderItems.length} आइटम्स चयनित
                    </span>
                    <span className="font-mono font-bold text-sm text-[#E5B86B]">
                      Rate on BUSY Bill
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={calculatedOrderItems.length === 0 || isShopOrderLocked}
                    onClick={handlePlaceSaleOrder}
                    className="mi-btn-primary min-h-[44px] px-4 py-2 text-xs whitespace-nowrap shrink-0"
                  >
                    {isShopOrderLocked ? 'ऑर्डर प्रतिबंधित' : 'ऑर्डर कन्फर्म करें'}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* 3. OUTSTANDING & INVOICE AGEING TAB */}
      {activeTab === 'OUTSTANDING' && (
        <div className="mi-card p-5 space-y-4 text-xs">
          {!canViewFinancials ? (
            <p className="text-[var(--erp-muted)]">एडमिन ने उधारी विवरण देखने की अनुमति बंद रखी है।</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-bold text-[var(--erp-text)] text-sm">
                  बिल-वार बकाया व एजिंग रिपोर्ट (Invoice-Wise Outstanding Ageing)
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('PAYMENT_COLLECTION')}
                  className="mi-btn-primary px-3.5 py-2 text-xs whitespace-nowrap shrink-0"
                >
                  + पेमेंट कलेक्शन दर्ज करें
                </button>
              </div>

              {/* 4 Ageing Buckets */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
                {(['0-7 Days', '8-15 Days', '16-30 Days', '30+ Days'] as const).map((bucket) => (
                  <div
                    key={bucket}
                    className={`p-3 rounded-xl border ${
                      bucket === '30+ Days'
                        ? 'bg-rose-500/10 border-rose-500/25 text-rose-700 dark:text-rose-300'
                        : bucket === '16-30 Days'
                        ? 'bg-[#E5B86B]/18 border-[#E5B86B]/40 text-[#8E6114] dark:text-[#E5B86B]'
                        : 'bg-[var(--erp-surface-2)] border-[var(--erp-border)] text-[var(--erp-text)]'
                    }`}
                  >
                    <span className="text-[11px] font-sans font-bold block">{bucket}</span>
                    <span className="text-base font-bold">
                      ₹{invoiceOutstandingData.buckets[bucket].toLocaleString('en-IN')}
                    </span>
                  </div>
                ))}
              </div>

              <div className="md:hidden space-y-2">
                {invoiceOutstandingData.rows.map((row) => (
                  <div key={row.order.id} className="p-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] space-y-1.5 font-mono tabular-nums">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[var(--erp-text)]">{row.invoiceNo}</span>
                      <span className="font-sans font-bold text-[var(--erp-muted)]">{row.bucket} ({row.dueDays}d)</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[var(--erp-muted)]">
                      <span>BUSY Bill Ref: ₹{row.invoiceAmount.toLocaleString('en-IN')}</span>
                      <span className="text-emerald-700 dark:text-emerald-300">Paid: ₹{row.paidAmount.toLocaleString('en-IN')}</span>
                      <span className="font-bold text-rose-700 dark:text-rose-300">Due: ₹{row.remaining.toLocaleString('en-IN')}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block erp-table-wrap border border-[var(--erp-border)] rounded-xl">
                <table className="mi-table w-full text-left">
                  <thead className="text-[11px]">
                    <tr>
                      <th>BUSY Invoice / Order No</th>
                      <th>तारीख</th>
                      <th className="text-right">BUSY बिल राशि</th>
                      <th className="text-right">जमा राशि</th>
                      <th className="text-right">बकाया (₹)</th>
                      <th className="text-center">Due Days</th>
                      <th>Ageing</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono tabular-nums">
                    {invoiceOutstandingData.rows.map((row) => (
                      <tr key={row.order.id} className="hover:bg-[var(--erp-surface-2)]/60">
                        <td className="font-bold text-[var(--erp-text)]">{row.invoiceNo}</td>
                        <td className="font-sans">
                          {new Date(row.order.createdAt).toLocaleDateString()}
                        </td>
                        <td className="text-right">
                          ₹{row.invoiceAmount.toLocaleString('en-IN')}
                        </td>
                        <td className="text-right text-emerald-700 dark:text-emerald-300">
                          ₹{row.paidAmount.toLocaleString('en-IN')}
                        </td>
                        <td className="text-right font-bold text-rose-700 dark:text-rose-300">
                          ₹{row.remaining.toLocaleString('en-IN')}
                        </td>
                        <td className="text-center">{row.dueDays}d</td>
                        <td className="font-sans font-bold">{row.bucket}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* 4. PAYMENT COLLECTION TAB */}
      {activeTab === 'PAYMENT_COLLECTION' && (
        <form
          onSubmit={handlePaymentSubmit}
          className="mi-card p-5 space-y-4 text-xs"
        >
          <div className="flex flex-wrap justify-between items-center gap-2 border-b border-[var(--erp-border)] pb-3">
            <h3 className="font-bold text-[var(--erp-text)] text-sm">
              भुगतान वसूली दर्ज करें (Cash / UPI / PhonePe / Google Pay / Bank / Cheque)
            </h3>
            <span className="text-[11px] font-semibold text-[var(--erp-muted)]">
              नोट: सेल्समैन रसीद सबमिट होने के बाद एडिट या डिलीट नहीं कर सकता
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-[var(--erp-text)] mb-1">राशि (Amount ₹) *</label>
              <input
                type="number"
                required
                min={1}
                value={payAmount}
                onChange={(e) => setPayAmount(Number(e.target.value))}
                className="mi-input w-full font-mono font-bold text-sm"
              />
            </div>

            <div>
              <label className="block font-semibold text-[var(--erp-text)] mb-1">भुगतान माध्यम (Payment Mode) *</label>
              <select
                value={payMode}
                onChange={(e) => setPayMode(e.target.value as PaymentMode)}
                className="mi-input w-full font-semibold"
              >
                {canCollectCash && <option value="CASH">Cash (नकद)</option>}
                <option value="UPI">UPI</option>
                <option value="PHONEPE_QR">PhonePe</option>
                <option value="GPAY">Google Pay</option>
                <option value="NETBANKING">Bank Transfer (IMPS/NEFT)</option>
                <option value="CHEQUE">Cheque (चेक - Cleared होने तक लंबित रहेगा)</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-[var(--erp-text)] mb-1">तारीख (Payment Date)</label>
              <input
                type="date"
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                className="mi-input w-full"
              />
            </div>
          </div>

          {(payMode === 'UPI' || payMode === 'PHONEPE_QR' || payMode === 'GPAY' || payMode === 'NETBANKING') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#13A89E]/8 p-3.5 rounded-xl border border-[#13A89E]/25">
              <div>
                <label className="block font-bold text-[var(--erp-text)] mb-1">UTR / Transaction ID *</label>
                <input
                  type="text"
                  required
                  value={payUpiRef}
                  onChange={(e) => setPayUpiRef(e.target.value)}
                  placeholder="उदा. 419283719281"
                  className="mi-input w-full font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-[var(--erp-text)] mb-1">पेमेंट स्क्रीनशॉट (Optional)</label>
                <label className="mi-btn-outline min-h-[40px] px-3 py-2 flex items-center gap-2">
                  <Upload className="w-4 h-4 text-[#13A89E]" />
                  <span>{payScreenshot ? 'स्क्रीनशॉट संलग्न ✓' : 'फोटो अपलोड करें'}</span>
                  <input type="file" accept="image/*" className="hidden" onChange={handleScreenshotUpload} />
                </label>
              </div>
            </div>
          )}

          {payMode === 'CHEQUE' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#E5B86B]/15 p-3.5 rounded-xl border border-[#E5B86B]/40">
              <div>
                <label className="block font-bold text-[var(--erp-text)] mb-1">चेक नंबर *</label>
                <input
                  type="text"
                  required
                  value={payChequeNo}
                  onChange={(e) => setPayChequeNo(e.target.value)}
                  className="mi-input w-full font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-[var(--erp-text)] mb-1">बैंक का नाम *</label>
                <input
                  type="text"
                  required
                  value={payBank}
                  onChange={(e) => setPayBank(e.target.value)}
                  className="mi-input w-full"
                />
              </div>
            </div>
          )}

          {/* Optional Multi-Invoice Allocation */}
          {invoiceOutstandingData.rows.some((r) => r.remaining > 0) && (
            <div className="border border-[var(--erp-border)] rounded-xl p-3 space-y-2">
              <p className="font-bold text-[var(--erp-text)]">
                संबंधित बिल चुनें (Optional — एक या अधिक बकाया बिलों में राशि बांटें):
              </p>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {invoiceOutstandingData.rows
                  .filter((r) => r.remaining > 0)
                  .map((r) => {
                    const isChecked = selectedAllocInvoices[r.order.id] !== undefined;
                    return (
                      <div
                        key={r.order.id}
                        className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[var(--erp-surface-2)]"
                      >
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedAllocInvoices((p) => ({
                                  ...p,
                                  [r.order.id]: Math.min(r.remaining, payAmount),
                                }));
                              } else {
                                setSelectedAllocInvoices((p) => {
                                  const copy = { ...p };
                                  delete copy[r.order.id];
                                  return copy;
                                });
                              }
                            }}
                          />
                          <span className="font-mono font-bold">{r.invoiceNo}</span>
                          <span className="text-[var(--erp-muted)]">
                            (शेष: ₹{r.remaining.toLocaleString('en-IN')})
                          </span>
                        </label>
                        {isChecked && (
                          <input
                            type="number"
                            value={selectedAllocInvoices[r.order.id]}
                            onChange={(e) =>
                              setSelectedAllocInvoices((p) => ({
                                ...p,
                                [r.order.id]: Number(e.target.value),
                              }))
                            }
                            className="mi-input w-28 font-mono text-right"
                          />
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          <input
            type="text"
            value={payNotes}
            onChange={(e) => setPayNotes(e.target.value)}
            placeholder="भुगतान नोट्स (Optional)..."
            className="mi-input w-full"
          />

          <button
            type="submit"
            className="mi-btn-primary min-h-[44px] px-5 py-2.5 text-xs whitespace-nowrap shrink-0"
          >
            भुगतान रसीद जनरेट करें
          </button>
        </form>
      )}

      {/* 5. ORDER HISTORY + DATE FILTERS + REPEAT ORDER TAB */}
      {activeTab === 'ORDER_HISTORY' && (
        <div className="mi-card p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-extrabold text-[var(--erp-text)] text-sm">पिछले ऑर्डर इतिहास व Repeat Order</h3>
            <div className="flex flex-wrap gap-1.5">
              {(['ALL', '7D', '30D', '3M', '6M', 'CUSTOM'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setOrderRange(r)}
                  className={`px-3 py-1.5 rounded-xl font-bold border whitespace-nowrap shrink-0 cursor-pointer transition ${
                    orderRange === r
                      ? 'bg-[#142B3B] text-white border-[#142B3B] dark:bg-[#13A89E] dark:border-[#13A89E]'
                      : 'bg-[var(--erp-surface-2)] text-[var(--erp-muted)] border-[var(--erp-border)] hover:text-[var(--erp-text)]'
                  }`}
                >
                  {r === 'ALL' ? 'All Time' : r === 'CUSTOM' ? 'Custom Range' : `Last ${r}`}
                </button>
              ))}
            </div>
          </div>

          {orderRange === 'CUSTOM' && (
            <div className="flex flex-wrap items-center gap-2 bg-[var(--erp-surface-2)] border border-[var(--erp-border)] p-2.5 rounded-xl">
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="mi-input w-auto"
              />
              <span className="text-[var(--erp-muted)] font-semibold">से</span>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="mi-input w-auto"
              />
            </div>
          )}

          {/* Previously Purchased Products Quick Summary */}
          {previouslyPurchasedProducts.length > 0 && (
            <div className="p-3.5 rounded-xl bg-[#13A89E]/10 border border-[#13A89E]/25">
              <p className="font-bold text-[#0F8C84] dark:text-[#7EE6DE] mb-2">
                इस दुकान द्वारा पहले खरीदे गए प्रमुख उत्पाद (Regular Buying Items):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {previouslyPurchasedProducts.map((pp) => (
                  <button
                    key={pp.productId}
                    type="button"
                    onClick={() => {
                      setItemQuantities((prev) => ({
                        ...prev,
                        [pp.productId]: { cartons: 1, pieces: 0 },
                      }));
                      setActiveTab('SALE_ORDER');
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--erp-surface)] border border-[#13A89E]/30 text-[var(--erp-text)] font-semibold hover:border-[#13A89E] cursor-pointer transition"
                  >
                    + {pp.name} (कुल {pp.totalQty} units)
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            {filteredShopOrders.map((o) => {
              const isOpen = expandedOrderId === o.id;
              return (
                <div key={o.id} className="p-3.5 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-black text-[var(--erp-text)]">{o.orderNumber}</span>
                      {o.busyInvoiceNumber && (
                        <span className="ml-2 font-mono text-[11px] text-[#0F8C84] dark:text-[#7EE6DE] font-bold">
                          Bill: {o.busyInvoiceNumber}
                        </span>
                      )}
                      <span className="ml-2 text-[var(--erp-muted)]">
                        {new Date(o.createdAt).toLocaleDateString()} · {o.status}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {o.orderMode === 'PHOTO' ? (
                        <button
                          type="button"
                          onClick={() => setViewingPhotoOrder(o)}
                          className="min-h-[38px] px-3 py-1 rounded-xl bg-[#E5B86B] text-[#142B3B] font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-xs hover:brightness-95 transition"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>Photo ({o.photoPages?.length || 0} Pages)</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleRepeatOrder(o)}
                          className="mi-btn-primary min-h-[38px] px-3 py-1 text-xs whitespace-nowrap shrink-0"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Repeat Order</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openOrderDiscussion(o.id)}
                        className="min-h-[38px] px-2.5 py-1 rounded-xl bg-[#13A89E]/15 border border-[#13A89E]/30 text-[#0F8C84] dark:text-[#7EE6DE] font-semibold flex items-center gap-1 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <MessageSquare className="w-3 h-3" />
                        <span>Discuss</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpandedOrderId(isOpen ? null : o.id)}
                        className="mi-btn-outline min-h-[38px] px-2.5 py-1 text-xs whitespace-nowrap shrink-0"
                      >
                        {isOpen ? 'छुपाएं' : 'विवरण देखें'}
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="pt-2 border-t border-[var(--erp-border)] space-y-1">
                      {o.orderMode === 'PHOTO' ? (
                        <div className="text-[11px] text-[var(--erp-text)] space-y-1">
                          <p className="font-bold text-[#8E6114] dark:text-[#E5B86B]">
                            Handwritten Photo Order ({o.photoPages?.length || 0} pages)
                            {o.totalNagCount ? ` · Packed Nag: ${o.totalNagCount}` : ''}
                          </p>
                          {o.orderRemarks && <p>Remarks: {o.orderRemarks}</p>}
                          <p className="text-[10px] text-[var(--erp-muted)]">
                            Submitted handwritten order photos are read-only for Salesman.
                          </p>
                        </div>
                      ) : (
                        o.items.map((it) => {
                          const p = products.find((pr) => pr.id === it.productId);
                          return (
                            <div key={it.productId} className="flex justify-between text-[11px] text-[var(--erp-text)]">
                              <span>
                                {it.productName} {p?.company ? `(${p.company})` : ''}
                              </span>
                              <span className="font-mono tabular-nums text-[var(--erp-muted)]">
                                {it.cartons ? `${it.cartons} Ctn ` : ''}
                                {it.pieces ? `${it.pieces} Pcs ` : ''}(Total {it.quantity}) · Delivered:{' '}
                                {it.packedQuantity ?? it.quantity}
                              </span>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {filteredShopOrders.length === 0 && (
              <p className="text-[var(--erp-muted)] text-center py-6">चयनित अवधि में कोई ऑर्डर नहीं मिला।</p>
            )}
          </div>
        </div>
      )}

      {/* 6. PAYMENT HISTORY TAB */}
      {activeTab === 'PAYMENT_HISTORY' && (
        <div className="mi-card p-5 space-y-3 text-xs">
          <h3 className="font-extrabold text-[var(--erp-text)] text-sm">दुकान की पिछली पेमेंट रसीदें</h3>
          <div className="space-y-2">
            {shopPayments.map((p) => (
              <div
                key={p.id}
                className="p-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <span className="font-mono font-bold text-[var(--erp-text)]">{p.receiptNumber}</span> · <span className="text-[var(--erp-text)]">{p.mode}</span>{' '}
                  <span className="text-[var(--erp-muted)]">
                    ({p.paymentDate || new Date(p.timestamp).toLocaleDateString()})
                  </span>
                  {p.upiTxnId && <p className="font-mono text-[10px] text-[var(--erp-muted)]">Ref: {p.upiTxnId}</p>}
                  {p.allocatedInvoices && p.allocatedInvoices.length > 0 && (
                    <p className="text-[10px] text-[#0F8C84] dark:text-[#7EE6DE] font-semibold">
                      Invoices: {p.allocatedInvoices.map((i) => `${i.invoiceNumber} (₹${i.amount})`).join(', ')}
                    </p>
                  )}
                </div>
                <div className="text-right">
                  <span className="font-mono font-black text-emerald-700 dark:text-emerald-300 text-sm block tabular-nums">
                    ₹{p.amount.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] font-bold text-[var(--erp-muted)]">{p.status}</span>
                </div>
              </div>
            ))}
            {shopPayments.length === 0 && <p className="text-[var(--erp-muted)]">कोई भुगतान रिकॉर्ड नहीं मिला।</p>}
          </div>
        </div>
      )}

      {/* 7. VISIT HISTORY + COMPLETE VISIT FORM TAB */}
      {activeTab === 'VISIT_HISTORY' && (
        <div className="space-y-4 text-xs">
          {!activeVisitStartTime ? (
            <div className="mi-card p-5 space-y-3 border-[#1D4ED8]/30 bg-blue-50/40 dark:bg-blue-950/20">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-extrabold text-[var(--erp-text)] text-sm">
                    {isHi ? 'विज़िट रिकॉर्डिंग अभी शुरू नहीं हुई है' : 'Visit Recording Not Started Yet'}
                  </h3>
                  <p className="text-xs text-[var(--erp-muted)] mt-0.5">
                    {isHi
                      ? 'सही Start/End समय और GPS (अनुमति मिलने पर) रिकॉर्ड करने के लिए Start Visit बटन दबाएं।'
                      : 'Tap Start Visit to begin recording Start Time, End Time, and optional GPS location.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleStartVisit}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Play className="w-4 h-4" />
                  <span>Start Visit</span>
                </button>
              </div>
            </div>
          ) : null}

          <form
            onSubmit={handleCompleteVisitSubmit}
            className={`mi-card p-5 space-y-3 ${!activeVisitStartTime ? 'opacity-70' : ''}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-extrabold text-[var(--erp-text)] text-sm">
                विज़िट पूर्ण करें व परिणाम चुनें (Visit Outcomes)
              </h3>
              {activeVisitStartTime ? (
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] font-mono">
                  Started: {new Date(activeVisitStartTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · {formatElapsedTimer(activeVisitElapsedSec)}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleStartVisit}
                  className="px-3 py-1.5 rounded-lg bg-[#1D4ED8] text-white font-bold cursor-pointer"
                >
                  Start Visit &amp; GPS
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-[var(--erp-muted)] mb-1">विज़िट परिणाम (Visit Result) *</label>
                <select
                  value={visitResult}
                  onChange={(e) => setVisitResult(e.target.value as VisitResultType)}
                  className="mi-input font-bold"
                >
                  {VISIT_RESULT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-[var(--erp-muted)] mb-1">दुकानदार की प्रतिक्रिया (Feedback)</label>
                <input
                  type="text"
                  value={visitFeedback}
                  onChange={(e) => setVisitFeedback(e.target.value)}
                  placeholder="उदा. अगले सोमवार सुबह माल मंगवाएंगे..."
                  className="mi-input"
                />
              </div>
            </div>

            <textarea
              rows={2}
              value={visitNotes}
              onChange={(e) => setVisitNotes(e.target.value)}
              placeholder="विज़िट नोट्स / कारण (Optional)..."
              className="mi-input"
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#E5B86B]/14 p-3 rounded-xl border border-[#E5B86B]/35">
              <div>
                <label className="block font-bold text-[#8E6114] dark:text-[#E5B86B] mb-1">
                  अगला फॉलो-अप तारीख (Auto-schedules Reminder)
                </label>
                <input
                  type="date"
                  value={visitFollowDate}
                  onChange={(e) => setVisitFollowDate(e.target.value)}
                  className="mi-input"
                />
              </div>
              <div>
                <label className="block font-bold text-[#8E6114] dark:text-[#E5B86B] mb-1">फॉलो-अप समय</label>
                <input
                  type="text"
                  value={visitFollowTime}
                  onChange={(e) => setVisitFollowTime(e.target.value)}
                  className="mi-input"
                />
              </div>
              <div>
                <label className="block font-bold text-[#8E6114] dark:text-[#E5B86B] mb-1">माध्यम (Method)</label>
                <select
                  value={visitFollowMethod}
                  onChange={(e) => setVisitFollowMethod(e.target.value as FollowUpMethod)}
                  className="mi-input font-bold"
                >
                  <option value="PHONE_CALL">Phone Call</option>
                  <option value="WHATSAPP">WhatsApp</option>
                  <option value="PHYSICAL_VISIT">Next Shop Visit</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setPhotoModalTarget('VISIT')}
                className="mi-btn-outline min-h-[42px] px-3.5 py-2 text-xs whitespace-nowrap shrink-0"
              >
                <Camera className="w-4 h-4" />
                <span>{visitPhoto ? 'दुकान फोटो संलग्न ✓' : 'दुकान की फोटो खींचें'}</span>
              </button>
              <button
                type="submit"
                className="mi-btn-primary min-h-[44px] px-5 py-2.5 text-xs whitespace-nowrap shrink-0"
              >
                विज़िट रिकॉर्ड सबमिट करें
              </button>
            </div>
          </form>

          {/* Past Visits List (Immutable Dynamic Visit History) */}
          <div className="mi-card p-5 space-y-2.5">
            <h4 className="font-extrabold text-[var(--erp-text)] text-sm">
              Dynamic Shop Visit History — पिछली विज़िट्स ({shopVisitsList.length})
            </h4>
            <p className="text-[11px] text-[var(--erp-muted)]">
              Every visit permanently preserves the actual visiting Salesman, Beat/Route, purpose, and remarks.
            </p>
            {shopVisitsList.map((v) => (
              <div key={v.id} className="p-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#3B241B] dark:text-[#E8D0A8]">
                    {v.salesmanName} · {(v.result || 'OTHER').replace(/_/g, ' ')}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-[var(--erp-muted)]">
                    {new Date(v.startTime).toLocaleString()} ({v.durationMinutes || 0} min)
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] text-[var(--erp-muted)]">
                  {v.actualBeatName && <span>Beat: <strong className="text-[var(--erp-text)]">{v.actualBeatName}</strong></span>}
                  {v.actualRouteName && <span>Route: <strong className="text-[var(--erp-text)]">{v.actualRouteName}</strong></span>}
                  {v.visitPurpose && <span>Purpose: <strong className="text-[var(--erp-text)]">{v.visitPurpose}</strong></span>}
                  {v.orderReference && <span>Order: <strong className="font-mono text-[var(--erp-text)]">{v.orderReference}</strong></span>}
                </div>
                {(v.remarks || v.notes) && <p className="text-[var(--erp-text)]">{v.remarks || v.notes}</p>}
                {v.isProductive && (
                  <span className="inline-block text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                    ✓ Productive Visit
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 8. FOLLOW-UPS TAB */}
      {activeTab === 'FOLLOW_UPS' && (
        <div className="space-y-4 text-xs">
          {shopAssignedTasks.length > 0 && (
            <div className="mi-card bg-[#E5B86B]/14 border-[#E5B86B]/40 p-5 space-y-3">
              <h3 className="font-extrabold text-[#8E6114] dark:text-[#E5B86B] text-sm">
                एडमिन द्वारा असाइन किए गए निष्क्रिय दुकान फॉलो-अप कार्य ({shopAssignedTasks.length})
              </h3>
              {shopAssignedTasks.map((t) => {
                const draft = taskDrafts[t.id] || {
                  outcome: t.outcome,
                  resultNote: t.resultNote || '',
                  nextFollowUpDate: t.nextFollowUpDate || '',
                };
                return (
                  <div key={t.id} className="p-3.5 rounded-xl bg-[var(--erp-surface)] border border-[var(--erp-border)] space-y-2.5">
                    <div className="flex flex-wrap justify-between gap-2">
                      <div>
                        <p className="font-bold text-[var(--erp-text)]">
                          Inactive {t.inactiveDays} days · Prev Orders: {t.totalPreviousOrders}
                          {t.lastCompany ? ` · Last Co: ${t.lastCompany}` : ''}
                        </p>
                        {t.notes && <p className="text-[var(--erp-muted)] mt-0.5">Admin Note: {t.notes}</p>}
                      </div>
                      <span className="font-bold text-[11px] text-[#8E6114] dark:text-[#E5B86B]">{t.status}</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        value={draft.outcome}
                        onChange={(e) =>
                          setTaskDrafts((p) => ({
                            ...p,
                            [t.id]: { ...draft, outcome: e.target.value as FollowUpOutcome },
                          }))
                        }
                        className="mi-input font-semibold"
                      >
                        <option value="CALL_REQUIRED">Call Required</option>
                        <option value="VISIT_REQUIRED">Visit Required</option>
                        <option value="SCHEME_OFFER_SENT">Scheme Offer Sent</option>
                        <option value="ORDER_EXPECTED">Order Expected</option>
                        <option value="CUSTOMER_NOT_INTERESTED">Not Interested</option>
                        <option value="SHOP_PERMANENTLY_CLOSED">Shop Permanently Closed</option>
                        <option value="FOLLOW_UP_COMPLETED">Follow-up Completed</option>
                      </select>
                      <input
                        type="date"
                        value={draft.nextFollowUpDate}
                        onChange={(e) =>
                          setTaskDrafts((p) => ({
                            ...p,
                            [t.id]: { ...draft, nextFollowUpDate: e.target.value },
                          }))
                        }
                        className="mi-input"
                      />
                      <input
                        type="text"
                        placeholder="फॉलो-अप परिणाम टिप्पणी..."
                        value={draft.resultNote}
                        onChange={(e) =>
                          setTaskDrafts((p) => ({
                            ...p,
                            [t.id]: { ...draft, resultNote: e.target.value },
                          }))
                        }
                        className="mi-input"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await updateFollowUpTask(t.id, {
                          outcome: draft.outcome,
                          resultNote: draft.resultNote,
                          nextFollowUpDate: draft.nextFollowUpDate || undefined,
                          status: draft.outcome === 'FOLLOW_UP_COMPLETED' ? 'COMPLETED' : 'IN_PROGRESS',
                        });
                        if (res.success) notify('फॉलो-अप टास्क अपडेट सेव हो गया!');
                        else notify(res.error || 'अपडेट असफल', 'err');
                      }}
                      className="mi-btn-secondary px-3.5 py-1.5 text-xs whitespace-nowrap shrink-0"
                    >
                      Save Task Update
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await createFollowUp({
                retailerId: shop.id,
                retailerName: shop.shopName,
                contactPerson: shop.ownerName,
                village: shop.village,
                phone: shop.phone,
                followUpDate: newFollowDate,
                followUpTime: newFollowTime,
                method: newFollowMethod,
                priority: 'MEDIUM',
                reason: newFollowReason || 'Follow-up for next order / outstanding',
              });
              setNewFollowReason('');
              notify('फॉलो-अप रिमाइंडर सुरक्षित हो गया!');
            }}
            className="mi-card p-5 space-y-3"
          >
            <h3 className="font-extrabold text-[var(--erp-text)] text-sm">नया फॉलो-अप / कॉल रिमाइंडर सेट करें</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="date"
                required
                value={newFollowDate}
                onChange={(e) => setNewFollowDate(e.target.value)}
                className="mi-input"
              />
              <input
                type="text"
                required
                value={newFollowTime}
                onChange={(e) => setNewFollowTime(e.target.value)}
                placeholder="11:30 AM"
                className="mi-input"
              />
              <select
                value={newFollowMethod}
                onChange={(e) => setNewFollowMethod(e.target.value as FollowUpMethod)}
                className="mi-input font-bold"
              >
                <option value="PHONE_CALL">Phone Call</option>
                <option value="WHATSAPP">WhatsApp</option>
                <option value="PHYSICAL_VISIT">Next Shop Visit</option>
              </select>
            </div>
            <input
              type="text"
              required
              value={newFollowReason}
              onChange={(e) => setNewFollowReason(e.target.value)}
              placeholder="फॉलो-अप कारण (जैसे: मालिक ने सोमवार को ऑर्डर देने का वादा किया)..."
              className="mi-input"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E5B86B] text-[#142B3B] font-bold hover:brightness-95 cursor-pointer whitespace-nowrap shrink-0 transition"
            >
              फॉलो-अप शेड्यूल करें
            </button>
          </form>

          <div className="mi-card p-5 space-y-2.5">
            {shopFollowUps.map((f) => (
              <div key={f.id} className="p-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] space-y-2">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <div>
                    <span className="font-bold text-[var(--erp-text)]">
                      {f.followUpDate} · {f.followUpTime} ({f.method})
                    </span>
                    <p className="text-[var(--erp-muted)] mt-0.5">{f.reason}</p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                      f.status === 'PENDING'
                        ? 'bg-[#E5B86B]/20 text-[#8E6114] dark:text-[#E5B86B]'
                        : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {f.status}
                  </span>
                </div>
                {f.billerActionNote && (
                  <div className="p-2.5 rounded-lg bg-[#13A89E]/10 border border-[#13A89E]/25 text-[var(--erp-text)] text-[11px]">
                    <span className="font-bold text-[#0F8C84] dark:text-[#7EE6DE]">Biller / Office Callback Update:</span> {f.billerActionNote}
                    {f.billerActionBy && (
                      <span className="text-[var(--erp-muted)] ml-2">
                        — {f.billerActionBy} ({f.billerActionAt ? new Date(f.billerActionAt).toLocaleString() : ''})
                      </span>
                    )}
                  </div>
                )}

                {f.status === 'PENDING' && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setCompletingFollowId(completingFollowId === f.id ? null : f.id)}
                      className="mi-btn-secondary px-3 py-1 text-xs whitespace-nowrap shrink-0"
                    >
                      Complete / Reschedule
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('SALE_ORDER')}
                      className="mi-btn-primary px-3 py-1 text-xs whitespace-nowrap shrink-0"
                    >
                      Phone Order लें
                    </button>
                  </div>
                )}

                {completingFollowId === f.id && (
                  <div className="p-3 rounded-xl bg-[var(--erp-surface)] border border-[var(--erp-border)] space-y-2">
                    <select
                      value={compResult}
                      onChange={(e) => setCompResult(e.target.value as FollowUpCompletionResult)}
                      className="mi-input font-bold"
                    >
                      <option value="ORDER_RECEIVED">Order Received</option>
                      <option value="CALL_AGAIN">Call Again</option>
                      <option value="CUSTOMER_NOT_RESPONDING">Customer Not Responding</option>
                      <option value="ORDER_REFUSED">Order Refused</option>
                      <option value="VISIT_REQUIRED">Visit Required</option>
                      <option value="RESCHEDULED">Rescheduled (Creates new entry)</option>
                    </select>
                    <input
                      type="text"
                      value={compNote}
                      onChange={(e) => setCompNote(e.target.value)}
                      placeholder="बातचीत का परिणाम..."
                      className="mi-input"
                    />
                    <input
                      type="date"
                      value={compNextDate}
                      onChange={(e) => setCompNextDate(e.target.value)}
                      placeholder="अगली तारीख (Optional)"
                      className="mi-input"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await completeFollowUp(f.id, {
                          completionResult: compResult,
                          completionNote: compNote,
                          nextFollowUpDate: compNextDate || undefined,
                        });
                        setCompletingFollowId(null);
                        setCompNote('');
                        setCompNextDate('');
                        notify('फॉलो-अप परिणाम सुरक्षित किया गया (पुराना रिकॉर्ड लॉग में रहेगा)');
                      }}
                      className="mi-btn-primary px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
                    >
                      सेव करें
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 9. RETURNS TAB */}
      {activeTab === 'RETURNS' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const prod = products.find((p) => p.id === returnProductId);
            await recordReturn({
              retailerId: shop.id,
              retailerName: shop.shopName,
              village: shop.village,
              productId: returnProductId,
              productName: prod?.name || 'Item',
              quantity: returnQty,
              reason: returnReason,
              creditAmount: 0,
              reportedByRole: 'SALESMAN',
              reporterName: currentUser.name,
            });
            notify('माल वापसी अनुरोध दर्ज हुआ!');
          }}
          className="mi-card p-5 space-y-4 text-xs"
        >
          <h3 className="font-extrabold text-[var(--erp-text)] text-sm">माल वापसी / डैमेज क्लेम दर्ज करें</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={returnProductId}
              onChange={(e) => setReturnProductId(e.target.value)}
              className="mi-input font-bold"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              value={returnQty}
              onChange={(e) => setReturnQty(Number(e.target.value))}
              className="mi-input font-mono tabular-nums"
            />
            <select
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value as any)}
              className="mi-input font-bold"
            >
              <option value="SEAL_LEAK">Seal Leak</option>
              <option value="DAMAGE">Transit Damage</option>
              <option value="EXPIRY">Near Expiry</option>
              <option value="WRONG_ITEM">Wrong Item</option>
              <option value="EXCESS_STOCK">Excess Stock</option>
            </select>
          </div>
          <button
            type="submit"
            className="mi-btn-danger min-h-[44px] px-4 py-2 text-xs whitespace-nowrap shrink-0"
          >
            वापसी अनुरोध भेजें
          </button>

          {shopReturns.length > 0 && (
            <div className="pt-3 border-t border-[var(--erp-border)] space-y-1.5">
              {shopReturns.map((r) => (
                <div key={r.id} className="p-2.5 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)] flex justify-between">
                  <span className="text-[var(--erp-text)]">
                    {r.productName} × {r.quantity} ({r.reason})
                  </span>
                  <span className="font-bold text-[var(--erp-muted)]">{r.status}</span>
                </div>
              ))}
            </div>
          )}
        </form>
      )}

      {/* 10. COMPLAINTS TAB */}
      {activeTab === 'COMPLAINTS' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!complaintDesc.trim()) return;
            await createComplaint({
              retailerId: shop.id,
              retailerName: shop.shopName,
              contactNumber: shop.phone,
              priority: 'MEDIUM',
              category: complaintType,
              description: complaintDesc.trim(),
            });
            setComplaintDesc('');
            notify('दुकानदार की शिकायत एडमिन डेस्क पर दर्ज हो गई!');
          }}
          className="mi-card p-5 space-y-3 text-xs"
        >
          <h3 className="font-extrabold text-[var(--erp-text)] text-sm">ग्राहक शिकायत दर्ज करें (Complaints)</h3>
          <select
            value={complaintType}
            onChange={(e) => setComplaintType(e.target.value as ComplaintCategory)}
            className="mi-input w-full sm:w-64 font-bold"
          >
            <option value="DAMAGED_LEAKAGE">Damaged / Leakage Goods</option>
            <option value="SHORT_QUANTITY">Short Supply</option>
            <option value="BILLING_ISSUE">Billing / Rate Issue</option>
            <option value="DELIVERY_DELAY">Late Delivery</option>
            <option value="PRODUCT_QUALITY">Product Quality</option>
            <option value="OTHER">Other</option>
          </select>
          <textarea
            rows={2}
            required
            value={complaintDesc}
            onChange={(e) => setComplaintDesc(e.target.value)}
            placeholder="शिकायत का विवरण लिखें..."
            className="mi-input"
          />
          <button
            type="submit"
            className="mi-btn-secondary min-h-[44px] px-4 py-2 text-xs whitespace-nowrap shrink-0"
          >
            शिकायत दर्ज करें
          </button>

          {shopComplaints.length > 0 && (
            <div className="pt-3 border-t border-[var(--erp-border)] space-y-1.5">
              {shopComplaints.map((c) => (
                <div key={c.id} className="p-2.5 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)] flex justify-between">
                  <span className="text-[var(--erp-text)]">
                    <strong>{c.category}:</strong> {c.description}
                  </span>
                  <span className="font-bold text-[#0F8C84] dark:text-[#7EE6DE]">{c.status}</span>
                </div>
              ))}
            </div>
          )}
        </form>
      )}

      {/* 11. NOTES TAB */}
      {activeTab === 'NOTES' && (
        <div className="mi-card p-5 space-y-4 text-xs">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!noteInput.trim()) return;
              await addShopNote(shop.id, noteInput.trim());
              setNoteInput('');
              notify('दुकान नोट सुरक्षित हुआ!');
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              required
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="दुकान से जुड़ा कोई विशेष नोट लिखें (उदा. मालिक दोपहर 2-4 बंद रखते हैं)..."
              className="mi-input flex-1 min-h-[44px]"
            />
            <button
              type="submit"
              className="mi-btn-primary min-h-[44px] px-4 py-2 text-xs whitespace-nowrap shrink-0"
            >
              नोट जोड़ें
            </button>
          </form>

          <div className="space-y-2">
            {myShopNotes.map((n) => (
              <div key={n.id} className="p-3 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)] flex justify-between gap-2">
                <p className="text-[var(--erp-text)]">{n.note}</p>
                <span className="text-[10px] text-[var(--erp-muted)] font-mono shrink-0">
                  {n.salesmanName} · {new Date(n.timestamp).toLocaleDateString()}
                </span>
              </div>
            ))}
            {myShopNotes.length === 0 && <p className="text-[var(--erp-muted)]">अभी तक कोई नोट नहीं है।</p>}
          </div>
        </div>
      )}

      {/* Camera Photo Capture Modal */}
      <PhotoCaptureModal
        isOpen={photoModalTarget !== null}
        title={photoModalTarget === 'CHECKIN' ? 'दुकान चेक-इन लाइव फोटो' : 'विज़िट फोटो साक्ष्य'}
        subtitle={shop.shopName}
        onClose={() => setPhotoModalTarget(null)}
        onCapture={(url) => {
          if (photoModalTarget === 'CHECKIN') {
            onCheckinSuccess(url);
          } else {
            setVisitPhoto(url);
          }
          setPhotoModalTarget(null);
        }}
      />

      {/* PROFILE UPDATE TAB (ALWAYS AVAILABLE — SUBJECT TO ADMIN/BILLER APPROVAL) */}
      {activeTab === 'PROFILE_UPDATE' && (
        <ShopProfileUpdateTab
          shop={shop}
          requests={shopProfileUpdateList}
          onSubmitted={(msg) => {
            notify(msg);
            void loadShopProfile(true);
          }}
        />
      )}

      {/* CONDITIONAL KYC & DOCUMENTS TAB (ONLY VISIBLE WHEN ADMIN/BILLER SENT A KYC REQUEST) */}
      {activeTab === 'KYC_DOCS' && showKycTab && activeKycRequest && (
        <div className="space-y-4 text-xs">
          <div className="mi-card p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-[#1D4ED8] dark:text-blue-400">
                    {activeKycRequest.requestNumber}
                  </span>
                  <span className="text-[var(--erp-muted)]">·</span>
                  <span className="font-semibold text-[var(--erp-text)]">
                    {activeKycRequest.requestType.replace(/_/g, ' ')}
                  </span>
                  {activeKycRequest.dueDate && (
                    <>
                      <span className="text-[var(--erp-muted)]">·</span>
                      <span className="text-amber-700 dark:text-amber-400 font-semibold">
                        Due: {activeKycRequest.dueDate}
                      </span>
                    </>
                  )}
                </div>
                <h3 className="text-sm font-bold text-[var(--erp-text)]">
                  {isHi ? 'एडमिन / बिलर द्वारा सौंपा गया KYC अनुरोध' : 'Assigned Shop KYC Request'}
                </h3>
                <p className={`text-xs font-bold ${getKycRequestStatusMeta(activeKycRequest.status).tone}`}>
                  {isHi ? 'स्थिति: ' : 'Status: '}
                  {isHi
                    ? getKycRequestStatusMeta(activeKycRequest.status).labelHi
                    : getKycRequestStatusMeta(activeKycRequest.status).labelEn}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeKycRequest.status === 'KYC_REQUESTED' && (
                  <button
                    type="button"
                    disabled={kycProgressBusy}
                    onClick={async () => {
                      setKycProgressBusy(true);
                      const res = await markKycRequestInProgress(activeKycRequest.id);
                      setKycProgressBusy(false);
                      if (res.success) {
                        notify(isHi ? 'KYC कार्य "In Progress" के रूप में चिह्नित हो गया।' : 'KYC request marked In Progress.');
                        void loadShopProfile(true);
                      } else {
                        notify(res.error || 'Could not update KYC status', 'err');
                      }
                    }}
                    className="min-h-[42px] px-4 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-text)] text-xs font-bold cursor-pointer"
                  >
                    {kycProgressBusy ? 'Updating...' : isHi ? 'कार्य प्रारंभ (In Progress)' : 'Mark In Progress'}
                  </button>
                )}
                {['KYC_REQUESTED', 'IN_PROGRESS', 'REJECTED_CORRECTION_REQUIRED'].includes(
                  activeKycRequest.status
                ) && (
                  <button
                    type="button"
                    onClick={() => setShowShopKycModal(true)}
                    className="min-h-[42px] px-4 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>
                      {activeKycRequest.status === 'REJECTED_CORRECTION_REQUIRED'
                        ? isHi
                          ? 'सुधार कर KYC पुनः सबमिट करें'
                          : 'Correct & Resubmit KYC'
                        : isHi
                        ? 'KYC भरें व सबमिट करें'
                        : 'Fill & Submit KYC'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="p-3 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)] space-y-1">
                <div className="text-[11px] text-[var(--erp-muted)]">
                  {isHi ? 'अनुरोधकर्ता व कारण' : 'Requested By & Reason'}
                </div>
                <div className="font-bold text-[var(--erp-text)]">
                  {activeKycRequest.requestedByName} ({activeKycRequest.requestedByRole}) ·{' '}
                  {formatDateShort(activeKycRequest.createdAt)}
                </div>
                <div className="text-[var(--erp-text)]">{activeKycRequest.reason}</div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)] space-y-1">
                <div className="text-[11px] text-[var(--erp-muted)]">
                  {isHi ? 'आवश्यक दस्तावेज़ व जानकारी' : 'Required Documents & Shop Info'}
                </div>
                <div className="font-semibold text-[var(--erp-text)]">
                  {activeKycRequest.requiredDocs.length > 0
                    ? activeKycRequest.requiredDocs.map((d) => d.replace(/_/g, ' ')).join(', ')
                    : 'Standard Shop KYC Documents'}
                </div>
                {activeKycRequest.requiredFields.length > 0 && (
                  <div className="text-[11px] text-[var(--erp-muted)]">
                    Fields: {activeKycRequest.requiredFields.join(', ')}
                  </div>
                )}
              </div>
            </div>

            {activeKycRequest.status === 'REJECTED_CORRECTION_REQUIRED' &&
              activeKycRequest.reviewRemarks && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-rose-800 dark:text-rose-200 font-semibold flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p>{isHi ? 'सुधार / अस्वीकृति कारण:' : 'Correction / Rejection Reason:'}</p>
                    <p className="font-normal mt-0.5">{activeKycRequest.reviewRemarks}</p>
                  </div>
                </div>
              )}

            {activeKycRequest.status === 'APPROVED' && (
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2.5 text-emerald-800 dark:text-emerald-200 font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {isHi ? 'यह KYC अनुरोध स्वीकृत हो चुका है।' : 'This KYC request has been verified and approved.'}
                  {activeKycRequest.reviewedByName ? ` (${activeKycRequest.reviewedByName})` : ''}
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="p-3 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)]">
                <div className="text-[var(--erp-muted)]">Current Official GPS</div>
                <div className="font-bold tabular-nums mt-0.5">
                  {shop.lat && shop.lng ? `${shop.lat.toFixed(5)}, ${shop.lng.toFixed(5)}` : 'Not captured yet'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)]">
                <div className="text-[var(--erp-muted)]">Encrypted KYC Documents on File</div>
                <div className="font-bold mt-0.5">{(shop.kycDocuments || []).length} document(s)</div>
              </div>
            </div>

            {activeKycRequest.submissions.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-[var(--erp-border)]">
                <div className="text-xs font-bold">
                  {isHi ? 'सबमिशन इतिहास' : 'KYC Submission History'} ({activeKycRequest.submissions.length})
                </div>
                {activeKycRequest.submissions.map((sub) => (
                  <div
                    key={sub.id}
                    className="p-2.5 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)] flex flex-wrap justify-between gap-2"
                  >
                    <span>
                      {sub.submittedByName} · {sub.proposedPhotos.length} photo(s) · {sub.uploadedDocIds.length} doc(s)
                      {sub.remarks ? ` · ${sub.remarks}` : ''}
                    </span>
                    <span className="text-[var(--erp-muted)] tabular-nums">{formatDateShort(sub.submittedAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PRODUCT ISSUES TAB */}
      {activeTab === 'PRODUCT_ISSUES' && (
        <div className="space-y-4 text-xs">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!quickIssueDesc.trim()) return;
              setQuickIssueSaving(true);
              const prod = products.find((p) => p.id === quickIssueProductId);
              const res = await submitShopProductIssue({
                retailerId: shop.id,
                productId: prod?.id,
                productName: prod?.name || 'General Product',
                issueType: quickIssueType,
                quantityAffected: quickIssueQty,
                description: quickIssueDesc.trim(),
              });
              setQuickIssueSaving(false);
              if (res.success) {
                setQuickIssueDesc('');
                setQuickIssueQty(1);
                notify(isHi ? 'उत्पाद समस्या रिपोर्ट सबमिट हो गई (स्टॉक/बिल पर कोई असर नहीं)।' : 'Product issue reported cleanly.');
                void loadShopProfile(true);
              } else {
                notify(res.error || 'Failed to submit product issue', 'err');
              }
            }}
            className="mi-card p-4 space-y-3"
          >
            <h3 className="text-sm font-bold">
              {isHi ? 'नया उत्पाद समस्या रिपोर्ट दर्ज करें' : 'Report New Product Issue (This Shop)'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                value={quickIssueProductId}
                onChange={(e) => setQuickIssueProductId(e.target.value)}
                className="mi-input"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select
                value={quickIssueType}
                onChange={(e) => setQuickIssueType(e.target.value as ShopProductIssueType)}
                className="mi-input font-semibold"
              >
                <option value="DAMAGED_ITEM">Damaged Item</option>
                <option value="QUALITY_PROBLEM">Quality Problem</option>
                <option value="WRONG_PRODUCT">Wrong Product</option>
                <option value="SHORT_QUANTITY">Short Quantity</option>
                <option value="EXPIRED_ITEM">Expired Item</option>
                <option value="NEAR_EXPIRY">Near Expiry</option>
                <option value="PACKAGING_PROBLEM">Packaging Problem</option>
                <option value="OTHER">Other</option>
              </select>
              <input
                type="number"
                min={1}
                value={quickIssueQty}
                onChange={(e) => setQuickIssueQty(Math.max(1, Number(e.target.value) || 1))}
                placeholder="Qty"
                className="mi-input"
              />
            </div>
            <input
              type="text"
              required
              value={quickIssueDesc}
              onChange={(e) => setQuickIssueDesc(e.target.value)}
              placeholder={isHi ? 'समस्या का विवरण लिखें...' : 'Describe the product issue...'}
              className="mi-input w-full"
            />
            <button
              type="submit"
              disabled={quickIssueSaving}
              className="mi-btn-primary min-h-[42px] px-4 text-xs"
            >
              {quickIssueSaving ? 'Saving...' : isHi ? 'समस्या सबमिट करें' : 'Submit Product Issue'}
            </button>
          </form>

          <div className="mi-card p-4 space-y-2.5">
            <h3 className="text-sm font-bold">Product Issue Reports ({shopProductIssuesList.length})</h3>
            {shopProductIssuesList.length === 0 ? (
              <p className="text-xs text-[var(--erp-muted)]">No product issues reported for this shop.</p>
            ) : (
              shopProductIssuesList.map((iss) => (
                <div key={iss.id} className="p-3 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)] text-xs space-y-1">
                  <div className="flex justify-between gap-2 font-bold">
                    <span>{iss.productName} ({iss.quantityAffected} {iss.unit || 'Pcs'})</span>
                    <span>{iss.status.replace(/_/g, ' ')}</span>
                  </div>
                  <div>{iss.issueType.replace(/_/g, ' ')} · {iss.description}</div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* EXPIRY REPORTS TAB */}
      {activeTab === 'EXPIRY_REPORTS' && (
        <div className="space-y-4 text-xs">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!quickExpDate) return;
              setQuickExpSaving(true);
              const prod = products.find((p) => p.id === quickExpProductId);
              const res = await submitShopExpiryReport({
                retailerId: shop.id,
                items: [
                  {
                    productId: prod?.id,
                    productName: prod?.name || 'Product',
                    quantity: quickExpQty,
                    batchNumber: quickExpBatch.trim() || undefined,
                    expiryDate: quickExpDate,
                  },
                ],
                remarks: 'Logged from Shop Details',
              });
              setQuickExpSaving(false);
              if (res.success) {
                setQuickExpBatch('');
                setQuickExpQty(1);
                notify(isHi ? 'एक्सपायरी रिपोर्ट दर्ज हो गई (स्टॉक/बिल पर कोई असर नहीं)।' : 'Expiry report submitted cleanly.');
                void loadShopProfile(true);
              } else {
                notify(res.error || 'Failed to submit expiry report', 'err');
              }
            }}
            className="mi-card p-4 space-y-3"
          >
            <h3 className="text-sm font-bold">
              {isHi ? 'नया एक्सपायरी / नियर-एक्सपायरी रिपोर्ट जोड़ें' : 'Log Expiry / Near-Expiry Item (This Shop)'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <select
                value={quickExpProductId}
                onChange={(e) => setQuickExpProductId(e.target.value)}
                className="mi-input"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                value={quickExpQty}
                onChange={(e) => setQuickExpQty(Math.max(1, Number(e.target.value) || 1))}
                placeholder="Qty"
                className="mi-input"
              />
              <input
                type="text"
                value={quickExpBatch}
                onChange={(e) => setQuickExpBatch(e.target.value)}
                placeholder="Batch No (Optional)"
                className="mi-input"
              />
              <input
                type="date"
                required
                value={quickExpDate}
                onChange={(e) => setQuickExpDate(e.target.value)}
                className="mi-input"
              />
            </div>
            <button
              type="submit"
              disabled={quickExpSaving}
              className="mi-btn-primary min-h-[42px] px-4 text-xs"
            >
              {quickExpSaving ? 'Saving...' : isHi ? 'एक्सपायरी रिपोर्ट सबमिट करें' : 'Submit Expiry Report'}
            </button>
          </form>

          <div className="mi-card p-4 space-y-2.5">
            <h3 className="text-sm font-bold">Expiry / Near Expiry Reports ({shopExpiryReportsList.length})</h3>
            {shopExpiryReportsList.length === 0 ? (
              <p className="text-xs text-[var(--erp-muted)]">No expiry reports recorded for this shop.</p>
            ) : (
              shopExpiryReportsList.map((rep) => (
                <div key={rep.id} className="p-3 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)] text-xs space-y-1">
                  <div className="flex justify-between font-bold">
                    <span>{formatDateShort(rep.createdAt)} · {rep.items.length} item(s)</span>
                    <span>{rep.status.replace(/_/g, ' ')}</span>
                  </div>
                  {rep.items.map((it) => (
                    <div key={it.id} className="flex justify-between">
                      <span>{it.productName} (Qty {it.quantity})</span>
                      <span className="font-semibold">Exp {it.expiryDate} ({it.expiryStatus})</span>
                    </div>
                  ))}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Assigned Shop KYC Modal (STRICTLY gated on showKycTab + activeKycRequest) */}
      {showShopKycModal && showKycTab && activeKycRequest && (
        <SalesmanShopKycModal
          shop={shop}
          kycRequest={activeKycRequest}
          onClose={() => setShowShopKycModal(false)}
          onSubmitted={(msg) => {
            notify(msg);
            void loadShopProfile(true);
          }}
        />
      )}

      {/* Read-Only Handwritten Photo Order Viewer */}
      {viewingPhotoOrder && (
        <PhotoOrderViewerModal
          order={viewingPhotoOrder}
          onClose={() => setViewingPhotoOrder(null)}
        />
      )}
    </div>
  );
};

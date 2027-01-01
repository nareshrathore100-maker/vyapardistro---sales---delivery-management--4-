import React, { useMemo, useState } from 'react';
import {
  Search,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  FileText,
  Edit3,
  RotateCcw,
  Truck,
  X,
  ArrowRightLeft,
  AlertTriangle,
  MessageSquare,
  Package,
  Image as ImageIcon,
  ChevronRight,
} from 'lucide-react';
import type { Order, VisibilityRoleFlags } from '../../types';
import { isOrderLockedForCreatorEdit } from '../common/OrderLockUtils';
import { type ShopkeeperOrderFilter, formatInr, formatShortDate } from './shopkeeperNavTypes';

interface ShopkeeperOrdersViewProps {
  language: 'hi' | 'en';
  isEasyMode: boolean;
  orders: Order[];
  discussionOrderIds: Set<string>;
  activeFilter: ShopkeeperOrderFilter;
  onChangeFilter: (f: ShopkeeperOrderFilter) => void;
  selectedOrderForDetail: Order | null;
  onSelectOrderDetail: (order: Order | null) => void;
  onEditOrder: (order: Order) => void;
  onConvertPhotoOrder: (order: Order) => void;
  onRepeatOrder: (order: Order) => void;
  onOpenInvoice: (order: Order) => void;
  onOpenDeliveryProof: (order: Order) => void;
  onOpenPhotoOrderModal: () => void;
  onRaiseDeliveryQuery: (order: Order, expired48h: boolean) => void;
  shopVisFlags: VisibilityRoleFlags;
}

interface TimelineStage {
  key: string;
  labelEn: string;
  labelHi: string;
  done: boolean;
  current: boolean;
  timestamp?: string;
}

function getOrderStageIndex(order: Order): number {
  if (order.status === 'DELIVERED' || order.status === 'PARTIALLY_DELIVERED') return 6;
  if (order.status === 'OUT_FOR_DELIVERY') return 5;
  if (order.status === 'DELIVERY_SCHEDULED' || Boolean(order.deliveryBoyId)) return 4;
  if (order.status === 'BILLED_DISPATCHED' || Boolean(order.busyInvoiceNumber)) return 3;
  if (
    order.status === 'PACKED' ||
    order.status === 'BILLING_IN_PROGRESS' ||
    order.packingLockStatus === 'COMPLETED' ||
    Boolean(order.packingCompletedAt)
  ) {
    return 2;
  }
  if (
    order.status === 'PACKING_IN_PROGRESS' ||
    order.status === 'PACKING_CORRECTION_PENDING' ||
    order.packingLockStatus === 'LOCKED' ||
    Boolean(order.packingStartedAt) ||
    Boolean(order.assignedPackerId)
  ) {
    return 1;
  }
  return 0;
}

function buildOrderTimeline(order: Order): TimelineStage[] {
  const stageIdx = getOrderStageIndex(order);
  const stages: Array<{ key: string; labelEn: string; labelHi: string; ts?: string }> = [
    { key: 'placed', labelEn: 'Order Placed', labelHi: 'ऑर्डर दर्ज हुआ', ts: order.createdAt },
    { key: 'packing_start', labelEn: 'Packing Started', labelHi: 'पैकिंग शुरू', ts: order.packingStartedAt },
    {
      key: 'packing_done',
      labelEn: 'Packing Completed',
      labelHi: 'पैकिंग पूर्ण',
      ts: order.packingCompletedAt || order.packedAt,
    },
    {
      key: 'billed',
      labelEn: 'Bill Generated',
      labelHi: 'बिल तैयार हुआ',
      ts: order.billingCompletedAt || order.busyBilledDate || order.busyInvoiceDate,
    },
    {
      key: 'delivery_assigned',
      labelEn: 'Delivery Assigned',
      labelHi: 'डिलीवरी असाइन हुई',
      ts: order.actualDispatchDate || order.expectedDispatchDate,
    },
    {
      key: 'out_for_delivery',
      labelEn: 'Out for Delivery',
      labelHi: 'डिलीवरी के लिए निकला',
      ts: order.deliveryStartedAt,
    },
    { key: 'delivered', labelEn: 'Delivered', labelHi: 'डिलीवरी पूर्ण', ts: order.deliveredAt },
  ];

  return stages.map((st, idx) => ({
    key: st.key,
    labelEn: st.labelEn,
    labelHi: st.labelHi,
    done: idx <= stageIdx,
    current: idx === stageIdx,
    timestamp: idx <= stageIdx ? st.ts : undefined,
  }));
}

function getOrderStatusDisplay(order: Order, isHi: boolean): { text: string; colorClass: string } {
  if (order.status === 'CANCELLED') {
    return { text: isHi ? 'रद्द' : 'Cancelled', colorClass: 'text-[#BE123C] dark:text-[#FB7185]' };
  }
  if (order.status === 'DELIVERED') {
    return { text: isHi ? 'डिलीवर हुआ' : 'Delivered', colorClass: 'text-[#047857] dark:text-[#34D399]' };
  }
  if (order.status === 'PARTIALLY_DELIVERED') {
    return { text: isHi ? 'आंशिक डिलीवर' : 'Partially Delivered', colorClass: 'text-[#5A3828] dark:text-[#2DD4BF]' };
  }
  if (order.status === 'OUT_FOR_DELIVERY') {
    return { text: isHi ? 'डिलीवरी रास्ते में' : 'Out for Delivery', colorClass: 'text-[#5A3828] dark:text-[#2DD4BF]' };
  }
  if (order.status === 'DELIVERY_SCHEDULED') {
    return { text: isHi ? 'डिलीवरी के लिए तैयार' : 'Ready for Delivery', colorClass: 'text-[#0369A1] dark:text-[#38BDF8]' };
  }
  if (order.status === 'BILLED_DISPATCHED' || order.status === 'BILLING_IN_PROGRESS') {
    return { text: isHi ? 'बिल तैयार' : 'Bill Generated', colorClass: 'text-[#3B241B] dark:text-[#60A5FA]' };
  }
  if (order.status === 'PACKED') {
    return { text: isHi ? 'पैक हो गया' : 'Packed', colorClass: 'text-[#5A3828] dark:text-[#2DD4BF]' };
  }
  if (order.status === 'PACKING_IN_PROGRESS' || order.status === 'PACKING_CORRECTION_PENDING') {
    return { text: isHi ? 'पैकिंग चल रही है' : 'Packing In Progress', colorClass: 'text-[#3B241B] dark:text-[#60A5FA]' };
  }
  if (order.orderMode === 'PHOTO' && order.items.length === 0) {
    return { text: isHi ? 'फोटो ऑर्डर लंबित' : 'Image Order Pending', colorClass: 'text-[#B45309] dark:text-[#FBBF24]' };
  }
  return { text: isHi ? 'लंबित' : 'Pending', colorClass: 'text-[#B45309] dark:text-[#FBBF24]' };
}

function getDeliveryQueryWindow(order: Order): { eligible: boolean; expired: boolean; hoursLeft: number } {
  if (order.status !== 'DELIVERED' && order.status !== 'PARTIALLY_DELIVERED') {
    return { eligible: false, expired: false, hoursLeft: 0 };
  }
  const refIso = order.deliveredAt || order.createdAt;
  const elapsedMs = Date.now() - Date.parse(refIso);
  const hours = elapsedMs / (1000 * 60 * 60);
  if (hours <= 48) {
    return { eligible: true, expired: false, hoursLeft: Math.max(1, Math.ceil(48 - hours)) };
  }
  return { eligible: false, expired: true, hoursLeft: 0 };
}

function getAttachedPhotoUrl(order: Order): string | undefined {
  return order.photoPages?.[0]?.imageDataUrl || order.originalPhotoPages?.[0]?.imageDataUrl;
}

export const ShopkeeperOrdersView: React.FC<ShopkeeperOrdersViewProps> = ({
  language,
  isEasyMode,
  orders,
  discussionOrderIds,
  activeFilter,
  onChangeFilter,
  selectedOrderForDetail,
  onSelectOrderDetail,
  onEditOrder,
  onConvertPhotoOrder,
  onRepeatOrder,
  onOpenInvoice,
  onOpenDeliveryProof,
  onOpenPhotoOrderModal,
  onRaiseDeliveryQuery,
  shopVisFlags,
}) => {
  const isHi = language === 'hi';
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  const visibleOrders = useMemo(
    () =>
      orders
        .filter((o) => !o.isMergedChild)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    [orders]
  );

  const filterTabs: Array<{ id: ShopkeeperOrderFilter; label: string }> = isEasyMode
    ? [
        { id: 'ALL', label: isHi ? 'सभी ऑर्डर' : 'All Orders' },
        { id: 'PENDING', label: isHi ? 'लंबित' : 'Pending' },
        { id: 'PACKING', label: isHi ? 'पैकिंग' : 'Packing' },
        { id: 'OUT_FOR_DELIVERY', label: isHi ? 'रास्ते में' : 'Out for Delivery' },
        { id: 'DELIVERED', label: isHi ? 'डिलीवर हुए' : 'Delivered' },
        { id: 'IMAGE_ORDERS', label: isHi ? 'फोटो ऑर्डर' : 'Image Orders' },
      ]
    : [
        { id: 'ALL', label: isHi ? 'सभी' : 'All Orders' },
        { id: 'PENDING', label: isHi ? 'लंबित' : 'Pending' },
        { id: 'PACKING', label: isHi ? 'पैकिंग' : 'Packing' },
        { id: 'PACKED', label: isHi ? 'पैक' : 'Packed' },
        { id: 'BILLED', label: isHi ? 'बिल तैयार' : 'Bill Generated' },
        { id: 'READY_FOR_DELIVERY', label: isHi ? 'डिस्पैच तैयार' : 'Ready for Delivery' },
        { id: 'OUT_FOR_DELIVERY', label: isHi ? 'रास्ते में' : 'Out for Delivery' },
        { id: 'DELIVERED', label: isHi ? 'डिलीवर्ड' : 'Delivered' },
        { id: 'CANCELLED', label: isHi ? 'रद्द' : 'Cancelled' },
        { id: 'IMAGE_ORDERS', label: isHi ? 'फोटो ऑर्डर' : 'Image Orders' },
      ];

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleOrders.filter((o) => {
      if (
        activeFilter === 'PENDING' &&
        !['PENDING_APPROVAL', 'APPROVED', 'PENDING_PACKING', 'PENDING_BILLING'].includes(o.status)
      ) {
        return false;
      }
      if (
        activeFilter === 'PACKING' &&
        !(o.status === 'PACKING_IN_PROGRESS' || o.status === 'PACKING_CORRECTION_PENDING')
      ) {
        return false;
      }
      if (activeFilter === 'PACKED' && o.status !== 'PACKED') {
        return false;
      }
      if (
        activeFilter === 'BILLED' &&
        !(o.status === 'BILLED_DISPATCHED' || o.status === 'BILLING_IN_PROGRESS' || Boolean(o.busyInvoiceNumber))
      ) {
        return false;
      }
      if (
        activeFilter === 'READY_FOR_DELIVERY' &&
        !(o.status === 'DELIVERY_SCHEDULED' || o.status === 'BILLED_DISPATCHED')
      ) {
        return false;
      }
      if (activeFilter === 'OUT_FOR_DELIVERY' && o.status !== 'OUT_FOR_DELIVERY') {
        return false;
      }
      if (activeFilter === 'DELIVERED' && !(o.status === 'DELIVERED' || o.status === 'PARTIALLY_DELIVERED')) {
        return false;
      }
      if (activeFilter === 'CANCELLED' && o.status !== 'CANCELLED') {
        return false;
      }
      if (
        activeFilter === 'IMAGE_ORDERS' &&
        !(o.orderMode === 'PHOTO' || Boolean(getAttachedPhotoUrl(o)) || Boolean(o.convertedFromPhotoOrder))
      ) {
        return false;
      }
      if (activeFilter === 'DISCUSSIONS' && !discussionOrderIds.has(o.id)) {
        return false;
      }
      if (dateFilter && !(o.createdAt || '').startsWith(dateFilter)) {
        return false;
      }
      if (q) {
        const hay = `${o.orderNumber} ${o.busyInvoiceNumber || ''} ${o.items.map((i) => i.productName).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [visibleOrders, activeFilter, dateFilter, searchQuery, discussionOrderIds]);

  const canConvertPhoto = (order: Order) => {
    if (order.orderMode !== 'PHOTO') return false;
    if (order.convertedFromPhotoOrder || order.items.length > 0) return false;
    if (['CANCELLED', 'DELIVERED', 'OUT_FOR_DELIVERY', 'BILLED_DISPATCHED', 'PACKED'].includes(order.status)) {
      return false;
    }
    const today = new Date().toISOString().slice(0, 10);
    return (order.createdAt || '').slice(0, 10) === today && !order.nextDayProcessing;
  };

  return (
    <div className="space-y-4">
      {/* Header & Filters */}
      <div className="bg-white dark:bg-[#0F1D32] border border-[#E5D8C8] dark:border-[#4A3124] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-[#3B241B] dark:text-white">
              {isHi ? 'मेरे ऑर्डर एवं लाइव ट्रैकिंग' : 'My Orders & Live Tracking'}
            </h1>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
              {filteredOrders.length} {isHi ? 'ऑर्डर दिखाए जा रहे हैं' : 'orders shown'} ·{' '}
              {isHi ? 'ऑर्डर पर क्लिक करके 7-चरणीय ट्रैकिंग देखें' : 'Tap any order to see full 7-stage progress'}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenPhotoOrderModal}
            className="h-10 px-4 rounded-xl bg-[#C9A06A] hover:bg-[#B38A54] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            <Camera className="w-4 h-4" />
            <span>{isHi ? 'नया फोटो ऑर्डर' : 'Upload Order Photo'}</span>
          </button>
        </div>

        {/* Search & Date */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-8 relative">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isHi ? 'ऑर्डर नंबर, बिल नंबर या प्रोडक्ट खोजें...' : 'Search by Order #, Invoice # or product...'}
              className="w-full h-10 pl-10 pr-8 rounded-xl bg-[#F8FAFC] dark:bg-[#3B241B] border border-[#CBD5E1] dark:border-[#243957] text-xs sm:text-sm text-[#3B241B] dark:text-white focus:outline-none focus:border-[#3B241B]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B] cursor-pointer"
                aria-label="Clear"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="sm:col-span-4 relative">
            <Calendar className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label="Filter by date"
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#F8FAFC] dark:bg-[#3B241B] border border-[#CBD5E1] dark:border-[#243957] text-xs text-[#3B241B] dark:text-white focus:outline-none focus:border-[#3B241B]"
            />
          </div>
        </div>

        {/* Status Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {filterTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeFilter(tab.id)}
              className={`h-9 px-3 rounded-lg text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
                activeFilter === tab.id
                  ? 'bg-[#3B241B] text-white dark:bg-[#3B241B]'
                  : 'bg-[#EEE5DA] dark:bg-[#3B241B] text-[#475569] dark:text-[#CBD5E1] hover:text-[#3B241B] dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Orders List */}
      {filteredOrders.length === 0 ? (
        <div className="bg-white dark:bg-[#0F1D32] border border-[#E5D8C8] dark:border-[#4A3124] rounded-2xl p-10 text-center space-y-2">
          <Package className="w-10 h-10 text-[#94A3B8] mx-auto" />
          <p className="text-sm font-bold text-[#3B241B] dark:text-white">
            {isHi ? 'इस श्रेणी में कोई ऑर्डर नहीं मिला' : 'No orders found in this filter'}
          </p>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
            {isHi ? 'कृपया अन्य फ़िल्टर चुनें या तारीख हटाएँ।' : 'Try selecting All Orders or clearing the date filter.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredOrders.map((ord) => {
            const st = getOrderStatusDisplay(ord, isHi);
            const isEditLocked = isOrderLockedForCreatorEdit(ord);
            const canEdit = !isEditLocked && ord.items.length > 0 && ord.status !== 'CANCELLED';
            const convertible = canConvertPhoto(ord);
            const hasBill = Boolean(ord.busyInvoiceNumber || ord.invoicePdfUrl);
            const hasDeliveryProof = Boolean(
              ord.deliveryGoodsPhoto || ord.acknowledgementPhoto || ord.status === 'DELIVERED'
            );
            const sourceLabel =
              ord.orderMode === 'PHOTO' || ord.convertedFromPhotoOrder
                ? isHi
                  ? 'फोटो ऑर्डर'
                  : 'Image Order'
                : ord.placedByRole === 'SALESMAN'
                ? isHi
                  ? 'सेल्समैन द्वारा'
                  : 'Via Salesman'
                : isHi
                ? 'स्वयं ऑर्डर'
                : 'Self Order';

            return (
              <article
                key={ord.id}
                className="bg-white dark:bg-[#0F1D32] border border-[#E5D8C8] dark:border-[#4A3124] rounded-2xl p-4 sm:p-5 transition-colors hover:border-[#CBD5E1] dark:hover:border-[#2C466B]"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onSelectOrderDetail(ord)}
                    className="text-left min-w-0 flex-1 cursor-pointer group"
                  >
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <h3 className="text-sm sm:text-base font-bold text-[#3B241B] dark:text-white group-hover:text-[#3B241B] dark:group-hover:text-[#60A5FA]">
                        {ord.orderNumber}
                      </h3>
                      <span className={`text-xs font-bold ${st.colorClass}`}>{st.text}</span>
                      {ord.busyInvoiceNumber && (
                        <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                          · {isHi ? 'बिल:' : 'Bill:'} {ord.busyInvoiceNumber}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
                      {formatShortDate(ord.createdAt, language)} · {sourceLabel} ·{' '}
                      {ord.items.length > 0
                        ? `${ord.items.length} ${isHi ? 'आइटम' : 'items'} (${ord.items.reduce((s, i) => s + (i.quantity || 0), 0)} ${
                            isHi ? 'मात्रा' : 'qty'
                          })`
                        : isHi
                        ? 'हस्तलिखित पर्ची फोटो संलग्न'
                        : 'Handwritten order image attached'}
                      {ord.busyInvoiceAmount && ord.busyInvoiceAmount > 0
                        ? ` · ${isHi ? 'बिल राशि' : 'Bill Amt'}: ${formatInr(ord.busyInvoiceAmount)}`
                        : ''}
                    </p>
                    {ord.deliveryOtp && ord.status === 'OUT_FOR_DELIVERY' && !ord.deliveryOtpVerified && (
                      <p className="text-xs font-bold text-[#047857] dark:text-[#34D399] mt-1.5">
                        {isHi ? 'डिलीवरी OTP:' : 'Delivery OTP:'} {ord.deliveryOtp}
                      </p>
                    )}
                  </button>

                  {/* Contextual Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectOrderDetail(ord)}
                      className="h-9 px-3 rounded-lg bg-[#EEE5DA] dark:bg-[#3B241B] text-xs font-semibold text-[#3B241B] dark:text-white inline-flex items-center gap-1 hover:bg-[#E5D8C8] dark:hover:bg-[#1B3152] cursor-pointer"
                    >
                      <span>{isHi ? 'ट्रैक करें' : 'Track'}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>

                    {convertible && (
                      <button
                        type="button"
                        onClick={() => onConvertPhotoOrder(ord)}
                        className="h-9 px-3 rounded-lg bg-[#C9A06A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" />
                        <span>{isHi ? 'सेल्स ऑर्डर बनाएँ' : 'Convert to Sales Order'}</span>
                      </button>
                    )}

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => onEditOrder(ord)}
                        className="h-9 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#243957] text-xs font-semibold text-[#3B241B] dark:text-white inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>{isHi ? 'बदलें' : 'Edit'}</span>
                      </button>
                    )}

                    {hasBill && (
                      <button
                        type="button"
                        onClick={() => onOpenInvoice(ord)}
                        className="h-9 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#243957] text-xs font-semibold text-[#3B241B] dark:text-[#60A5FA] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>{isHi ? 'बिल' : 'Bill'}</span>
                      </button>
                    )}

                    {ord.items.length > 0 && ord.status !== 'CANCELLED' && (
                      <button
                        type="button"
                        onClick={() => onRepeatOrder(ord)}
                        className="h-9 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#243957] text-xs font-semibold text-[#475569] dark:text-[#CBD5E1] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{isHi ? 'दोहराएँ' : 'Repeat'}</span>
                      </button>
                    )}

                    {hasDeliveryProof && ord.status === 'DELIVERED' && (
                      <button
                        type="button"
                        onClick={() => onOpenDeliveryProof(ord)}
                        className="h-9 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#243957] text-xs font-semibold text-[#5A3828] dark:text-[#2DD4BF] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>{isHi ? 'डिलीवरी प्रूफ' : 'Proof'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Order Detail & 7-Stage Visual Progress Timeline Modal */}
      {selectedOrderForDetail && (() => {
        const ord = selectedOrderForDetail;
        const timeline = buildOrderTimeline(ord);
        const st = getOrderStatusDisplay(ord, isHi);
        const isCancelled = ord.status === 'CANCELLED';
        const queryWindow = getDeliveryQueryWindow(ord);
        const isEditLocked = isOrderLockedForCreatorEdit(ord);
        const attachedPhoto = getAttachedPhotoUrl(ord);

        return (
          <div className="fixed inset-0 z-50 bg-[#1A120E]/65 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4">
            <div className="w-full sm:max-w-2xl max-h-[90vh] bg-white dark:bg-[#0F1D32] rounded-t-2xl sm:rounded-2xl border border-[#E5D8C8] dark:border-[#4A3124] flex flex-col overflow-hidden shadow-2xl">
              {/* Header */}
              <div className="px-5 py-4 border-b border-[#E5D8C8] dark:border-[#4A3124] flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-base sm:text-lg font-bold text-[#3B241B] dark:text-white">
                      {ord.orderNumber}
                    </h2>
                    <span className={`text-xs font-bold ${st.colorClass}`}>{st.text}</span>
                  </div>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                    {formatShortDate(ord.createdAt, language)}
                    {ord.busyInvoiceNumber ? ` · BUSY Bill: ${ord.busyInvoiceNumber}` : ''}
                    {ord.totalNagCount ? ` · ${ord.totalNagCount} ${isHi ? 'नग/कार्टन' : 'Cartons/Nag'}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectOrderDetail(null)}
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#EEE5DA] dark:hover:bg-[#3B241B] cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                {/* 7-Stage Clean Progress Timeline */}
                {!isCancelled ? (
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8] mb-3">
                      {isHi ? 'ऑर्डर ट्रैकिंग टाइमलाइन' : 'Order Progress Timeline'}
                    </h3>
                    <ol className="space-y-3">
                      {timeline.map((stage, idx) => (
                        <li key={stage.key} className="flex items-start gap-3">
                          <div className="flex flex-col items-center">
                            <span
                              className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${
                                stage.done
                                  ? 'bg-[#C9A06A] text-white'
                                  : 'bg-[#EEE5DA] dark:bg-[#162843] text-[#94A3B8] border border-[#CBD5E1] dark:border-[#243957]'
                              }`}
                            >
                              {stage.done ? <CheckCircle2 className="w-3.5 h-3.5" /> : idx + 1}
                            </span>
                            {idx < timeline.length - 1 && (
                              <span
                                className={`w-0.5 h-4 mt-1 ${
                                  stage.done ? 'bg-[#C9A06A]/50' : 'bg-[#E5D8C8] dark:bg-[#4A3124]'
                                }`}
                              />
                            )}
                          </div>
                          <div className="min-w-0 flex-1 pt-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <p
                                className={`text-xs sm:text-sm font-semibold ${
                                  stage.done
                                    ? 'text-[#3B241B] dark:text-white'
                                    : 'text-[#94A3B8] dark:text-[#64748B]'
                                }`}
                              >
                                {isHi ? stage.labelHi : stage.labelEn}
                              </p>
                              {stage.timestamp && (
                                <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                                  {formatShortDate(stage.timestamp, language)}
                                </span>
                              )}
                            </div>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-xl bg-[#FEF2F2] dark:bg-[#3B1219] text-xs text-[#991B1B] dark:text-[#FCA5A5] flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      {isHi ? 'यह ऑर्डर रद्द कर दिया गया है।' : 'This order has been cancelled.'}
                      {ord.holdReason ? ` (${ord.holdReason})` : ''}
                    </span>
                  </div>
                )}

                {/* Attached Handwritten Order Photo (Always Preserved) */}
                {attachedPhoto && (
                  <div className="border border-[#E5D8C8] dark:border-[#4A3124] rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#3B241B] dark:text-white flex items-center gap-1.5">
                        <ImageIcon className="w-4 h-4 text-[#C9A06A]" />
                        <span>{isHi ? 'अपलोड की गई ऑर्डर पर्ची' : 'Attached Order Image'}</span>
                      </span>
                      {canConvertPhoto(ord) && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectOrderDetail(null);
                            onConvertPhotoOrder(ord);
                          }}
                          className="text-xs font-semibold text-[#C9A06A] hover:underline cursor-pointer"
                        >
                          {isHi ? 'सेल्स ऑर्डर में बदलें' : 'Convert to Sales Order'}
                        </button>
                      )}
                    </div>
                    <img
                      src={attachedPhoto}
                      alt="Order list"
                      className="w-full max-h-60 object-contain rounded-lg bg-[#F8FAFC] dark:bg-[#3B241B]"
                    />
                  </div>
                )}

                {/* Ordered Items List (Strictly respects Shopkeeper Rate Visibility) */}
                {ord.items.length > 0 && (
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8] mb-2">
                      {isHi ? `ऑर्डर आइटम (${ord.items.length})` : `Order Items (${ord.items.length})`}
                    </h3>
                    <div className="border border-[#E5D8C8] dark:border-[#4A3124] rounded-xl divide-y divide-[#EEE5DA] dark:divide-[#1A2C47]">
                      {ord.items.map((it, idx) => (
                        <div key={`${it.productId}-${idx}`} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <p className="font-semibold text-[#3B241B] dark:text-white truncate">{it.productName}</p>
                            {it.packedQuantity !== undefined && (
                              <p className="text-[11px] text-[#5A3828] dark:text-[#2DD4BF]">
                                {isHi ? `पैक मात्रा: ${it.packedQuantity}` : `Packed Qty: ${it.packedQuantity}`}
                              </p>
                            )}
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-bold text-[#3B241B] dark:text-white tabular-nums">
                              × {it.quantity}
                            </p>
                            {shopVisFlags?.showSellingRate && typeof it.rate === 'number' && it.rate > 0 && (
                              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                                {formatInr(it.rate)}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 48-Hour Post-Delivery Query Window */}
                {(ord.status === 'DELIVERED' || ord.status === 'PARTIALLY_DELIVERED') && (
                  <div className="border border-[#E5D8C8] dark:border-[#4A3124] rounded-xl p-4 bg-[#F8FAFC] dark:bg-[#3B241B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-[#3B241B] dark:text-white flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-[#3B241B] dark:text-[#60A5FA]" />
                        <span>
                          {queryWindow.eligible
                            ? isHi
                              ? `डिलीवरी क्वेरी विंडो सक्रिय (~${queryWindow.hoursLeft} घंटे शेष)`
                              : `48-Hour Delivery Query Window Open (~${queryWindow.hoursLeft}h left)`
                            : isHi
                            ? '48 घंटे की डिलीवरी क्वेरी अवधि समाप्त हो गई है'
                            : '48-Hour Delivery Query Window Has Expired'}
                        </span>
                      </p>
                      <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                        {queryWindow.eligible
                          ? isHi
                            ? 'कम सामान, डैमेज या बिल अंतर की रिपोर्ट तुरंत भेजें।'
                            : 'Report missing item, damage, or bill mismatch within 48 hours of delivery.'
                          : isHi
                          ? '48 घंटे बाद किसी विशेष सहायता के लिए आप एडमिन को सपोर्ट अनुरोध भेज सकते हैं।'
                          : 'You can still send a special Admin support request if urgent help is needed.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectOrderDetail(null);
                        onRaiseDeliveryQuery(ord, queryWindow.expired);
                      }}
                      className="h-9 px-3.5 rounded-lg bg-[#3B241B] dark:bg-[#3B241B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>
                        {queryWindow.eligible
                          ? isHi
                            ? 'डिलीवरी क्वेरी दर्ज करें'
                            : 'Submit Delivery Query'
                          : isHi
                          ? 'एडमिन से अनुरोध करें'
                          : 'Request Admin Help'}
                      </span>
                    </button>
                  </div>
                )}

                {isEditLocked && !isCancelled && ord.status !== 'DELIVERED' && (
                  <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                    {isHi
                      ? 'नोट: पैकिंग शुरू होने के बाद ऑर्डर में सीधा बदलाव लॉक हो जाता है।'
                      : 'Note: Direct order editing is locked once packing begins.'}
                  </p>
                )}
              </div>

              {/* Footer Actions */}
              <div className="px-5 py-3.5 border-t border-[#E5D8C8] dark:border-[#4A3124] bg-[#F8FAFC] dark:bg-[#291810] flex flex-wrap items-center justify-end gap-2">
                {!isEditLocked && ord.items.length > 0 && !isCancelled && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectOrderDetail(null);
                      onEditOrder(ord);
                    }}
                    className="h-10 px-4 rounded-xl border border-[#CBD5E1] dark:border-[#243957] text-xs font-semibold text-[#3B241B] dark:text-white cursor-pointer"
                  >
                    {isHi ? 'ऑर्डर बदलें' : 'Edit Order'}
                  </button>
                )}
                {ord.items.length > 0 && !isCancelled && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectOrderDetail(null);
                      onRepeatOrder(ord);
                    }}
                    className="h-10 px-4 rounded-xl bg-[#C9A06A] text-white text-xs font-semibold cursor-pointer"
                  >
                    {isHi ? 'यह ऑर्डर दोहराएँ' : 'Repeat Order'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onSelectOrderDetail(null)}
                  className="h-10 px-4 rounded-xl bg-[#3B241B] dark:bg-[#3B241B] text-white text-xs font-semibold cursor-pointer"
                >
                  {isHi ? 'बंद करें' : 'Close'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

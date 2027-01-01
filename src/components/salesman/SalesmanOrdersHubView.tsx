import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Camera,
  CheckCircle2,
  ClipboardList,
  Edit3,
  FileImage,
  Link2,
  MessageSquare,
  Minus,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Order, PhotoOrderPage, Product, Retailer } from '../../types';
import { HandwrittenPhotoOrderCapture } from '../common/HandwrittenPhotoOrderCapture';
import { PhotoOrderViewerModal } from '../common/PhotoOrderViewerModal';
import { OrderEditBeforeLockModal, isOrderLockedForCreatorEdit } from '../common/OrderLockUtils';
import { getProductFlags } from '../../utils/productVisibility';
import {
  evaluateProductVillageVisibility,
  resolveVillageContext,
} from '../../utils/villageVisibility';
import { formatDateShort, formatInr, type SalesmanOrderSubTab } from './salesmanNavTypes';

interface SalesmanOrdersHubViewProps {
  shops: Retailer[];
  assignedBeatIds: string[];
  initialSubTab?: SalesmanOrderSubTab;
  preselectedShopId?: string;
  linkedCallbackId?: string;
  onClearCallbackLink?: () => void;
  onOpenChatTab?: () => void;
}

interface CartRow {
  productId: string;
  cartons: number;
  pieces: number;
}

export const SalesmanOrdersHubView: React.FC<SalesmanOrdersHubViewProps> = ({
  shops,
  assignedBeatIds,
  initialSubTab = 'NEW_ORDER',
  preselectedShopId,
  linkedCallbackId,
  onClearCallbackLink,
  onOpenChatTab,
}) => {
  const {
    currentUser,
    products,
    companies,
    villages,
    villageVisibilityRules,
    orders,
    retailers,
    createOrder,
    submitHardBookManualOrder,
    editLockedOrder,
    completeFollowUp,
    openOrderDiscussion,
    effectiveProductVisibility,
    offlineSync,
    language,
  } = useApp();

  const isHi = language === 'hi';
  const visFlags = getProductFlags(effectiveProductVisibility);
  const canViewRates = visFlags.showSellingRate;

  const [subTab, setSubTab] = useState<SalesmanOrderSubTab>(initialSubTab);
  const [selectedShopId, setSelectedShopId] = useState<string>(preselectedShopId || shops[0]?.id || '');
  const [productSearch, setProductSearch] = useState('');
  const [cart, setCart] = useState<Record<string, CartRow>>({});
  const [orderRemarks, setOrderRemarks] = useState('');
  const [isEmergency, setIsEmergency] = useState(false);

  // Hard Book Photo Order state (ZERO OCR / AI)
  const [photoPages, setPhotoPages] = useState<PhotoOrderPage[]>([]);
  const [photoRemarks, setPhotoRemarks] = useState('');

  // Office Manual Hard Book Entry state
  const [linkedPhotoOrderId, setLinkedPhotoOrderId] = useState('');
  const [duplicateAlert, setDuplicateAlert] = useState<{
    message: string;
    duplicateOrderId: string;
    duplicateOrderNumber?: string;
    duplicateIsPhotoOrder?: boolean;
  } | null>(null);

  // Repeat Order state
  const [repeatSourceOrderId, setRepeatSourceOrderId] = useState('');
  const [repeatItems, setRepeatItems] = useState<
    Array<{
      productId: string;
      productName: string;
      included: boolean;
      quantity: number;
      unitPrice: number;
      blockedReason?: string;
    }>
  >([]);

  // Tracking & Modals
  const [trackSearch, setTrackSearch] = useState('');
  const [trackStatusFilter, setTrackStatusFilter] = useState<string>('ALL');
  const [viewingPhotoOrder, setViewingPhotoOrder] = useState<Order | null>(null);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (preselectedShopId) setSelectedShopId(preselectedShopId);
  }, [preselectedShopId]);

  const selectedShop = useMemo(
    () => shops.find((s) => s.id === selectedShopId) || retailers.find((r) => r.id === selectedShopId),
    [shops, retailers, selectedShopId]
  );

  // Strictly resolve visibility context from the SELECTED SHOP'S registered village (never the salesman's own village)
  const selectedShopVillageCtx = useMemo(
    () =>
      selectedShop
        ? resolveVillageContext(
            { villageId: selectedShop.villageId, village: selectedShop.village },
            villages
          )
        : null,
    [selectedShop, villages]
  );

  const activeProducts = useMemo<Product[]>(
    () =>
      products.filter((p) => {
        if (p.isArchived || p.isActive === false) return false;
        return evaluateProductVillageVisibility({
          product: p,
          village: selectedShopVillageCtx,
          companies,
          rules: villageVisibilityRules,
        }).visible;
      }),
    [products, selectedShopVillageCtx, companies, villageVisibilityRules]
  );

  // Prune cart items if switching to a shop whose village restricts them
  useEffect(() => {
    if (!selectedShopVillageCtx) return;
    setCart((prev) => {
      const entries = Object.entries(prev);
      if (entries.length === 0) return prev;
      const next: Record<string, CartRow> = {};
      let removedCount = 0;
      for (const [pid, row] of entries) {
        const prod = products.find((p) => p.id === pid);
        const isAllowed =
          prod &&
          evaluateProductVillageVisibility({
            product: prod,
            village: selectedShopVillageCtx,
            companies,
            rules: villageVisibilityRules,
          }).visible;
        if (isAllowed) {
          next[pid] = row;
        } else {
          removedCount += 1;
        }
      }
      if (removedCount > 0) {
        setFeedback({
          ok: false,
          text: isHi
            ? `${selectedShopVillageCtx.villageName} गाँव के दृश्यता नियमों के कारण ${removedCount} प्रतिबंधित आइटम कार्ट से हटा दिए गए।`
            : `Removed ${removedCount} item(s) from cart that are hidden in ${selectedShopVillageCtx.villageName}.`,
        });
        return next;
      }
      return prev;
    });
  }, [selectedShopVillageCtx, products, companies, villageVisibilityRules, isHi]);

  const isOutsideBeat = useMemo(() => {
    if (!selectedShop) return false;
    if (assignedBeatIds.length === 0) return false;
    return !selectedShop.beatId || !assignedBeatIds.includes(selectedShop.beatId);
  }, [selectedShop, assignedBeatIds]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return activeProducts.slice(0, 60);
    return activeProducts
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.company || '').toLowerCase().includes(q) ||
          (p.brand || '').toLowerCase().includes(q) ||
          (p.productCode || '').toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q)
      )
      .slice(0, 60);
  }, [activeProducts, productSearch]);

  const getProductRate = (p: Product) => Number(p.sellingRate ?? p.ratePerUnit ?? p.mrp ?? 0);

  const cartList = useMemo(() => {
    return Object.values(cart)
      .map((row) => {
        const product = activeProducts.find((p) => p.id === row.productId);
        if (!product) return null;
        const ppc = Math.max(1, product.casePack || 1);
        const totalQty = row.cartons * ppc + row.pieces;
        if (totalQty <= 0) return null;
        const rate = getProductRate(product);
        return {
          ...row,
          product,
          rate,
          totalQty,
          lineTotal: totalQty * rate,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [cart, activeProducts]);

  const cartGrandTotal = useMemo(
    () => cartList.reduce((acc, item) => acc + item.lineTotal, 0),
    [cartList]
  );

  const todayStr = new Date().toISOString().slice(0, 10);

  // Today's unlinked Hard Book Photo Orders for the selected shop (for Office Manual Entry linking)
  const unlinkedPhotoOrdersForShop = useMemo(() => {
    if (!selectedShopId) return [];
    return orders.filter(
      (o) =>
        o.retailerId === selectedShopId &&
        o.status !== 'CANCELLED' &&
        (o.orderMode === 'PHOTO' || (o.photoPages && o.photoPages.length > 0)) &&
        o.items.length === 0 &&
        o.createdAt.slice(0, 10) === todayStr
    );
  }, [orders, selectedShopId, todayStr]);

  // Past orders for Repeat Order
  const shopPastOrders = useMemo(() => {
    if (!selectedShopId) return [];
    return orders
      .filter((o) => o.retailerId === selectedShopId && o.status !== 'CANCELLED' && o.items.length > 0)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 15);
  }, [orders, selectedShopId]);

  const myOrders = useMemo(() => {
    const q = trackSearch.trim().toLowerCase();
    return orders
      .filter((o) => o.salesmanId === currentUser.id)
      .filter((o) => (trackStatusFilter === 'ALL' ? true : o.status === trackStatusFilter))
      .filter((o) => {
        if (!q) return true;
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          o.retailerName.toLowerCase().includes(q) ||
          (o.busyInvoiceNumber || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [orders, currentUser.id, trackSearch, trackStatusFilter]);

  const setCartQty = (productId: string, field: 'cartons' | 'pieces', value: number) => {
    const safeVal = Math.max(0, Math.floor(value || 0));
    setCart((prev) => {
      const existing = prev[productId] || { productId, cartons: 0, pieces: 0 };
      const next = { ...existing, [field]: safeVal };
      if (next.cartons === 0 && next.pieces === 0) {
        const clone = { ...prev };
        delete clone[productId];
        return clone;
      }
      return { ...prev, [productId]: next };
    });
  };

  // 1. Submit Normal / Quick Order (or Save Offline Draft)
  const handleSubmitNormalOrder = async () => {
    setFeedback(null);
    if (!selectedShop) {
      setFeedback({ ok: false, text: isHi ? 'कृपया दुकान चुनें।' : 'Please select a shop first.' });
      return;
    }
    if (cartList.length === 0) {
      setFeedback({ ok: false, text: isHi ? 'कम से कम एक उत्पाद चुनें।' : 'Please add at least one product.' });
      return;
    }

    // If offline, save directly into IndexedDB Offline Order Drafts!
    if (!offlineSync.isOnline) {
      await offlineSync.saveOfflineDraft({
        retailerId: selectedShop.id,
        retailerName: selectedShop.shopName,
        village: selectedShop.village,
        source: 'SALESMAN',
        paymentType: 'CREDIT',
        deliveryNotes: `${isOutsideBeat ? '[Outside Assigned Beat] ' : ''}${orderRemarks}`.trim(),
        estimatedTotal: cartGrandTotal,
        syncStatus: 'PENDING_SYNC',
        items: cartList.map((row) => ({
          productId: row.productId,
          productName: row.product.name,
          unit: row.product.unit || 'Pcs',
          quantity: row.totalQty,
          unitRate: row.rate,
          total: row.lineTotal,
        })),
      });
      setCart({});
      setOrderRemarks('');
      setFeedback({
        ok: true,
        text: isHi
          ? 'ऑफ़लाइन होने के कारण ऑर्डर ड्राफ्ट सुरक्षित रूप से सहेजा गया। नेटवर्क आने पर सिंक होगा।'
          : 'Offline: Order saved as draft in Offline Sync Hub and will sync when online.',
      });
      return;
    }

    setBusy(true);
    const created = await createOrder({
      retailerId: selectedShop.id,
      retailerName: selectedShop.shopName,
      retailerPhone: selectedShop.phone || '',
      village: selectedShop.village || '',
      beatId: selectedShop.beatId || '',
      salesmanId: currentUser.id,
      salesmanName: currentUser.name,
      orderMode: 'MANUAL',
      orderSource: 'SALESMAN_MANUAL',
      orderCategory: linkedCallbackId ? 'DIRECT_CALL' : isOutsideBeat ? 'OUTSIDE_BEAT' : 'BEAT_ORDER',
      paymentType: 'CREDIT',
      isEmergency,
      items: cartList.map((row) => ({
        productId: row.productId,
        productName: row.product.name,
        company: row.product.company,
        unit: row.product.unit || 'Pcs',
        casePack: row.product.casePack,
        quantity: row.totalQty,
        cartons: row.cartons,
        pieces: row.pieces,
        rate: row.rate,
        total: row.lineTotal,
      })),
      subtotal: cartGrandTotal,
      schemeDiscount: 0,
      taxAmount: 0,
      totalAmount: cartGrandTotal,
      deliveryNotes: orderRemarks.trim() || undefined,
      orderRemarks: linkedCallbackId ? `[CALLBACK:${linkedCallbackId}] ${orderRemarks}`.trim() : orderRemarks.trim() || undefined,
    });
    setBusy(false);

    if (!created) {
      setFeedback({ ok: false, text: isHi ? 'ऑर्डर बनाने में त्रुटि हुई।' : 'Failed to create order.' });
      return;
    }

    if (linkedCallbackId) {
      await completeFollowUp(linkedCallbackId, {
        completionResult: 'ORDER_RECEIVED',
        completionNote: `Phone order ${created.orderNumber} booked`,
        relatedOrderId: created.id,
      });
      onClearCallbackLink?.();
    }

    setCart({});
    setOrderRemarks('');
    setIsEmergency(false);
    setFeedback({
      ok: true,
      text: isHi
        ? `ऑर्डर ${created.orderNumber} सफलतापूर्वक बुक हुआ${isOutsideBeat ? ' (बीट से बाहर)' : ''}।`
        : `Order ${created.orderNumber} submitted successfully${isOutsideBeat ? ' (Outside Assigned Beat)' : ''}.`,
    });
  };

  // 2. Submit Hard Book Photo Order (ZERO OCR / AI)
  const handleSubmitPhotoOrder = async () => {
    setFeedback(null);
    if (!selectedShop) {
      setFeedback({ ok: false, text: isHi ? 'कृपया दुकान चुनें।' : 'Please select a shop.' });
      return;
    }
    if (photoPages.length === 0) {
      setFeedback({
        ok: false,
        text: isHi ? 'कम से कम एक हार्ड बुक ऑर्डर पेज की फोटो लें।' : 'Capture or upload at least one Hard Book photo page.',
      });
      return;
    }

    setBusy(true);
    const created = await createOrder({
      retailerId: selectedShop.id,
      retailerName: selectedShop.shopName,
      retailerPhone: selectedShop.phone || '',
      village: selectedShop.village || '',
      beatId: selectedShop.beatId || '',
      salesmanId: currentUser.id,
      salesmanName: currentUser.name,
      orderMode: 'PHOTO',
      orderSource: 'SALESMAN_PHOTO',
      orderCategory: isOutsideBeat ? 'OUTSIDE_BEAT' : 'BEAT_ORDER',
      paymentType: 'CREDIT',
      isEmergency: false,
      photoPages,
      orderRemarks: photoRemarks.trim() || undefined,
      items: [],
      subtotal: 0,
      schemeDiscount: 0,
      taxAmount: 0,
      totalAmount: 0,
      deliveryNotes: photoRemarks.trim() || 'Hard Book Photo Order (Manual entry pending)',
    });
    setBusy(false);

    if (!created) {
      setFeedback({ ok: false, text: isHi ? 'फोटो ऑर्डर अपलोड करने में त्रुटि हुई।' : 'Failed to upload photo order.' });
      return;
    }

    setPhotoPages([]);
    setPhotoRemarks('');
    setFeedback({
      ok: true,
      text: isHi
        ? `हार्ड बुक फोटो ऑर्डर ${created.orderNumber} सफलतापूर्वक अपलोड हुआ (बिना AI/OCR, सुरक्षित मूल छवि)।`
        : `Hard Book Photo Order ${created.orderNumber} uploaded cleanly (original pages preserved, zero OCR/AI).`,
    });
  };

  // 3. Submit Office Manual Hard Book Entry (Links to Photo Order / Prevents Duplicate)
  const handleSubmitHardBookManual = async (confirmNotDuplicate = false, overrideLinkPhotoId?: string) => {
    setFeedback(null);
    setDuplicateAlert(null);
    if (!selectedShop) {
      setFeedback({ ok: false, text: isHi ? 'कृपया दुकान चुनें।' : 'Please select a shop.' });
      return;
    }
    if (cartList.length === 0) {
      setFeedback({ ok: false, text: isHi ? 'कम से कम एक आइटम जोड़ें।' : 'Add at least one item from the Hard Book.' });
      return;
    }

    setBusy(true);
    const res = await submitHardBookManualOrder({
      retailerId: selectedShop.id,
      items: cartList.map((r) => ({
        productId: r.productId,
        quantity: r.totalQty,
        cartons: r.cartons,
        pieces: r.pieces,
      })),
      linkedPhotoOrderId: overrideLinkPhotoId || linkedPhotoOrderId || undefined,
      orderCategory: isOutsideBeat ? 'OUTSIDE_BEAT' : 'BEAT_ORDER',
      remarks: orderRemarks.trim() || 'Office Manual Hard Book Entry',
      isEmergency,
      confirmNotDuplicate,
    });
    setBusy(false);

    if (!res.success) {
      if (res.duplicateOrderId) {
        setDuplicateAlert({
          message:
            res.error ||
            'An order already exists for this shop today. Link to the existing Photo Order instead of creating a duplicate.',
          duplicateOrderId: res.duplicateOrderId,
          duplicateOrderNumber: res.duplicateOrderNumber,
          duplicateIsPhotoOrder: res.duplicateIsPhotoOrder,
        });
        return;
      }
      setFeedback({ ok: false, text: res.error || 'Failed to save manual hard book order.' });
      return;
    }

    setCart({});
    setOrderRemarks('');
    setLinkedPhotoOrderId('');
    setFeedback({
      ok: true,
      text: res.linkedExistingPhotoOrder
        ? isHi
          ? `मौजूदा फोटो ऑर्डर ${res.order?.orderNumber} में आइटम लिंक हो गए (डुप्लिकेट नहीं बना)।`
          : `Converted existing Photo Order ${res.order?.orderNumber} in-place — duplicate order prevented.`
        : isHi
        ? `हार्ड बुक मैनुअल ऑर्डर ${res.order?.orderNumber} सफलतापूर्वक दर्ज हुआ।`
        : `Hard Book manual order ${res.order?.orderNumber} created cleanly.`,
    });
  };

  // 4. Repeat Previous Order (with manual editing + explicit confirmation)
  const handleSelectRepeatOrder = (orderId: string) => {
    setRepeatSourceOrderId(orderId);
    const ord = shopPastOrders.find((o) => o.id === orderId);
    if (!ord) {
      setRepeatItems([]);
      return;
    }
    setRepeatItems(
      ord.items.map((it) => {
        const prod = products.find((p) => p.id === it.productId);
        const evalRes = prod
          ? evaluateProductVillageVisibility({
              product: prod,
              village: selectedShopVillageCtx,
              companies,
              rules: villageVisibilityRules,
            })
          : { visible: false, message: 'Product unavailable' };
        return {
          productId: it.productId,
          productName: it.productName,
          included: evalRes.visible,
          quantity: it.quantity,
          unitPrice: it.rate,
          blockedReason: evalRes.visible ? undefined : evalRes.message,
        };
      })
    );
  };

  const handleConfirmRepeatOrder = async () => {
    setFeedback(null);
    if (!selectedShop) return;
    const chosen = repeatItems.filter((i) => i.included && !i.blockedReason && i.quantity > 0);
    if (chosen.length === 0) {
      setFeedback({ ok: false, text: isHi ? 'कम से कम एक आइटम चुनें।' : 'Keep at least one item selected.' });
      return;
    }
    const subtotal = chosen.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
    setBusy(true);
    const created = await createOrder({
      retailerId: selectedShop.id,
      retailerName: selectedShop.shopName,
      retailerPhone: selectedShop.phone || '',
      village: selectedShop.village || '',
      beatId: selectedShop.beatId || '',
      salesmanId: currentUser.id,
      salesmanName: currentUser.name,
      orderMode: 'MANUAL',
      orderSource: 'SALESMAN_MANUAL',
      orderCategory: isOutsideBeat ? 'OUTSIDE_BEAT' : 'BEAT_ORDER',
      paymentType: 'CREDIT',
      isEmergency: false,
      items: chosen.map((it) => ({
        productId: it.productId,
        productName: it.productName,
        unit: 'Pcs',
        quantity: it.quantity,
        rate: it.unitPrice,
        total: it.quantity * it.unitPrice,
      })),
      subtotal,
      schemeDiscount: 0,
      taxAmount: 0,
      totalAmount: subtotal,
      deliveryNotes: `Repeat order from ${shopPastOrders.find((o) => o.id === repeatSourceOrderId)?.orderNumber || 'previous order'}`,
    });
    setBusy(false);

    if (!created) {
      setFeedback({ ok: false, text: isHi ? 'रिपीट ऑर्डर सबमिट करने में त्रुटि हुई।' : 'Failed to submit repeat order.' });
      return;
    }

    setRepeatSourceOrderId('');
    setRepeatItems([]);
    setFeedback({
      ok: true,
      text: isHi
        ? `नया रिपीट ऑर्डर ${created.orderNumber} सफलतापूर्वक बुक हुआ।`
        : `New repeat order ${created.orderNumber} confirmed and submitted.`,
    });
  };

  const renderShopPickerAndCartBuilder = (isHardBookManual = false) => (
    <div className="space-y-3">
      {/* Shop Selector */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {isHi ? 'दुकान चुनें' : 'Select Shop'}
          </label>
          {isOutsideBeat && (
            <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
              {isHi ? '• बीट से बाहर (Outside Assigned Beat)' : '• Outside Assigned Beat'}
            </span>
          )}
        </div>
        <select
          value={selectedShopId}
          onChange={(e) => {
            setSelectedShopId(e.target.value);
            setLinkedPhotoOrderId('');
            setDuplicateAlert(null);
          }}
          className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-medium"
        >
          <option value="">{isHi ? '-- दुकान चुनें --' : '-- Choose Shop --'}</option>
          {shops.map((s) => (
            <option key={s.id} value={s.id}>
              {s.shopName} · {s.village || s.ownerName}
            </option>
          ))}
        </select>

        {linkedCallbackId && (
          <div className="rounded-xl bg-teal-50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 px-3 py-2 flex items-center justify-between gap-2 text-xs text-teal-800 dark:text-teal-200">
            <span>
              {isHi
                ? 'शाम के कॉलबैक से जुड़ा फ़ोन ऑर्डर — सबमिट करते ही कॉलबैक पूर्ण होगा।'
                : 'Linked to Evening Callback — callback will auto-complete upon order submission.'}
            </span>
            <button
              type="button"
              onClick={onClearCallbackLink}
              className="font-bold underline shrink-0"
            >
              {isHi ? 'हटाएं' : 'Unlink'}
            </button>
          </div>
        )}

        {isHardBookManual && unlinkedPhotoOrdersForShop.length > 0 && (
          <div className="rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 p-3 space-y-1.5">
            <div className="text-xs font-bold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
              <Link2 className="w-4 h-4" />
              <span>
                {isHi
                  ? 'आज का हार्ड बुक फोटो ऑर्डर लिंक करें (डुप्लिकेट से बचें)'
                  : "Link to Today's Hard Book Photo Order (Prevents Duplicate)"}
              </span>
            </div>
            <select
              value={linkedPhotoOrderId}
              onChange={(e) => setLinkedPhotoOrderId(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-lg border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-950 text-xs"
            >
              <option value="">
                {isHi ? '-- नया ऑर्डर बनाएं या फोटो ऑर्डर चुनें --' : '-- Select Photo Order to Convert In-Place --'}
              </option>
              {unlinkedPhotoOrdersForShop.map((po) => (
                <option key={po.id} value={po.id}>
                  {po.orderNumber} ({po.photoPages?.length || 0} pages)
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Product Search & Quick Stepper List */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={productSearch}
            onChange={(e) => setProductSearch(e.target.value)}
            placeholder={isHi ? 'उत्पाद, कंपनी या ब्रांड खोजें...' : 'Search product, company, brand or SKU...'}
            className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
          />
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[380px] overflow-y-auto pr-1">
          {filteredProducts.map((p) => {
            const row = cart[p.id] || { productId: p.id, cartons: 0, pieces: 0 };
            const ppc = Math.max(1, p.casePack || 1);
            return (
              <div key={p.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {p.name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {p.company || p.brand || p.category} · 1 Ctn = {ppc} Pcs
                    {canViewRates ? ` · ${formatInr(getProductRate(p))}/pc` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="flex items-center border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setCartQty(p.id, 'cartons', row.cartons - 1)}
                      className="w-8 h-9 flex items-center justify-center bg-slate-50 dark:bg-slate-800 hover:bg-slate-100"
                      aria-label="Decrease cartons"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      min="0"
                      value={row.cartons || ''}
                      placeholder="Ctn"
                      onChange={(e) => setCartQty(p.id, 'cartons', Number(e.target.value))}
                      className="w-12 h-9 text-center text-xs font-bold tabular-nums bg-white dark:bg-slate-950 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setCartQty(p.id, 'cartons', row.cartons + 1)}
                      className="w-8 h-9 flex items-center justify-center bg-slate-50 dark:bg-slate-800 hover:bg-slate-100"
                      aria-label="Increase cartons"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setCartQty(p.id, 'pieces', row.pieces - 1)}
                      className="w-8 h-9 flex items-center justify-center bg-slate-50 dark:bg-slate-800 hover:bg-slate-100"
                      aria-label="Decrease pieces"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      min="0"
                      value={row.pieces || ''}
                      placeholder="Pcs"
                      onChange={(e) => setCartQty(p.id, 'pieces', Number(e.target.value))}
                      className="w-12 h-9 text-center text-xs font-bold tabular-nums bg-white dark:bg-slate-950 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setCartQty(p.id, 'pieces', row.pieces + 1)}
                      className="w-8 h-9 flex items-center justify-center bg-slate-50 dark:bg-slate-800 hover:bg-slate-100"
                      aria-label="Increase pieces"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Duplicate Detection Banner (for Hard Book Manual Entry) */}
      {duplicateAlert && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3.5 space-y-2.5">
          <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200 font-medium">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <span>{duplicateAlert.message}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {duplicateAlert.duplicateIsPhotoOrder && (
              <button
                type="button"
                onClick={() => handleSubmitHardBookManual(false, duplicateAlert.duplicateOrderId)}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#1D4ED8] text-white text-xs font-bold"
              >
                {isHi
                  ? `मौजूदा फोटो ऑर्डर (${duplicateAlert.duplicateOrderNumber}) से लिंक करें`
                  : `Link to Existing Photo Order (${duplicateAlert.duplicateOrderNumber})`}
              </button>
            )}
            <button
              type="button"
              onClick={() => handleSubmitHardBookManual(true)}
              className="min-h-[40px] px-3.5 rounded-xl border border-amber-500 text-amber-900 dark:text-amber-200 text-xs font-bold"
            >
              {isHi ? 'फिर भी अलग ऑर्डर बनाएं' : 'Confirm Separate Order Anyway'}
            </button>
          </div>
        </div>
      )}

      {/* Cart Summary & Submit */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
        <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-100">
          <span>
            {isHi ? 'चुने गए आइटम' : 'Selected Items'}: <span className="tabular-nums">{cartList.length}</span>
          </span>
          {canViewRates && (
            <span className="text-sm text-[#1D4ED8] dark:text-blue-400 tabular-nums">
              {formatInr(cartGrandTotal)}
            </span>
          )}
        </div>

        {cartList.length > 0 && (
          <div className="space-y-1 max-h-36 overflow-y-auto">
            {cartList.map((row) => (
              <div
                key={row.productId}
                className="flex items-center justify-between text-xs bg-slate-50 dark:bg-slate-800/60 rounded-lg px-2.5 py-1.5"
              >
                <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                  {row.product.name} ({row.cartons}c + {row.pieces}p = {row.totalQty})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setCart((prev) => {
                      const next = { ...prev };
                      delete next[row.productId];
                      return next;
                    })
                  }
                  className="text-rose-600 p-1"
                  aria-label="Remove item"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={orderRemarks}
            onChange={(e) => setOrderRemarks(e.target.value)}
            placeholder={isHi ? 'ऑर्डर या डिलीवरी टिप्पणी (वैकल्पिक)...' : 'Order or delivery remarks (optional)...'}
            className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
          />
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 px-2">
            <input
              type="checkbox"
              checked={isEmergency}
              onChange={(e) => setIsEmergency(e.target.checked)}
              className="w-4 h-4 accent-rose-600"
            />
            <span>{isHi ? 'अर्जेंट / इमरजेंसी' : 'Urgent'}</span>
          </label>
        </div>

        <button
          type="button"
          disabled={busy || cartList.length === 0 || !selectedShopId}
          onClick={() => (isHardBookManual ? handleSubmitHardBookManual(false) : handleSubmitNormalOrder())}
          className="w-full min-h-[46px] rounded-xl bg-[#1D4ED8] hover:bg-blue-800 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
          <span>
            {isHardBookManual
              ? linkedPhotoOrderId
                ? isHi
                  ? 'फोटो ऑर्डर में आइटम सेव करें'
                  : 'Save Items to Linked Photo Order'
                : isHi
                ? 'हार्ड बुक मैनुअल ऑर्डर सेव करें'
                : 'Submit Hard Book Manual Order'
              : !offlineSync.isOnline
              ? isHi
                ? 'ऑफ़लाइन ड्राफ्ट सहेजें'
                : 'Save Offline Order Draft'
              : isHi
              ? 'ऑर्डर सबमिट करें'
              : 'Submit Order'}
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Sub-navigation bar for Unified Orders Hub */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-2 flex items-center gap-1.5 overflow-x-auto">
        {(
          [
            { id: 'NEW_ORDER', en: 'New / Quick Order', hi: 'नया ऑर्डर', icon: ShoppingBag },
            { id: 'HARD_BOOK_PHOTO', en: 'Hard Book Photo', hi: 'फोटो ऑर्डर', icon: Camera },
            { id: 'HARD_BOOK_MANUAL', en: 'Office Manual Entry', hi: 'हार्ड बुक एंट्री', icon: BookOpen },
            { id: 'REPEAT_ORDER', en: 'Repeat Order', hi: 'रिपीट ऑर्डर', icon: Repeat },
            { id: 'TRACK_ORDERS', en: 'Track Orders', hi: 'ऑर्डर ट्रैकिंग', icon: ClipboardList },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setSubTab(tab.id);
                setFeedback(null);
              }}
              className={`min-h-[40px] px-3 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-colors ${
                active
                  ? 'bg-[#0B1F3A] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{isHi ? tab.hi : tab.en}</span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-semibold border ${
            feedback.ok
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {subTab === 'NEW_ORDER' && renderShopPickerAndCartBuilder(false)}
      {subTab === 'HARD_BOOK_MANUAL' && renderShopPickerAndCartBuilder(true)}

      {subTab === 'HARD_BOOK_PHOTO' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {isHi ? 'हार्ड बुक फोटो ऑर्डर अपलोड (बिना AI/OCR)' : 'Hard Book Photo Order Upload (Zero OCR / AI)'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isHi
                ? 'सीधे ऑर्डर बुक के एक या अधिक पेजों की साफ फोटो खींचकर अपलोड करें। मूल छवि सुरक्षित रहेगी।'
                : 'Capture one or multiple handwritten order book pages cleanly. Original images stay preserved for office entry.'}
            </p>
          </div>

          <select
            value={selectedShopId}
            onChange={(e) => setSelectedShopId(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
          >
            <option value="">{isHi ? '-- दुकान चुनें --' : '-- Choose Shop --'}</option>
            {shops.map((s) => (
              <option key={s.id} value={s.id}>
                {s.shopName} · {s.village || s.ownerName}
              </option>
            ))}
          </select>

          <HandwrittenPhotoOrderCapture
            pages={photoPages}
            onChange={setPhotoPages}
            remarks={photoRemarks}
            onRemarksChange={setPhotoRemarks}
          />

          <button
            type="button"
            disabled={busy || photoPages.length === 0 || !selectedShopId}
            onClick={handleSubmitPhotoOrder}
            className="w-full min-h-[46px] rounded-xl bg-[#0D9488] hover:bg-teal-700 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
            <span>
              {isHi ? 'हार्ड बुक फोटो ऑर्डर भेजें' : `Submit Photo Order (${photoPages.length} page${photoPages.length === 1 ? '' : 's'})`}
            </span>
          </button>
        </div>
      )}

      {subTab === 'REPEAT_ORDER' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {isHi ? 'पिछला ऑर्डर दोहराएं (मैनुअल एडिट व पुष्टि के साथ)' : 'Repeat Previous Order (Edit & Confirm)'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isHi
                ? 'कोई भी पुराना ऑर्डर चुनें, मात्रा बदलें या आइटम हटाएं और पुष्टि के बाद नया ऑर्डर बनाएं।'
                : 'Pick a past order, edit quantities or uncheck items, and explicitly confirm to submit a new order.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <select
              value={selectedShopId}
              onChange={(e) => {
                setSelectedShopId(e.target.value);
                setRepeatSourceOrderId('');
                setRepeatItems([]);
              }}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            >
              <option value="">{isHi ? '-- दुकान चुनें --' : '-- Choose Shop --'}</option>
              {shops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.shopName}
                </option>
              ))}
            </select>
            <select
              value={repeatSourceOrderId}
              onChange={(e) => handleSelectRepeatOrder(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            >
              <option value="">{isHi ? '-- पुराना ऑर्डर चुनें --' : '-- Select Past Order --'}</option>
              {shopPastOrders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.orderNumber} · {formatDateShort(o.createdAt)} · {o.items.length} items
                </option>
              ))}
            </select>
          </div>

          {repeatItems.length > 0 && (
            <div className="space-y-2">
              {repeatItems.map((it, idx) => (
                <div
                  key={`${it.productId}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-700 p-2.5"
                >
                  <label className="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1">
                    <input
                      type="checkbox"
                      disabled={Boolean(it.blockedReason)}
                      checked={it.included && !it.blockedReason}
                      onChange={(e) =>
                        setRepeatItems((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, included: e.target.checked } : row))
                        )
                      }
                      className="w-4 h-4 accent-[#1D4ED8] disabled:opacity-40"
                    />
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate block">
                        {it.productName}
                      </span>
                      {it.blockedReason && (
                        <span className="text-[11px] text-rose-600 dark:text-rose-400 block">
                          {it.blockedReason}
                        </span>
                      )}
                    </div>
                  </label>
                  <input
                    type="number"
                    min="1"
                    disabled={!it.included || Boolean(it.blockedReason)}
                    value={it.quantity}
                    onChange={(e) =>
                      setRepeatItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, quantity: Math.max(1, Number(e.target.value) || 1) } : row
                        )
                      )
                    }
                    className="w-20 min-h-[38px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-center text-xs font-bold tabular-nums disabled:opacity-40"
                  />
                </div>
              ))}

              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmRepeatOrder}
                className="w-full min-h-[46px] rounded-xl bg-[#1D4ED8] hover:bg-blue-800 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Repeat className="w-4 h-4" />}
                <span>{isHi ? 'पुष्टि करें व नया रिपीट ऑर्डर भेजें' : 'Confirm & Submit New Repeat Order'}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {subTab === 'TRACK_ORDERS' && (
        <div className="space-y-3">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={trackSearch}
                onChange={(e) => setTrackSearch(e.target.value)}
                placeholder={isHi ? 'ऑर्डर नंबर या दुकान खोजें...' : 'Search order number, invoice or shop...'}
                className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
            </div>
            <select
              value={trackStatusFilter}
              onChange={(e) => setTrackStatusFilter(e.target.value)}
              className="min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold"
            >
              <option value="ALL">{isHi ? 'सभी स्थितियाँ' : 'All Statuses'}</option>
              <option value="PENDING_BILLING">Pending Billing</option>
              <option value="BILLED">Billed</option>
              <option value="PACKING_IN_PROGRESS">Packing</option>
              <option value="PACKED">Packed</option>
              <option value="DISPATCHED">Dispatched</option>
              <option value="DELIVERED">Delivered</option>
            </select>
          </div>

          <div className="space-y-2.5">
            {myOrders.slice(0, 40).map((ord) => {
              const locked = isOrderLockedForCreatorEdit(ord);
              const hasPhoto = Boolean(ord.photoPages && ord.photoPages.length > 0);
              return (
                <div
                  key={ord.id}
                  className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                        <span>{ord.orderNumber}</span>
                        {ord.orderCategory === 'OUTSIDE_BEAT' && (
                          <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                            · Outside Beat
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                        {ord.retailerName} · {formatDateShort(ord.createdAt)} · {ord.items.length} items
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-bold text-[#1D4ED8] dark:text-blue-400">
                        {ord.status.replace(/_/g, ' ')}
                      </div>
                      {canViewRates && ord.totalAmount > 0 && (
                        <div className="text-xs font-bold text-slate-800 dark:text-slate-100 tabular-nums mt-0.5">
                          {formatInr(ord.totalAmount)}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {hasPhoto && (
                      <button
                        type="button"
                        onClick={() => setViewingPhotoOrder(ord)}
                        className="min-h-[36px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
                      >
                        <FileImage className="w-3.5 h-3.5 text-[#0D9488]" />
                        <span>{isHi ? 'फोटो देखें' : 'View Photo'}</span>
                      </button>
                    )}
                    {!locked && ord.items.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setEditingOrder(ord)}
                        className="min-h-[36px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-[#1D4ED8]" />
                        <span>{isHi ? 'लॉक से पहले सुधारें' : 'Edit Before Lock'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await openOrderDiscussion(ord.id);
                        onOpenChatTab?.();
                      }}
                      className="min-h-[36px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-slate-500" />
                      <span>{isHi ? 'चर्चा करें' : 'Discuss'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
            {myOrders.length === 0 && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
                {isHi ? 'कोई ऑर्डर नहीं मिला।' : 'No orders found.'}
              </div>
            )}
          </div>
        </div>
      )}

      {viewingPhotoOrder && (
        <PhotoOrderViewerModal order={viewingPhotoOrder} onClose={() => setViewingPhotoOrder(null)} />
      )}
      {editingOrder && (
        <OrderEditBeforeLockModal
          order={editingOrder}
          products={activeProducts}
          onClose={() => setEditingOrder(null)}
          onSaveEdit={editLockedOrder}
        />
      )}
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  RotateCcw,
  Check,
  Plus,
  Minus,
  ShoppingCart,
  Package,
  AlertCircle,
  ChevronRight,
} from 'lucide-react';
import type { Order, Product } from '../../types';
import { formatShortDate } from './shopkeeperNavTypes';

interface ShopkeeperRepeatOrderViewProps {
  language: 'hi' | 'en';
  orders: Order[];
  products: Product[];
  canPlaceOrder: boolean;
  onLoadItemsIntoCart: (items: Array<{ productId: string; quantity: number }>, openCartImmediately: boolean) => void;
  onGoToCatalogue: () => void;
}

export const ShopkeeperRepeatOrderView: React.FC<ShopkeeperRepeatOrderViewProps> = ({
  language,
  orders,
  products,
  canPlaceOrder,
  onLoadItemsIntoCart,
  onGoToCatalogue,
}) => {
  const isHi = language === 'hi';
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const pastOrders = useMemo(
    () =>
      orders
        .filter((o) => !o.isMergedChild && o.status !== 'CANCELLED' && o.items.length > 0)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .slice(0, 20),
    [orders]
  );

  const [selectedOrderId, setSelectedOrderId] = useState<string>(pastOrders[0]?.id || '');
  const selectedOrder = pastOrders.find((o) => o.id === selectedOrderId) || pastOrders[0];

  // Editable item selections (never auto-submits!)
  const [selectionState, setSelectionState] = useState<Record<string, { checked: boolean; qty: number }>>({});

  React.useEffect(() => {
    if (!selectedOrder) return;
    const next: Record<string, { checked: boolean; qty: number }> = {};
    selectedOrder.items.forEach((it) => {
      const liveProd = productById.get(it.productId);
      const isAvail = Boolean(
        liveProd &&
          liveProd.isActive !== false &&
          liveProd.isArchived !== true &&
          liveProd.availability !== 'DISCONTINUED' &&
          liveProd.availability !== 'TEMPORARILY_UNAVAILABLE' &&
          liveProd.availability !== 'HIDDEN_FROM_SHOPKEEPER' &&
          liveProd.showToShopkeeper !== false
      );
      next[it.productId] = { checked: isAvail, qty: Math.max(1, it.quantity || 1) };
    });
    setSelectionState(next);
  }, [selectedOrder?.id, productById]);

  const chosenItems = useMemo(() => {
    if (!selectedOrder) return [];
    return selectedOrder.items.map((it) => {
      const st = selectionState[it.productId];
      const liveProd = productById.get(it.productId);
      const available = Boolean(
        liveProd &&
          liveProd.isActive !== false &&
          liveProd.isArchived !== true &&
          liveProd.availability !== 'DISCONTINUED' &&
          liveProd.availability !== 'TEMPORARILY_UNAVAILABLE' &&
          liveProd.availability !== 'HIDDEN_FROM_SHOPKEEPER' &&
          liveProd.showToShopkeeper !== false
      );
      return {
        productId: it.productId,
        productName: liveProd?.name || it.productName,
        packSize: liveProd?.packingSize || liveProd?.unit || '',
        available,
        checked: Boolean(st?.checked && available),
        qty: st?.qty ?? it.quantity ?? 1,
      };
    });
  }, [selectedOrder, selectionState, productById]);

  const activeSelection = chosenItems.filter((i) => i.checked && i.qty > 0);

  if (pastOrders.length === 0) {
    return (
      <div className="bg-white dark:bg-[#0F1D32] border border-[#E5D8C8] dark:border-[#4A3124] rounded-2xl p-10 text-center space-y-3">
        <RotateCcw className="w-10 h-10 text-[#94A3B8] mx-auto" />
        <h2 className="text-base font-bold text-[#3B241B] dark:text-white">
          {isHi ? 'दोहराने के लिए अभी कोई पिछला ऑर्डर नहीं है' : 'No Previous Orders Available to Repeat'}
        </h2>
        <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
          {isHi
            ? 'कैटलॉग से अपना पहला ऑर्डर दर्ज करें, फिर आप उसे एक टैप में दोहरा सकेंगे।'
            : 'Place your first order from the catalogue to quickly repeat items next time.'}
        </p>
        <button
          type="button"
          onClick={onGoToCatalogue}
          className="h-10 px-5 rounded-xl bg-[#3B241B] dark:bg-[#3B241B] text-white text-xs font-semibold cursor-pointer"
        >
          {isHi ? 'कैटलॉग खोलें' : 'Browse Catalogue'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#0F1D32] border border-[#E5D8C8] dark:border-[#4A3124] rounded-2xl p-4 sm:p-5">
        <h1 className="text-lg sm:text-xl font-bold text-[#3B241B] dark:text-white">
          {isHi ? 'पिछला ऑर्डर दोहराएँ' : 'Repeat Previous Order'}
        </h1>
        <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
          {isHi
            ? 'कोई पुराना ऑर्डर चुनें, आइटम और मात्रा बदलें, फिर समीक्षा के बाद नया ऑर्डर सबमिट करें।'
            : 'Pick any past order, adjust items or quantities, and confirm before submitting a fresh Sales Order.'}
        </p>
      </div>

      {!canPlaceOrder && (
        <div className="p-3.5 rounded-xl bg-[#FEF2F2] dark:bg-[#3B1219] border border-[#FCA5A5]/40 text-xs text-[#991B1B] dark:text-[#FCA5A5] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>
            {isHi
              ? 'आपके खाते से नया ऑर्डर देना फिलहाल प्रतिबंधित है।'
              : 'New order placement is currently restricted on your account.'}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Past Orders List */}
        <div className="lg:col-span-4 bg-white dark:bg-[#0F1D32] border border-[#E5D8C8] dark:border-[#4A3124] rounded-2xl p-3 space-y-1.5 max-h-[520px] overflow-y-auto">
          <p className="px-2 py-1 text-xs font-semibold text-[#64748B] dark:text-[#94A3B8]">
            {isHi ? 'पिछले ऑर्डर चुनें' : 'Select Past Order'}
          </p>
          {pastOrders.map((ord) => {
            const active = selectedOrder?.id === ord.id;
            return (
              <button
                key={ord.id}
                type="button"
                onClick={() => setSelectedOrderId(ord.id)}
                className={`w-full p-3 rounded-xl text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#3B241B] text-white dark:bg-[#3B241B]'
                    : 'hover:bg-[#F8FAFC] dark:hover:bg-[#3B241B] text-[#3B241B] dark:text-white'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate">{ord.orderNumber}</p>
                  <p className={`text-xs mt-0.5 ${active ? 'text-white/75' : 'text-[#64748B] dark:text-[#94A3B8]'}`}>
                    {formatShortDate(ord.createdAt, language)} · {ord.items.length} {isHi ? 'आइटम' : 'items'}
                  </p>
                </div>
                <ChevronRight className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[#94A3B8]'}`} />
              </button>
            );
          })}
        </div>

        {/* Selected Order Items Editor */}
        <div className="lg:col-span-8 bg-white dark:bg-[#0F1D32] border border-[#E5D8C8] dark:border-[#4A3124] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4">
          {selectedOrder && (
            <>
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EEE5DA] dark:border-[#1A2C47]">
                  <div>
                    <h2 className="text-base font-bold text-[#3B241B] dark:text-white">
                      {selectedOrder.orderNumber}
                    </h2>
                    <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                      {formatShortDate(selectedOrder.createdAt, language)} · {activeSelection.length}/{chosenItems.length}{' '}
                      {isHi ? 'आइटम चुने गए' : 'items selected'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const allSelected = chosenItems.filter((i) => i.available).every((i) => i.checked);
                      setSelectionState((prev) => {
                        const next = { ...prev };
                        chosenItems.forEach((i) => {
                          if (i.available) {
                            next[i.productId] = { checked: !allSelected, qty: prev[i.productId]?.qty || i.qty };
                          }
                        });
                        return next;
                      });
                    }}
                    className="text-xs font-semibold text-[#3B241B] dark:text-[#60A5FA] hover:underline cursor-pointer"
                  >
                    {chosenItems.filter((i) => i.available).every((i) => i.checked)
                      ? isHi
                        ? 'सभी हटाएँ'
                        : 'Deselect All'
                      : isHi
                      ? 'सभी उपलब्ध चुनें'
                      : 'Select All Available'}
                  </button>
                </div>

                <div className="divide-y divide-[#EEE5DA] dark:divide-[#1A2C47] mt-2">
                  {chosenItems.map((item) => (
                    <div key={item.productId} className="py-3 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        disabled={!item.available}
                        onClick={() =>
                          setSelectionState((prev) => ({
                            ...prev,
                            [item.productId]: {
                              checked: !item.checked,
                              qty: prev[item.productId]?.qty || item.qty,
                            },
                          }))
                        }
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                            item.checked
                              ? 'bg-[#C9A06A] border-[#C9A06A] text-white'
                              : 'border-[#CBD5E1] dark:border-[#334155]'
                          }`}
                        >
                          {item.checked && <Check className="w-3.5 h-3.5" />}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#3B241B] dark:text-white truncate">
                            {item.productName}
                          </p>
                          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                            {item.available
                              ? item.packSize || (isHi ? 'उपलब्ध' : 'Available')
                              : isHi
                              ? 'अभी उपलब्ध नहीं (नहीं जोड़ा जाएगा)'
                              : 'Currently unavailable'}
                          </p>
                        </div>
                      </button>

                      {item.available && (
                        <div className="flex items-center border border-[#CBD5E1] dark:border-[#243957] rounded-lg h-9 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectionState((prev) => ({
                                ...prev,
                                [item.productId]: {
                                  checked: true,
                                  qty: Math.max(1, (prev[item.productId]?.qty || item.qty) - 1),
                                },
                              }))
                            }
                            className="w-8 h-full flex items-center justify-center cursor-pointer"
                            aria-label="Decrease"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-8 text-center text-xs font-bold tabular-nums">{item.qty}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setSelectionState((prev) => ({
                                ...prev,
                                [item.productId]: {
                                  checked: true,
                                  qty: Math.min(9999, (prev[item.productId]?.qty || item.qty) + 1),
                                },
                              }))
                            }
                            className="w-8 h-full flex items-center justify-center cursor-pointer"
                            aria-label="Increase"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-[#E5D8C8] dark:border-[#4A3124] flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  disabled={!canPlaceOrder || activeSelection.length === 0}
                  onClick={() =>
                    onLoadItemsIntoCart(
                      activeSelection.map((i) => ({ productId: i.productId, quantity: i.qty })),
                      false
                    )
                  }
                  className="flex-1 h-11 rounded-xl border border-[#CBD5E1] dark:border-[#243957] text-xs sm:text-sm font-semibold text-[#3B241B] dark:text-white hover:bg-[#F8FAFC] dark:hover:bg-[#3B241B] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Package className="w-4 h-4" />
                  <span>{isHi ? 'कार्ट में जोड़ें और और आइटम चुनें' : 'Add to Cart & Add More Items'}</span>
                </button>
                <button
                  type="button"
                  disabled={!canPlaceOrder || activeSelection.length === 0}
                  onClick={() =>
                    onLoadItemsIntoCart(
                      activeSelection.map((i) => ({ productId: i.productId, quantity: i.qty })),
                      true
                    )
                  }
                  className="flex-1 h-11 rounded-xl bg-[#C9A06A] hover:bg-[#B38A54] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <ShoppingCart className="w-4 h-4" />
                  <span>
                    {isHi
                      ? `समीक्षा करें और नया ऑर्डर भेजें (${activeSelection.length})`
                      : `Review & Submit Fresh Order (${activeSelection.length})`}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

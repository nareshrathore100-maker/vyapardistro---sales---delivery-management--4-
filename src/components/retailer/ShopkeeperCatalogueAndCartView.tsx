import React, { useMemo, useState } from 'react';
import {
  Search,
  X,
  Plus,
  Minus,
  Heart,
  ShoppingCart,
  Camera,
  CheckCircle2,
  Trash2,
  ArrowRight,
  Package,
  WifiOff,
  AlertCircle,
} from 'lucide-react';
import type { Order, Product, VisibilityRoleFlags } from '../../types';
import { SafeImage } from '../common/SafeImage';
import { formatInr } from './shopkeeperNavTypes';

interface ShopkeeperCatalogueAndCartViewProps {
  language: 'hi' | 'en';
  isEasyMode: boolean;
  products: Product[];
  orders: Order[];
  cart: Record<string, number>;
  onUpdateCartQty: (productId: string, delta: number) => void;
  onSetCartQty: (productId: string, qty: number) => void;
  onClearCart: () => void;
  favorites: string[];
  onToggleFavorite: (productId: string) => void;
  initialCompanyFilter?: string;
  shopVisFlags: VisibilityRoleFlags;
  canPlaceOrder: boolean;
  restrictionReason?: string;
  isCartDrawerOpen: boolean;
  onSetCartDrawerOpen: (open: boolean) => void;
  onSubmitOrder: (remarks: string) => Promise<{ ok: boolean; order?: Order; offlineSaved?: boolean; error?: string }>;
  onOpenPhotoOrder: () => void;
  onTrackOrder: (order: Order) => void;
  onGoToOrders: () => void;
}

type CatalogFilterTab = 'ALL' | 'FREQUENT' | 'RECENT' | 'FAVORITES';

export const ShopkeeperCatalogueAndCartView: React.FC<ShopkeeperCatalogueAndCartViewProps> = ({
  language,
  isEasyMode,
  products,
  orders,
  cart,
  onUpdateCartQty,
  onSetCartQty,
  onClearCart,
  favorites,
  onToggleFavorite,
  initialCompanyFilter,
  shopVisFlags,
  canPlaceOrder,
  restrictionReason,
  isCartDrawerOpen,
  onSetCartDrawerOpen,
  onSubmitOrder,
  onOpenPhotoOrder,
  onTrackOrder,
  onGoToOrders,
}) => {
  const isHi = language === 'hi';
  const [search, setSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [activeSegment, setActiveSegment] = useState<CatalogFilterTab>('ALL');
  const [selectedCompany, setSelectedCompany] = useState<string>(initialCompanyFilter || 'ALL');
  const [selectedBrand, setSelectedBrand] = useState<string>('ALL');
  const [remarks, setRemarks] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedOrder, setSubmittedOrder] = useState<{ order?: Order; offlineSaved?: boolean } | null>(null);

  // Sync external category jump
  React.useEffect(() => {
    if (initialCompanyFilter) {
      setSelectedCompany(initialCompanyFilter);
      setActiveSegment('ALL');
    }
  }, [initialCompanyFilter]);

  const catalogProducts = useMemo(
    () => products.filter((p) => p.showToShopkeeper !== false && p.isArchived !== true),
    [products]
  );

  // Compute real frequent & recent sets from order history
  const { frequentIds, recentIds } = useMemo(() => {
    const freq = new Map<string, number>();
    const rec: string[] = [];
    const seen = new Set<string>();
    const sorted = [...orders]
      .filter((o) => !o.isMergedChild && o.status !== 'CANCELLED')
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    for (const o of sorted) {
      for (const it of o.items || []) {
        freq.set(it.productId, (freq.get(it.productId) || 0) + (it.quantity || 1));
        if (!seen.has(it.productId)) {
          seen.add(it.productId);
          rec.push(it.productId);
        }
      }
    }
    const freqSorted = [...freq.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
    return { frequentIds: freqSorted, recentIds: rec };
  }, [orders]);

  const companies = useMemo(() => {
    const set = new Set<string>();
    catalogProducts.forEach((p) => {
      if (p.company) set.add(p.company);
      else if (p.category) set.add(p.category);
    });
    return Array.from(set).sort();
  }, [catalogProducts]);

  const brands = useMemo(() => {
    const set = new Set<string>();
    catalogProducts.forEach((p) => {
      if (selectedCompany !== 'ALL' && (p.company || p.category) !== selectedCompany) return;
      if (p.brand) set.add(p.brand);
    });
    return Array.from(set).sort();
  }, [catalogProducts, selectedCompany]);

  const searchSuggestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q.length < 2) return [];
    return catalogProducts
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.company || '').toLowerCase().includes(q) ||
          (p.brand || '').toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [catalogProducts, search]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const favSet = new Set(favorites);
    const freqSet = new Set(frequentIds);
    const recSet = new Set(recentIds);

    let list = catalogProducts.filter((p) => {
      if (activeSegment === 'FAVORITES' && !favSet.has(p.id)) return false;
      if (activeSegment === 'FREQUENT' && !freqSet.has(p.id)) return false;
      if (activeSegment === 'RECENT' && !recSet.has(p.id)) return false;
      if (selectedCompany !== 'ALL' && (p.company || p.category) !== selectedCompany) return false;
      if (!isEasyMode && selectedBrand !== 'ALL' && p.brand !== selectedBrand) return false;
      if (q) {
        const hay = `${p.name} ${p.hindiName || ''} ${p.company || ''} ${p.brand || ''} ${p.category || ''} ${p.packingSize || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (activeSegment === 'FREQUENT') {
      const rank = new Map(frequentIds.map((id, idx) => [id, idx]));
      list = [...list].sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999));
    } else if (activeSegment === 'RECENT') {
      const rank = new Map(recentIds.map((id, idx) => [id, idx]));
      list = [...list].sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999));
    }

    return list;
  }, [catalogProducts, activeSegment, favorites, frequentIds, recentIds, selectedCompany, selectedBrand, search, isEasyMode]);

  const cartEntries = useMemo(() => {
    const prodMap = new Map(products.map((p) => [p.id, p]));
    return Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([productId, qty]) => ({ product: prodMap.get(productId), productId, qty }))
      .filter((e): e is { product: Product; productId: string; qty: number } => Boolean(e.product));
  }, [cart, products]);

  const totalCartLines = cartEntries.length;
  const totalCartUnits = cartEntries.reduce((s, e) => s + e.qty, 0);
  const canShowRateTotal =
    Boolean(shopVisFlags?.showSellingRate) &&
    cartEntries.length > 0 &&
    cartEntries.every((e) => typeof e.product.sellingRate === 'number' && e.product.sellingRate > 0);
  const estimatedTotal = canShowRateTotal
    ? cartEntries.reduce((s, e) => s + (e.product.sellingRate || 0) * e.qty, 0)
    : 0;

  const handleConfirmSubmit = async () => {
    if (isSubmitting || cartEntries.length === 0) return;
    setSubmitError('');
    setIsSubmitting(true);
    try {
      const result = await onSubmitOrder(remarks.trim());
      if (result.ok) {
        setRemarks('');
        setSubmittedOrder({ order: result.order, offlineSaved: result.offlineSaved });
      } else {
        setSubmitError(result.error || (isHi ? 'ऑर्डर सबमिट नहीं हो सका। कृपया पुनः प्रयास करें।' : 'Could not submit order. Please try again.'));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Search Controls */}
      <div className="bg-white dark:bg-[#0F1D32] border border-[#E5D8C8] dark:border-[#4A3124] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-[#3B241B] dark:text-white">
              {isEasyMode
                ? isHi
                  ? 'आसान ऑर्डर कैटलॉग'
                  : 'Easy Product Ordering'
                : isHi
                ? 'प्रोडक्ट कैटलॉग एवं त्वरित ऑर्डर'
                : 'Product Catalogue & Fast Order'}
            </h1>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
              {filteredProducts.length} {isHi ? 'प्रोडक्ट उपलब्ध' : 'products listed'} ·{' '}
              {isHi ? 'मात्रा चुनें और तुरंत ऑर्डर सबमिट करें' : 'Select quantities and submit your order'}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenPhotoOrder}
            className="h-11 px-4 rounded-xl bg-[#ECFDF5] dark:bg-[#0F2F2A] border border-[#C9A06A]/35 text-[#5A3828] dark:text-[#2DD4BF] text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#C9A06A] hover:text-white transition-colors cursor-pointer shrink-0"
          >
            <Camera className="w-4 h-4" />
            <span>{isHi ? 'पर्ची फोटो अपलोड करें' : 'Upload Order Photo'}</span>
          </button>
        </div>

        {/* Ordering restriction warning */}
        {!canPlaceOrder && (
          <div className="p-3 rounded-xl bg-[#FEF2F2] dark:bg-[#3B1219] border border-[#FCA5A5]/40 text-xs text-[#991B1B] dark:text-[#FCA5A5] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              {restrictionReason ||
                (isHi
                  ? 'आपके खाते से ऑनलाइन ऑर्डर अभी अस्थायी रूप से बंद हैं। कृपया मोनिका इंडस्ट्रीज कार्यालय से संपर्क करें।'
                  : 'Online order placement is currently restricted on your account. Please contact Monika Industries office.')}
            </span>
          </div>
        )}

        {/* Search bar with instant suggestions */}
        <div className="relative">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setTimeout(() => setSearchFocused(false), 160)}
            placeholder={
              isHi
                ? 'प्रोडक्ट, कंपनी या पैक साइज़ खोजें (जैसे Parle, Biscuits, Paper Cup)...'
                : 'Search product, company, brand or pack size...'
            }
            className="w-full h-11 pl-10 pr-10 rounded-xl bg-[#F8FAFC] dark:bg-[#3B241B] border border-[#CBD5E1] dark:border-[#243957] text-sm text-[#3B241B] dark:text-white placeholder:text-[#94A3B8] focus:outline-none focus:border-[#3B241B]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-[#64748B] hover:text-[#3B241B] dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          {searchFocused && searchSuggestions.length > 0 && (
            <div className="absolute z-30 left-0 right-0 mt-1.5 bg-white dark:bg-[#0F1D32] border border-[#CBD5E1] dark:border-[#243957] rounded-xl shadow-lg overflow-hidden">
              {searchSuggestions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onMouseDown={() => {
                    setSearch(s.name);
                    setSearchFocused(false);
                  }}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-[#F8FAFC] dark:hover:bg-[#3B241B] flex items-center justify-between gap-2 text-xs cursor-pointer"
                >
                  <span className="font-semibold text-[#3B241B] dark:text-white truncate">{s.name}</span>
                  <span className="text-[#64748B] dark:text-[#94A3B8] shrink-0">{s.company || s.category}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Segment Tabs: All / Frequent / Recent / Favorites */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {[
            { id: 'ALL' as CatalogFilterTab, label: isHi ? 'सभी प्रोडक्ट' : 'All Products' },
            {
              id: 'FREQUENT' as CatalogFilterTab,
              label: isHi ? `नियमित (${frequentIds.length})` : `Frequent (${frequentIds.length})`,
            },
            {
              id: 'RECENT' as CatalogFilterTab,
              label: isHi ? `हाल के (${recentIds.length})` : `Recent (${recentIds.length})`,
            },
            {
              id: 'FAVORITES' as CatalogFilterTab,
              label: isHi ? `पसंदीदा (${favorites.length})` : `Saved (${favorites.length})`,
            },
          ].map((seg) => (
            <button
              key={seg.id}
              type="button"
              onClick={() => setActiveSegment(seg.id)}
              className={`h-9 px-3.5 rounded-lg text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
                activeSegment === seg.id
                  ? 'bg-[#3B241B] text-white dark:bg-[#3B241B]'
                  : 'bg-[#EEE5DA] dark:bg-[#3B241B] text-[#475569] dark:text-[#CBD5E1] hover:text-[#3B241B] dark:hover:text-white'
              }`}
            >
              {seg.label}
            </button>
          ))}
        </div>

        {/* Company-wise filter bar */}
        {companies.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => {
                setSelectedCompany('ALL');
                setSelectedBrand('ALL');
              }}
              className={`h-8 px-3 rounded-lg text-xs font-medium shrink-0 border transition-colors cursor-pointer ${
                selectedCompany === 'ALL'
                  ? 'border-[#3B241B] bg-[#EEE5DA] text-[#3B241B] dark:bg-[#3B241B]/20 dark:text-[#93C5FD]'
                  : 'border-[#E5D8C8] dark:border-[#4A3124] text-[#475569] dark:text-[#94A3B8]'
              }`}
            >
              {isHi ? 'सभी कंपनियाँ' : 'All Companies'}
            </button>
            {companies.map((comp) => (
              <button
                key={comp}
                type="button"
                onClick={() => {
                  setSelectedCompany(comp);
                  setSelectedBrand('ALL');
                }}
                className={`h-8 px-3 rounded-lg text-xs font-medium shrink-0 border transition-colors cursor-pointer ${
                  selectedCompany === comp
                    ? 'border-[#3B241B] bg-[#EEE5DA] text-[#3B241B] dark:bg-[#3B241B]/20 dark:text-[#93C5FD]'
                    : 'border-[#E5D8C8] dark:border-[#4A3124] text-[#475569] dark:text-[#94A3B8]'
                }`}
              >
                {comp}
              </button>
            ))}
          </div>
        )}

        {/* Brand sub-filter in Standard Mode */}
        {!isEasyMode && brands.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pt-1 border-t border-[#EEE5DA] dark:border-[#1A2C47]">
            <span className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] mr-1 shrink-0">
              {isHi ? 'ब्रांड:' : 'Brand:'}
            </span>
            <button
              type="button"
              onClick={() => setSelectedBrand('ALL')}
              className={`h-7 px-2.5 rounded-md text-[11px] font-semibold shrink-0 cursor-pointer ${
                selectedBrand === 'ALL'
                  ? 'bg-[#C9A06A] text-white'
                  : 'text-[#64748B] dark:text-[#94A3B8] hover:bg-[#EEE5DA] dark:hover:bg-[#3B241B]'
              }`}
            >
              {isHi ? 'सभी' : 'All'}
            </button>
            {brands.map((br) => (
              <button
                key={br}
                type="button"
                onClick={() => setSelectedBrand(br)}
                className={`h-7 px-2.5 rounded-md text-[11px] font-semibold shrink-0 cursor-pointer ${
                  selectedBrand === br
                    ? 'bg-[#C9A06A] text-white'
                    : 'text-[#64748B] dark:text-[#94A3B8] hover:bg-[#EEE5DA] dark:hover:bg-[#3B241B]'
                }`}
              >
                {br}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Product Grid */}
      {filteredProducts.length === 0 ? (
        <div className="bg-white dark:bg-[#0F1D32] border border-[#E5D8C8] dark:border-[#4A3124] rounded-2xl p-10 text-center">
          <Package className="w-10 h-10 text-[#94A3B8] mx-auto mb-3" />
          <p className="text-sm font-bold text-[#3B241B] dark:text-white">
            {isHi ? 'कोई प्रोडक्ट नहीं मिला' : 'No matching products found'}
          </p>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
            {isHi
              ? 'कृपया खोज शब्द बदलें या सभी कंपनियों को चुनें।'
              : 'Try adjusting your search or resetting company filters.'}
          </p>
          {(search || selectedCompany !== 'ALL' || activeSegment !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setSelectedCompany('ALL');
                setSelectedBrand('ALL');
                setActiveSegment('ALL');
              }}
              className="mt-4 h-10 px-4 rounded-xl bg-[#3B241B] dark:bg-[#3B241B] text-white text-xs font-semibold cursor-pointer"
            >
              {isHi ? 'फ़िल्टर साफ़ करें' : 'Reset Filters'}
            </button>
          )}
        </div>
      ) : (
        <div
          className={`grid gap-3 sm:gap-4 ${
            isEasyMode
              ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
              : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
          }`}
        >
          {filteredProducts.map((p) => {
            const qty = cart[p.id] || 0;
            const isFav = favorites.includes(p.id);
            const unavailable =
              p.isActive === false ||
              p.availability === 'DISCONTINUED' ||
              p.availability === 'TEMPORARILY_UNAVAILABLE' ||
              p.availability === 'HIDDEN_FROM_SHOPKEEPER';
            const showRate = Boolean(
              shopVisFlags?.showSellingRate && typeof p.sellingRate === 'number' && p.sellingRate > 0
            );
            const showMrp = Boolean(shopVisFlags?.showMrp && typeof p.mrp === 'number' && p.mrp > 0);
            const cartonInfo =
              shopVisFlags?.showCartonQuantity && p.casePack
                ? `${p.casePack} ${isHi ? 'पीस/कार्टन' : 'pcs/carton'}`
                : null;

            return (
              <article
                key={p.id}
                className="bg-white dark:bg-[#0F1D32] border border-[#E5D8C8] dark:border-[#4A3124] rounded-2xl p-3 sm:p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="relative aspect-[4/3] w-full rounded-xl bg-[#F8FAFC] dark:bg-[#3B241B] overflow-hidden mb-3 flex items-center justify-center">
                    <SafeImage
                      src={p.imageUrl}
                      alt={p.name}
                      className="w-full h-full object-contain p-2.5"
                      fallbackText={p.company || p.name}
                    />
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(p.id)}
                      aria-label={isFav ? 'Remove from saved' : 'Save favorite'}
                      className={`absolute top-2 right-2 w-8 h-8 rounded-lg flex items-center justify-center bg-white/90 dark:bg-[#291810]/90 border border-[#E5D8C8] dark:border-[#4A3124] cursor-pointer ${
                        isFav ? 'text-[#E11D48]' : 'text-[#94A3B8] hover:text-[#E11D48]'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
                    </button>
                  </div>

                  <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] truncate">
                    {[p.company, p.brand && p.brand !== p.company ? p.brand : null].filter(Boolean).join(' · ') ||
                      p.category}
                  </p>
                  <h3
                    className={`font-bold text-[#3B241B] dark:text-white leading-snug mt-0.5 line-clamp-2 ${
                      isEasyMode ? 'text-base' : 'text-sm'
                    }`}
                  >
                    {p.name}
                  </h3>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
                    {[p.packingSize || p.unit, cartonInfo].filter(Boolean).join(' · ')}
                  </p>

                  {/* Strictly sanitized pricing: ONLY when Admin visibility allows AND API supplied it */}
                  {(showRate || showMrp) && (
                    <div className="flex items-baseline gap-2 mt-2">
                      {showRate && (
                        <span className="text-sm font-bold text-[#3B241B] dark:text-white tabular-nums">
                          {formatInr(p.sellingRate!)}
                        </span>
                      )}
                      {showMrp && (
                        <span className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                          MRP {formatInr(p.mrp!)}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Availability Status (Zero numeric stock leaked) */}
                  <p
                    className={`text-[11px] font-semibold mt-1.5 ${
                      unavailable
                        ? 'text-[#BE123C] dark:text-[#FB7185]'
                        : 'text-[#5A3828] dark:text-[#2DD4BF]'
                    }`}
                  >
                    {unavailable
                      ? isHi
                        ? 'फिलहाल उपलब्ध नहीं'
                        : 'Currently Unavailable'
                      : isHi
                      ? 'ऑर्डर के लिए उपलब्ध'
                      : 'Available for Order'}
                  </p>
                </div>

                {/* Add to Order / Quantity Stepper */}
                {unavailable || !canPlaceOrder ? (
                  <div className="h-11 rounded-xl bg-[#EEE5DA] dark:bg-[#162843] flex items-center justify-center text-xs font-semibold text-[#64748B] dark:text-[#94A3B8]">
                    {unavailable ? (isHi ? 'स्टॉक नहीं' : 'Unavailable') : isHi ? 'ऑर्डर बंद' : 'Restricted'}
                  </div>
                ) : qty > 0 ? (
                  <div className="flex items-center justify-between bg-[#3B241B] dark:bg-[#3B241B] text-white rounded-xl h-11 px-1.5">
                    <button
                      type="button"
                      onClick={() => onUpdateCartQty(p.id, -1)}
                      className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-white/15 cursor-pointer"
                      aria-label="Decrease"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="number"
                      min={0}
                      max={9999}
                      value={qty}
                      onChange={(e) => {
                        const val = Math.max(0, Math.min(9999, parseInt(e.target.value || '0', 10) || 0));
                        onSetCartQty(p.id, val);
                      }}
                      aria-label={`${p.name} quantity`}
                      className="w-12 text-center bg-transparent text-sm font-bold tabular-nums focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => onUpdateCartQty(p.id, 1)}
                      className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-white/15 cursor-pointer"
                      aria-label="Increase"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onUpdateCartQty(p.id, 1)}
                    className="w-full h-11 rounded-xl border border-[#C9A06A] text-[#5A3828] dark:text-[#2DD4BF] dark:border-[#C9A06A]/60 hover:bg-[#C9A06A] hover:text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{isHi ? 'ऑर्डर में जोड़ें' : 'Add to Order'}</span>
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Compact Sticky Cart Bar when items are in Cart (clears 60px mobile bottom nav) */}
      {totalCartLines > 0 && !isCartDrawerOpen && (
        <div className="fixed bottom-[68px] lg:bottom-6 inset-x-3 sm:inset-x-auto sm:right-6 sm:left-auto z-30">
          <button
            type="button"
            onClick={() => {
              setSubmittedOrder(null);
              setSubmitError('');
              onSetCartDrawerOpen(true);
            }}
            className="w-full sm:w-auto sm:min-w-[320px] h-12 px-4 rounded-xl bg-[#3B241B] dark:bg-[#3B241B] text-white shadow-lg flex items-center justify-between gap-4 hover:opacity-95 transition-opacity cursor-pointer"
          >
            <div className="flex items-center gap-2.5 text-left">
              <ShoppingCart className="w-4 h-4 text-[#5EEAD4]" />
              <span className="text-xs sm:text-sm font-bold tabular-nums">
                {totalCartLines} {isHi ? 'आइटम' : 'items'} · {totalCartUnits} {isHi ? 'मात्रा' : 'qty'}
                {canShowRateTotal && estimatedTotal > 0 ? ` · ${formatInr(estimatedTotal)}` : ''}
              </span>
            </div>
            <span className="text-xs font-bold text-[#5EEAD4] inline-flex items-center gap-1 shrink-0">
              <span>{isHi ? 'ऑर्डर जांचें' : 'Review Order'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>
        </div>
      )}

      {/* Order Review & Submit Drawer / Modal */}
      {isCartDrawerOpen && (
        <div className="fixed inset-0 z-50 bg-[#1A120E]/65 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4">
          <div className="w-full sm:max-w-lg max-h-[90vh] bg-white dark:bg-[#0F1D32] rounded-t-2xl sm:rounded-2xl border border-[#E5D8C8] dark:border-[#4A3124] flex flex-col overflow-hidden shadow-2xl">
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-[#E5D8C8] dark:border-[#4A3124] flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#3B241B] dark:text-white">
                  {submittedOrder
                    ? isHi
                      ? 'ऑर्डर सफलतापूर्वक दर्ज हुआ'
                      : 'Order Submitted Successfully'
                    : isHi
                    ? 'ऑर्डर की समीक्षा करें'
                    : 'Review & Place Order'}
                </h2>
                {!submittedOrder && (
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                    {totalCartLines} {isHi ? 'प्रोडक्ट' : 'products'} · {totalCartUnits} {isHi ? 'कुल मात्रा' : 'total qty'}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSubmittedOrder(null);
                  onSetCartDrawerOpen(false);
                }}
                aria-label="Close"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#EEE5DA] dark:hover:bg-[#3B241B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Post-Submit Confirmation View */}
            {submittedOrder ? (
              <div className="p-6 text-center space-y-4">
                <div className="w-14 h-14 rounded-full bg-[#ECFDF5] dark:bg-[#0F2F2A] text-[#C9A06A] mx-auto flex items-center justify-center">
                  {submittedOrder.offlineSaved ? <WifiOff className="w-7 h-7" /> : <CheckCircle2 className="w-7 h-7" />}
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[#3B241B] dark:text-white">
                    {submittedOrder.offlineSaved
                      ? isHi
                        ? 'ऑफ़लाइन ड्राफ़्ट सुरक्षित हो गया'
                        : 'Saved as Offline Order Draft'
                      : isHi
                      ? 'आपका ऑर्डर मोनिका इंडस्ट्रीज को भेज दिया गया है'
                      : 'Your order has been placed with Monika Industries'}
                  </h3>
                  {submittedOrder.order && (
                    <p className="text-sm font-semibold text-[#3B241B] dark:text-[#60A5FA] mt-1.5">
                      {isHi ? 'ऑर्डर नंबर:' : 'Order Number:'} {submittedOrder.order.orderNumber}
                    </p>
                  )}
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
                    {submittedOrder.offlineSaved
                      ? isHi
                        ? 'इंटरनेट चालू होते ही यह ऑर्डर ऑटोमैटिक सिंक हो जाएगा।'
                        : 'This order will sync automatically as soon as internet returns.'
                      : isHi
                      ? `वर्तमान स्थिति: ${submittedOrder.order?.status.replace(/_/g, ' ') || 'लंबित'}`
                      : `Current Status: ${submittedOrder.order?.status.replace(/_/g, ' ') || 'Pending'}`}
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                  {submittedOrder.order ? (
                    <button
                      type="button"
                      onClick={() => {
                        const ord = submittedOrder.order!;
                        setSubmittedOrder(null);
                        onSetCartDrawerOpen(false);
                        onTrackOrder(ord);
                      }}
                      className="flex-1 h-11 rounded-xl bg-[#3B241B] dark:bg-[#3B241B] text-white text-sm font-semibold cursor-pointer"
                    >
                      {isHi ? 'ऑर्डर ट्रैक करें' : 'Track This Order'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setSubmittedOrder(null);
                        onSetCartDrawerOpen(false);
                        onGoToOrders();
                      }}
                      className="flex-1 h-11 rounded-xl bg-[#3B241B] dark:bg-[#3B241B] text-white text-sm font-semibold cursor-pointer"
                    >
                      {isHi ? 'मेरे ऑर्डर देखें' : 'Go to My Orders'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSubmittedOrder(null);
                      onSetCartDrawerOpen(false);
                    }}
                    className="flex-1 h-11 rounded-xl border border-[#CBD5E1] dark:border-[#243957] text-sm font-semibold text-[#3B241B] dark:text-white cursor-pointer"
                  >
                    {isHi ? 'कैटलॉग पर लौटें' : 'Continue Browsing'}
                  </button>
                </div>
              </div>
            ) : cartEntries.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <ShoppingCart className="w-10 h-10 text-[#94A3B8] mx-auto" />
                <p className="text-sm font-semibold text-[#3B241B] dark:text-white">
                  {isHi ? 'आपका ऑर्डर कार्ट खाली है' : 'Your order cart is empty'}
                </p>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  {isHi ? 'ऑर्डर देने के लिए कैटलॉग से प्रोडक्ट जोड़ें।' : 'Add products from the catalogue to place an order.'}
                </p>
              </div>
            ) : (
              <>
                {/* Cart Items List */}
                <div className="flex-1 overflow-y-auto px-5 py-3 divide-y divide-[#EEE5DA] dark:divide-[#1A2C47]">
                  {cartEntries.map(({ product, qty }) => (
                    <div key={product.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-[#3B241B] dark:text-white truncate">{product.name}</p>
                        <p className="text-xs text-[#64748B] dark:text-[#94A3B8] truncate">
                          {[product.company || product.category, product.packingSize || product.unit].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="flex items-center border border-[#CBD5E1] dark:border-[#243957] rounded-lg h-9">
                          <button
                            type="button"
                            onClick={() => onUpdateCartQty(product.id, -1)}
                            className="w-8 h-full flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] cursor-pointer"
                            aria-label="Decrease"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-8 text-center text-xs font-bold tabular-nums">{qty}</span>
                          <button
                            type="button"
                            onClick={() => onUpdateCartQty(product.id, 1)}
                            className="w-8 h-full flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] cursor-pointer"
                            aria-label="Increase"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => onSetCartQty(product.id, 0)}
                          aria-label="Remove item"
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#94A3B8] hover:text-[#DC2626] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Remarks & Submit Footer */}
                <div className="p-5 border-t border-[#E5D8C8] dark:border-[#4A3124] bg-[#F8FAFC] dark:bg-[#291810] space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1">
                      {isHi ? 'ऑर्डर नोट / डिलीवरी निर्देश (वैकल्पिक)' : 'Order Remarks / Delivery Note (Optional)'}
                    </label>
                    <input
                      type="text"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      maxLength={240}
                      placeholder={isHi ? 'जैसे: सुबह भेजना, ताज़ा बैच देना...' : 'e.g. Send fresh batch, morning delivery...'}
                      className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#3B241B] border border-[#CBD5E1] dark:border-[#243957] text-xs text-[#3B241B] dark:text-white focus:outline-none focus:border-[#3B241B]"
                    />
                  </div>

                  {submitError && (
                    <div className="p-2.5 rounded-lg bg-[#FEF2F2] dark:bg-[#3B1219] text-xs text-[#B91C1C] dark:text-[#FCA5A5]">
                      {submitError}
                    </div>
                  )}

                  {canShowRateTotal && estimatedTotal > 0 && (
                    <div className="flex items-center justify-between text-xs text-[#475569] dark:text-[#CBD5E1]">
                      <span>{isHi ? 'अनुमानित राशि (अंतिम बिल BUSY के अनुसार)' : 'Estimated Value (Final bill via BUSY)'}</span>
                      <span className="text-sm font-bold text-[#3B241B] dark:text-white tabular-nums">
                        {formatInr(estimatedTotal)}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={onClearCart}
                      disabled={isSubmitting}
                      className="h-11 px-4 rounded-xl border border-[#CBD5E1] dark:border-[#243957] text-xs font-semibold text-[#64748B] hover:text-[#DC2626] cursor-pointer disabled:opacity-50"
                    >
                      {isHi ? 'खाली करें' : 'Clear'}
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmSubmit}
                      disabled={isSubmitting || !canPlaceOrder}
                      className="flex-1 h-11 rounded-xl bg-[#C9A06A] hover:bg-[#B38A54] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <span>
                        {isSubmitting
                          ? isHi
                            ? 'ऑर्डर भेजा जा रहा है...'
                            : 'Submitting Order...'
                          : isHi
                          ? 'ऑर्डर कन्फर्म करें'
                          : 'Confirm & Place Order'}
                      </span>
                      {!isSubmitting && <ArrowRight className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

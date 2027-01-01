import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  MapPin,
  Minus,
  Package,
  Phone,
  Plus,
  Search,
  ShoppingCart,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Order, Product, Retailer } from '../../types';
import { SafeImage } from '../common/SafeImage';
import {
  evaluateCompanyVillageVisibility,
  evaluateProductVillageVisibility,
  resolveVillageContext,
} from '../../utils/villageVisibility';

interface BillerCreateOrderModalProps {
  open: boolean;
  onClose: () => void;
  onOrderCreated: (order: Order) => void;
}

interface CartEntry {
  productId: string;
  cartons: number;
  pieces: number;
}

const formatInr = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

const formatDateShort = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const BillerCreateOrderModal: React.FC<BillerCreateOrderModalProps> = ({
  open,
  onClose,
  onOrderCreated,
}) => {
  const {
    currentUser,
    retailers,
    companies,
    products,
    orders,
    payments,
    villages: villageMaster,
    villageVisibilityRules,
    createOrder,
  } = useApp();

  const billerPerms = currentUser?.billerPermissions as Record<string, unknown> | undefined;
  const isAdmin = currentUser?.role === 'ADMIN';
  const canSeeStock = isAdmin || billerPerms?.viewProductStock !== false;
  const canSeeOutstanding = isAdmin || billerPerms?.viewLedger !== false;

  // 3 Clean Navigable Views covering all 5 Workflow Steps:
  // Step 1: Shop Select & Profile -> Step 2-3-4: Company & Product Selection (with Live Cart) -> Step 5: Review & Submit
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: Shop selection state
  const [shopSearch, setShopSearch] = useState('');
  const [villageFilter, setVillageFilter] = useState('ALL');
  const [selectedRetailerId, setSelectedRetailerId] = useState<string>('');

  // Step 2: Company & Product selection state
  const [companySearch, setCompanySearch] = useState('');
  const [selectedCompany, setSelectedCompany] = useState<string>('ALL');
  const [productSearch, setProductSearch] = useState('');
  const [draftQtyMap, setDraftQtyMap] = useState<Record<string, { cs: number; pcs: number }>>({});
  const [cart, setCart] = useState<Record<string, CartEntry>>({});

  // Step 3 (Review): Order metadata
  const [paymentType, setPaymentType] = useState<'CREDIT' | 'CASH'>('CREDIT');
  const [isEmergency, setIsEmergency] = useState(false);
  const [orderNotes, setOrderNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const villages = useMemo(() => {
    const set = new Set<string>();
    retailers.forEach((r) => {
      if (r.village) set.add(r.village);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [retailers]);

  const filteredRetailers = useMemo(() => {
    const q = shopSearch.trim().toLowerCase();
    return retailers
      .filter((r) => r.status === 'APPROVED')
      .filter((r) => {
        if (villageFilter !== 'ALL' && r.village !== villageFilter) return false;
        if (q) {
          const hit =
            r.shopName.toLowerCase().includes(q) ||
            (r.retailerCode || r.id).toLowerCase().includes(q) ||
            (r.ownerName || '').toLowerCase().includes(q) ||
            (r.phone || '').toLowerCase().includes(q) ||
            (r.village || '').toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => a.shopName.localeCompare(b.shopName));
  }, [retailers, shopSearch, villageFilter]);

  const selectedRetailer: Retailer | undefined = useMemo(
    () => retailers.find((r) => r.id === selectedRetailerId),
    [retailers, selectedRetailerId]
  );

  // Selected shop's last order & last payment
  const selectedShopMeta = useMemo(() => {
    if (!selectedRetailer) return null;
    const shopOrders = orders
      .filter((o) => o.retailerId === selectedRetailer.id && o.status !== 'CANCELLED')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const shopPayments = payments
      .filter((p) => p.retailerId === selectedRetailer.id)
      .sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || ''));

    return {
      outstanding: Number(selectedRetailer.busyOutstandingAmount ?? selectedRetailer.currentDue ?? 0),
      lastOrder: shopOrders[0],
      lastPayment: shopPayments[0],
    };
  }, [selectedRetailer, orders, payments]);

  const selectedShopVillageCtx = useMemo(
    () =>
      selectedRetailer
        ? resolveVillageContext(
            { villageId: selectedRetailer.villageId, village: selectedRetailer.village },
            villageMaster
          )
        : null,
    [selectedRetailer, villageMaster]
  );

  // Active available products strictly filtered by selected shop's registered village visibility
  const availableProducts = useMemo(
    () =>
      products.filter((p) => {
        if (p.isActive === false) return false;
        if (p.availability && p.availability !== 'AVAILABLE') return false;
        if (!selectedShopVillageCtx) return true;
        return evaluateProductVillageVisibility({
          product: p,
          village: selectedShopVillageCtx,
          companies,
          rules: villageVisibilityRules,
        }).visible;
      }),
    [products, selectedShopVillageCtx, companies, villageVisibilityRules]
  );

  // Company cards with product count & logo (respecting village visibility)
  const companyCards = useMemo(() => {
    const counts = new Map<string, number>();
    availableProducts.forEach((p) => {
      const c = p.company || 'Other';
      counts.set(c, (counts.get(c) || 0) + 1);
    });
    const list: Array<{ name: string; logoUrl?: string; count: number }> = [];
    const seen = new Set<string>();

    companies
      .filter((c) => c.status !== 'INACTIVE')
      .filter((c) =>
        selectedShopVillageCtx
          ? evaluateCompanyVillageVisibility({
              companyName: c.name,
              village: selectedShopVillageCtx,
              companies,
              companyRules: villageVisibilityRules.companyRules,
            }).visible
          : true
      )
      .sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999) || a.name.localeCompare(b.name))
      .forEach((c) => {
        const cnt = counts.get(c.name) || 0;
        if (cnt > 0) {
          seen.add(c.name);
          list.push({ name: c.name, logoUrl: c.logoUrl, count: cnt });
        }
      });

    counts.forEach((cnt, name) => {
      if (!seen.has(name)) {
        list.push({ name, count: cnt });
      }
    });

    const q = companySearch.trim().toLowerCase();
    return q ? list.filter((c) => c.name.toLowerCase().includes(q)) : list;
  }, [companies, availableProducts, companySearch, selectedShopVillageCtx, villageVisibilityRules.companyRules]);

  const visibleProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return availableProducts.filter((p) => {
      if (selectedCompany !== 'ALL' && (p.company || 'Other') !== selectedCompany) return false;
      if (q) {
        const hit =
          p.name.toLowerCase().includes(q) ||
          (p.hindiName || '').toLowerCase().includes(q) ||
          (p.productCode || '').toLowerCase().includes(q) ||
          (p.company || '').toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [availableProducts, selectedCompany, productSearch]);

  // Consolidated Cart Lines with live CS/PCS conversion
  const cartLines = useMemo(() => {
    return Object.values(cart)
      .filter((entry) => entry.cartons > 0 || entry.pieces > 0)
      .map((entry) => {
        const prod = products.find((p) => p.id === entry.productId);
        if (!prod) return null;
        const casePack = Math.max(1, Number(prod.casePack || 1));
        const totalUnits = entry.cartons * casePack + entry.pieces;
        const rate = Number(prod.sellingRate ?? prod.ratePerUnit ?? 0);
        const amount = Number((totalUnits * rate).toFixed(2));
        return {
          product: prod,
          cartons: entry.cartons,
          pieces: entry.pieces,
          casePack,
          totalUnits,
          rate,
          amount,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [cart, products]);

  const grandTotal = useMemo(
    () => Number(cartLines.reduce((s, l) => s + l.amount, 0).toFixed(2)),
    [cartLines]
  );
  const totalCases = useMemo(() => cartLines.reduce((s, l) => s + l.cartons, 0), [cartLines]);
  const totalPieces = useMemo(() => cartLines.reduce((s, l) => s + l.pieces, 0), [cartLines]);

  const getDraftQty = (prodId: string) => {
    if (draftQtyMap[prodId]) return draftQtyMap[prodId];
    if (cart[prodId]) return { cs: cart[prodId].cartons, pcs: cart[prodId].pieces };
    return { cs: 0, pcs: 0 };
  };

  const setProductDraft = (prodId: string, next: { cs: number; pcs: number }) => {
    const clean = {
      cs: Math.max(0, Math.floor(Number(next.cs) || 0)),
      pcs: Math.max(0, Math.floor(Number(next.pcs) || 0)),
    };
    setDraftQtyMap((prev) => ({ ...prev, [prodId]: clean }));
    // Auto-sync immediately into consolidated cart (zero duplicate product rows!)
    setCart((prev) => {
      if (clean.cs === 0 && clean.pcs === 0) {
        const copy = { ...prev };
        delete copy[prodId];
        return copy;
      }
      return {
        ...prev,
        [prodId]: { productId: prodId, cartons: clean.cs, pieces: clean.pcs },
      };
    });
  };

  const removeFromCart = (prodId: string) => {
    setCart((prev) => {
      const copy = { ...prev };
      delete copy[prodId];
      return copy;
    });
    setDraftQtyMap((prev) => ({ ...prev, [prodId]: { cs: 0, pcs: 0 } }));
  };

  const resetAndClose = () => {
    setStep(1);
    setShopSearch('');
    setVillageFilter('ALL');
    setSelectedRetailerId('');
    setCompanySearch('');
    setSelectedCompany('ALL');
    setProductSearch('');
    setDraftQtyMap({});
    setCart({});
    setPaymentType('CREDIT');
    setIsEmergency(false);
    setOrderNotes('');
    setError(null);
    onClose();
  };

  const handleSubmitOrder = async () => {
    if (!selectedRetailer || cartLines.length === 0) return;
    setError(null);
    setSubmitting(true);
    try {
      const created = await createOrder({
        retailerId: selectedRetailer.id,
        retailerName: selectedRetailer.shopName,
        retailerPhone: selectedRetailer.phone,
        village: selectedRetailer.village,
        beatId: selectedRetailer.beatId || '',
        salesmanId: selectedRetailer.assignedSalesmanId || currentUser.id,
        salesmanName: currentUser.name,
        billerId: currentUser.id,
        billerName: currentUser.name,
        placedByRole: 'BILLER',
        orderMode: 'MANUAL',
        orderSource: 'BILLER_DIRECT',
        orderCategory: 'DIRECT_CALL',
        paymentType,
        isEmergency,
        orderRemarks: orderNotes.trim() || undefined,
        deliveryNotes: orderNotes.trim() || undefined,
        items: cartLines.map((l) => ({
          productId: l.product.id,
          productName: l.product.name,
          company: l.product.company,
          unit: l.product.unit,
          casePack: l.casePack,
          cartons: l.cartons,
          pieces: l.pieces,
          quantity: l.totalUnits,
          rate: l.rate,
          total: l.amount,
        })),
        subtotal: grandTotal,
        schemeDiscount: 0,
        taxAmount: 0,
        totalAmount: grandTotal,
      } as any);

      setSubmitting(false);
      if (!created) {
        setError('ऑर्डर सेव नहीं हो सका — कृपया दुकान का स्टेटस या कनेक्शन जांचें।');
        return;
      }
      onOrderCreated(created);
      resetAndClose();
    } catch (e) {
      setSubmitting(false);
      setError(e instanceof Error ? e.message : 'ऑर्डर बनाने में त्रुटि आई।');
    }
  };

  if (!open) return null;

  const isShopLocked = Boolean(
    selectedRetailer &&
      (selectedRetailer.orderLocked ||
        selectedRetailer.fullLoginLocked ||
        selectedRetailer.manualHold ||
        selectedRetailer.holdMode === 'ORDER_HOLD' ||
        selectedRetailer.holdMode === 'PAYMENT_HOLD' ||
        selectedRetailer.holdMode === 'LOGIN_BLOCK')
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-2 sm:p-4">
      <div className="w-full max-w-6xl h-[92dvh] bg-[#F5F7FB] rounded-2xl border border-[#E5EAF1] shadow-2xl overflow-hidden flex flex-col text-xs">
        {/* Modal Header */}
        <div className="px-5 py-3.5 bg-[#111C35] text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            <h3 className="font-bold text-sm sm:text-base flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-[#0F9D91]" />
              <span>Create Sale Order (Biller Direct → Available Packing Queue)</span>
            </h3>
            <p className="text-[11px] text-slate-300">
              Shop Select → Company &amp; Product Cards (CS / PCS) → Order Review → सीधे Packers के Available Orders में
            </p>
          </div>

          {/* Stepper Indicator */}
          <div className="flex items-center gap-1.5 text-[11px] font-bold">
            {(
              [
                [1, '1. Select Shop'],
                [2, `2. Products (${cartLines.length})`],
                [3, '3. Review & Submit'],
              ] as const
            ).map(([num, lbl]) => (
              <button
                key={num}
                type="button"
                disabled={(num === 2 && (!selectedRetailer || isShopLocked)) || (num === 3 && cartLines.length === 0)}
                onClick={() => setStep(num)}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  step === num
                    ? 'bg-[#315FEA] text-white'
                    : step > num
                    ? 'bg-[#0F9D91] text-white'
                    : 'bg-white/10 text-slate-300'
                }`}
              >
                {lbl}
              </button>
            ))}
            <button
              type="button"
              onClick={resetAndClose}
              className="ml-2 p-1 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Error Strip */}
        {error && (
          <div className="mx-5 mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold flex items-center gap-2 shrink-0">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {/* ============================================================== */}
          {/* STEP 1: SHOP SELECTION & FULL SHOP PROFILE                     */}
          {/* ============================================================== */}
          {step === 1 && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Left: Searchable Shop Directory */}
              <div className="lg:col-span-7 space-y-3">
                <div className="bg-white rounded-xl border border-[#E5EAF1] p-3 flex flex-wrap gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-3.5 h-3.5 text-[#718096] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={shopSearch}
                      onChange={(e) => setShopSearch(e.target.value)}
                      placeholder="Search Shop Name, Shop ID, Owner Name, Mobile..."
                      className="mi-input pl-8 w-full"
                    />
                  </div>
                  <select
                    value={villageFilter}
                    onChange={(e) => setVillageFilter(e.target.value)}
                    className="mi-input font-semibold"
                  >
                    <option value="ALL">All Villages ({villages.length})</option>
                    {villages.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="bg-white rounded-xl border border-[#E5EAF1] divide-y divide-[#E5EAF1] max-h-[58dvh] overflow-y-auto">
                  {filteredRetailers.length === 0 ? (
                    <div className="p-8 text-center text-[#718096]">कोई स्वीकृत दुकान (Shop) नहीं मिली।</div>
                  ) : (
                    filteredRetailers.map((r) => {
                      const locked = Boolean(r.orderLocked || r.fullLoginLocked || r.manualHold);
                      const active = r.id === selectedRetailerId;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => {
                            if (r.id !== selectedRetailerId) {
                              const nextVillageCtx = resolveVillageContext(
                                { villageId: r.villageId, village: r.village },
                                villageMaster
                              );
                              setCart((prev) => {
                                const filtered: Record<string, CartEntry> = {};
                                Object.entries(prev).forEach(([pid, entry]) => {
                                  const prod = products.find((p) => p.id === pid);
                                  if (
                                    prod &&
                                    evaluateProductVillageVisibility({
                                      product: prod,
                                      village: nextVillageCtx,
                                      companies,
                                      rules: villageVisibilityRules,
                                    }).visible
                                  ) {
                                    filtered[pid] = entry;
                                  }
                                });
                                return filtered;
                              });
                              setSelectedCompany('ALL');
                            }
                            setSelectedRetailerId(r.id);
                            setError(null);
                          }}
                          className={`w-full text-left p-3.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                            active ? 'bg-blue-50/90 border-l-4 border-l-[#315FEA]' : 'hover:bg-[#F5F7FB]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-sm text-[#18243A] truncate">{r.shopName}</span>
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-[#718096]">
                                {r.retailerCode || r.id}
                              </span>
                              {locked && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold">
                                  LOCKED / HOLD
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#718096] flex flex-wrap gap-3 mt-0.5">
                              <span>Owner: <strong className="text-[#18243A]">{r.ownerName}</strong></span>
                              <span className="inline-flex items-center gap-0.5"><MapPin className="w-3 h-3" /> {r.village}</span>
                              <span className="inline-flex items-center gap-0.5 font-mono"><Phone className="w-3 h-3" /> {r.phone}</span>
                            </div>
                          </div>
                          {active && <CheckCircle2 className="w-5 h-5 text-[#315FEA] shrink-0" />}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right: Complete Shop Profile Card */}
              <div className="lg:col-span-5">
                {selectedRetailer && selectedShopMeta ? (
                  <div className="bg-white rounded-xl border border-[#E5EAF1] p-5 space-y-4 sticky top-0">
                    <div className="flex items-start justify-between gap-2 border-b border-[#E5EAF1] pb-3">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#315FEA]">Selected Shop Profile</span>
                        <h4 className="text-base font-extrabold text-[#18243A] mt-0.5">{selectedRetailer.shopName}</h4>
                        <div className="font-mono text-[11px] text-[#718096]">Shop ID: {selectedRetailer.retailerCode || selectedRetailer.id}</div>
                      </div>
                      <Store className="w-8 h-8 text-[#315FEA]/30" />
                    </div>

                    {isShopLocked && (
                      <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold text-[11px]">
                        यह दुकान वर्तमान में Order Lock / Hold पर है ({selectedRetailer.orderLockReason || selectedRetailer.manualHoldReason || 'Admin Restriction'})।
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-3 text-[11px]">
                      <div>
                        <span className="text-[#718096] block text-[10px]">Owner Name</span>
                        <strong className="text-[#18243A]">{selectedRetailer.ownerName}</strong>
                      </div>
                      <div>
                        <span className="text-[#718096] block text-[10px]">Mobile Number</span>
                        <strong className="font-mono text-[#18243A]">{selectedRetailer.phone}</strong>
                      </div>
                      <div className="col-span-2">
                        <span className="text-[#718096] block text-[10px]">Address &amp; Village</span>
                        <strong className="text-[#18243A]">{selectedRetailer.address || '—'}, {selectedRetailer.village}</strong>
                      </div>
                      <div>
                        <span className="text-[#718096] block text-[10px]">GST Status</span>
                        <strong className="font-mono text-[#18243A]">
                          {selectedRetailer.gstNumber ? `GSTIN: ${selectedRetailer.gstNumber}` : 'Unregistered / Non-GST'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#718096] block text-[10px]">Authorized Outstanding</span>
                        {canSeeOutstanding ? (
                          <strong className={`font-mono text-sm ${selectedShopMeta.outstanding > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                            {formatInr(selectedShopMeta.outstanding)}
                          </strong>
                        ) : (
                          <span className="text-[#718096]">Restricted</span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[#E5EAF1]">
                      <div className="p-2.5 rounded-lg bg-[#F5F7FB] border border-[#E5EAF1]">
                        <span className="text-[10px] text-[#718096] block">Last Order</span>
                        {selectedShopMeta.lastOrder ? (
                          <>
                            <strong className="font-mono text-[#18243A] block">{selectedShopMeta.lastOrder.orderNumber}</strong>
                            <span className="text-[10px] text-[#718096]">
                              {formatDateShort(selectedShopMeta.lastOrder.createdAt)} · {formatInr(selectedShopMeta.lastOrder.busyInvoiceAmount ?? selectedShopMeta.lastOrder.totalAmount)}
                            </span>
                          </>
                        ) : (
                          <span className="text-[#718096]">No prior orders</span>
                        )}
                      </div>
                      <div className="p-2.5 rounded-lg bg-[#F5F7FB] border border-[#E5EAF1]">
                        <span className="text-[10px] text-[#718096] block">Last Payment</span>
                        {selectedShopMeta.lastPayment ? (
                          <>
                            <strong className="font-mono text-emerald-700 block">{formatInr(selectedShopMeta.lastPayment.amount)}</strong>
                            <span className="text-[10px] text-[#718096]">
                              {formatDateShort(selectedShopMeta.lastPayment.paymentDate)} · {selectedShopMeta.lastPayment.mode}
                            </span>
                          </>
                        ) : (
                          <span className="text-[#718096]">No prior payment</span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isShopLocked}
                      onClick={() => setStep(2)}
                      className="w-full py-2.5 rounded-xl bg-[#315FEA] hover:bg-[#244FD4] text-white font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
                    >
                      <span>Continue to Company &amp; Product Selection</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="bg-white rounded-xl border border-dashed border-[#E5EAF1] p-10 text-center text-[#718096]">
                    <Store className="w-10 h-10 mx-auto mb-2 opacity-30" />
                    <p className="font-bold text-[#18243A]">कृपया बाईं सूची से एक दुकान (Shop) चुनें</p>
                    <p className="text-[11px] mt-1">चयन करने पर Shop Profile, Outstanding, Last Order और Last Payment यहां दिखाई देंगे।</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 2: COMPANY CARDS + VISUAL PRODUCT CARDS (CS & PCS)        */}
          {/* ============================================================== */}
          {step === 2 && selectedRetailer && (
            <div className="space-y-4">
              {/* Compact Active Shop & Multi-Company Banner */}
              <div className="bg-white rounded-xl border border-[#E5EAF1] p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="px-2.5 py-1.5 rounded-lg border border-[#E5EAF1] bg-[#F5F7FB] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Change Shop
                  </button>
                  <div>
                    <div className="font-bold text-[#18243A]">
                      {selectedRetailer.shopName}{' '}
                      <span className="font-normal text-[#718096]">({selectedRetailer.village})</span>
                    </div>
                    <div className="text-[10px] text-[#0F9D91] font-semibold">
                      Village Visibility Applied: {selectedRetailer.village} · आप एक ही ऑर्डर में कई कंपनियों के उपलब्ध प्रोडक्ट्स जोड़ सकते हैं।
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right font-mono">
                    <div className="text-[10px] font-sans text-[#718096]">Consolidated Cart</div>
                    <strong className="text-sm text-[#18243A]">
                      {cartLines.length} SKUs · {totalCases} CS / {totalPieces} PCS · {formatInr(grandTotal)}
                    </strong>
                  </div>
                  <button
                    type="button"
                    disabled={cartLines.length === 0}
                    onClick={() => setStep(3)}
                    className="px-3.5 py-2 rounded-xl bg-[#315FEA] hover:bg-[#244FD4] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <span>Review Order</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Company Search & Visual Company Cards */}
              <div className="bg-white rounded-xl border border-[#E5EAF1] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#18243A] flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-[#315FEA]" />
                    <span>Select Company / Brand ({companyCards.length})</span>
                  </span>
                  <div className="relative w-56">
                    <Search className="w-3.5 h-3.5 text-[#718096] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={companySearch}
                      onChange={(e) => setCompanySearch(e.target.value)}
                      placeholder="Search Company..."
                      className="mi-input pl-8 py-1 w-full"
                    />
                  </div>
                </div>

                <div className="flex gap-2 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setSelectedCompany('ALL')}
                    className={`shrink-0 px-3 py-2 rounded-xl border font-bold text-left flex items-center gap-2 cursor-pointer transition-all ${
                      selectedCompany === 'ALL'
                        ? 'bg-[#111C35] text-white border-[#111C35]'
                        : 'bg-[#F5F7FB] text-[#18243A] border-[#E5EAF1] hover:border-[#315FEA]'
                    }`}
                  >
                    <Package className="w-4 h-4" />
                    <div>
                      <div className="text-xs">All Companies</div>
                      <div className={`text-[10px] ${selectedCompany === 'ALL' ? 'text-slate-300' : 'text-[#718096]'}`}>
                        {availableProducts.length} Products
                      </div>
                    </div>
                  </button>
                  {companyCards.map((c) => {
                    const active = selectedCompany === c.name;
                    return (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => setSelectedCompany(c.name)}
                        className={`shrink-0 px-3 py-2 rounded-xl border font-bold text-left flex items-center gap-2.5 cursor-pointer transition-all ${
                          active
                            ? 'bg-[#315FEA] text-white border-[#315FEA]'
                            : 'bg-white text-[#18243A] border-[#E5EAF1] hover:border-[#315FEA]'
                        }`}
                      >
                        <SafeImage
                          src={c.logoUrl}
                          alt={c.name}
                          company={c.name}
                          className="w-7 h-7 rounded-lg object-cover shrink-0"
                        />
                        <div>
                          <div className="text-xs whitespace-nowrap">{c.name}</div>
                          <div className={`text-[10px] ${active ? 'text-blue-100' : 'text-[#718096]'}`}>
                            {c.count} items
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Product Search Bar */}
              <div className="relative">
                <Search className="w-4 h-4 text-[#718096] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Search Product Name, SKU / Code, Barcode, Company..."
                  className="mi-input pl-9 w-full bg-white py-2.5"
                />
              </div>

              {/* Visual Product Cards Grid */}
              {visibleProducts.length === 0 ? (
                <div className="bg-white rounded-xl border border-[#E5EAF1] p-10 text-center text-[#718096]">
                  इस कंपनी या खोज में कोई उपलब्ध प्रोडक्ट नहीं मिला।
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {visibleProducts.map((p: Product) => {
                    const q = getDraftQty(p.id);
                    const casePack = Math.max(1, Number(p.casePack || 1));
                    const totalUnits = q.cs * casePack + q.pcs;
                    const saleRate = Number(p.sellingRate ?? p.ratePerUnit ?? 0);
                    const lineAmt = Number((totalUnits * saleRate).toFixed(2));
                    const inCart = totalUnits > 0;
                    const availUnits = Number(p.currentAvailableUnits ?? (p.stockCases || 0) * casePack);

                    return (
                      <div
                        key={p.id}
                        className={`bg-white rounded-xl border overflow-hidden flex flex-col transition-all ${
                          inCart ? 'border-[#315FEA] ring-2 ring-[#315FEA]/15' : 'border-[#E5EAF1]'
                        }`}
                      >
                        {/* Top Product Image + Badges */}
                        <div className="relative h-36 bg-[#F5F7FB] border-b border-[#E5EAF1] overflow-hidden">
                          <SafeImage
                            src={p.imageUrl}
                            alt={p.name}
                            company={p.company}
                            className="w-full h-full object-contain p-2"
                          />
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#111C35]/85 text-white text-[10px] font-bold">
                            {p.company || 'Brand'}
                          </span>
                          {inCart && (
                            <span className="absolute top-2 right-2 px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">
                              In Cart: {totalUnits} {p.unit}
                            </span>
                          )}
                        </div>

                        {/* Product Metadata */}
                        <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                          <div>
                            <div className="font-bold text-sm text-[#18243A] leading-snug">{p.name}</div>
                            {p.hindiName && <div className="text-[11px] text-[#718096]">{p.hindiName}</div>}
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-[10px] text-[#718096]">
                              {p.productCode && <span className="font-mono font-semibold">SKU: {p.productCode}</span>}
                              <span>1 CS = {casePack} {p.unit}</span>
                              {p.packingDetails && <span>· {p.packingDetails}</span>}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 mt-2 pt-2 border-t border-[#E5EAF1] font-mono">
                              <div>
                                {p.mrp ? (
                                  <span className="text-[10px] text-[#718096] line-through mr-1.5">MRP {formatInr(p.mrp)}</span>
                                ) : null}
                                <strong className="text-sm text-[#315FEA]">{formatInr(saleRate)}</strong>
                                <span className="text-[10px] font-sans text-[#718096]">/{p.unit}</span>
                              </div>
                              {canSeeStock && (
                                <span
                                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                    availUnits > 0
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : 'bg-rose-50 text-rose-700 border border-rose-200'
                                  }`}
                                >
                                  Stock: {availUnits} {p.unit}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* CS (Case) & PCS (Pieces) Steppers */}
                          <div className="space-y-2 pt-1">
                            <div className="grid grid-cols-2 gap-2">
                              <div className="p-2 rounded-lg bg-[#F5F7FB] border border-[#E5EAF1]">
                                <span className="block text-[10px] font-bold text-[#718096] mb-1">CS (Case)</span>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setProductDraft(p.id, { cs: Math.max(0, q.cs - 1), pcs: q.pcs })}
                                    className="w-7 h-7 rounded bg-white border border-[#E5EAF1] flex items-center justify-center hover:border-[#315FEA] cursor-pointer"
                                  >
                                    <Minus className="w-3 h-3" />
                                  </button>
                                  <input
                                    type="number"
                                    min={0}
                                    value={q.cs}
                                    onChange={(e) =>
                                      setProductDraft(p.id, { cs: Math.max(0, Number(e.target.value) || 0), pcs: q.pcs })
                                    }
                                    className="w-full text-center font-mono font-bold text-xs bg-white border border-[#E5EAF1] rounded h-7"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setProductDraft(p.id, { cs: q.cs + 1, pcs: q.pcs })}
                                    className="w-7 h-7 rounded bg-[#315FEA] text-white flex items-center justify-center hover:bg-[#244FD4] cursor-pointer"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>

                              <div className="p-2 rounded-lg bg-[#F5F7FB] border border-[#E5EAF1]">
                                <span className="block text-[10px] font-bold text-[#718096] mb-1">PCS ({p.unit})</span>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setProductDraft(p.id, { cs: q.cs, pcs: Math.max(0, q.pcs - 1) })}
                                    className="w-7 h-7 rounded bg-white border border-[#E5EAF1] flex items-center justify-center hover:border-[#315FEA] cursor-pointer"
                                  >
                                    <Minus className="w-3 h-3" />
                                  </button>
                                  <input
                                    type="number"
                                    min={0}
                                    value={q.pcs}
                                    onChange={(e) =>
                                      setProductDraft(p.id, { cs: q.cs, pcs: Math.max(0, Number(e.target.value) || 0) })
                                    }
                                    className="w-full text-center font-mono font-bold text-xs bg-white border border-[#E5EAF1] rounded h-7"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setProductDraft(p.id, { cs: q.cs, pcs: q.pcs + 1 })}
                                    className="w-7 h-7 rounded bg-[#0F9D91] text-white flex items-center justify-center hover:bg-[#0B8278] cursor-pointer"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            </div>

                            {inCart && (
                              <div className="flex items-center justify-between px-2 py-1 rounded-lg bg-blue-50 text-[#18243A] font-mono text-[11px]">
                                <span>
                                  Total: <strong>{totalUnits} {p.unit}</strong> = <strong className="text-[#315FEA]">{formatInr(lineAmt)}</strong>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => removeFromCart(p.id)}
                                  className="text-rose-600 hover:underline font-sans font-bold text-[10px] cursor-pointer"
                                >
                                  Remove
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 3: FINAL ORDER REVIEW & DIRECT SUBMIT TO AVAILABLE ORDERS */}
          {/* ============================================================== */}
          {step === 3 && selectedRetailer && (
            <div className="space-y-4">
              <div className="bg-white rounded-xl border border-[#E5EAF1] p-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase text-[#315FEA]">Order Review Before Submit</span>
                  <h4 className="text-base font-extrabold text-[#18243A]">
                    {selectedRetailer.shopName} ({selectedRetailer.village})
                  </h4>
                  <p className="text-[11px] text-[#718096]">
                    Owner: {selectedRetailer.ownerName} · Mobile: {selectedRetailer.phone}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-3 py-1.5 rounded-lg border border-[#315FEA] text-[#315FEA] font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-blue-50"
                >
                  <Plus className="w-3.5 h-3.5" /> Add More Products
                </button>
              </div>

              <div className="bg-white rounded-xl border border-[#E5EAF1] overflow-x-auto">
                <table className="w-full mi-table tabular-nums text-left">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Company</th>
                      <th className="text-center">CS (Case)</th>
                      <th className="text-center">PCS</th>
                      <th className="text-right">Total Qty</th>
                      <th className="text-right">Rate</th>
                      <th className="text-right">Amount</th>
                      <th className="text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cartLines.map((l) => (
                      <tr key={l.product.id}>
                        <td>
                          <div className="flex items-center gap-2.5">
                            <SafeImage
                              src={l.product.imageUrl}
                              alt={l.product.name}
                              company={l.product.company}
                              className="w-10 h-10 rounded-lg object-contain border border-[#E5EAF1] bg-[#F5F7FB] shrink-0"
                            />
                            <div>
                              <div className="font-bold text-[#18243A]">{l.product.name}</div>
                              <div className="text-[10px] text-[#718096] font-mono">
                                {l.product.productCode || l.product.id} · 1 CS = {l.casePack} {l.product.unit}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="font-semibold text-[#718096]">{l.product.company}</td>
                        <td className="text-center">
                          <input
                            type="number"
                            min={0}
                            value={l.cartons}
                            onChange={(e) =>
                              setProductDraft(l.product.id, { cs: Math.max(0, Number(e.target.value) || 0), pcs: l.pieces })
                            }
                            className="mi-input w-16 text-center font-mono font-bold py-1"
                          />
                        </td>
                        <td className="text-center">
                          <input
                            type="number"
                            min={0}
                            value={l.pieces}
                            onChange={(e) =>
                              setProductDraft(l.product.id, { cs: l.cartons, pcs: Math.max(0, Number(e.target.value) || 0) })
                            }
                            className="mi-input w-16 text-center font-mono font-bold py-1"
                          />
                        </td>
                        <td className="text-right font-mono font-bold">
                          {l.totalUnits} {l.product.unit}
                        </td>
                        <td className="text-right font-mono">{formatInr(l.rate)}</td>
                        <td className="text-right font-mono font-bold text-[#18243A]">{formatInr(l.amount)}</td>
                        <td className="text-right">
                          <button
                            type="button"
                            onClick={() => removeFromCart(l.product.id)}
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Remove product"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Order Options & Grand Total */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white rounded-xl border border-[#E5EAF1] p-4 space-y-3">
                  <div>
                    <label className="block font-bold text-[#18243A] mb-1">Order Payment Type</label>
                    <div className="flex gap-2">
                      {(['CREDIT', 'CASH'] as const).map((pt) => (
                        <button
                          key={pt}
                          type="button"
                          onClick={() => setPaymentType(pt)}
                          className={`flex-1 py-2 rounded-lg font-bold border cursor-pointer ${
                            paymentType === pt
                              ? 'bg-[#111C35] text-white border-[#111C35]'
                              : 'bg-[#F5F7FB] text-[#18243A] border-[#E5EAF1]'
                          }`}
                        >
                          {pt === 'CREDIT' ? 'Credit / Ledger' : 'Cash / Prepaid'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="flex items-center gap-2 font-bold text-rose-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isEmergency}
                      onChange={(e) => setIsEmergency(e.target.checked)}
                      className="w-4 h-4 accent-rose-600"
                    />
                    <span>Mark as Urgent / Emergency Packing Priority</span>
                  </label>
                  <div>
                    <label className="block font-bold text-[#18243A] mb-1">Order Remarks / Delivery Instructions</label>
                    <textarea
                      rows={2}
                      value={orderNotes}
                      onChange={(e) => setOrderNotes(e.target.value)}
                      placeholder="फोन ऑर्डर नोट्स / विशेष निर्देश..."
                      className="mi-input w-full"
                    />
                  </div>
                </div>

                <div className="bg-[#111C35] text-white rounded-xl p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex justify-between text-slate-300">
                      <span>Total Products (SKUs)</span>
                      <strong className="font-mono text-white">{cartLines.length}</strong>
                    </div>
                    <div className="flex justify-between text-slate-300">
                      <span>Total Quantity</span>
                      <strong className="font-mono text-white">{totalCases} CS + {totalPieces} PCS</strong>
                    </div>
                    <div className="flex justify-between text-slate-300 pt-2 border-t border-white/15 text-base">
                      <span className="font-bold text-white">Estimated Grand Total</span>
                      <strong className="font-mono text-teal-300 text-lg">{formatInr(grandTotal)}</strong>
                    </div>
                    <p className="text-[10px] text-slate-400">
                      यह ऑर्डर सीधे <strong>Available Orders (PENDING_PACKING)</strong> में सभी Packers को दिखाई देगा — कोई New Order Approval चरण नहीं है।
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={submitting || cartLines.length === 0}
                    onClick={handleSubmitOrder}
                    className="w-full py-3 rounded-xl bg-[#0F9D91] hover:bg-[#0B8278] text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 shadow-lg"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{submitting ? 'Submitting Order...' : 'Confirm & Send to Available Orders'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer Bar for Step 2 */}
        {step === 2 && (
          <div className="px-5 py-3 bg-white border-t border-[#E5EAF1] flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="text-xs text-[#718096]">
              <strong className="text-[#18243A] font-mono">{cartLines.length}</strong> items in cart ·{' '}
              <strong className="text-[#18243A] font-mono">{totalCases} CS / {totalPieces} PCS</strong> · Est.{' '}
              <strong className="text-[#315FEA] font-mono">{formatInr(grandTotal)}</strong>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={resetAndClose} className="mi-btn-outline px-3 py-1.5">
                Cancel
              </button>
              <button
                type="button"
                disabled={cartLines.length === 0}
                onClick={() => setStep(3)}
                className="mi-btn-primary px-4 py-1.5 inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                <span>Proceed to Review ({cartLines.length})</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

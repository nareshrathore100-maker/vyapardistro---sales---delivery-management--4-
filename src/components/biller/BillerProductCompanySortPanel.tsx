import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  Boxes,
  Building2,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  GripVertical,
  Lock,
  Package,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Unlock,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { CompanyMasterRecord, Product, ProductAvailability } from '../../types';
import { SafeImage } from '../common/SafeImage';

interface BillerProductCompanySortPanelProps {
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
}

type MasterSubTab = 'PRODUCTS' | 'COMPANIES' | 'SORTING' | 'STOCK_ADJUSTMENTS';
type ProductFilterMode =
  | 'ALL'
  | 'IN_STOCK'
  | 'LOW_STOCK'
  | 'OUT_OF_STOCK'
  | 'HIDDEN'
  | 'ACTIVE'
  | 'INACTIVE_ARCHIVED';

export const BillerProductCompanySortPanel: React.FC<BillerProductCompanySortPanelProps> = ({
  onNotify,
}) => {
  const {
    products,
    companies,
    orders,
    stockAdjustments,
    companySettings,
    currentUser,
    addProduct,
    updateProduct,
    updateProductAvailability,
    deleteProductSafe,
    createCompanyMaster,
    updateCompanyMaster,
    createStockAdjustment,
    saveCompanySortOrder,
    saveProductSortOrder,
    toggleSortSequenceLock,
    uploadMediaFile,
  } = useApp();

  const [subTab, setSubTab] = useState<MasterSubTab>('PRODUCTS');

  // Product Filters (all 7 required filter dimensions)
  const [prodSearch, setProdSearch] = useState('');
  const [prodCompanyFilter, setProdCompanyFilter] = useState('ALL');
  const [prodStatusFilter, setProdStatusFilter] = useState<ProductFilterMode>('ACTIVE');

  // 12 Granular Admin-Controlled Permissions
  const isAdmin = currentUser.role === 'ADMIN';
  const bp = currentUser.billerPermissions;
  const hasPerm = (k: keyof NonNullable<typeof bp>, fallback = true) =>
    isAdmin ? true : bp && bp[k] !== undefined ? Boolean(bp[k]) : fallback;

  const canViewProducts = hasPerm('viewProducts', true);
  const canAddProduct =
    hasPerm('addProduct', true) && companySettings.rolePermissions?.billerCanManageProducts !== false;
  const canEditProduct =
    hasPerm('editProduct', true) && companySettings.rolePermissions?.billerCanManageProducts !== false;
  const canChangeMrp = isAdmin || hasPerm('changeMrp', false);
  const canChangeSalePrice = isAdmin || hasPerm('changeSalePrice', false);
  const canViewPurchaseRate = isAdmin || hasPerm('viewPurchaseRate', false) || bp?.viewProfitAndLoss === true;
  const canAdjustStock = hasPerm('adjustStock', true);
  const canStockIncrease = isAdmin || (canAdjustStock && hasPerm('stockIncrease', true));
  const canStockDecrease = isAdmin || (canAdjustStock && hasPerm('stockDecrease', true));
  const canMarkOutOfStock =
    hasPerm('markOutOfStock', true) &&
    companySettings.rolePermissions?.billerCanChangeProductAvailability !== false;
  const canToggleVisibility = hasPerm('toggleProductVisibility', true);
  const canDeactivateProduct = isAdmin || hasPerm('deactivateProduct', false);
  const canDeleteEligibleProduct = isAdmin || hasPerm('deleteEligibleProduct', false);
  const canManageCompanies = hasPerm('manageCompanies', true);
  const canOverrideSortLock = hasPerm('overrideSortLock', false);
  const canViewRates = isAdmin || hasPerm('viewProductRates', true);

  const isSortLockedForActor =
    Boolean(companySettings.sortSequenceLocked) && !isAdmin && !canOverrideSortLock;

  // Add/Edit Product Modal
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editingProd, setEditingProd] = useState<Product | null>(null);
  const [prodForm, setProdForm] = useState({
    name: '',
    hindiName: '',
    company: companies[0]?.name || 'Monika Industries',
    category: 'EDIBLE_OIL' as Product['category'],
    unit: 'Pcs',
    casePack: 12,
    packingDetails: '12 Pcs / Carton',
    productCode: '',
    barcode: '',
    description: '',
    imageUrl: '',
    mrp: 0,
    sellingRate: 0,
    purchaseRate: 0,
    initialStockUnits: 0,
    changeReason: '',
  });
  const [prodBusy, setProdBusy] = useState(false);

  // Stock Adjustment Modal (with CS/PCS unit mode & 2-step confirmation)
  const [stockTargetProd, setStockTargetProd] = useState<Product | null>(null);
  const [stockAdjType, setStockAdjType] = useState<'ADD' | 'LESS'>('ADD');
  const [stockAdjUnitMode, setStockAdjUnitMode] = useState<'PCS' | 'CS'>('PCS');
  const [stockAdjQty, setStockAdjQty] = useState<number>(0);
  const [stockAdjReason, setStockAdjReason] = useState('');
  const [stockAdjNote, setStockAdjNote] = useState('');
  const [stockConfirmStep, setStockConfirmStep] = useState(false);
  const [stockAdjBusy, setStockAdjBusy] = useState(false);

  // Out of Stock Modal (mandatory reason)
  const [oosTargetProd, setOosTargetProd] = useState<Product | null>(null);
  const [oosReason, setOosReason] = useState('');
  const [oosBusy, setOosBusy] = useState(false);

  // Deactivate / Delete Product Modal (transaction-safe)
  const [lifecycleTargetProd, setLifecycleTargetProd] = useState<Product | null>(null);
  const [lifecycleReason, setLifecycleReason] = useState('');
  const [lifecycleBusy, setLifecycleBusy] = useState(false);

  // Company Add/Edit Modal
  const [compModalOpen, setCompModalOpen] = useState(false);
  const [editingComp, setEditingComp] = useState<CompanyMasterRecord | null>(null);
  const [compForm, setCompForm] = useState({
    name: '',
    code: '',
    hindiName: '',
    description: '',
    logoUrl: '',
    status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE',
  });
  const [compBusy, setCompBusy] = useState(false);

  // Sorting State
  const sortedCompaniesMaster = useMemo(
    () =>
      [...companies].sort(
        (a, b) => (a.displayOrder ?? 9999) - (b.displayOrder ?? 9999) || a.name.localeCompare(b.name)
      ),
    [companies]
  );

  const [companyOrderIds, setCompanyOrderIds] = useState<string[]>([]);
  const effectiveCompanyOrder = useMemo(() => {
    const existingIds = new Set(sortedCompaniesMaster.map((c) => c.id));
    const ordered = companyOrderIds.filter((id) => existingIds.has(id));
    sortedCompaniesMaster.forEach((c) => {
      if (!ordered.includes(c.id)) ordered.push(c.id);
    });
    return ordered
      .map((id) => sortedCompaniesMaster.find((c) => c.id === id)!)
      .filter(Boolean);
  }, [sortedCompaniesMaster, companyOrderIds]);

  const [sortCompanyName, setSortCompanyName] = useState<string>(
    sortedCompaniesMaster[0]?.name || 'Monika Industries'
  );
  const [productOrderIds, setProductOrderIds] = useState<string[]>([]);
  const [dragCompIdx, setDragCompIdx] = useState<number | null>(null);
  const [dragProdIdx, setDragProdIdx] = useState<number | null>(null);
  const [sortBusy, setSortBusy] = useState(false);

  const companyProductsSorted = useMemo(() => {
    const base = products
      .filter(
        (p) =>
          p.isArchived !== true &&
          p.isActive !== false &&
          (p.company || p.brand || 'Monika Industries').trim().toLowerCase() ===
            sortCompanyName.trim().toLowerCase()
      )
      .sort((a, b) => (a.displayOrder ?? 9999) - (b.displayOrder ?? 9999) || a.name.localeCompare(b.name));

    const validIds = new Set(base.map((p) => p.id));
    const ordered = productOrderIds.filter((id) => validIds.has(id));
    base.forEach((p) => {
      if (!ordered.includes(p.id)) ordered.push(p.id);
    });
    return ordered.map((id) => base.find((p) => p.id === id)!).filter(Boolean);
  }, [products, sortCompanyName, productOrderIds]);

  // Filter products across all 7 criteria
  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return [...products]
      .filter((p) => {
        const isInactiveOrArchived = p.isArchived === true || p.isActive === false;
        const availUnits = Number(p.currentAvailableUnits ?? (p.stockCases || 0) * (p.casePack || 1));
        const lowThreshold = Math.max(Number(p.casePack || 1), 5);
        const isOos = p.availability === 'TEMPORARILY_UNAVAILABLE' || availUnits <= 0;
        const isHidden = p.showToShopkeeper === false || p.showToSalesman === false || p.availability === 'HIDDEN_FROM_SHOPKEEPER';

        if (prodStatusFilter === 'ACTIVE' && isInactiveOrArchived) return false;
        if (prodStatusFilter === 'INACTIVE_ARCHIVED' && !isInactiveOrArchived) return false;
        if (prodStatusFilter === 'IN_STOCK' && (isInactiveOrArchived || availUnits <= 0 || p.availability === 'TEMPORARILY_UNAVAILABLE')) return false;
        if (prodStatusFilter === 'LOW_STOCK' && (isInactiveOrArchived || availUnits <= 0 || availUnits > lowThreshold)) return false;
        if (prodStatusFilter === 'OUT_OF_STOCK' && (isInactiveOrArchived || !isOos)) return false;
        if (prodStatusFilter === 'HIDDEN' && (isInactiveOrArchived || !isHidden)) return false;

        if (prodCompanyFilter !== 'ALL' && (p.company || p.brand || '') !== prodCompanyFilter) return false;
        if (
          q &&
          !`${p.name} ${p.hindiName || ''} ${p.company || ''} ${p.productCode || ''} ${p.barcode || ''}`
            .toLowerCase()
            .includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => (a.displayOrder ?? 9999) - (b.displayOrder ?? 9999));
  }, [products, prodSearch, prodCompanyFilter, prodStatusFilter]);

  // Check transaction references for a product (client preview — server also enforces strictly!)
  const getProductRefCounts = (prodId: string) => {
    const orderRefs = orders.filter((o) => (o.items || []).some((it) => it.productId === prodId)).length;
    const adjRefs = stockAdjustments.filter((s) => s.productId === prodId).length;
    return { orderRefs, adjRefs, total: orderRefs + adjRefs };
  };

  const openAddProduct = () => {
    setEditingProd(null);
    setProdForm({
      name: '',
      hindiName: '',
      company: companies[0]?.name || 'Monika Industries',
      category: 'EDIBLE_OIL',
      unit: 'Pcs',
      casePack: 12,
      packingDetails: '12 Pcs / Carton',
      productCode: '',
      barcode: '',
      description: '',
      imageUrl: '',
      mrp: 0,
      sellingRate: 0,
      purchaseRate: 0,
      initialStockUnits: 0,
      changeReason: '',
    });
    setProdModalOpen(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProd(p);
    setProdForm({
      name: p.name,
      hindiName: p.hindiName || '',
      company: p.company || p.brand || 'Monika Industries',
      category: p.category,
      unit: p.unit,
      casePack: Number(p.casePack || 1),
      packingDetails: p.packingDetails || p.packingSize || '',
      productCode: p.productCode || '',
      barcode: p.barcode || '',
      description: p.description || '',
      imageUrl: p.imageUrl || '',
      mrp: Number(p.mrp || 0),
      sellingRate: Number(p.sellingRate ?? p.ratePerUnit ?? 0),
      purchaseRate: Number(p.purchaseRate || 0),
      initialStockUnits: 0,
      changeReason: '',
    });
    setProdModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodForm.name.trim()) return;
    setProdBusy(true);
    try {
      if (editingProd) {
        const patch: Record<string, unknown> = {
          name: prodForm.name.trim(),
          hindiName: prodForm.hindiName.trim() || prodForm.name.trim(),
          company: prodForm.company,
          category: prodForm.category,
          unit: prodForm.unit,
          casePack: Math.max(1, Number(prodForm.casePack) || 1),
          packingDetails: prodForm.packingDetails.trim(),
          productCode: prodForm.productCode.trim() || undefined,
          barcode: prodForm.barcode.trim() || undefined,
          description: prodForm.description.trim() || undefined,
          imageUrl: prodForm.imageUrl.trim() || undefined,
          changeReason: prodForm.changeReason.trim() || undefined,
        };
        if (canChangeMrp && Number(prodForm.mrp) !== Number(editingProd.mrp || 0)) {
          patch.mrp = Math.max(0, Number(prodForm.mrp) || 0);
        }
        if (canChangeSalePrice && Number(prodForm.sellingRate) !== Number(editingProd.sellingRate ?? editingProd.ratePerUnit ?? 0)) {
          patch.sellingRate = Math.max(0, Number(prodForm.sellingRate) || 0);
          patch.ratePerUnit = Math.max(0, Number(prodForm.sellingRate) || 0);
        }
        if (canViewPurchaseRate && Number(prodForm.purchaseRate) !== Number(editingProd.purchaseRate || 0)) {
          patch.purchaseRate = Math.max(0, Number(prodForm.purchaseRate) || 0);
        }
        await updateProduct(editingProd.id, patch as Partial<Product>);
        onNotify(`${prodForm.name} सफलतापूर्वक अपडेट हुआ (Audit Logged — पुराने बिल अपरिवर्तित)।`);
      } else {
        const payload: Record<string, unknown> = {
          name: prodForm.name.trim(),
          hindiName: prodForm.hindiName.trim() || prodForm.name.trim(),
          company: prodForm.company,
          brand: prodForm.company,
          category: prodForm.category,
          unit: prodForm.unit,
          casePack: Math.max(1, Number(prodForm.casePack) || 1),
          packingDetails: prodForm.packingDetails.trim(),
          productCode: prodForm.productCode.trim() || undefined,
          barcode: prodForm.barcode.trim() || undefined,
          description: prodForm.description.trim() || undefined,
          imageUrl: prodForm.imageUrl.trim() || undefined,
          mrp: canChangeMrp ? Math.max(0, Number(prodForm.mrp) || 0) : 0,
          sellingRate: canChangeSalePrice ? Math.max(0, Number(prodForm.sellingRate) || 0) : 0,
          ratePerUnit: canChangeSalePrice ? Math.max(0, Number(prodForm.sellingRate) || 0) : 0,
          purchaseRate: canViewPurchaseRate ? Math.max(0, Number(prodForm.purchaseRate) || 0) : 0,
          openingStockUnits: canStockIncrease ? Math.max(0, Number(prodForm.initialStockUnits) || 0) : 0,
          stockCases: canStockIncrease
            ? Math.floor(Math.max(0, Number(prodForm.initialStockUnits) || 0) / Math.max(1, Number(prodForm.casePack) || 1))
            : 0,
        };
        await addProduct(payload as any);
        onNotify(`${prodForm.name} प्रोडक्ट मास्टर में जोड़ा गया।`);
      }
      setProdModalOpen(false);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Product save failed', 'err');
    } finally {
      setProdBusy(false);
    }
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compForm.name.trim()) return;
    setCompBusy(true);
    const res = editingComp
      ? await updateCompanyMaster(editingComp.id, {
          name: compForm.name.trim(),
          code: compForm.code.trim() || undefined,
          hindiName: compForm.hindiName.trim() || undefined,
          description: compForm.description.trim() || undefined,
          logoUrl: compForm.logoUrl.trim() || undefined,
          status: compForm.status,
        })
      : await createCompanyMaster({
          name: compForm.name.trim(),
          code: compForm.code.trim() || undefined,
          hindiName: compForm.hindiName.trim() || undefined,
          description: compForm.description.trim() || undefined,
          logoUrl: compForm.logoUrl.trim() || undefined,
        });
    setCompBusy(false);
    if (!res.success) {
      onNotify(res.error || 'Company save failed', 'err');
    } else {
      onNotify(`${compForm.name} कंपनी सेव हो गई।`);
      setCompModalOpen(false);
    }
  };

  // Computed Stock Adjustment Preview
  const stockAdjPreview = useMemo(() => {
    if (!stockTargetProd) return null;
    const oldUnits = Number(stockTargetProd.currentAvailableUnits ?? (stockTargetProd.stockCases || 0) * (stockTargetProd.casePack || 1));
    const casePack = Math.max(1, Number(stockTargetProd.casePack || 1));
    const deltaUnits = stockAdjUnitMode === 'CS' ? stockAdjQty * casePack : stockAdjQty;
    const newUnits = stockAdjType === 'ADD' ? oldUnits + deltaUnits : oldUnits - deltaUnits;
    return {
      oldUnits,
      casePack,
      deltaUnits,
      newUnits,
      isNegativeBlocked: newUnits < 0,
    };
  }, [stockTargetProd, stockAdjType, stockAdjUnitMode, stockAdjQty]);

  const handleSubmitStockAdjustment = async () => {
    if (!stockTargetProd || !stockAdjPreview || stockAdjQty <= 0 || !stockAdjReason.trim()) return;
    if (stockAdjPreview.isNegativeBlocked) {
      onNotify('स्टॉक शून्य (0) से कम (Negative) नहीं हो सकता!', 'err');
      return;
    }
    setStockAdjBusy(true);
    const res = await createStockAdjustment({
      productId: stockTargetProd.id,
      adjustmentType: stockAdjType,
      quantityUnits: Number(stockAdjQty),
      unitMode: stockAdjUnitMode,
      reason: stockAdjReason.trim(),
      referenceNote: stockAdjNote.trim() || undefined,
    });
    setStockAdjBusy(false);
    if (!res.success) {
      onNotify(res.error || 'Stock adjustment failed', 'err');
    } else {
      onNotify(
        `${res.adjustment?.adjustmentNumber || ''} · ${stockTargetProd.name}: ${res.adjustment?.previousUnits} → ${res.adjustment?.newUnits} ${stockTargetProd.unit}`
      );
      setStockTargetProd(null);
      setStockAdjQty(0);
      setStockAdjReason('');
      setStockAdjNote('');
      setStockConfirmStep(false);
    }
  };

  const handleConfirmOutOfStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oosTargetProd || !oosReason.trim()) return;
    setOosBusy(true);
    try {
      await updateProductAvailability(oosTargetProd.id, 'TEMPORARILY_UNAVAILABLE', oosReason.trim());
      onNotify(`${oosTargetProd.name} Out of Stock चिह्नित हो गया।`);
      setOosTargetProd(null);
      setOosReason('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed', 'err');
    } finally {
      setOosBusy(false);
    }
  };

  const handleDeactivateOrRestore = async (activate: boolean) => {
    if (!lifecycleTargetProd) return;
    if (!activate && !lifecycleReason.trim()) {
      onNotify('Deactivate / Archive करने के लिए कारण अनिवार्य है।', 'err');
      return;
    }
    setLifecycleBusy(true);
    try {
      await updateProduct(lifecycleTargetProd.id, {
        isActive: activate,
        isArchived: !activate,
        deactivatedReason: activate ? undefined : lifecycleReason.trim(),
        changeReason: lifecycleReason.trim() || (activate ? 'Reactivated product' : 'Deactivated product'),
      } as Partial<Product>);
      onNotify(
        activate
          ? `${lifecycleTargetProd.name} पुनः सक्रिय (Active) हो गया!`
          : `${lifecycleTargetProd.name} Deactivate / Archive हो गया — पुराने बिल सुरक्षित हैं।`
      );
      setLifecycleTargetProd(null);
      setLifecycleReason('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Action failed', 'err');
    } finally {
      setLifecycleBusy(false);
    }
  };

  const handleHardDeleteProduct = async () => {
    if (!lifecycleTargetProd) return;
    if (!lifecycleReason.trim()) {
      onNotify('Delete करने के लिए कारण लिखना अनिवार्य है।', 'err');
      return;
    }
    setLifecycleBusy(true);
    const res = await deleteProductSafe(lifecycleTargetProd.id, lifecycleReason.trim());
    setLifecycleBusy(false);
    if (!res.success) {
      onNotify(res.error || 'Hard delete blocked', 'err');
      return;
    }
    onNotify(`${lifecycleTargetProd.name} स्थायी रूप से हटा दिया गया (Zero Transaction Refs)।`);
    setLifecycleTargetProd(null);
    setLifecycleReason('');
  };

  const moveCompanyIdx = (idx: number, dir: -1 | 1) => {
    const ids = effectiveCompanyOrder.map((c) => c.id);
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= ids.length) return;
    const [moved] = ids.splice(idx, 1);
    ids.splice(nextIdx, 0, moved);
    setCompanyOrderIds(ids);
  };

  const moveProductIdx = (idx: number, dir: -1 | 1) => {
    const ids = companyProductsSorted.map((p) => p.id);
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= ids.length) return;
    const [moved] = ids.splice(idx, 1);
    ids.splice(nextIdx, 0, moved);
    setProductOrderIds(ids);
  };

  if (!canViewProducts) {
    return (
      <div className="mi-card p-8 text-center space-y-2 text-xs">
        <ShieldAlert className="w-8 h-8 text-rose-600 mx-auto" />
        <h3 className="font-bold text-sm text-[#18243A]">Product &amp; Stock Access Restricted</h3>
        <p className="text-[#718096]">Admin द्वारा इस खाते के लिए View Products अनुमति बंद की गई है।</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs">
      {/* Sub-navigation Header */}
      <div className="mi-card p-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'PRODUCTS', label: `Products (${filteredProducts.length})`, icon: Package },
              { id: 'COMPANIES', label: `Companies (${companies.length})`, icon: Building2 },
              { id: 'SORTING', label: 'Company & Product Sorting', icon: SlidersHorizontal },
              { id: 'STOCK_ADJUSTMENTS', label: `Stock Adjustments (${stockAdjustments.length})`, icon: Boxes },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`px-3 py-1.5 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  subTab === t.id
                    ? 'bg-[#315FEA] text-white'
                    : 'bg-[var(--erp-surface-2)] text-[var(--erp-muted)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-2">
          {subTab === 'PRODUCTS' && canAddProduct && (
            <button
              type="button"
              onClick={openAddProduct}
              className="mi-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add Product
            </button>
          )}
          {subTab === 'COMPANIES' && canManageCompanies && (
            <button
              type="button"
              onClick={() => {
                setEditingComp(null);
                setCompForm({
                  name: '',
                  code: '',
                  hindiName: '',
                  description: '',
                  logoUrl: '',
                  status: 'ACTIVE',
                });
                setCompModalOpen(true);
              }}
              className="mi-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add Company
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: PRODUCTS */}
      {subTab === 'PRODUCTS' && (
        <div className="mi-card p-4 space-y-3">
          {/* Complete 7-Criteria Filter Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--erp-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={prodSearch}
                onChange={(e) => setProdSearch(e.target.value)}
                placeholder="Search Product Name, SKU/Code, Barcode..."
                className="mi-input pl-8 py-1.5 w-full"
              />
            </div>
            <select
              value={prodCompanyFilter}
              onChange={(e) => setProdCompanyFilter(e.target.value)}
              className="mi-input py-1.5 font-semibold"
            >
              <option value="ALL">All Companies ({sortedCompaniesMaster.length})</option>
              {sortedCompaniesMaster.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={prodStatusFilter}
              onChange={(e) => setProdStatusFilter(e.target.value as ProductFilterMode)}
              className="mi-input py-1.5 font-semibold"
            >
              <option value="ACTIVE">Active Products</option>
              <option value="ALL">All Products (Active + Inactive)</option>
              <option value="IN_STOCK">Stock Available (In Stock)</option>
              <option value="LOW_STOCK">Low Stock Alert</option>
              <option value="OUT_OF_STOCK">Out of Stock / Unavailable</option>
              <option value="HIDDEN">Hidden Products</option>
              <option value="INACTIVE_ARCHIVED">Inactive / Archived Products</option>
            </select>
          </div>

          <div className="erp-table-wrap overflow-x-auto">
            <table className="mi-table w-full text-left">
              <thead>
                <tr>
                  <th>Product &amp; Company</th>
                  <th>Pack / Unit</th>
                  <th className="text-right">Available Stock</th>
                  {canViewRates && <th className="text-right">Sale Rate / MRP</th>}
                  {canViewPurchaseRate && <th className="text-right">Purchase Cost</th>}
                  <th>Visibility &amp; Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-8 text-[var(--erp-muted)]">
                      इस फ़िल्टर में कोई प्रोडक्ट नहीं मिला।
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((p) => {
                    const availUnits = Number(p.currentAvailableUnits ?? (p.stockCases || 0) * (p.casePack || 1));
                    const casePack = Math.max(1, Number(p.casePack || 1));
                    const fullCs = Math.floor(availUnits / casePack);
                    const remPcs = availUnits % casePack;
                    const isOut = p.availability === 'TEMPORARILY_UNAVAILABLE';
                    const isInactive = p.isArchived === true || p.isActive === false;

                    return (
                      <tr key={p.id} className={`hover:bg-[var(--erp-surface-2)]/60 ${isInactive ? 'opacity-70 bg-slate-50' : ''}`}>
                        <td>
                          <div className="flex items-center gap-2.5">
                            <SafeImage
                              src={p.imageUrl}
                              alt={p.name}
                              company={p.company}
                              className="w-9 h-9 rounded-lg object-contain border border-[var(--erp-border)] bg-white shrink-0"
                            />
                            <div>
                              <div className="font-bold text-[var(--erp-text)] flex items-center gap-1.5">
                                <span>{p.name}</span>
                                {isInactive && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[9px] font-bold">
                                    ARCHIVED
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-[var(--erp-muted)]">
                                {p.company || p.brand || 'Monika Industries'}
                                {p.productCode ? ` · SKU: ${p.productCode}` : ''}
                                {p.barcode ? ` · BC: ${p.barcode}` : ''}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="text-[11px]">
                          <div>{p.packingDetails || p.packingSize || `${casePack} ${p.unit}/CS`}</div>
                          <div className="text-[10px] text-[var(--erp-muted)]">1 CS = {casePack} {p.unit}</div>
                        </td>
                        <td className="text-right font-mono font-bold tabular-nums">
                          <div className={availUnits <= 0 ? 'text-rose-600' : 'text-[#21966F]'}>
                            {availUnits} {p.unit}
                          </div>
                          <div className="text-[10px] font-normal text-[var(--erp-muted)]">
                            {fullCs} CS {remPcs > 0 ? `+ ${remPcs} ${p.unit}` : ''}
                          </div>
                        </td>
                        {canViewRates && (
                          <td className="text-right font-mono tabular-nums">
                            <div className="font-bold">₹{(p.sellingRate ?? p.ratePerUnit ?? 0).toLocaleString('en-IN')}</div>
                            <div className="text-[10px] text-[var(--erp-muted)]">
                              MRP ₹{(p.mrp || 0).toLocaleString('en-IN')}
                            </div>
                          </td>
                        )}
                        {canViewPurchaseRate && (
                          <td className="text-right font-mono tabular-nums">
                            <div>₹{(p.weightedAvgPurchaseRate ?? p.purchaseRate ?? 0).toLocaleString('en-IN')}</div>
                            <div className="text-[10px] text-[var(--erp-muted)]">
                              Val ₹{(p.stockValuation || 0).toLocaleString('en-IN')}
                            </div>
                          </td>
                        )}
                        <td>
                          <div className="flex flex-wrap gap-1">
                            <button
                              type="button"
                              disabled={!canToggleVisibility || isInactive}
                              onClick={async () => {
                                try {
                                  await updateProduct(p.id, { showToShopkeeper: p.showToShopkeeper === false });
                                  onNotify(`${p.name} Shopkeeper visibility updated.`);
                                } catch (err) {
                                  onNotify(err instanceof Error ? err.message : 'Update failed', 'err');
                                }
                              }}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-0.5 cursor-pointer disabled:opacity-40 ${
                                p.showToShopkeeper !== false
                                  ? 'bg-teal-500/15 text-teal-800'
                                  : 'bg-rose-500/15 text-rose-700'
                              }`}
                            >
                              {p.showToShopkeeper !== false ? <Eye className="w-2.5 h-2.5" /> : <EyeOff className="w-2.5 h-2.5" />}
                              Shop
                            </button>
                            <button
                              type="button"
                              disabled={!canToggleVisibility || isInactive}
                              onClick={async () => {
                                try {
                                  await updateProduct(p.id, { showToSalesman: p.showToSalesman === false });
                                  onNotify(`${p.name} Salesman visibility updated.`);
                                } catch (err) {
                                  onNotify(err instanceof Error ? err.message : 'Update failed', 'err');
                                }
                              }}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-0.5 cursor-pointer disabled:opacity-40 ${
                                p.showToSalesman !== false
                                  ? 'bg-sky-500/15 text-sky-800'
                                  : 'bg-rose-500/15 text-rose-700'
                              }`}
                            >
                              {p.showToSalesman !== false ? <Eye className="w-2.5 h-2.5" /> : <EyeOff className="w-2.5 h-2.5" />}
                              Sales
                            </button>
                            <button
                              type="button"
                              disabled={!canMarkOutOfStock || isInactive}
                              onClick={async () => {
                                if (isOut) {
                                  try {
                                    await updateProductAvailability(p.id, 'AVAILABLE');
                                    onNotify(`${p.name} वापस Available / In Stock हो गया!`);
                                  } catch (err) {
                                    onNotify(err instanceof Error ? err.message : 'Update failed', 'err');
                                  }
                                } else {
                                  setOosTargetProd(p);
                                  setOosReason('');
                                }
                              }}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer disabled:opacity-40 ${
                                isOut
                                  ? 'bg-rose-500/20 text-rose-700'
                                  : 'bg-emerald-500/15 text-emerald-700'
                              }`}
                              title={p.unavailableReason || 'Toggle Out of Stock'}
                            >
                              {isOut ? 'OUT OF STOCK' : 'IN STOCK'}
                            </button>
                          </div>
                        </td>
                        <td className="text-right whitespace-nowrap space-x-1">
                          {(canStockIncrease || canStockDecrease) && !isInactive && (
                            <button
                              type="button"
                              onClick={() => {
                                setStockTargetProd(p);
                                setStockAdjType(canStockIncrease ? 'ADD' : 'LESS');
                                setStockAdjUnitMode('PCS');
                                setStockAdjQty(0);
                                setStockAdjReason('');
                                setStockAdjNote('');
                                setStockConfirmStep(false);
                              }}
                              className="px-2 py-1 rounded-lg bg-[#0F9D91]/15 text-[#0F9D91] font-bold text-[11px] cursor-pointer"
                            >
                              +/- Stock
                            </button>
                          )}
                          {canEditProduct && !isInactive && (
                            <button
                              type="button"
                              onClick={() => openEditProduct(p)}
                              className="px-2 py-1 rounded-lg bg-[var(--erp-surface-2)] border border-[var(--erp-border)] font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" /> Edit
                            </button>
                          )}
                          {(canDeactivateProduct || canDeleteEligibleProduct) && (
                            <button
                              type="button"
                              onClick={() => {
                                setLifecycleTargetProd(p);
                                setLifecycleReason('');
                              }}
                              className={`px-2 py-1 rounded-lg font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer ${
                                isInactive
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-rose-50 text-rose-700 border border-rose-200'
                              }`}
                              title="Deactivate / Archive or Transaction-Safe Delete"
                            >
                              {isInactive ? <RotateCcw className="w-3 h-3" /> : <Archive className="w-3 h-3" />}
                              <span>{isInactive ? 'Restore' : 'Archive/Del'}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: COMPANIES */}
      {subTab === 'COMPANIES' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {sortedCompaniesMaster.map((c) => {
            const linkedCount = products.filter(
              (p) => (p.company || p.brand || '').trim().toLowerCase() === c.name.trim().toLowerCase()
            ).length;
            return (
              <div key={c.id} className="mi-card p-4 space-y-2 flex flex-col justify-between">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {c.logoUrl ? (
                      <img
                        src={c.logoUrl}
                        alt={c.name}
                        className="w-10 h-10 rounded-lg object-cover border border-[var(--erp-border)] shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-[#0F9D91]/15 text-[#0F9D91] font-bold flex items-center justify-center shrink-0">
                        <Building2 className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-bold text-[var(--erp-text)] truncate">{c.name}</div>
                      <div className="text-[10px] font-mono text-[var(--erp-muted)]">
                        {c.code} · Seq #{c.displayOrder ?? '-'} · {linkedCount} products
                      </div>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      c.status === 'ACTIVE'
                        ? 'bg-emerald-500/15 text-emerald-700'
                        : 'bg-rose-500/15 text-rose-700'
                    }`}
                  >
                    {c.status}
                  </span>
                </div>
                {c.description && <p className="text-[11px] text-[var(--erp-muted)]">{c.description}</p>}
                {canManageCompanies && (
                  <div className="flex justify-end pt-1 border-t border-[var(--erp-border)]">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingComp(c);
                        setCompForm({
                          name: c.name,
                          code: c.code,
                          hindiName: c.hindiName || '',
                          description: c.description || '',
                          logoUrl: c.logoUrl || '',
                          status: c.status,
                        });
                        setCompModalOpen(true);
                      }}
                      className="mi-btn-outline px-3 py-1 text-[11px]"
                    >
                      Edit Company
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 3: COMPANY-WISE & PRODUCT-WISE CUSTOM SORTING */}
      {subTab === 'SORTING' && (
        <div className="space-y-4">
          <div className="mi-card p-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px]">
              <strong>कंपनी और उत्पाद कस्टम क्रम (Catalog Sort Sequence):</strong>{' '}
              {companySettings.sortSequenceLocked ? (
                <span className="text-rose-600 font-bold">
                  LOCKED by Admin {canOverrideSortLock ? '(Override Allowed)' : ''}
                </span>
              ) : (
                <span className="text-emerald-700 font-bold">UNLOCKED — Drag or Use Arrows</span>
              )}
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={async () => {
                  const r = await toggleSortSequenceLock(!companySettings.sortSequenceLocked);
                  if (!r.success) onNotify(r.error || 'Toggle lock failed', 'err');
                  else onNotify(companySettings.sortSequenceLocked ? 'Sort Order Unlocked!' : 'Sort Order Locked!');
                }}
                className="mi-btn-outline px-3 py-1.5 text-[11px] inline-flex items-center gap-1"
              >
                {companySettings.sortSequenceLocked ? (
                  <>
                    <Unlock className="w-3.5 h-3.5" /> Unlock Sorting
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5" /> Lock Sorting
                  </>
                )}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="mi-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-sm">A. Company Display Order</h3>
                <button
                  type="button"
                  disabled={isSortLockedForActor || sortBusy}
                  onClick={async () => {
                    setSortBusy(true);
                    const res = await saveCompanySortOrder(effectiveCompanyOrder.map((c) => c.id));
                    setSortBusy(false);
                    if (!res.success) onNotify(res.error || 'Company sort save failed', 'err');
                    else onNotify('Company Display Order सेव हो गया!');
                  }}
                  className="mi-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1 disabled:opacity-40"
                >
                  <Save className="w-3.5 h-3.5" /> Save Company Order
                </button>
              </div>
              <div className="space-y-1.5 max-h-[440px] overflow-y-auto">
                {effectiveCompanyOrder.map((c, idx) => (
                  <div
                    key={c.id}
                    draggable={!isSortLockedForActor}
                    onDragStart={() => setDragCompIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragCompIdx === null || dragCompIdx === idx) return;
                      const ids = effectiveCompanyOrder.map((x) => x.id);
                      const [moved] = ids.splice(dragCompIdx, 1);
                      ids.splice(idx, 0, moved);
                      setCompanyOrderIds(ids);
                      setDragCompIdx(null);
                    }}
                    className="p-2.5 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)] flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <GripVertical className="w-3.5 h-3.5 text-[var(--erp-muted)] shrink-0" />
                      <span className="px-2 py-0.5 rounded bg-[#111C35] text-white font-mono font-bold text-[10px]">
                        #{idx + 1}
                      </span>
                      <span className="font-bold truncate">{c.name}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={isSortLockedForActor || idx === 0}
                        onClick={() => moveCompanyIdx(idx, -1)}
                        className="p-1 rounded bg-[var(--erp-surface)] border border-[var(--erp-border)] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={isSortLockedForActor || idx === effectiveCompanyOrder.length - 1}
                        onClick={() => moveCompanyIdx(idx, 1)}
                        className="p-1 rounded bg-[var(--erp-surface)] border border-[var(--erp-border)] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mi-card p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-sm">B. Product Order:</h3>
                  <select
                    value={sortCompanyName}
                    onChange={(e) => {
                      setSortCompanyName(e.target.value);
                      setProductOrderIds([]);
                    }}
                    className="mi-input py-1 font-bold"
                  >
                    {effectiveCompanyOrder.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  disabled={isSortLockedForActor || sortBusy || companyProductsSorted.length === 0}
                  onClick={async () => {
                    setSortBusy(true);
                    const res = await saveProductSortOrder(
                      companyProductsSorted.map((p, i) => ({ id: p.id, displayOrder: i + 1 })),
                      sortCompanyName
                    );
                    setSortBusy(false);
                    if (!res.success) onNotify(res.error || 'Product sort save failed', 'err');
                    else onNotify(`${sortCompanyName} के उत्पादों का क्रम सेव हो गया!`);
                  }}
                  className="mi-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1 disabled:opacity-40"
                >
                  <Save className="w-3.5 h-3.5" /> Save Product Order
                </button>
              </div>
              <div className="space-y-1.5 max-h-[440px] overflow-y-auto">
                {companyProductsSorted.length === 0 ? (
                  <p className="text-center py-6 text-[var(--erp-muted)]">इस कंपनी में कोई सक्रिय उत्पाद नहीं है।</p>
                ) : (
                  companyProductsSorted.map((p, idx) => (
                    <div
                      key={p.id}
                      draggable={!isSortLockedForActor}
                      onDragStart={() => setDragProdIdx(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragProdIdx === null || dragProdIdx === idx) return;
                        const ids = companyProductsSorted.map((x) => x.id);
                        const [moved] = ids.splice(dragProdIdx, 1);
                        ids.splice(idx, 0, moved);
                        setProductOrderIds(ids);
                        setDragProdIdx(null);
                      }}
                      className="p-2.5 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)] flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <GripVertical className="w-3.5 h-3.5 text-[var(--erp-muted)] shrink-0" />
                        <span className="px-2 py-0.5 rounded bg-[#0F9D91] text-white font-mono font-bold text-[10px]">
                          #{idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="font-bold truncate">{p.name}</div>
                          <div className="text-[10px] text-[var(--erp-muted)]">
                            Stock: {p.currentAvailableUnits ?? 0} {p.unit}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={isSortLockedForActor || idx === 0}
                          onClick={() => moveProductIdx(idx, -1)}
                          className="p-1 rounded bg-[var(--erp-surface)] border border-[var(--erp-border)] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={isSortLockedForActor || idx === companyProductsSorted.length - 1}
                          onClick={() => moveProductIdx(idx, 1)}
                          className="p-1 rounded bg-[var(--erp-surface)] border border-[var(--erp-border)] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: STOCK ADJUSTMENTS AUDIT LOG */}
      {subTab === 'STOCK_ADJUSTMENTS' && (
        <div className="mi-card p-4 space-y-3">
          <h3 className="font-bold text-sm">स्टॉक समायोजन ऑडिट रजिस्टर ({stockAdjustments.length})</h3>
          {stockAdjustments.length === 0 ? (
            <p className="text-center py-8 text-[var(--erp-muted)]">कोई स्टॉक समायोजन दर्ज नहीं है।</p>
          ) : (
            <div className="erp-table-wrap overflow-x-auto">
              <table className="mi-table w-full text-left">
                <thead>
                  <tr>
                    <th>Adj No / Date</th>
                    <th>Product</th>
                    <th>Type</th>
                    <th className="text-right">Qty</th>
                    <th className="text-right">Before → After</th>
                    <th>Reason</th>
                    <th>Actor</th>
                  </tr>
                </thead>
                <tbody>
                  {stockAdjustments.map((s) => (
                    <tr key={s.id}>
                      <td className="font-mono font-bold">
                        <div>{s.adjustmentNumber}</div>
                        <div className="text-[10px] text-[var(--erp-muted)]">{s.createdAt.slice(0, 10)}</div>
                      </td>
                      <td className="font-bold">{s.productName}</td>
                      <td>
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                            s.adjustmentType === 'ADD'
                              ? 'bg-emerald-500/15 text-emerald-700'
                              : 'bg-rose-500/15 text-rose-700'
                          }`}
                        >
                          {s.adjustmentType}
                        </span>
                      </td>
                      <td className="text-right font-mono font-bold tabular-nums">{s.quantityUnits}</td>
                      <td className="text-right font-mono tabular-nums">
                        {s.previousUnits} → <strong>{s.newUnits}</strong>
                      </td>
                      <td>{s.reason}</td>
                      <td>{s.actorName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODAL 1: FULL ADD / EDIT PRODUCT MODAL (Permission-Gated Rates, Image, Barcode, Initial Stock) */}
      {prodModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-4">
          <div className="w-full max-w-xl mi-card overflow-hidden text-xs max-h-[92dvh] flex flex-col">
            <div className="px-5 py-3.5 bg-[#111C35] text-white flex items-center justify-between shrink-0">
              <h3 className="font-bold text-sm">
                {editingProd ? `Edit Product: ${editingProd.name}` : 'Add New Product'}
              </h3>
              <button
                type="button"
                onClick={() => setProdModalOpen(false)}
                className="text-white/75 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSaveProduct} className="p-5 space-y-3 overflow-y-auto">
              {/* Product Image Upload + Preview */}
              <div className="flex items-center gap-3 p-3 rounded-xl bg-[#F5F7FB] border border-[#E5EAF1]">
                <SafeImage
                  src={prodForm.imageUrl}
                  alt={prodForm.name || 'Product'}
                  company={prodForm.company}
                  className="w-16 h-16 rounded-xl object-contain bg-white border border-[#E5EAF1] shrink-0"
                />
                <div className="flex-1 space-y-1.5">
                  <label className="block font-bold text-[#18243A]">Product Image (Upload / URL)</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={prodForm.imageUrl}
                      onChange={(e) => setProdForm((p) => ({ ...p, imageUrl: e.target.value }))}
                      placeholder="https://... or upload image"
                      className="mi-input flex-1 bg-white"
                    />
                    <label className="mi-btn-outline px-3 py-1.5 cursor-pointer shrink-0 bg-white">
                      Upload
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = async () => {
                            const res = await uploadMediaFile(String(reader.result || ''), file.name, 'GENERAL');
                            if (res.success && res.url) {
                              setProdForm((p) => ({ ...p, imageUrl: res.url! }));
                            }
                          };
                          reader.readAsDataURL(file);
                        }}
                      />
                    </label>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold mb-1">Product Name *</label>
                  <input
                    type="text"
                    required
                    value={prodForm.name}
                    onChange={(e) => setProdForm((p) => ({ ...p, name: e.target.value }))}
                    className="mi-input w-full"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Hindi Name</label>
                  <input
                    type="text"
                    value={prodForm.hindiName}
                    onChange={(e) => setProdForm((p) => ({ ...p, hindiName: e.target.value }))}
                    className="mi-input w-full"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-bold mb-1">Company *</label>
                  <select
                    value={prodForm.company}
                    onChange={(e) => setProdForm((p) => ({ ...p, company: e.target.value }))}
                    className="mi-input w-full font-semibold"
                  >
                    {sortedCompaniesMaster.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Unit *</label>
                  <input
                    type="text"
                    required
                    value={prodForm.unit}
                    onChange={(e) => setProdForm((p) => ({ ...p, unit: e.target.value }))}
                    className="mi-input w-full"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Case Pack (Pcs/CS) *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={prodForm.casePack}
                    onChange={(e) =>
                      setProdForm((p) => ({ ...p, casePack: Math.max(1, Number(e.target.value) || 1) }))
                    }
                    className="mi-input w-full font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold mb-1">Product Code / SKU</label>
                  <input
                    type="text"
                    value={prodForm.productCode}
                    onChange={(e) => setProdForm((p) => ({ ...p, productCode: e.target.value }))}
                    className="mi-input w-full font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Barcode</label>
                  <input
                    type="text"
                    value={prodForm.barcode}
                    onChange={(e) => setProdForm((p) => ({ ...p, barcode: e.target.value }))}
                    className="mi-input w-full font-mono"
                  />
                </div>
              </div>

              {/* Permission-Gated Pricing & Stock Row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-xl bg-[#F5F7FB] border border-[#E5EAF1]">
                <div>
                  <label className="block font-bold mb-1 text-[11px]">
                    MRP (₹) {!canChangeMrp && <span className="text-[9px] text-[#718096]">(Locked)</span>}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={!canChangeMrp}
                    value={prodForm.mrp}
                    onChange={(e) => setProdForm((p) => ({ ...p, mrp: Math.max(0, Number(e.target.value) || 0) }))}
                    className="mi-input w-full font-mono bg-white disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1 text-[11px]">
                    Sale Price (₹) {!canChangeSalePrice && <span className="text-[9px] text-[#718096]">(Locked)</span>}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={!canChangeSalePrice}
                    value={prodForm.sellingRate}
                    onChange={(e) => setProdForm((p) => ({ ...p, sellingRate: Math.max(0, Number(e.target.value) || 0) }))}
                    className="mi-input w-full font-mono bg-white disabled:opacity-60"
                  />
                </div>
                {canViewPurchaseRate && (
                  <div>
                    <label className="block font-bold mb-1 text-[11px]">Purchase Rate (₹)</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={prodForm.purchaseRate}
                      onChange={(e) =>
                        setProdForm((p) => ({ ...p, purchaseRate: Math.max(0, Number(e.target.value) || 0) }))
                      }
                      className="mi-input w-full font-mono bg-white"
                    />
                  </div>
                )}
                {!editingProd && canStockIncrease && (
                  <div>
                    <label className="block font-bold mb-1 text-[11px]">Initial Stock ({prodForm.unit})</label>
                    <input
                      type="number"
                      min={0}
                      value={prodForm.initialStockUnits}
                      onChange={(e) =>
                        setProdForm((p) => ({ ...p, initialStockUnits: Math.max(0, Number(e.target.value) || 0) }))
                      }
                      className="mi-input w-full font-mono bg-white"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold mb-1">Packing Details</label>
                  <input
                    type="text"
                    value={prodForm.packingDetails}
                    onChange={(e) => setProdForm((p) => ({ ...p, packingDetails: e.target.value }))}
                    className="mi-input w-full"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Description</label>
                  <input
                    type="text"
                    value={prodForm.description}
                    onChange={(e) => setProdForm((p) => ({ ...p, description: e.target.value }))}
                    className="mi-input w-full"
                  />
                </div>
              </div>

              {editingProd && (
                <div>
                  <label className="block font-bold mb-1">Audit Change Reason (Optional)</label>
                  <input
                    type="text"
                    value={prodForm.changeReason}
                    onChange={(e) => setProdForm((p) => ({ ...p, changeReason: e.target.value }))}
                    placeholder="Old → New value diff will be recorded in Audit Log without modifying past orders/bills"
                    className="mi-input w-full"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--erp-border)]">
                <button type="button" onClick={() => setProdModalOpen(false)} className="mi-btn-outline">
                  Cancel
                </button>
                <button type="submit" disabled={prodBusy} className="mi-btn-primary px-4 py-2 disabled:opacity-50">
                  {prodBusy ? 'Saving...' : 'Save Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: ADD / EDIT COMPANY */}
      {compModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
          <div className="w-full max-w-md mi-card overflow-hidden text-xs">
            <div className="px-5 py-3.5 bg-[#111C35] text-white flex items-center justify-between">
              <h3 className="font-bold text-sm">
                {editingComp ? `Edit Company: ${editingComp.name}` : 'Add New Company'}
              </h3>
              <button
                type="button"
                onClick={() => setCompModalOpen(false)}
                className="text-white/75 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSaveCompany} className="p-5 space-y-3">
              <div>
                <label className="block font-bold mb-1">Company Name *</label>
                <input
                  type="text"
                  required
                  value={compForm.name}
                  onChange={(e) => setCompForm((p) => ({ ...p, name: e.target.value }))}
                  className="mi-input w-full"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold mb-1">Code</label>
                  <input
                    type="text"
                    value={compForm.code}
                    onChange={(e) => setCompForm((p) => ({ ...p, code: e.target.value }))}
                    className="mi-input w-full font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Status</label>
                  <select
                    value={compForm.status}
                    onChange={(e) => setCompForm((p) => ({ ...p, status: e.target.value as 'ACTIVE' | 'INACTIVE' }))}
                    className="mi-input w-full"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="INACTIVE">INACTIVE</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Logo Upload / URL</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={compForm.logoUrl}
                    onChange={(e) => setCompForm((p) => ({ ...p, logoUrl: e.target.value }))}
                    placeholder="https://... or upload"
                    className="mi-input flex-1"
                  />
                  <label className="mi-btn-outline px-2.5 py-1.5 cursor-pointer shrink-0">
                    Upload
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = async () => {
                          const res = await uploadMediaFile(String(reader.result || ''), file.name, 'GENERAL');
                          if (res.success && res.url) {
                            setCompForm((p) => ({ ...p, logoUrl: res.url! }));
                          }
                        };
                        reader.readAsDataURL(file);
                      }}
                    />
                  </label>
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Description</label>
                <input
                  type="text"
                  value={compForm.description}
                  onChange={(e) => setCompForm((p) => ({ ...p, description: e.target.value }))}
                  className="mi-input w-full"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--erp-border)]">
                <button type="button" onClick={() => setCompModalOpen(false)} className="mi-btn-outline">
                  Cancel
                </button>
                <button type="submit" disabled={compBusy} className="mi-btn-primary px-4 py-2 disabled:opacity-50">
                  {compBusy ? 'Saving...' : 'Save Company'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: STOCK ADJUSTMENT WITH CS/PCS CONVERSION & 2-STEP CONFIRMATION */}
      {stockTargetProd && stockAdjPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
          <div className="w-full max-w-md mi-card overflow-hidden text-xs">
            <div className="px-5 py-3.5 bg-[#111C35] text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm">Stock Adjustment — {stockTargetProd.name}</h3>
                <p className="text-[10px] text-slate-300">1 CS = {stockAdjPreview.casePack} {stockTargetProd.unit}</p>
              </div>
              <button
                type="button"
                onClick={() => setStockTargetProd(null)}
                className="text-white/75 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-3">
              {/* Old -> Adj -> New Stock Live Preview Banner */}
              <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-[#F5F7FB] border border-[#E5EAF1] text-center font-mono">
                <div>
                  <span className="text-[10px] font-sans text-[#718096] block">Old Stock</span>
                  <strong className="text-sm text-[#18243A]">{stockAdjPreview.oldUnits}</strong>
                </div>
                <div>
                  <span className="text-[10px] font-sans text-[#718096] block">Adjustment</span>
                  <strong className={`text-sm ${stockAdjType === 'ADD' ? 'text-emerald-700' : 'text-rose-600'}`}>
                    {stockAdjType === 'ADD' ? '+' : '-'}{stockAdjPreview.deltaUnits}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] font-sans text-[#718096] block">New Stock</span>
                  <strong className={`text-sm ${stockAdjPreview.isNegativeBlocked ? 'text-rose-600' : 'text-[#315FEA]'}`}>
                    {stockAdjPreview.newUnits}
                  </strong>
                </div>
              </div>

              {stockAdjPreview.isNegativeBlocked && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Negative stock is strictly blocked! Available stock is only {stockAdjPreview.oldUnits} {stockTargetProd.unit}.</span>
                </div>
              )}

              {!stockConfirmStep ? (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block font-bold mb-1">Action *</label>
                      <select
                        value={stockAdjType}
                        onChange={(e) => setStockAdjType(e.target.value as 'ADD' | 'LESS')}
                        className="mi-input w-full font-bold"
                      >
                        {canStockIncrease && <option value="ADD">Increase (+)</option>}
                        {canStockDecrease && <option value="LESS">Decrease (-)</option>}
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold mb-1">Unit Mode</label>
                      <select
                        value={stockAdjUnitMode}
                        onChange={(e) => setStockAdjUnitMode(e.target.value as 'PCS' | 'CS')}
                        className="mi-input w-full font-bold"
                      >
                        <option value="PCS">PCS ({stockTargetProd.unit})</option>
                        <option value="CS">CS (Case × {stockAdjPreview.casePack})</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold mb-1">Quantity *</label>
                      <input
                        type="number"
                        min={1}
                        value={stockAdjQty || ''}
                        onChange={(e) => setStockAdjQty(Math.max(0, Number(e.target.value) || 0))}
                        className="mi-input w-full font-mono font-bold"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Mandatory Reason *</label>
                    <input
                      type="text"
                      value={stockAdjReason}
                      onChange={(e) => setStockAdjReason(e.target.value)}
                      placeholder="Physical audit difference, Damage, Opening correction..."
                      className="mi-input w-full"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Reference Note (Optional)</label>
                    <input
                      type="text"
                      value={stockAdjNote}
                      onChange={(e) => setStockAdjNote(e.target.value)}
                      className="mi-input w-full"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2 border-t border-[var(--erp-border)]">
                    <button type="button" onClick={() => setStockTargetProd(null)} className="mi-btn-outline">
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={stockAdjQty <= 0 || !stockAdjReason.trim() || stockAdjPreview.isNegativeBlocked}
                      onClick={() => setStockConfirmStep(true)}
                      className="mi-btn-primary px-4 py-2 disabled:opacity-40"
                    >
                      Review &amp; Confirm →
                    </button>
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-amber-700" />
                      <span>Please Confirm Stock Update</span>
                    </div>
                    <p className="text-[11px]">
                      Product: <strong>{stockTargetProd.name}</strong><br />
                      Change: <strong>{stockAdjType === 'ADD' ? '+' : '-'}{stockAdjQty} {stockAdjUnitMode} ({stockAdjPreview.deltaUnits} {stockTargetProd.unit})</strong><br />
                      Stock: <strong>{stockAdjPreview.oldUnits} → {stockAdjPreview.newUnits} {stockTargetProd.unit}</strong><br />
                      Reason: <strong>{stockAdjReason}</strong>
                    </p>
                  </div>
                  <div className="flex justify-end gap-2 pt-2 border-t border-[var(--erp-border)]">
                    <button type="button" onClick={() => setStockConfirmStep(false)} className="mi-btn-outline">
                      ← Edit
                    </button>
                    <button
                      type="button"
                      disabled={stockAdjBusy}
                      onClick={handleSubmitStockAdjustment}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-50"
                    >
                      {stockAdjBusy ? 'Applying...' : 'Confirm & Save Stock'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: MARK OUT OF STOCK (MANDATORY REASON) */}
      {oosTargetProd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
          <div className="w-full max-w-md mi-card overflow-hidden text-xs">
            <div className="px-5 py-3.5 bg-[#111C35] text-white flex items-center justify-between">
              <h3 className="font-bold text-sm">Mark Out of Stock — {oosTargetProd.name}</h3>
              <button type="button" onClick={() => setOosTargetProd(null)} className="text-white/75 hover:text-white cursor-pointer">
                ✕
              </button>
            </div>
            <form onSubmit={handleConfirmOutOfStock} className="p-5 space-y-3">
              <p className="text-[11px] text-[#718096]">
                Out of Stock करने पर नया ऑर्डर बुक नहीं होगा। आप कभी भी एक क्लिक में इसे वापस Available कर सकते हैं।
              </p>
              <div>
                <label className="block font-bold mb-1">Mandatory Reason *</label>
                <input
                  type="text"
                  required
                  value={oosReason}
                  onChange={(e) => setOosReason(e.target.value)}
                  placeholder="e.g., Company supply delayed, Stock finished at godown..."
                  className="mi-input w-full"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#E5EAF1]">
                <button type="button" onClick={() => setOosTargetProd(null)} className="mi-btn-outline">
                  Cancel
                </button>
                <button type="submit" disabled={oosBusy || !oosReason.trim()} className="mi-btn-danger px-4 py-1.5 disabled:opacity-50">
                  {oosBusy ? 'Saving...' : 'Mark Out of Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 5: TRANSACTION-SAFE DEACTIVATE / ARCHIVE & DELETE */}
      {lifecycleTargetProd && (() => {
        const refs = getProductRefCounts(lifecycleTargetProd.id);
        const isInactive = lifecycleTargetProd.isArchived === true || lifecycleTargetProd.isActive === false;
        const canHardDeleteThis = canDeleteEligibleProduct && refs.total === 0;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
            <div className="w-full max-w-md mi-card overflow-hidden text-xs">
              <div className="px-5 py-3.5 bg-[#111C35] text-white flex items-center justify-between">
                <h3 className="font-bold text-sm">
                  {isInactive ? 'Restore Archived Product' : 'Deactivate / Delete Product'} — {lifecycleTargetProd.name}
                </h3>
                <button type="button" onClick={() => setLifecycleTargetProd(null)} className="text-white/75 hover:text-white cursor-pointer">
                  ✕
                </button>
              </div>
              <div className="p-5 space-y-3">
                <div className="p-3 rounded-xl bg-[#F5F7FB] border border-[#E5EAF1] space-y-1">
                  <div className="font-bold text-[#18243A]">Transaction Safety Check</div>
                  <div className="text-[11px] text-[#718096]">
                    Orders referencing this product: <strong className="font-mono text-[#18243A]">{refs.orderRefs}</strong> ·
                    Stock Adjustment records: <strong className="font-mono text-[#18243A]">{refs.adjRefs}</strong>
                  </div>
                  {refs.total > 0 ? (
                    <div className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 p-2 rounded-lg mt-1">
                      पुराने ऑर्डर/बिल/स्टॉक रिकॉर्ड सुरक्षित रखने के लिए Hard Delete प्रतिबंधित है। कृपया Deactivate / Archive का उपयोग करें।
                    </div>
                  ) : (
                    <div className="text-[11px] font-semibold text-emerald-700">
                      Zero transaction references found — Eligible for Hard Delete (if permitted) or Archive.
                    </div>
                  )}
                </div>

                <div>
                  <label className="block font-bold mb-1">
                    Reason {isInactive ? '(Optional)' : '*'}
                  </label>
                  <input
                    type="text"
                    value={lifecycleReason}
                    onChange={(e) => setLifecycleReason(e.target.value)}
                    placeholder="Reason for Deactivate / Delete / Restore (Audit Logged)..."
                    className="mi-input w-full"
                  />
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[#E5EAF1]">
                  <button type="button" onClick={() => setLifecycleTargetProd(null)} className="mi-btn-outline px-3 py-1.5">
                    Cancel
                  </button>
                  {isInactive ? (
                    <button
                      type="button"
                      disabled={lifecycleBusy}
                      onClick={() => handleDeactivateOrRestore(true)}
                      className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                    >
                      Restore to Active
                    </button>
                  ) : (
                    <>
                      {canDeactivateProduct && (
                        <button
                          type="button"
                          disabled={lifecycleBusy || !lifecycleReason.trim()}
                          onClick={() => handleDeactivateOrRestore(false)}
                          className="px-3.5 py-1.5 rounded-lg bg-[#315FEA] hover:bg-[#244FD4] text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                        >
                          <Archive className="w-3.5 h-3.5" /> Deactivate / Archive
                        </button>
                      )}
                      {canDeleteEligibleProduct && (
                        <button
                          type="button"
                          disabled={lifecycleBusy || !canHardDeleteThis || !lifecycleReason.trim()}
                          onClick={handleHardDeleteProduct}
                          className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                          title={refs.total > 0 ? 'Blocked: product has existing order/stock records' : 'Hard Delete Eligible Product'}
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Hard Delete
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Building2,
  Check,
  CheckSquare,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers,
  Lock,
  Package,
  Search,
  Sparkles,
  Square,
  Star,
  Upload,
} from 'lucide-react';
import {
  COMPANY_LAYOUT_OPTIONS,
  CompanyLayoutStyle,
  HomePageBuilderConfig,
  HomePageProductFieldVisibility,
  HomePageSelectedCompany,
  HomePageSelectedProduct,
  MasterCompanySummary,
  MasterProductSummary,
  UploadedMediaSummary,
  createDefaultSelectedCompany,
} from '../../types/homePageBuilder';

interface HomePageCatalogueControlPanelProps {
  config: HomePageBuilderConfig;
  masterCompanies: MasterCompanySummary[];
  masterProducts: MasterProductSummary[];
  uploadedMedia: UploadedMediaSummary[];
  onChange: (next: HomePageBuilderConfig) => void;
  onUploadImage: (file: File) => Promise<string | null>;
}

export const HomePageCatalogueControlPanel: React.FC<HomePageCatalogueControlPanelProps> = ({
  config,
  masterCompanies,
  masterProducts,
  uploadedMedia,
  onChange,
  onUploadImage,
}) => {
  const [companySearch, setCompanySearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [activeCompanyKey, setActiveCompanyKey] = useState<string>(
    () => config.selectedCompanies.find((c) => c.selected)?.companyKey || masterCompanies[0]?.companyKey || ''
  );
  const [uploadingFor, setUploadingFor] = useState<string | null>(null);

  const selectedCompanyMap = useMemo(
    () => new Map(config.selectedCompanies.map((c) => [c.companyKey, c])),
    [config.selectedCompanies]
  );

  const selectedProductMap = useMemo(
    () => new Map(config.selectedProducts.map((p) => [p.productId, p])),
    [config.selectedProducts]
  );

  const selectedCountByCompany = useMemo(() => {
    const map = new Map<string, number>();
    config.selectedProducts.forEach((p) => {
      if (p.selected && p.visible) {
        map.set(p.companyKey, (map.get(p.companyKey) || 0) + 1);
      }
    });
    return map;
  }, [config.selectedProducts]);

  const filteredMasterCompanies = useMemo(() => {
    const q = companySearch.trim().toLowerCase();
    if (!q) return masterCompanies;
    return masterCompanies.filter(
      (c) => c.name.toLowerCase().includes(q) || c.companyKey.toLowerCase().includes(q)
    );
  }, [masterCompanies, companySearch]);

  const activeMasterCompany = useMemo(
    () => masterCompanies.find((c) => c.companyKey === activeCompanyKey) || null,
    [masterCompanies, activeCompanyKey]
  );

  const activeCompanySelection = selectedCompanyMap.get(activeCompanyKey) || null;

  // STRICT REAL DATABASE FILTER: ONLY products belonging to the selected company
  const productsOfActiveCompany = useMemo(() => {
    if (!activeCompanyKey) return [];
    const q = productSearch.trim().toLowerCase();
    return masterProducts.filter((p) => {
      if (p.companyKey !== activeCompanyKey) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.productCode || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q)
      );
    });
  }, [masterProducts, activeCompanyKey, productSearch]);

  const toggleCompany = (mc: MasterCompanySummary) => {
    const existing = selectedCompanyMap.get(mc.companyKey);
    if (existing) {
      onChange({
        ...config,
        strictSelectionMode: true,
        selectedCompanies: config.selectedCompanies.filter((c) => c.companyKey !== mc.companyKey),
        selectedProducts: config.selectedProducts.filter((p) => p.companyKey !== mc.companyKey),
      });
    } else {
      const created = createDefaultSelectedCompany(mc, config.selectedCompanies.length);
      onChange({
        ...config,
        strictSelectionMode: true,
        selectedCompanies: [...config.selectedCompanies, created],
      });
      setActiveCompanyKey(mc.companyKey);
    }
  };

  const updateCompanySelection = (
    companyKey: string,
    patch: Partial<HomePageSelectedCompany>
  ) => {
    if (!selectedCompanyMap.has(companyKey)) return;
    onChange({
      ...config,
      selectedCompanies: config.selectedCompanies.map((c) =>
        c.companyKey === companyKey ? { ...c, ...patch } : c
      ),
    });
  };

  const moveCompanyOrder = (companyKey: string, dir: -1 | 1) => {
    const sorted = [...config.selectedCompanies].sort((a, b) => a.displayOrder - b.displayOrder);
    const idx = sorted.findIndex((c) => c.companyKey === companyKey);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= sorted.length) return;
    const temp = sorted[idx];
    sorted[idx] = sorted[target];
    sorted[target] = temp;
    onChange({
      ...config,
      selectedCompanies: sorted.map((c, i) => ({ ...c, displayOrder: i })),
    });
  };

  const toggleProductInCompany = (mp: MasterProductSummary) => {
    if (!activeCompanySelection) return;
    const existing = selectedProductMap.get(mp.id);
    let nextProducts: HomePageSelectedProduct[];
    if (existing) {
      nextProducts = config.selectedProducts.filter((p) => p.productId !== mp.id);
    } else {
      const sameCompanyCount = config.selectedProducts.filter(
        (p) => p.companyKey === mp.companyKey
      ).length;
      nextProducts = [
        ...config.selectedProducts,
        {
          productId: mp.id,
          companyKey: mp.companyKey,
          companyName: mp.companyName,
          selected: true,
          visible: true,
          displayOrder: sameCompanyCount,
          featured: false,
        },
      ];
    }
    onChange({
      ...config,
      strictSelectionMode: true,
      selectedProducts: nextProducts,
    });
  };

  const selectAllActiveOfCompany = () => {
    if (!activeCompanySelection) return;
    const eligible = masterProducts.filter(
      (p) => p.companyKey === activeCompanySelection.companyKey && p.isActive && p.showOnWebsite
    );
    const others = config.selectedProducts.filter(
      (p) => p.companyKey !== activeCompanySelection.companyKey
    );
    const nextForCompany: HomePageSelectedProduct[] = eligible.map((mp, idx) => {
      const existing = selectedProductMap.get(mp.id);
      return (
        existing
          ? { ...existing, selected: true, visible: true, displayOrder: idx }
          : {
              productId: mp.id,
              companyKey: mp.companyKey,
              companyName: mp.companyName,
              selected: true,
              visible: true,
              displayOrder: idx,
              featured: false,
            }
      );
    });
    onChange({
      ...config,
      strictSelectionMode: true,
      selectedProducts: [...others, ...nextForCompany],
    });
  };

  const clearProductsOfCompany = () => {
    if (!activeCompanySelection) return;
    onChange({
      ...config,
      strictSelectionMode: true,
      selectedProducts: config.selectedProducts.filter(
        (p) => p.companyKey !== activeCompanySelection.companyKey
      ),
    });
  };

  const updateSelectedProduct = (
    productId: string,
    patch: Partial<HomePageSelectedProduct>
  ) => {
    onChange({
      ...config,
      selectedProducts: config.selectedProducts.map((p) =>
        p.productId === productId ? { ...p, ...patch } : p
      ),
    });
  };

  const moveSelectedProductOrder = (productId: string, dir: -1 | 1) => {
    if (!activeCompanySelection) return;
    const compKey = activeCompanySelection.companyKey;
    const others = config.selectedProducts.filter((p) => p.companyKey !== compKey);
    const mine = config.selectedProducts
      .filter((p) => p.companyKey === compKey)
      .sort((a, b) => a.displayOrder - b.displayOrder);
    const idx = mine.findIndex((p) => p.productId === productId);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= mine.length) return;
    const tmp = mine[idx];
    mine[idx] = mine[target];
    mine[target] = tmp;
    onChange({
      ...config,
      selectedProducts: [...others, ...mine.map((p, i) => ({ ...p, displayOrder: i }))],
    });
  };

  const setProductDisplayOption = <K extends keyof HomePageProductFieldVisibility>(
    key: K,
    val: HomePageProductFieldVisibility[K]
  ) => {
    onChange({
      ...config,
      productDisplay: {
        ...config.productDisplay,
        [key]: val,
      },
    });
  };

  const handleQuickUpload = async (
    targetId: string,
    file: File | null,
    onUrl: (url: string) => void
  ) => {
    if (!file) return;
    setUploadingFor(targetId);
    try {
      const url = await onUploadImage(file);
      if (url) onUrl(url);
    } finally {
      setUploadingFor(null);
    }
  };

  const activeSelectedCount = config.selectedCompanies.filter((c) => c.selected).length;

  return (
    <div className="space-y-4">
      {/* Real DB Assurance Banner */}
      <div className="p-3 rounded-xl bg-[#EEE5DA] border border-[#3B241B]/20 space-y-1">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#3B241B]">
          <Building2 className="w-3.5 h-3.5" />
          <span>
            Real Database Master Only ({masterCompanies.length} Companies · {masterProducts.length} Products)
          </span>
        </div>
        <p className="text-[10px] text-[#29221E] leading-relaxed">
          Only real saved Company Master &amp; Product Master records are listed. Selecting a company loads ONLY its own saved products.
        </p>
      </div>

      {/* STEP 1: REAL COMPANY SELECTOR */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#3B241B]">
            1. Select Real Companies ({activeSelectedCount} Selected)
          </span>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#786C62] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={companySearch}
            onChange={(e) => setCompanySearch(e.target.value)}
            placeholder="Search real saved companies..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs text-[#29221E] focus:outline-hidden focus:border-[#3B241B]"
          />
        </div>

        <div className="max-h-56 overflow-y-auto space-y-1.5 pr-0.5">
          {filteredMasterCompanies.map((mc) => {
            const sel = selectedCompanyMap.get(mc.companyKey);
            const isSelected = Boolean(sel?.selected);
            const isFocused = activeCompanyKey === mc.companyKey;
            const chosenCount = selectedCountByCompany.get(mc.companyKey) || 0;
            return (
              <div
                key={mc.companyKey}
                onClick={() => setActiveCompanyKey(mc.companyKey)}
                className={`p-2 rounded-xl border transition cursor-pointer flex items-center justify-between gap-2 ${
                  isFocused
                    ? 'bg-[#EEE5DA] border-[#3B241B]'
                    : isSelected
                    ? 'bg-white border-[#3B241B]/35'
                    : 'bg-[#F6F1E8] border-[#E5D8C8] hover:border-[#3B241B]/40'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCompany(mc);
                    }}
                    title={isSelected ? 'Remove company from Home Page' : 'Select company for Home Page'}
                    className={`w-5 h-5 rounded flex items-center justify-center shrink-0 cursor-pointer border ${
                      isSelected
                        ? 'bg-[#3B241B] border-[#3B241B] text-white'
                        : 'bg-white border-[#C5C3BC] text-transparent'
                    }`}
                  >
                    <Check className="w-3 h-3" />
                  </button>
                  {mc.logoUrl ? (
                    <img
                      src={mc.logoUrl}
                      alt={mc.name}
                      className="w-7 h-7 rounded-md object-contain bg-white border border-[#E5D8C8] p-0.5 shrink-0"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-md bg-[#3B241B] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                      {mc.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#29221E] truncate">{mc.name}</div>
                    <div className="text-[10px] text-[#786C62] truncate">
                      {mc.activeProductsCount}/{mc.totalSavedProducts} products ·{' '}
                      {isSelected ? `${chosenCount} selected` : mc.status}
                    </div>
                  </div>
                </div>

                {isSelected && sel && (
                  <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => updateCompanySelection(mc.companyKey, { featured: !sel.featured })}
                      title="Toggle Featured Company"
                      className={`p-1 rounded cursor-pointer ${
                        sel.featured ? 'text-[#C9A06A]' : 'text-[#786C62] hover:text-[#29221E]'
                      }`}
                    >
                      <Star className="w-3.5 h-3.5 fill-current" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveCompanyOrder(mc.companyKey, -1)}
                      title="Move Up"
                      className="p-1 rounded text-[#786C62] hover:text-[#3B241B] cursor-pointer"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveCompanyOrder(mc.companyKey, 1)}
                      title="Move Down"
                      className="p-1 rounded text-[#786C62] hover:text-[#3B241B] cursor-pointer"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          {filteredMasterCompanies.length === 0 && (
            <p className="text-xs text-[#786C62] text-center py-4">No saved companies match search.</p>
          )}
        </div>
      </div>

      {/* STEP 2: PER-COMPANY INDEPENDENT LAYOUT & REAL PRODUCT SELECTION */}
      {activeMasterCompany && (
        <div className="pt-3 border-t border-[#E5D8C8] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#C9A06A]">
                Focused Company Settings
              </div>
              <h4 className="text-sm font-bold text-[#29221E] truncate">{activeMasterCompany.name}</h4>
            </div>
            {!activeCompanySelection && (
              <button
                type="button"
                onClick={() => toggleCompany(activeMasterCompany)}
                className="px-2.5 py-1.5 rounded-lg bg-[#3B241B] text-white text-[11px] font-semibold cursor-pointer shrink-0"
              >
                + Add to Home Page
              </button>
            )}
          </div>

          {activeCompanySelection ? (
            <>
              {/* Independent Per-Company Layout Controls (All 8 layouts) */}
              <div className="p-3 rounded-xl bg-[#F6F1E8] border border-[#E5D8C8] space-y-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#3B241B]">
                  <Layers className="w-3.5 h-3.5" />
                  <span>Independent Layout for {activeMasterCompany.name}</span>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {COMPANY_LAYOUT_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      title={opt.description}
                      onClick={() =>
                        updateCompanySelection(activeCompanySelection.companyKey, {
                          layout: opt.value as CompanyLayoutStyle,
                        })
                      }
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border text-left transition cursor-pointer ${
                        activeCompanySelection.layout === opt.value
                          ? 'bg-[#3B241B] text-white border-[#3B241B]'
                          : 'bg-white text-[#29221E] border-[#E5D8C8] hover:border-[#3B241B]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <label className="text-[11px] font-semibold text-[#29221E] space-y-1">
                    <span>Section Heading</span>
                    <input
                      type="text"
                      value={activeCompanySelection.sectionHeading || ''}
                      onChange={(e) =>
                        updateCompanySelection(activeCompanySelection.companyKey, {
                          sectionHeading: e.target.value,
                        })
                      }
                      className="w-full px-2 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs"
                    />
                  </label>
                  <label className="text-[11px] font-semibold text-[#29221E] space-y-1">
                    <span>Products / Row</span>
                    <select
                      value={activeCompanySelection.productsPerRow}
                      onChange={(e) =>
                        updateCompanySelection(activeCompanySelection.companyKey, {
                          productsPerRow: Number(e.target.value) as 2 | 3 | 4 | 5,
                        })
                      }
                      className="w-full px-2 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs"
                    >
                      <option value={2}>2 per row</option>
                      <option value={3}>3 per row</option>
                      <option value={4}>4 per row</option>
                      <option value={5}>5 per row</option>
                    </select>
                  </label>
                </div>

                <label className="block text-[11px] font-semibold text-[#29221E] space-y-1">
                  <span>Public Description</span>
                  <textarea
                    rows={2}
                    value={activeCompanySelection.publicDescription || ''}
                    onChange={(e) =>
                      updateCompanySelection(activeCompanySelection.companyKey, {
                        publicDescription: e.target.value,
                        sectionDescription: e.target.value,
                      })
                    }
                    placeholder="Optional short description for this company on the Home Page"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs"
                  />
                </label>

                <div className="grid grid-cols-3 gap-2">
                  <label className="text-[10px] font-semibold text-[#29221E] space-y-0.5">
                    <span>Per Section</span>
                    <input
                      type="number"
                      min={1}
                      max={40}
                      value={activeCompanySelection.productsPerSection}
                      onChange={(e) =>
                        updateCompanySelection(activeCompanySelection.companyKey, {
                          productsPerSection: Math.max(1, Math.min(40, Number(e.target.value) || 8)),
                        })
                      }
                      className="w-full px-2 py-1 rounded border border-[#E5D8C8] bg-white text-xs"
                    />
                  </label>
                  <label className="text-[10px] font-semibold text-[#29221E] space-y-0.5">
                    <span>Max Shown</span>
                    <input
                      type="number"
                      min={1}
                      max={40}
                      value={activeCompanySelection.maxProducts}
                      onChange={(e) =>
                        updateCompanySelection(activeCompanySelection.companyKey, {
                          maxProducts: Math.max(1, Math.min(40, Number(e.target.value) || 12)),
                        })
                      }
                      className="w-full px-2 py-1 rounded border border-[#E5D8C8] bg-white text-xs"
                    />
                  </label>
                  <label className="text-[10px] font-semibold text-[#29221E] space-y-0.5">
                    <span>Image Ratio</span>
                    <select
                      value={activeCompanySelection.imageRatio}
                      onChange={(e) =>
                        updateCompanySelection(activeCompanySelection.companyKey, {
                          imageRatio: e.target.value as '1:1' | '4:3' | '16:9' | '3:4',
                        })
                      }
                      className="w-full px-1.5 py-1 rounded border border-[#E5D8C8] bg-white text-xs"
                    >
                      <option value="1:1">1:1</option>
                      <option value="4:3">4:3</option>
                      <option value="16:9">16:9</option>
                      <option value="3:4">3:4</option>
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <label className="text-[10px] font-semibold text-[#29221E] space-y-0.5">
                    <span>Card Size</span>
                    <select
                      value={activeCompanySelection.cardSize}
                      onChange={(e) =>
                        updateCompanySelection(activeCompanySelection.companyKey, {
                          cardSize: e.target.value as 'SM' | 'MD' | 'LG',
                        })
                      }
                      className="w-full px-1.5 py-1 rounded border border-[#E5D8C8] bg-white text-xs"
                    >
                      <option value="SM">Compact</option>
                      <option value="MD">Medium</option>
                      <option value="LG">Large</option>
                    </select>
                  </label>
                  <label className="text-[10px] font-semibold text-[#29221E] space-y-0.5">
                    <span>Spacing</span>
                    <select
                      value={activeCompanySelection.cardSpacing}
                      onChange={(e) =>
                        updateCompanySelection(activeCompanySelection.companyKey, {
                          cardSpacing: e.target.value as 'TIGHT' | 'NORMAL' | 'RELAXED',
                        })
                      }
                      className="w-full px-1.5 py-1 rounded border border-[#E5D8C8] bg-white text-xs"
                    >
                      <option value="TIGHT">Tight</option>
                      <option value="NORMAL">Normal</option>
                      <option value="RELAXED">Relaxed</option>
                    </select>
                  </label>
                  <label className="text-[10px] font-semibold text-[#29221E] space-y-0.5">
                    <span>Shadow</span>
                    <select
                      value={activeCompanySelection.shadow}
                      onChange={(e) =>
                        updateCompanySelection(activeCompanySelection.companyKey, {
                          shadow: e.target.value as 'NONE' | 'SM' | 'MD',
                        })
                      }
                      className="w-full px-1.5 py-1 rounded border border-[#E5D8C8] bg-white text-xs"
                    >
                      <option value="NONE">None</option>
                      <option value="SM">Soft</option>
                      <option value="MD">Elevated</option>
                    </select>
                  </label>
                </div>

                {/* Display-Only Company Logo & Banner */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <label className="px-2 py-1.5 rounded-lg border border-dashed border-[#3B241B]/40 bg-white text-[11px] font-semibold text-[#3B241B] flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[#EEE5DA]">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingFor === 'company-logo' ? 'Uploading...' : 'Display Logo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        handleQuickUpload('company-logo', e.target.files?.[0] || null, (url) =>
                          updateCompanySelection(activeCompanySelection.companyKey, { displayLogoUrl: url })
                        )
                      }
                    />
                  </label>
                  <label className="px-2 py-1.5 rounded-lg border border-dashed border-[#3B241B]/40 bg-white text-[11px] font-semibold text-[#3B241B] flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[#EEE5DA]">
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>{uploadingFor === 'company-banner' ? 'Uploading...' : 'Company Banner'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        handleQuickUpload('company-banner', e.target.files?.[0] || null, (url) =>
                          updateCompanySelection(activeCompanySelection.companyKey, { bannerImageUrl: url })
                        )
                      }
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#29221E] pt-1">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeCompanySelection.showMoreButton}
                      onChange={(e) =>
                        updateCompanySelection(activeCompanySelection.companyKey, {
                          showMoreButton: e.target.checked,
                        })
                      }
                      className="accent-[#3B241B]"
                    />
                    <span>Show More Button</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeCompanySelection.viewAllButton}
                      onChange={(e) =>
                        updateCompanySelection(activeCompanySelection.companyKey, {
                          viewAllButton: e.target.checked,
                        })
                      }
                      className="accent-[#3B241B]"
                    />
                    <span>View All Button</span>
                  </label>
                </div>
              </div>

              {/* REAL PRODUCTS OF THIS COMPANY ONLY */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#3B241B] inline-flex items-center gap-1">
                    <Package className="w-3.5 h-3.5" />
                    <span>
                      {activeMasterCompany.name} Products ({selectedCountByCompany.get(activeMasterCompany.companyKey) || 0}/{productsOfActiveCompany.length})
                    </span>
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={selectAllActiveOfCompany}
                      className="px-2 py-0.5 rounded bg-[#EEE5DA] hover:bg-[#3B241B] hover:text-white text-[#3B241B] text-[10px] font-semibold cursor-pointer transition"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={clearProductsOfCompany}
                      className="px-2 py-0.5 rounded bg-[#F6F1E8] border border-[#E5D8C8] text-[#786C62] hover:text-[#29221E] text-[10px] font-semibold cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#786C62] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder={`Search ${activeMasterCompany.name} saved products...`}
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs text-[#29221E]"
                  />
                </div>

                <div className="max-h-72 overflow-y-auto space-y-1.5 pr-0.5">
                  {productsOfActiveCompany.map((mp) => {
                    const selProd = selectedProductMap.get(mp.id);
                    const isChecked = Boolean(selProd?.selected);
                    const isEligible = mp.isActive && mp.showOnWebsite;
                    return (
                      <div
                        key={mp.id}
                        className={`p-2 rounded-xl border space-y-2 ${
                          isChecked
                            ? 'bg-white border-[#3B241B]/45 shadow-2xs'
                            : 'bg-[#F6F1E8] border-[#E5D8C8]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={() => toggleProductInCompany(mp)}
                              className="mt-0.5 text-[#3B241B] cursor-pointer shrink-0"
                            >
                              {isChecked ? (
                                <CheckSquare className="w-4 h-4 text-[#3B241B]" />
                              ) : (
                                <Square className="w-4 h-4 text-[#786C62]" />
                              )}
                            </button>
                            {selProd?.displayImageUrl || mp.imageUrl ? (
                              <img
                                src={selProd?.displayImageUrl || mp.imageUrl}
                                alt={mp.name}
                                className="w-10 h-10 rounded-lg object-cover border border-[#E5D8C8] shrink-0 bg-white"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-lg bg-[#EEE5DA] text-[#3B241B] flex items-center justify-center shrink-0">
                                <Package className="w-4 h-4" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#29221E] leading-snug line-clamp-1">
                                {mp.name}
                              </div>
                              <div className="text-[10px] text-[#786C62] truncate">
                                {mp.productCode ? `${mp.productCode} · ` : ''}
                                {mp.mrp ? `MRP ₹${mp.mrp} · ` : ''}
                                {mp.category.replace(/_/g, ' ')}
                              </div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span
                                  className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${
                                    isEligible
                                      ? 'bg-[#EEE5DA] text-[#3B241B]'
                                      : 'bg-rose-100 text-rose-700'
                                  }`}
                                >
                                  {!mp.isActive
                                    ? 'Inactive'
                                    : !mp.showOnWebsite
                                    ? 'Hidden in Master'
                                    : mp.inStock
                                    ? 'Active'
                                    : 'Active · Out of Stock'}
                                </span>
                              </div>
                            </div>
                          </div>

                          {isChecked && selProd && (
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  updateSelectedProduct(mp.id, { featured: !selProd.featured })
                                }
                                title="Featured Product"
                                className={`p-1 rounded cursor-pointer ${
                                  selProd.featured ? 'text-[#C9A06A]' : 'text-[#786C62]'
                                }`}
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateSelectedProduct(mp.id, { visible: !selProd.visible })
                                }
                                title={selProd.visible ? 'Hide' : 'Show'}
                                className="p-1 rounded cursor-pointer"
                              >
                                {selProd.visible ? (
                                  <Eye className="w-3.5 h-3.5 text-[#3B241B]" />
                                ) : (
                                  <EyeOff className="w-3.5 h-3.5 text-[#786C62]" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => moveSelectedProductOrder(mp.id, -1)}
                                className="p-1 text-[#786C62] hover:text-[#3B241B] cursor-pointer"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveSelectedProductOrder(mp.id, 1)}
                                className="p-1 text-[#786C62] hover:text-[#3B241B] cursor-pointer"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>

                        {isChecked && selProd && (
                          <div className="pt-1.5 border-t border-[#E5D8C8] space-y-1.5">
                            <input
                              type="text"
                              value={selProd.publicDescription || ''}
                              onChange={(e) =>
                                updateSelectedProduct(mp.id, { publicDescription: e.target.value })
                              }
                              placeholder="Optional public display description..."
                              className="w-full px-2 py-1 rounded border border-[#E5D8C8] text-[11px] bg-[#F6F1E8]"
                            />
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={(selProd.highlights || []).join(', ')}
                                onChange={(e) =>
                                  updateSelectedProduct(mp.id, {
                                    highlights: e.target.value
                                      .split(',')
                                      .map((s) => s.trim())
                                      .filter(Boolean),
                                  })
                                }
                                placeholder="Highlights (comma-separated, e.g. Fast Mover, Fresh Stock)"
                                className="flex-1 px-2 py-1 rounded border border-[#E5D8C8] text-[11px] bg-[#F6F1E8]"
                              />
                              <label className="px-2 py-1 rounded border border-[#3B241B]/35 text-[10px] font-semibold text-[#3B241B] bg-[#EEE5DA] cursor-pointer shrink-0">
                                {uploadingFor === mp.id ? '...' : 'Image'}
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) =>
                                    handleQuickUpload(mp.id, e.target.files?.[0] || null, (url) =>
                                      updateSelectedProduct(mp.id, { displayImageUrl: url })
                                    )
                                  }
                                />
                              </label>
                            </div>
                            {uploadedMedia.length > 0 && (
                              <select
                                value={selProd.displayImageUrl || ''}
                                onChange={(e) =>
                                  updateSelectedProduct(mp.id, {
                                    displayImageUrl: e.target.value || undefined,
                                  })
                                }
                                className="w-full px-2 py-1 rounded border border-[#E5D8C8] text-[10px] bg-white text-[#786C62]"
                              >
                                <option value="">Use Product Master Default Image</option>
                                {uploadedMedia.map((m) => (
                                  <option key={m.id} value={m.url}>
                                    Uploaded: {m.filename}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {productsOfActiveCompany.length === 0 && (
                    <p className="text-xs text-[#786C62] text-center py-4">
                      No saved products found for {activeMasterCompany.name}.
                    </p>
                  )}
                </div>
              </div>
            </>
          ) : (
            <p className="text-xs text-[#786C62] bg-[#F6F1E8] p-3 rounded-xl border border-[#E5D8C8]">
              Select <strong>{activeMasterCompany.name}</strong> above to configure its independent Home Page layout and pick exact products to display.
            </p>
          )}
        </div>
      )}

      {/* STEP 3: PUBLIC PRODUCT INFORMATION CONTROLS & COMMERCIAL DATA PROTECTION */}
      <div className="pt-3 border-t border-[#E5D8C8] space-y-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[#3B241B]">
          Public Product Card Fields (8 Controls)
        </div>
        <div className="grid grid-cols-2 gap-1.5 text-[11px] text-[#29221E]">
          {(
            [
              ['showProductImage', 'Product Image'],
              ['showProductName', 'Product Name'],
              ['showCompanyName', 'Company Name'],
              ['showProductDescription', 'Description'],
              ['showMrp', 'MRP (Public Safe)'],
              ['showSizeWeight', 'Size / Weight'],
              ['showPackagingInfo', 'Packaging Info'],
              ['showProductHighlights', 'Highlights'],
            ] as Array<[keyof HomePageProductFieldVisibility, string]>
          ).map(([key, label]) => (
            <label
              key={key}
              className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-[#F6F1E8] border border-[#E5D8C8] cursor-pointer"
            >
              <input
                type="checkbox"
                checked={Boolean(config.productDisplay[key])}
                onChange={(e) => setProductDisplayOption(key, e.target.checked)}
                className="accent-[#3B241B]"
              />
              <span className="truncate">{label}</span>
            </label>
          ))}
        </div>

        <div className="p-2.5 rounded-xl bg-[#F6F1E8] border border-[#C9A06A]/45 flex items-start gap-2 text-[10px] text-[#29221E]">
          <Lock className="w-3.5 h-3.5 text-[#3B241B] shrink-0 mt-0.5" />
          <span>
            <strong>Commercial Data Protected:</strong> Selling Rate, Wholesale Rate, Distributor Rate, Purchase Rate, and Stock Quantities are stripped server-side and never sent publicly.
          </span>
        </div>
      </div>
    </div>
  );
};

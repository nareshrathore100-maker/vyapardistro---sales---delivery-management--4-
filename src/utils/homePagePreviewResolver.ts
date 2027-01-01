import {
  normalizeCompanyKey,
  type HomePageBuilderConfig,
  type HomePageProductFieldVisibility,
  type HomePageSelectedProduct,
  type MasterCompanySummary,
  type MasterProductSummary,
  type PublicResolvedHomeCompany,
  type PublicResolvedHomePagePayload,
  type PublicResolvedHomeProduct,
} from '../types/homePageBuilder';

function projectPreviewProduct(
  p: MasterProductSummary,
  sel: HomePageSelectedProduct | undefined,
  globalDisplay: HomePageProductFieldVisibility
): PublicResolvedHomeProduct {
  const ov = sel?.fieldOverrides || {};
  const showImage = ov.showProductImage ?? globalDisplay.showProductImage;
  const showName = ov.showProductName ?? globalDisplay.showProductName;
  const showCompanyName = ov.showCompanyName ?? globalDisplay.showCompanyName;
  const showDesc = ov.showProductDescription ?? globalDisplay.showProductDescription;
  const showMrp = ov.showMrp ?? globalDisplay.showMrp;
  const showSizeWeight = ov.showSizeWeight ?? globalDisplay.showSizeWeight;
  const showPackaging = ov.showPackagingInfo ?? globalDisplay.showPackagingInfo;
  const showHighlights = ov.showProductHighlights ?? globalDisplay.showProductHighlights;

  const resolvedHighlights =
    sel?.highlights && sel.highlights.length > 0
      ? sel.highlights
      : [p.companyName, p.packingSize || p.unit, p.casePack ? `${p.casePack} pcs / case` : '']
          .filter((x): x is string => Boolean(x))
          .slice(0, 4);

  return {
    id: p.id,
    productCode: p.productCode,
    companyKey: p.companyKey,
    companyName: showCompanyName ? p.companyName : '',
    category: p.category,
    name: showName ? p.name : undefined,
    hindiName: showName ? p.hindiName : undefined,
    imageUrl: showImage ? (sel?.displayImageUrl || p.imageUrl || undefined) : undefined,
    description: showDesc ? (sel?.publicDescription || p.description || undefined) : undefined,
    mrp: showMrp ? p.mrp : undefined,
    sizeWeight: showSizeWeight ? (p.packingSize || p.unit || undefined) : undefined,
    packagingInfo: showPackaging
      ? p.casePack
        ? `${p.casePack} ${p.unit || 'Pcs'} / Case`
        : p.packingSize || p.unit || undefined
      : undefined,
    highlights: showHighlights && resolvedHighlights.length > 0 ? resolvedHighlights : undefined,
    featured: Boolean(sel?.featured),
    displayOrder: sel?.displayOrder ?? p.displayOrder ?? 999,
  };
}

/**
 * Pure client-side preview mirror of the server's resolvePublicHomePagePayload.
 * Uses ONLY real DB masterCompanies & masterProducts fetched from /api/designer-studio/homepage-builder.
 */
export function resolveDraftHomePageForPreview(
  config: HomePageBuilderConfig,
  masterCompanies: MasterCompanySummary[],
  masterProducts: MasterProductSummary[]
): PublicResolvedHomePagePayload {
  const companyMap = new Map(masterCompanies.map((c) => [c.companyKey, c]));
  const eligibleProducts = masterProducts.filter((p) => {
    if (!p.isActive || !p.showOnWebsite) return false;
    if (config.availabilityPolicy === 'AVAILABLE_STOCK' && !p.inStock) return false;
    return true;
  });

  const eligibleById = new Map(eligibleProducts.map((p) => [p.id, p]));
  const eligibleByCompany = new Map<string, MasterProductSummary[]>();
  for (const p of eligibleProducts) {
    const list = eligibleByCompany.get(p.companyKey) || [];
    list.push(p);
    eligibleByCompany.set(p.companyKey, list);
  }

  const selectedByCompany = new Map<string, HomePageSelectedProduct[]>();
  for (const sp of config.selectedProducts || []) {
    if (!sp.selected || !sp.visible) continue;
    const realProd = eligibleById.get(sp.productId);
    if (!realProd) continue;
    if (sp.companyKey && normalizeCompanyKey(sp.companyKey) !== realProd.companyKey) continue;
    const list = selectedByCompany.get(realProd.companyKey) || [];
    list.push({ ...sp, companyKey: realProd.companyKey, companyName: realProd.companyName });
    selectedByCompany.set(realProd.companyKey, list);
  }

  const configuredCompanies = (config.selectedCompanies || []).filter((c) => c.selected);
  const resolvedCompanies: PublicResolvedHomeCompany[] = [];

  if (configuredCompanies.length > 0 || config.strictSelectionMode) {
    const sorted = [...configuredCompanies].sort(
      (a, b) => a.displayOrder - b.displayOrder || a.companyName.localeCompare(b.companyName)
    );
    for (const sc of sorted) {
      const k = normalizeCompanyKey(sc.companyKey || sc.companyName);
      const mc = companyMap.get(k);
      if (!mc || mc.status === 'INACTIVE') continue;

      const explicit = (selectedByCompany.get(k) || []).sort((a, b) => a.displayOrder - b.displayOrder);
      const hasAnyProductRowsForCompany = (config.selectedProducts || []).some(
        (sp) => normalizeCompanyKey(sp.companyKey || sp.companyName) === k
      );

      let publicProducts: PublicResolvedHomeProduct[] = [];
      if (explicit.length > 0) {
        publicProducts = explicit
          .map((sel) => {
            const p = eligibleById.get(sel.productId);
            return p ? projectPreviewProduct(p, sel, config.productDisplay) : null;
          })
          .filter((x): x is PublicResolvedHomeProduct => Boolean(x));
      } else if (!config.strictSelectionMode && !hasAnyProductRowsForCompany) {
        publicProducts = (eligibleByCompany.get(k) || []).map((p) =>
          projectPreviewProduct(p, undefined, config.productDisplay)
        );
      }

      resolvedCompanies.push({
        companyKey: k,
        companyId: mc.id,
        companyName: mc.name,
        logoUrl: sc.displayLogoUrl || mc.logoUrl || '',
        bannerImageUrl: sc.bannerImageUrl || '',
        publicDescription: sc.publicDescription || mc.description || '',
        featured: Boolean(sc.featured),
        displayOrder: sc.displayOrder,
        layout: sc.layout,
        productsPerRow: sc.productsPerRow,
        productsPerSection: sc.productsPerSection,
        maxProducts: sc.maxProducts,
        sectionHeading: sc.sectionHeading || mc.name,
        sectionDescription: sc.sectionDescription || sc.publicDescription || mc.description || '',
        showMoreButton: sc.showMoreButton !== false,
        viewAllButton: sc.viewAllButton !== false,
        imageRatio: sc.imageRatio,
        cardSize: sc.cardSize,
        cardSpacing: sc.cardSpacing,
        backgroundColor: sc.backgroundColor || '',
        borderColor: sc.borderColor || '',
        borderStyle: sc.borderStyle,
        shadow: sc.shadow,
        alignment: sc.alignment,
        totalEligibleProducts: publicProducts.length,
        products: publicProducts.slice(0, Math.max(1, sc.maxProducts || 12)),
      });
    }
  } else {
    masterCompanies
      .filter((mc) => mc.status === 'ACTIVE')
      .forEach((mc, idx) => {
        const dbProds = (eligibleByCompany.get(mc.companyKey) || []).map((p) =>
          projectPreviewProduct(p, undefined, config.productDisplay)
        );
        if (dbProds.length === 0) return;
        resolvedCompanies.push({
          companyKey: mc.companyKey,
          companyId: mc.id,
          companyName: mc.name,
          logoUrl: mc.logoUrl || '',
          bannerImageUrl: '',
          publicDescription: mc.description || '',
          featured: idx < 3,
          displayOrder: idx,
          layout: 'PRODUCT_GRID',
          productsPerRow: config.theme.layout.gridColumns,
          productsPerSection: 8,
          maxProducts: 12,
          sectionHeading: mc.name,
          sectionDescription: mc.description || '',
          showMoreButton: true,
          viewAllButton: true,
          imageRatio: '1:1',
          cardSize: 'MD',
          cardSpacing: 'NORMAL',
          backgroundColor: '',
          borderColor: '',
          borderStyle: 'SUBTLE',
          shadow: 'NONE',
          alignment: 'LEFT',
          totalEligibleProducts: dbProds.length,
          products: dbProds.slice(0, 12),
        });
      });
  }

  const allPublicProducts = resolvedCompanies.flatMap((c) => c.products);
  const explicitFeatured = allPublicProducts.filter((p) => p.featured);
  const featuredProducts = (explicitFeatured.length > 0 ? explicitFeatured : allPublicProducts).slice(0, 12);

  const isDisposableProduct = (p: PublicResolvedHomeProduct): boolean => {
    const hay = `${p.category || ''} ${p.companyName || ''} ${p.name || ''}`.toLowerCase();
    return /paper\s*cup|disposab|paper\s*plate|bowl|napkin|tumbler|glass|monika\s*cup|cup\s*\d+\s*ml/.test(hay);
  };
  const disposableProducts = allPublicProducts.filter(isDisposableProduct).slice(0, 12);
  const newArrivals = [...allPublicProducts].reverse().slice(0, 12);
  const corporatePack = allPublicProducts
    .filter((p) => {
      const hay = `${p.name || ''} ${p.category || ''} ${p.packagingInfo || ''}`.toLowerCase();
      return isDisposableProduct(p) || /bulk|carton|corporate|box|case|pack|master/.test(hay);
    })
    .slice(0, 12);

  const catCounts = new Map<string, number>();
  for (const p of allPublicProducts) {
    catCounts.set(p.category || 'GENERAL', (catCounts.get(p.category || 'GENERAL') || 0) + 1);
  }
  const catCfgMap = new Map(
    (config.categoryConfigs || []).map((cc) => [cc.categoryKey.toUpperCase(), cc])
  );
  const categories = Array.from(catCounts.entries())
    .map(([key, productCount]) => {
      const cfg = catCfgMap.get(key.toUpperCase());
      if (cfg && cfg.visible === false) return null;
      return {
        key,
        label:
          cfg?.label ||
          key
            .replace(/_/g, ' ')
            .toLowerCase()
            .replace(/\b\w/g, (ch) => ch.toUpperCase()),
        productCount,
        imageUrl: cfg?.imageUrl || undefined,
        description: cfg?.description || undefined,
        _order: cfg?.order ?? 999,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .sort((a, b) => a._order - b._order || b.productCount - a.productCount || a.label.localeCompare(b.label))
    .map(({ _order: _unused, ...rest }) => rest);

  return {
    enabled: config.enabled,
    config: {
      ...config,
      banners: (config.banners || []).filter((b) => b.enabled).sort((a, b) => a.order - b.order),
      contactFields: (config.contactFields || []).filter((f) => f.visible),
      sections: [...(config.sections || [])].filter((s) => s.visible).sort((a, b) => a.order - b.order),
      serviceStrip: (config.serviceStrip || []).filter((s) => s.visible),
      whyChooseItems: [...(config.whyChooseItems || [])]
        .filter((w) => w.visible)
        .sort((a, b) => a.order - b.order),
    },
    companies: resolvedCompanies,
    featuredProducts,
    disposableProducts,
    featuredTabs: {
      bestsellers: featuredProducts,
      newArrivals,
      offers: [],
      corporatePack,
    },
    activeSchemes: [],
    categories,
  };
}

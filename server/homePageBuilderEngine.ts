import type { DbState } from './db.ts';
import type { Product } from '../src/types/index.ts';
import {
  DEFAULT_HOME_PAGE_BUILDER_CONFIG,
  DEFAULT_HOME_PAGE_SECTIONS,
  DEFAULT_HOME_PAGE_SERVICE_STRIP,
  DEFAULT_WHY_CHOOSE_ITEMS,
  normalizeCompanyKey,
  type CompanyLayoutStyle,
  type ContactDisplayPlacement,
  type HomePageAvailabilityPolicy,
  type HomePageBuilderConfig,
  type HomePageCategoryConfig,
  type HomePageContactField,
  type HomePageContactFieldKey,
  type HomePageEligibilityAlert,
  type HomePageProductFieldVisibility,
  type HomePagePromoBanner,
  type HomePageSectionBlock,
  type HomePageSectionKind,
  type HomePageSelectedCompany,
  type HomePageSelectedProduct,
  type HomePageServiceStripItem,
  type HomePageWhyChooseItem,
  type MasterCompanySummary,
  type MasterProductSummary,
  type PublicActiveSchemeSummary,
  type PublicResolvedHomeCompany,
  type PublicResolvedHomePagePayload,
  type PublicResolvedHomeProduct,
} from '../src/types/homePageBuilder.ts';

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const VALID_SECTION_KINDS = new Set<HomePageSectionKind>([
  'HEADER',
  'LOGO',
  'NAVIGATION',
  'HERO_BANNER',
  'COMPANY_SECTION',
  'DISPOSABLE_HIGHLIGHT',
  'FEATURED_PRODUCTS',
  'COMPANY_PRODUCTS',
  'PRODUCT_CATEGORIES',
  'PROMO_BANNERS',
  'WHY_CHOOSE_US',
  'ABOUT_US',
  'CONTACT_SECTION',
  'FOOTER',
]);

const VALID_COMPANY_LAYOUTS = new Set<CompanyLayoutStyle>([
  'LOGO_GRID',
  'HORIZONTAL_SLIDER',
  'COMPANY_CARDS',
  'FEATURED_BANNER',
  'PRODUCT_GRID',
  'PRODUCT_SLIDER',
  'COMPACT_LIST',
  'LARGE_CARDS',
]);

const VALID_CONTACT_LOCATIONS = new Set<ContactDisplayPlacement>([
  'HEADER',
  'CONTACT',
  'FOOTER',
  'CONTACT_AND_FOOTER',
]);

const VALID_CONTACT_KEYS = new Set<HomePageContactFieldKey>([
  'businessName',
  'contactPerson',
  'mobileNumber',
  'whatsappNumber',
  'email',
  'address',
  'businessHours',
]);

function sanitizeHex(val: unknown, fallback: string): string {
  const s = String(val || '').trim();
  return HEX_COLOR_RE.test(s) ? s : fallback;
}

function sanitizeOptionalHex(val: unknown): string {
  const s = String(val || '').trim();
  return HEX_COLOR_RE.test(s) ? s : '';
}

function sanitizeMediaUrl(val: unknown): string {
  const s = String(val || '').trim();
  if (!s) return '';
  if (
    /^\/(?!\/)[a-zA-Z0-9._~:/?#[\]@!$&'()*+,;=%-]{1,500}$/.test(s) ||
    /^https?:\/\/[^\s"'<>]{3,1000}$/i.test(s) ||
    /^data:image\/(?:png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(s)
  ) {
    return s.slice(0, 750_000);
  }
  return '';
}

function sanitizeHref(val: unknown, fallback = '#company-products'): string {
  const s = String(val || '').trim();
  if (!s) return fallback;
  if (/^#[a-zA-Z0-9_-]{1,64}$/.test(s)) return s;
  if (/^https?:\/\/[^\s"'<>]{3,400}$/i.test(s)) return s;
  if (/^(tel:|mailto:)[^\s"'<>]{3,120}$/i.test(s)) return s;
  return fallback;
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function mergeHomePageBuilderWithDefaults(
  raw: Partial<HomePageBuilderConfig> | undefined
): HomePageBuilderConfig {
  const d = structuredClone(DEFAULT_HOME_PAGE_BUILDER_CONFIG);
  if (!raw || typeof raw !== 'object') return d;
  return {
    ...d,
    ...raw,
    enabled: Boolean(raw.enabled),
    strictSelectionMode: Boolean(raw.strictSelectionMode),
    header: {
      ...d.header,
      ...(raw.header || {}),
      navLinks:
        Array.isArray(raw.header?.navLinks) && raw.header.navLinks.length > 0
          ? raw.header.navLinks
          : d.header.navLinks,
    },
    sections:
      Array.isArray(raw.sections) && raw.sections.length > 0
        ? raw.sections
        : d.sections,
    theme: {
      colors: { ...d.theme.colors, ...(raw.theme?.colors || {}) },
      fonts: { ...d.theme.fonts, ...(raw.theme?.fonts || {}) },
      layout: { ...d.theme.layout, ...(raw.theme?.layout || {}) },
    },
    selectedCompanies: Array.isArray(raw.selectedCompanies) ? raw.selectedCompanies : [],
    selectedProducts: Array.isArray(raw.selectedProducts) ? raw.selectedProducts : [],
    productDisplay: { ...d.productDisplay, ...(raw.productDisplay || {}) },
    banners: Array.isArray(raw.banners) ? raw.banners : [],
    contactFields:
      Array.isArray(raw.contactFields) && raw.contactFields.length > 0
        ? raw.contactFields
        : d.contactFields,
    showEnquiryForm: raw.showEnquiryForm !== false,
    aboutUs: {
      ...d.aboutUs,
      ...(raw.aboutUs || {}),
      highlights: Array.isArray(raw.aboutUs?.highlights) ? raw.aboutUs.highlights : d.aboutUs.highlights,
    },
    footer: { ...d.footer, ...(raw.footer || {}) },
    serviceStrip:
      Array.isArray(raw.serviceStrip) && raw.serviceStrip.length > 0
        ? raw.serviceStrip
        : d.serviceStrip,
    whyChooseItems:
      Array.isArray(raw.whyChooseItems) && raw.whyChooseItems.length > 0
        ? raw.whyChooseItems
        : d.whyChooseItems,
    categoryConfigs: Array.isArray(raw.categoryConfigs) ? raw.categoryConfigs : d.categoryConfigs,
    categoryGridCols:
      raw.categoryGridCols === 2 || raw.categoryGridCols === 4 ? raw.categoryGridCols : 3,
    availabilityPolicy:
      raw.availabilityPolicy === 'AVAILABLE_STOCK' ? 'AVAILABLE_STOCK' : 'ACTIVE_MASTER',
  };
}

export function sanitizeHomePageBuilderInput(
  raw: Partial<HomePageBuilderConfig>,
  existing: HomePageBuilderConfig,
  isActorAdmin: boolean
): HomePageBuilderConfig {
  const base = mergeHomePageBuilderWithDefaults(existing);
  const merged = mergeHomePageBuilderWithDefaults({
    ...base,
    ...raw,
    header: raw.header ? { ...base.header, ...raw.header } : base.header,
    theme: {
      colors: { ...base.theme.colors, ...(raw.theme?.colors || {}) },
      fonts: { ...base.theme.fonts, ...(raw.theme?.fonts || {}) },
      layout: { ...base.theme.layout, ...(raw.theme?.layout || {}) },
    },
    productDisplay: raw.productDisplay
      ? { ...base.productDisplay, ...raw.productDisplay }
      : base.productDisplay,
    aboutUs: raw.aboutUs ? { ...base.aboutUs, ...raw.aboutUs } : base.aboutUs,
    footer: raw.footer ? { ...base.footer, ...raw.footer } : base.footer,
  });

  const c = merged.theme.colors;
  const f = merged.theme.fonts;
  const l = merged.theme.layout;
  const dCol = DEFAULT_HOME_PAGE_BUILDER_CONFIG.theme.colors;

  const cleanSections: HomePageSectionBlock[] = (
    Array.isArray(merged.sections) && merged.sections.length > 0
      ? merged.sections
      : DEFAULT_HOME_PAGE_SECTIONS
  )
    .slice(0, 40)
    .map((sec, idx) => ({
      id: String(sec.id || `hpb-sec-${idx}`).slice(0, 64),
      kind: VALID_SECTION_KINDS.has(sec.kind) ? sec.kind : 'COMPANY_PRODUCTS',
      label: String(sec.label || sec.kind || 'Section').trim().slice(0, 80),
      heading: String(sec.heading || '').trim().slice(0, 180),
      subheading: sec.subheading ? String(sec.subheading).trim().slice(0, 350) : '',
      bodyText: sec.bodyText ? String(sec.bodyText).trim().slice(0, 2000) : '',
      ctaLabel: sec.ctaLabel ? String(sec.ctaLabel).trim().slice(0, 60) : '',
      ctaLink: sec.ctaLink ? sanitizeHref(sec.ctaLink, '#company-products') : '',
      visible: sec.visible !== false,
      order: idx,
      backgroundColor: sanitizeOptionalHex(sec.backgroundColor),
      textColor: sanitizeOptionalHex(sec.textColor),
      backgroundImageUrl: sanitizeMediaUrl(sec.backgroundImageUrl),
      heightMode:
        sec.heightMode === 'COMPACT' || sec.heightMode === 'STANDARD' || sec.heightMode === 'TALL'
          ? sec.heightMode
          : 'AUTO',
      paddingMode: sec.paddingMode === 'SM' || sec.paddingMode === 'LG' ? sec.paddingMode : 'MD',
      alignment: sec.alignment === 'CENTER' || sec.alignment === 'RIGHT' ? sec.alignment : 'LEFT',
      layoutVariant: sec.layoutVariant ? String(sec.layoutVariant).trim().slice(0, 48) : '',
      imageUrl: sanitizeMediaUrl(sec.imageUrl),
      targetCompanyKey: sec.targetCompanyKey ? normalizeCompanyKey(sec.targetCompanyKey) : undefined,
      emptyStateMode: sec.emptyStateMode === 'MESSAGE' ? 'MESSAGE' : 'HIDE',
      emptyStateMessage: sec.emptyStateMessage ? String(sec.emptyStateMessage).trim().slice(0, 240) : '',
    }));

  const cleanCompanies: HomePageSelectedCompany[] = (merged.selectedCompanies || [])
    .slice(0, 100)
    .filter((co) => Boolean(co && (co.companyKey || co.companyName)))
    .map((co, idx) => {
      const companyName = String(co.companyName || co.companyKey).trim().slice(0, 120);
      const companyKey = normalizeCompanyKey(co.companyKey || companyName);
      const rawPerRow = Number(co.productsPerRow);
      const productsPerRow: 2 | 3 | 4 | 5 =
        rawPerRow === 2 || rawPerRow === 3 || rawPerRow === 5 ? rawPerRow : 4;
      return {
        companyKey,
        companyId: co.companyId ? String(co.companyId).slice(0, 64) : undefined,
        companyName,
        selected: co.selected !== false,
        displayOrder: Number.isFinite(Number(co.displayOrder)) ? Number(co.displayOrder) : idx,
        featured: Boolean(co.featured),
        displayLogoUrl: sanitizeMediaUrl(co.displayLogoUrl),
        bannerImageUrl: sanitizeMediaUrl(co.bannerImageUrl),
        publicDescription: co.publicDescription ? String(co.publicDescription).trim().slice(0, 400) : '',
        layout: VALID_COMPANY_LAYOUTS.has(co.layout) ? co.layout : 'PRODUCT_GRID',
        productsPerRow,
        productsPerSection: clampNum(co.productsPerSection, 1, 40, 8),
        maxProducts: clampNum(co.maxProducts, 1, 60, 12),
        sectionHeading: co.sectionHeading ? String(co.sectionHeading).trim().slice(0, 140) : '',
        sectionDescription: co.sectionDescription ? String(co.sectionDescription).trim().slice(0, 320) : '',
        showMoreButton: co.showMoreButton !== false,
        viewAllButton: co.viewAllButton !== false,
        imageRatio:
          co.imageRatio === '4:3' || co.imageRatio === '16:9' || co.imageRatio === '3:4'
            ? co.imageRatio
            : '1:1',
        cardSize: co.cardSize === 'SM' || co.cardSize === 'LG' ? co.cardSize : 'MD',
        cardSpacing: co.cardSpacing === 'TIGHT' || co.cardSpacing === 'RELAXED' ? co.cardSpacing : 'NORMAL',
        backgroundColor: sanitizeOptionalHex(co.backgroundColor),
        borderColor: sanitizeOptionalHex(co.borderColor),
        borderStyle: co.borderStyle === 'NONE' || co.borderStyle === 'SOLID' ? co.borderStyle : 'SUBTLE',
        shadow: co.shadow === 'SM' || co.shadow === 'MD' ? co.shadow : 'NONE',
        alignment: co.alignment === 'CENTER' || co.alignment === 'RIGHT' ? co.alignment : 'LEFT',
      };
    });

  const cleanProducts: HomePageSelectedProduct[] = (merged.selectedProducts || [])
    .slice(0, 600)
    .filter((sp) => Boolean(sp && sp.productId))
    .map((sp, idx) => ({
      productId: String(sp.productId).trim().slice(0, 80),
      companyKey: normalizeCompanyKey(sp.companyKey || sp.companyName),
      companyName: String(sp.companyName || '').trim().slice(0, 120),
      selected: sp.selected !== false,
      visible: sp.visible !== false,
      displayOrder: Number.isFinite(Number(sp.displayOrder)) ? Number(sp.displayOrder) : idx,
      featured: Boolean(sp.featured),
      displayImageUrl: sanitizeMediaUrl(sp.displayImageUrl),
      publicDescription: sp.publicDescription ? String(sp.publicDescription).trim().slice(0, 450) : '',
      highlights: Array.isArray(sp.highlights)
        ? sp.highlights
            .map((h) => String(h || '').trim().slice(0, 80))
            .filter(Boolean)
            .slice(0, 6)
        : undefined,
      fieldOverrides: sp.fieldOverrides
        ? {
            showProductImage:
              typeof sp.fieldOverrides.showProductImage === 'boolean'
                ? sp.fieldOverrides.showProductImage
                : undefined,
            showProductName:
              typeof sp.fieldOverrides.showProductName === 'boolean'
                ? sp.fieldOverrides.showProductName
                : undefined,
            showCompanyName:
              typeof sp.fieldOverrides.showCompanyName === 'boolean'
                ? sp.fieldOverrides.showCompanyName
                : undefined,
            showProductDescription:
              typeof sp.fieldOverrides.showProductDescription === 'boolean'
                ? sp.fieldOverrides.showProductDescription
                : undefined,
            showMrp:
              typeof sp.fieldOverrides.showMrp === 'boolean'
                ? sp.fieldOverrides.showMrp
                : undefined,
            showSizeWeight:
              typeof sp.fieldOverrides.showSizeWeight === 'boolean'
                ? sp.fieldOverrides.showSizeWeight
                : undefined,
            showPackagingInfo:
              typeof sp.fieldOverrides.showPackagingInfo === 'boolean'
                ? sp.fieldOverrides.showPackagingInfo
                : undefined,
            showProductHighlights:
              typeof sp.fieldOverrides.showProductHighlights === 'boolean'
                ? sp.fieldOverrides.showProductHighlights
                : undefined,
          }
        : undefined,
    }));

  const cleanBanners: HomePagePromoBanner[] = (merged.banners || []).slice(0, 20).map((b, idx) => ({
    id: String(b.id || `hpb-bn-${Date.now()}-${idx}`).slice(0, 64),
    title: String(b.title || '').trim().slice(0, 160),
    subtitle: b.subtitle ? String(b.subtitle).trim().slice(0, 320) : '',
    desktopImageUrl: sanitizeMediaUrl(b.desktopImageUrl),
    mobileImageUrl: sanitizeMediaUrl(b.mobileImageUrl),
    buttonText: b.buttonText ? String(b.buttonText).trim().slice(0, 60) : '',
    buttonLink: b.buttonLink ? sanitizeHref(b.buttonLink, '#company-products') : '',
    durationSeconds: clampNum(b.durationSeconds, 2, 30, 5),
    enabled: b.enabled !== false,
    order: idx,
    placement: b.placement === 'HERO' ? 'HERO' : 'PROMO',
  }));

  const cleanContacts: HomePageContactField[] = (merged.contactFields || [])
    .filter((cf) => VALID_CONTACT_KEYS.has(cf.key))
    .slice(0, 10)
    .map((cf) => ({
      key: cf.key,
      label: String(cf.label || cf.key).trim().slice(0, 60),
      value: String(cf.value || '').trim().slice(0, 260),
      visible: cf.visible !== false,
      location: VALID_CONTACT_LOCATIONS.has(cf.location) ? cf.location : 'CONTACT_AND_FOOTER',
      fontSizePx: clampNum(cf.fontSizePx, 11, 24, 14),
      color: sanitizeHex(cf.color, '#1E293B'),
      alignment: cf.alignment === 'CENTER' || cf.alignment === 'RIGHT' ? cf.alignment : 'LEFT',
      desktopVisible: cf.desktopVisible !== false,
      mobileVisible: cf.mobileVisible !== false,
    }));

  const rawGridCols = Number(l.gridColumns);
  const gridColumns: 2 | 3 | 4 | 5 =
    rawGridCols === 2 || rawGridCols === 3 || rawGridCols === 5 ? rawGridCols : 4;
  const mobileColumns: 1 | 2 = Number(l.mobileColumns) === 1 ? 1 : 2;

  // Strict security rule: Only Admin can change availabilityPolicy
  const availabilityPolicy: HomePageAvailabilityPolicy = isActorAdmin
    ? merged.availabilityPolicy === 'AVAILABLE_STOCK'
      ? 'AVAILABLE_STOCK'
      : 'ACTIVE_MASTER'
    : base.availabilityPolicy;

  return {
    enabled: Boolean(merged.enabled),
    strictSelectionMode: Boolean(merged.strictSelectionMode),
    header: {
      logoText: String(merged.header.logoText || 'Monika Industries').trim().slice(0, 80),
      logoUrl: sanitizeMediaUrl(merged.header.logoUrl),
      showLogo: merged.header.showLogo !== false,
      showLoginButton: merged.header.showLoginButton !== false,
      showRegisterButton: merged.header.showRegisterButton !== false,
      showVillageSelector: false,
      navLinks: (merged.header.navLinks || []).slice(0, 12).map((nl, idx) => ({
        id: String(nl.id || `nav-${idx}`).slice(0, 64),
        label: String(nl.label || 'Link').trim().slice(0, 50),
        href: sanitizeHref(nl.href, '#company-products'),
        visible: nl.visible !== false,
        order: idx,
      })),
    },
    sections: cleanSections,
    theme: {
      colors: {
        primary: sanitizeHex(c.primary, dCol.primary),
        secondary: sanitizeHex(c.secondary, dCol.secondary),
        accent: sanitizeHex(c.accent, dCol.accent),
        background: sanitizeHex(c.background, dCol.background),
        lightGreenBg: sanitizeHex(c.lightGreenBg, dCol.lightGreenBg),
        header: sanitizeHex(c.header, dCol.header),
        headerText: sanitizeHex(c.headerText, dCol.headerText),
        heroBg: sanitizeHex(c.heroBg, dCol.heroBg),
        heroText: sanitizeHex(c.heroText, dCol.heroText),
        promoBg: sanitizeHex(c.promoBg, dCol.promoBg),
        promoText: sanitizeHex(c.promoText, dCol.promoText),
        footer: sanitizeHex(c.footer, dCol.footer),
        footerText: sanitizeHex(c.footerText, dCol.footerText),
        footerMuted: sanitizeHex(c.footerMuted, dCol.footerMuted),
        sectionBg: sanitizeHex(c.sectionBg, dCol.sectionBg),
        productCard: sanitizeHex(c.productCard, dCol.productCard),
        button: sanitizeHex(c.button, dCol.button),
        buttonText: sanitizeHex(c.buttonText, dCol.buttonText),
        text: sanitizeHex(c.text, dCol.text),
        secondaryText: sanitizeHex(c.secondaryText, dCol.secondaryText),
        heading: sanitizeHex(c.heading, dCol.heading),
        border: sanitizeHex(c.border, dCol.border),
        mobileHeaderBg: sanitizeHex(c.mobileHeaderBg, dCol.mobileHeaderBg),
        mobileNavBg: sanitizeHex(c.mobileNavBg, dCol.mobileNavBg),
      },
      fonts: {
        fontFamily: String(f.fontFamily || 'Plus Jakarta Sans').trim().slice(0, 60),
        headingFont: String(f.headingFont || 'Plus Jakarta Sans').trim().slice(0, 60),
        bodyFont: String(f.bodyFont || 'DM Sans').trim().slice(0, 60),
        fontSizePx: clampNum(f.fontSizePx, 12, 20, 15),
        fontWeight:
          f.fontWeight === '500' || f.fontWeight === '600' || f.fontWeight === '700'
            ? f.fontWeight
            : '400',
        lineHeight: clampNum(f.lineHeight, 1.2, 2.2, 1.6),
      },
      layout: {
        headerHeightPx: clampNum(l.headerHeightPx, 52, 110, 68),
        logoSizePx: clampNum(l.logoSizePx, 24, 72, 40),
        bannerHeightPx: clampNum(l.bannerHeightPx, 220, 680, 420),
        contentWidth:
          l.contentWidth === 'NARROW' || l.contentWidth === 'WIDE' || l.contentWidth === 'FULL'
            ? l.contentWidth
            : 'STANDARD',
        sectionSpacingPx: clampNum(l.sectionSpacingPx, 16, 96, 44),
        cardRadiusPx: clampNum(l.cardRadiusPx, 0, 28, 12),
        productImageSizePx: clampNum(l.productImageSizePx, 96, 280, 160),
        gridColumns,
        mobileColumns,
        buttonShape:
          l.buttonShape === 'SHARP' || l.buttonShape === 'PILL' ? l.buttonShape : 'ROUNDED',
        navigationStyle:
          l.navigationStyle === 'CENTERED' || l.navigationStyle === 'MINIMAL'
            ? l.navigationStyle
            : 'CLASSIC',
      },
    },
    selectedCompanies: cleanCompanies,
    selectedProducts: cleanProducts,
    productDisplay: {
      showProductImage: merged.productDisplay.showProductImage !== false,
      showProductName: merged.productDisplay.showProductName !== false,
      showCompanyName: merged.productDisplay.showCompanyName !== false,
      showProductDescription: merged.productDisplay.showProductDescription !== false,
      showMrp: merged.productDisplay.showMrp !== false,
      showSizeWeight: merged.productDisplay.showSizeWeight !== false,
      showPackagingInfo: merged.productDisplay.showPackagingInfo !== false,
      showProductHighlights: merged.productDisplay.showProductHighlights !== false,
    },
    banners: cleanBanners,
    contactFields: cleanContacts.length > 0 ? cleanContacts : DEFAULT_HOME_PAGE_BUILDER_CONFIG.contactFields,
    showEnquiryForm: merged.showEnquiryForm !== false,
    aboutUs: {
      heading: String(merged.aboutUs.heading || 'About Monika Industries').trim().slice(0, 160),
      body: String(merged.aboutUs.body || '').trim().slice(0, 2000),
      imageUrl: sanitizeMediaUrl(merged.aboutUs.imageUrl),
      highlights: (merged.aboutUs.highlights || [])
        .map((h) => String(h || '').trim().slice(0, 140))
        .filter(Boolean)
        .slice(0, 8),
    },
    footer: {
      copyrightText: String(merged.footer.copyrightText || '').trim().slice(0, 220),
      tagline: String(merged.footer.tagline || '').trim().slice(0, 220),
      showQuickLinks: merged.footer.showQuickLinks !== false,
      showContactDetails: merged.footer.showContactDetails !== false,
      showLegalLinks: merged.footer.showLegalLinks !== false,
      showMobileAppBlock: merged.footer.showMobileAppBlock !== false,
    },
    serviceStrip: (Array.isArray(merged.serviceStrip) && merged.serviceStrip.length > 0
      ? merged.serviceStrip
      : DEFAULT_HOME_PAGE_SERVICE_STRIP
    )
      .slice(0, 6)
      .map((s, idx): HomePageServiceStripItem => ({
        id: String(s.id || `svc-${idx}`).slice(0, 48),
        title: String(s.title || '').trim().slice(0, 80),
        subtitle: String(s.subtitle || '').trim().slice(0, 140),
        icon:
          s.icon === 'SHIELD' ||
          s.icon === 'LAYERS' ||
          s.icon === 'HEADSET' ||
          s.icon === 'AWARD' ||
          s.icon === 'SPARKLES'
            ? s.icon
            : 'TRUCK',
        visible: s.visible !== false,
      })),
    whyChooseItems: (Array.isArray(merged.whyChooseItems) && merged.whyChooseItems.length > 0
      ? merged.whyChooseItems
      : DEFAULT_WHY_CHOOSE_ITEMS
    )
      .slice(0, 9)
      .map((w, idx): HomePageWhyChooseItem => ({
        id: String(w.id || `why-${idx}`).slice(0, 48),
        title: String(w.title || '').trim().slice(0, 100),
        description: String(w.description || '').trim().slice(0, 260),
        icon:
          w.icon === 'FACTORY' ||
          w.icon === 'SHIELD_CHECK' ||
          w.icon === 'TRUCK' ||
          w.icon === 'HANDSHAKE' ||
          w.icon === 'BADGE_PERCENT'
            ? w.icon
            : 'CLOCK',
        visible: w.visible !== false,
        order: Number.isFinite(Number(w.order)) ? Number(w.order) : idx,
      })),
    categoryConfigs: (Array.isArray(merged.categoryConfigs) ? merged.categoryConfigs : [])
      .slice(0, 40)
      .filter((cc) => Boolean(cc && cc.categoryKey))
      .map((cc, idx): HomePageCategoryConfig => ({
        categoryKey: String(cc.categoryKey).trim().slice(0, 80),
        label: cc.label ? String(cc.label).trim().slice(0, 100) : undefined,
        imageUrl: sanitizeMediaUrl(cc.imageUrl) || undefined,
        description: cc.description ? String(cc.description).trim().slice(0, 240) : undefined,
        visible: cc.visible !== false,
        order: Number.isFinite(Number(cc.order)) ? Number(cc.order) : idx,
      })),
    categoryGridCols:
      merged.categoryGridCols === 2 || merged.categoryGridCols === 4 ? merged.categoryGridCols : 3,
    availabilityPolicy,
    updatedAt: new Date().toISOString(),
  };
}

function getProductCompanyName(p: Product): string {
  return String(p.company || p.brand || '').trim();
}

function isProductInStock(p: Product): boolean {
  const units = Number(p.currentAvailableUnits ?? 0);
  const cases = Number(p.stockCases ?? 0);
  return units > 0 || cases > 0;
}

/**
 * Fetch ONLY real companies from Monika Industries Company Master + real saved Product Master.
 * Never invents or hardcodes fake/demo companies.
 */
export function buildMasterCompaniesFromDb(state: DbState): MasterCompanySummary[] {
  const byKey = new Map<string, MasterCompanySummary>();
  const displayLogoMap = new Map<string, string>();
  for (const ds of state.companyDisplaySettings || []) {
    const k = normalizeCompanyKey(ds.companyName);
    if (k && ds.logoUrl) displayLogoMap.set(k, ds.logoUrl);
  }
  const brandLogoMap = new Map<string, string>();
  for (const br of state.brands || []) {
    const k = normalizeCompanyKey(br.companyName || br.name);
    if (k && br.logoUrl) brandLogoMap.set(k, br.logoUrl);
  }

  for (const comp of state.companies || []) {
    const k = normalizeCompanyKey(comp.name);
    if (!k) continue;
    byKey.set(k, {
      companyKey: k,
      id: comp.id,
      name: comp.name.trim(),
      code: comp.code || comp.name.slice(0, 4).toUpperCase(),
      logoUrl: comp.logoUrl || displayLogoMap.get(k) || brandLogoMap.get(k) || '',
      description: comp.description || '',
      status: comp.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
      totalSavedProducts: 0,
      activeProductsCount: 0,
      displayOrder: comp.displayOrder ?? 999,
    });
  }

  for (const p of state.products || []) {
    if (p.isArchived) continue;
    const cName = getProductCompanyName(p);
    const k = normalizeCompanyKey(cName);
    if (!k) continue;
    let entry = byKey.get(k);
    if (!entry) {
      entry = {
        companyKey: k,
        id: `cmp-derived-${k.replace(/[^a-z0-9]+/g, '-')}`,
        name: cName,
        code: cName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 5).toUpperCase() || 'CMP',
        logoUrl: displayLogoMap.get(k) || brandLogoMap.get(k) || '',
        description: '',
        status: 'ACTIVE',
        totalSavedProducts: 0,
        activeProductsCount: 0,
        displayOrder: 999,
      };
      byKey.set(k, entry);
    }
    entry.totalSavedProducts += 1;
    if (p.isActive !== false && p.showOnWebsite !== false && p.availability !== 'HIDDEN_FROM_SHOPKEEPER') {
      entry.activeProductsCount += 1;
    }
  }

  return Array.from(byKey.values()).sort(
    (a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name)
  );
}

/**
 * Fetch ONLY real non-archived products from Product Master for Designer Manager.
 * Strictly omits selling rates, wholesale/distributor/purchase rates, and exact stock counts.
 */
export function buildMasterProductsForDesigner(state: DbState): MasterProductSummary[] {
  return (state.products || [])
    .filter((p) => !p.isArchived)
    .map((p) => {
      const companyName = getProductCompanyName(p);
      return {
        id: p.id,
        productCode: p.productCode || p.id,
        name: p.name,
        hindiName: p.hindiName,
        companyKey: normalizeCompanyKey(companyName),
        companyName,
        category: p.category || 'GENERAL',
        mrp: Number(p.mrp || 0),
        packingSize: p.packingSize,
        unit: p.unit,
        casePack: p.casePack,
        imageUrl: p.imageUrl,
        description: p.description,
        isActive: p.isActive !== false && p.availability !== 'HIDDEN_FROM_SHOPKEEPER',
        showOnWebsite: p.showOnWebsite !== false,
        inStock: isProductInStock(p),
        displayOrder: p.displayOrder ?? 999,
      };
    })
    .sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));
}

/**
 * Check selected companies & products against live DB and surface automatic eligibility alerts
 * whenever a selected item became inactive, archived, removed, hidden, or out of stock.
 */
export function computeHomePageEligibilityAlerts(
  config: HomePageBuilderConfig,
  state: DbState
): HomePageEligibilityAlert[] {
  const alerts: HomePageEligibilityAlert[] = [];
  const masterCompanies = buildMasterCompaniesFromDb(state);
  const companyMap = new Map(masterCompanies.map((c) => [c.companyKey, c]));
  const productMap = new Map((state.products || []).map((p) => [p.id, p]));

  for (const sc of config.selectedCompanies || []) {
    if (!sc.selected) continue;
    const mc = companyMap.get(normalizeCompanyKey(sc.companyKey || sc.companyName));
    if (!mc) {
      alerts.push({
        id: `alert-cmp-missing-${sc.companyKey}`,
        severity: 'WARNING',
        entityType: 'COMPANY',
        entityId: sc.companyKey,
        entityName: sc.companyName,
        reason: 'REMOVED_FROM_MASTER',
        message: `Company "${sc.companyName}" no longer exists in Company Master and is automatically excluded from the public Home Page.`,
      });
    } else if (mc.status === 'INACTIVE') {
      alerts.push({
        id: `alert-cmp-inactive-${sc.companyKey}`,
        severity: 'WARNING',
        entityType: 'COMPANY',
        entityId: sc.companyKey,
        entityName: mc.name,
        reason: 'INACTIVE',
        message: `Company "${mc.name}" is marked INACTIVE in Company Master and is automatically hidden on the public Home Page.`,
      });
    }
  }

  for (const sp of config.selectedProducts || []) {
    if (!sp.selected || !sp.visible) continue;
    const p = productMap.get(sp.productId);
    if (!p) {
      alerts.push({
        id: `alert-prod-missing-${sp.productId}`,
        severity: 'WARNING',
        entityType: 'PRODUCT',
        entityId: sp.productId,
        entityName: sp.productId,
        companyName: sp.companyName,
        reason: 'REMOVED_FROM_MASTER',
        message: `Selected product (${sp.productId}) was removed from Product Master and is automatically excluded from public display.`,
      });
    } else if (p.isArchived) {
      alerts.push({
        id: `alert-prod-archived-${sp.productId}`,
        severity: 'WARNING',
        entityType: 'PRODUCT',
        entityId: p.id,
        entityName: p.name,
        companyName: getProductCompanyName(p),
        reason: 'ARCHIVED',
        message: `Selected product "${p.name}" is archived in Product Master and is automatically hidden from the public Home Page.`,
      });
    } else if (p.isActive === false || p.availability === 'HIDDEN_FROM_SHOPKEEPER') {
      alerts.push({
        id: `alert-prod-inactive-${sp.productId}`,
        severity: 'WARNING',
        entityType: 'PRODUCT',
        entityId: p.id,
        entityName: p.name,
        companyName: getProductCompanyName(p),
        reason: 'INACTIVE',
        message: `Selected product "${p.name}" is inactive in Product Master and is automatically excluded from public display.`,
      });
    } else if (p.showOnWebsite === false) {
      alerts.push({
        id: `alert-prod-hidden-${sp.productId}`,
        severity: 'INFO',
        entityType: 'PRODUCT',
        entityId: p.id,
        entityName: p.name,
        companyName: getProductCompanyName(p),
        reason: 'HIDDEN_FROM_WEBSITE',
        message: `Selected product "${p.name}" has Website Visibility disabled in Product Master and is hidden publicly.`,
      });
    } else if (config.availabilityPolicy === 'AVAILABLE_STOCK' && !isProductInStock(p)) {
      alerts.push({
        id: `alert-prod-stock-${sp.productId}`,
        severity: 'INFO',
        entityType: 'PRODUCT',
        entityId: p.id,
        entityName: p.name,
        companyName: getProductCompanyName(p),
        reason: 'OUT_OF_STOCK',
        message: `Selected product "${p.name}" is currently out of stock under Admin's Available Stock policy and is hidden publicly.`,
      });
    }
  }

  return alerts;
}

function buildPublicProductProjection(
  p: Product,
  selection: HomePageSelectedProduct | undefined,
  globalDisplay: HomePageProductFieldVisibility,
  allowMrpGlobally: boolean
): PublicResolvedHomeProduct {
  const ov = selection?.fieldOverrides || {};
  const showImage = ov.showProductImage ?? globalDisplay.showProductImage;
  const showName = ov.showProductName ?? globalDisplay.showProductName;
  const showCompanyName = ov.showCompanyName ?? globalDisplay.showCompanyName;
  const showDesc = ov.showProductDescription ?? globalDisplay.showProductDescription;
  const showMrp = allowMrpGlobally && (ov.showMrp ?? globalDisplay.showMrp);
  const showSizeWeight = ov.showSizeWeight ?? globalDisplay.showSizeWeight;
  const showPackaging = ov.showPackagingInfo ?? globalDisplay.showPackagingInfo;
  const showHighlights = ov.showProductHighlights ?? globalDisplay.showProductHighlights;

  const companyName = getProductCompanyName(p);
  const companyKey = normalizeCompanyKey(companyName);
  const resolvedHighlights =
    selection?.highlights && selection.highlights.length > 0
      ? selection.highlights
      : [companyName, p.packingSize || p.unit, p.casePack ? `${p.casePack} pcs / case` : '']
          .filter(Boolean)
          .slice(0, 4);

  // Explicit allowlist — ZERO sellingRate / wholesaleRate / distributorRate / purchaseRate / stockCases / currentAvailableUnits!
  return {
    id: p.id,
    productCode: p.productCode || p.id,
    companyKey,
    companyName: showCompanyName ? companyName : '',
    category: p.category || 'GENERAL',
    name: showName ? p.name : undefined,
    hindiName: showName ? p.hindiName : undefined,
    imageUrl: showImage ? (selection?.displayImageUrl || p.imageUrl || undefined) : undefined,
    description: showDesc ? (selection?.publicDescription || p.description || undefined) : undefined,
    mrp: showMrp ? Number(p.mrp || 0) : undefined,
    sizeWeight: showSizeWeight ? (p.packingSize || p.unit || undefined) : undefined,
    packagingInfo: showPackaging
      ? p.casePack
        ? `${p.casePack} ${p.unit || 'Pcs'} / Case`
        : p.packingSize || p.unit || undefined
      : undefined,
    highlights: showHighlights && resolvedHighlights.length > 0 ? resolvedHighlights : undefined,
    featured: Boolean(selection?.featured),
    displayOrder: selection?.displayOrder ?? p.displayOrder ?? 999,
  };
}

/**
 * Resolves the published Home Page Builder payload strictly against live DB companies & products,
 * applying 4-part eligibility, village visibility callback, and backend commercial data stripping.
 */
export function resolvePublicHomePagePayload(params: {
  config: HomePageBuilderConfig;
  state: DbState;
  isCompanyAllowedByVillage: (companyName: string) => boolean;
  isProductAllowedByVillage: (product: Product) => boolean;
  allowMrpGlobally: boolean;
  lastPublishedAt?: string;
  lastPublishedBy?: string;
}): PublicResolvedHomePagePayload {
  const {
    config,
    state,
    isCompanyAllowedByVillage,
    isProductAllowedByVillage,
    allowMrpGlobally,
    lastPublishedAt,
    lastPublishedBy,
  } = params;

  const masterCompanies = buildMasterCompaniesFromDb(state);
  const masterCompanyMap = new Map(masterCompanies.map((c) => [c.companyKey, c]));

  // All real eligible products from Product Master
  const eligibleProducts = (state.products || []).filter((p) => {
    if (p.isArchived) return false;
    if (p.isActive === false) return false;
    if (p.showOnWebsite === false) return false;
    if (p.availability === 'HIDDEN_FROM_SHOPKEEPER') return false;
    if (config.availabilityPolicy === 'AVAILABLE_STOCK' && !isProductInStock(p)) return false;
    if (!isProductAllowedByVillage(p)) return false;
    return true;
  });

  const eligibleProductById = new Map(eligibleProducts.map((p) => [p.id, p]));
  const eligibleProductsByCompany = new Map<string, Product[]>();
  for (const p of eligibleProducts) {
    const k = normalizeCompanyKey(getProductCompanyName(p));
    if (!k) continue;
    const list = eligibleProductsByCompany.get(k) || [];
    list.push(p);
    eligibleProductsByCompany.set(k, list);
  }

  // Group selected products by companyKey
  const selectedProductsByCompany = new Map<string, HomePageSelectedProduct[]>();
  const allSelectedProducts = (config.selectedProducts || []).filter((sp) => sp.selected && sp.visible);
  for (const sp of allSelectedProducts) {
    const realProd = eligibleProductById.get(sp.productId);
    if (!realProd) continue;
    const realCompanyKey = normalizeCompanyKey(getProductCompanyName(realProd));
    // Strictly prevent cross-company leakage: product MUST actually belong to that company in Product Master!
    if (sp.companyKey && normalizeCompanyKey(sp.companyKey) !== realCompanyKey) continue;
    const list = selectedProductsByCompany.get(realCompanyKey) || [];
    list.push({ ...sp, companyKey: realCompanyKey, companyName: getProductCompanyName(realProd) });
    selectedProductsByCompany.set(realCompanyKey, list);
  }

  const configuredCompanies = (config.selectedCompanies || []).filter((c) => c.selected);
  const resolvedCompanies: PublicResolvedHomeCompany[] = [];

  if (configuredCompanies.length > 0 || config.strictSelectionMode) {
    const sortedCompanies = [...configuredCompanies].sort(
      (a, b) => a.displayOrder - b.displayOrder || a.companyName.localeCompare(b.companyName)
    );
    for (const sc of sortedCompanies) {
      const k = normalizeCompanyKey(sc.companyKey || sc.companyName);
      const mc = masterCompanyMap.get(k);
      if (!mc || mc.status === 'INACTIVE') continue;
      if (!isCompanyAllowedByVillage(mc.name)) continue;

      const explicitSelections = (selectedProductsByCompany.get(k) || []).sort(
        (a, b) => a.displayOrder - b.displayOrder
      );

      // Check whether Designer Manager has explicitly configured ANY product rows (selected or unselected) for this company
      const hasAnyProductRowsForCompany = (config.selectedProducts || []).some(
        (sp) => normalizeCompanyKey(sp.companyKey || sp.companyName) === k
      );

      let publicProducts: PublicResolvedHomeProduct[] = [];
      if (explicitSelections.length > 0) {
        publicProducts = explicitSelections
          .map((sel) => {
            const p = eligibleProductById.get(sel.productId);
            if (!p) return null;
            return buildPublicProductProjection(p, sel, config.productDisplay, allowMrpGlobally);
          })
          .filter((x): x is PublicResolvedHomeProduct => Boolean(x));
      } else if (!config.strictSelectionMode && !hasAnyProductRowsForCompany) {
        // Initial non-strict fallback for a newly toggled company before individual products are narrowed down
        const dbProds = (eligibleProductsByCompany.get(k) || []).sort(
          (a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999)
        );
        publicProducts = dbProds.map((p) =>
          buildPublicProductProjection(p, undefined, config.productDisplay, allowMrpGlobally)
        );
      }

      const cappedProducts = publicProducts.slice(0, Math.max(1, sc.maxProducts || 12));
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
        products: cappedProducts,
      });
    }
  } else {
    // Non-strict initial state: render active real DB companies with their active real DB products
    const activeMasterCompanies = masterCompanies.filter(
      (mc) => mc.status === 'ACTIVE' && mc.activeProductsCount > 0 && isCompanyAllowedByVillage(mc.name)
    );
    activeMasterCompanies.forEach((mc, idx) => {
      const dbProds = (eligibleProductsByCompany.get(mc.companyKey) || [])
        .sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999))
        .map((p) => buildPublicProductProjection(p, undefined, config.productDisplay, allowMrpGlobally));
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

  // Featured products strictly drawn from resolved public products
  const allPublicProducts = resolvedCompanies.flatMap((c) => c.products);
  const explicitFeatured = allPublicProducts.filter((p) => p.featured);
  const featuredProducts = (explicitFeatured.length > 0 ? explicitFeatured : allPublicProducts).slice(0, 12);

  // Real DB Disposable / Paper Cup Manufacturing products (never fabricated)
  const isDisposableProduct = (p: PublicResolvedHomeProduct): boolean => {
    const hay = `${p.category || ''} ${p.companyName || ''} ${p.name || ''}`.toLowerCase();
    return /paper\s*cup|disposab|paper\s*plate|bowl|napkin|tumbler|glass|monika\s*cup|cup\s*\d+\s*ml/.test(hay);
  };
  const disposableProducts = allPublicProducts.filter(isDisposableProduct).slice(0, 12);

  // Real Active Schemes configured by Admin (strictly genuine non-expired schemes)
  const todayIso = new Date().toISOString().slice(0, 10);
  const activeSchemeRows = (state.schemes || []).filter((s) => {
    if (s.isActive === false) return false;
    if (s.endDate && s.endDate.slice(0, 10) < todayIso) return false;
    return true;
  });
  const activeSchemes: PublicActiveSchemeSummary[] = activeSchemeRows.map((s) => ({
    id: s.id,
    title: s.title,
    description: s.description || '',
    minOrderQty: typeof s.minQty === 'number' ? s.minQty : undefined,
    validTill: s.endDate || undefined,
    companyName: s.company || s.brand || undefined,
  }));

  // Real Bestsellers computed from actual non-cancelled DB orders (zero invented stats)
  const soldQtyByProductId = new Map<string, number>();
  for (const ord of state.orders || []) {
    if (ord.status === 'CANCELLED') continue;
    for (const item of ord.items || []) {
      const pid = String(item.productId || '');
      if (!pid) continue;
      const qty = Number(item.quantity || 0);
      if (qty > 0) soldQtyByProductId.set(pid, (soldQtyByProductId.get(pid) || 0) + qty);
    }
  }
  const bestsellersRanked = [...allPublicProducts]
    .filter((p) => (soldQtyByProductId.get(p.id) || 0) > 0)
    .sort((a, b) => (soldQtyByProductId.get(b.id) || 0) - (soldQtyByProductId.get(a.id) || 0));
  const bestsellers = (bestsellersRanked.length > 0 ? bestsellersRanked : featuredProducts).slice(0, 12);

  // Real New Arrivals — latest products in DB
  const rawOrderIndex = new Map((state.products || []).map((p, idx) => [p.id, idx]));
  const newArrivals = [...allPublicProducts]
    .sort((a, b) => {
      const ra = eligibleProductById.get(a.id);
      const rb = eligibleProductById.get(b.id);
      const ta = String(ra?.createdAt || '');
      const tb = String(rb?.createdAt || '');
      if (ta && tb && ta !== tb) return tb.localeCompare(ta);
      return (rawOrderIndex.get(b.id) ?? 0) - (rawOrderIndex.get(a.id) ?? 0);
    })
    .slice(0, 12);

  // Real Offers — products linked to active Admin schemes by productIds or company/brand
  const schemeProductIds = new Set(
    activeSchemeRows.flatMap((s) => (Array.isArray(s.productIds) ? s.productIds : [])).filter(Boolean)
  );
  const schemeCompanyKeys = new Set(
    activeSchemeRows.map((s) => normalizeCompanyKey(s.company || s.brand)).filter(Boolean)
  );
  const offers = allPublicProducts
    .filter(
      (p) =>
        schemeProductIds.has(p.id) ||
        (p.companyKey && schemeCompanyKeys.has(normalizeCompanyKey(p.companyKey)))
    )
    .slice(0, 12);

  // Real Corporate / Bulk Pack products (disposables, high casePack, bulk packs)
  const corporatePack = allPublicProducts
    .filter((p) => {
      const raw = eligibleProductById.get(p.id);
      const hay = `${p.name || ''} ${p.category || ''} ${p.packagingInfo || ''}`.toLowerCase();
      return (
        isDisposableProduct(p) ||
        Number(raw?.casePack || 0) >= 24 ||
        /bulk|carton|corporate|box|case|pack|master/.test(hay)
      );
    })
    .slice(0, 12);

  // Categories strictly computed from resolved public products + Designer Manager categoryConfigs
  const catCounts = new Map<string, number>();
  for (const p of allPublicProducts) {
    const k = p.category || 'GENERAL';
    catCounts.set(k, (catCounts.get(k) || 0) + 1);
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

  // Public-safe config: strip hidden contact fields & disabled banners
  const publicSafeConfig: HomePageBuilderConfig = {
    ...config,
    banners: (config.banners || []).filter((b) => b.enabled).sort((a, b) => a.order - b.order),
    contactFields: (config.contactFields || []).filter((cf) => cf.visible),
    sections: [...(config.sections || [])].filter((s) => s.visible).sort((a, b) => a.order - b.order),
    serviceStrip: (config.serviceStrip || DEFAULT_HOME_PAGE_SERVICE_STRIP).filter((s) => s.visible),
    whyChooseItems: [...(config.whyChooseItems || DEFAULT_WHY_CHOOSE_ITEMS)]
      .filter((w) => w.visible)
      .sort((a, b) => a.order - b.order),
  };

  return {
    enabled: Boolean(config.enabled),
    config: publicSafeConfig,
    companies: resolvedCompanies,
    featuredProducts,
    disposableProducts,
    featuredTabs: {
      bestsellers,
      newArrivals,
      offers,
      corporatePack,
    },
    activeSchemes,
    categories,
    lastPublishedAt,
    lastPublishedBy,
  };
}

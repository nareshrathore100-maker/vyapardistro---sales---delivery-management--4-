export type HomePageSectionKind =
  | 'HEADER'
  | 'LOGO'
  | 'NAVIGATION'
  | 'HERO_BANNER'
  | 'COMPANY_SECTION'
  | 'DISPOSABLE_HIGHLIGHT'
  | 'FEATURED_PRODUCTS'
  | 'COMPANY_PRODUCTS'
  | 'PRODUCT_CATEGORIES'
  | 'PROMO_BANNERS'
  | 'WHY_CHOOSE_US'
  | 'ABOUT_US'
  | 'CONTACT_SECTION'
  | 'FOOTER';

export type CompanyLayoutStyle =
  | 'LOGO_GRID'
  | 'HORIZONTAL_SLIDER'
  | 'COMPANY_CARDS'
  | 'FEATURED_BANNER'
  | 'PRODUCT_GRID'
  | 'PRODUCT_SLIDER'
  | 'COMPACT_LIST'
  | 'LARGE_CARDS';

export type HomePageAvailabilityPolicy = 'ACTIVE_MASTER' | 'AVAILABLE_STOCK';

export type ContactDisplayPlacement = 'HEADER' | 'CONTACT' | 'FOOTER' | 'CONTACT_AND_FOOTER';

export type HomePageContactFieldKey =
  | 'businessName'
  | 'contactPerson'
  | 'mobileNumber'
  | 'whatsappNumber'
  | 'email'
  | 'address'
  | 'businessHours';

export interface HomePageSectionBlock {
  id: string;
  kind: HomePageSectionKind;
  label: string;
  heading: string;
  subheading?: string;
  bodyText?: string;
  ctaLabel?: string;
  ctaLink?: string;
  visible: boolean;
  order: number;
  backgroundColor?: string;
  textColor?: string;
  backgroundImageUrl?: string;
  heightMode: 'AUTO' | 'COMPACT' | 'STANDARD' | 'TALL';
  paddingMode: 'SM' | 'MD' | 'LG';
  alignment: 'LEFT' | 'CENTER' | 'RIGHT';
  layoutVariant?: string;
  imageUrl?: string;
  /** Optional: pin a COMPANY_PRODUCTS section to a single real company key; omit to show all selected companies */
  targetCompanyKey?: string;
  emptyStateMode: 'HIDE' | 'MESSAGE';
  emptyStateMessage?: string;
}

export interface HomePageNavLink {
  id: string;
  label: string;
  href: string;
  visible: boolean;
  order: number;
}

export interface HomePageHeaderConfig {
  logoText: string;
  logoUrl?: string;
  showLogo: boolean;
  showLoginButton: boolean;
  showRegisterButton: boolean;
  showVillageSelector: boolean;
  navLinks: HomePageNavLink[];
}

export interface HomePageThemeColors {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  lightGreenBg: string;
  header: string;
  headerText: string;
  heroBg: string;
  heroText: string;
  promoBg: string;
  promoText: string;
  footer: string;
  footerText: string;
  footerMuted: string;
  sectionBg: string;
  productCard: string;
  button: string;
  buttonText: string;
  text: string;
  secondaryText: string;
  heading: string;
  border: string;
  mobileHeaderBg: string;
  mobileNavBg: string;
}

export interface HomePageThemeFonts {
  fontFamily: string;
  headingFont: string;
  bodyFont: string;
  fontSizePx: number;
  fontWeight: '400' | '500' | '600' | '700';
  lineHeight: number;
}

export interface HomePageThemeLayout {
  headerHeightPx: number;
  logoSizePx: number;
  bannerHeightPx: number;
  contentWidth: 'NARROW' | 'STANDARD' | 'WIDE' | 'FULL';
  sectionSpacingPx: number;
  cardRadiusPx: number;
  productImageSizePx: number;
  gridColumns: 2 | 3 | 4 | 5;
  mobileColumns: 1 | 2;
  buttonShape: 'SHARP' | 'ROUNDED' | 'PILL';
  navigationStyle: 'CLASSIC' | 'CENTERED' | 'MINIMAL';
}

export interface HomePageProductFieldVisibility {
  showProductImage: boolean;
  showProductName: boolean;
  showCompanyName: boolean;
  showProductDescription: boolean;
  showMrp: boolean;
  showSizeWeight: boolean;
  showPackagingInfo: boolean;
  showProductHighlights: boolean;
}

export interface HomePageSelectedCompany {
  /** Normalized lowercase key matching real Company Master name or id */
  companyKey: string;
  companyId?: string;
  companyName: string;
  selected: boolean;
  displayOrder: number;
  featured: boolean;
  /** Display-only overrides — NEVER modify Company Master */
  displayLogoUrl?: string;
  bannerImageUrl?: string;
  publicDescription?: string;
  /** Independent per-company layout & visual settings */
  layout: CompanyLayoutStyle;
  productsPerRow: 2 | 3 | 4 | 5;
  productsPerSection: number;
  maxProducts: number;
  sectionHeading?: string;
  sectionDescription?: string;
  showMoreButton: boolean;
  viewAllButton: boolean;
  imageRatio: '1:1' | '4:3' | '16:9' | '3:4';
  cardSize: 'SM' | 'MD' | 'LG';
  cardSpacing: 'TIGHT' | 'NORMAL' | 'RELAXED';
  backgroundColor?: string;
  borderColor?: string;
  borderStyle: 'NONE' | 'SOLID' | 'SUBTLE';
  shadow: 'NONE' | 'SM' | 'MD';
  alignment: 'LEFT' | 'CENTER' | 'RIGHT';
}

export interface HomePageSelectedProduct {
  /** Must match an existing Product.id in the Product Master database */
  productId: string;
  companyKey: string;
  companyName: string;
  selected: boolean;
  visible: boolean;
  displayOrder: number;
  featured: boolean;
  /** Display-only overrides — NEVER overwrite Product Master */
  displayImageUrl?: string;
  publicDescription?: string;
  highlights?: string[];
  /** Optional per-product visibility overrides */
  fieldOverrides?: Partial<HomePageProductFieldVisibility>;
}

export interface HomePagePromoBanner {
  id: string;
  title: string;
  subtitle?: string;
  desktopImageUrl: string;
  mobileImageUrl?: string;
  buttonText?: string;
  buttonLink?: string;
  durationSeconds: number;
  enabled: boolean;
  order: number;
  placement: 'HERO' | 'PROMO';
}

export interface HomePageContactField {
  key: HomePageContactFieldKey;
  label: string;
  value: string;
  visible: boolean;
  location: ContactDisplayPlacement;
  fontSizePx: number;
  color: string;
  alignment: 'LEFT' | 'CENTER' | 'RIGHT';
  desktopVisible: boolean;
  mobileVisible: boolean;
}

export interface HomePageAboutConfig {
  heading: string;
  body: string;
  imageUrl?: string;
  highlights: string[];
}

export interface HomePageFooterConfig {
  copyrightText: string;
  tagline: string;
  showQuickLinks: boolean;
  showContactDetails: boolean;
  showLegalLinks: boolean;
  showMobileAppBlock?: boolean;
}

export interface HomePageServiceStripItem {
  id: string;
  title: string;
  subtitle: string;
  icon: 'TRUCK' | 'SHIELD' | 'LAYERS' | 'HEADSET' | 'AWARD' | 'SPARKLES';
  visible: boolean;
}

export interface HomePageWhyChooseItem {
  id: string;
  title: string;
  description: string;
  icon: 'FACTORY' | 'SHIELD_CHECK' | 'TRUCK' | 'HANDSHAKE' | 'BADGE_PERCENT' | 'CLOCK';
  visible: boolean;
  order: number;
}

export interface HomePageCategoryConfig {
  categoryKey: string;
  label?: string;
  imageUrl?: string;
  description?: string;
  visible: boolean;
  order: number;
}

export interface PublicActiveSchemeSummary {
  id: string;
  title: string;
  description: string;
  minOrderQty?: number;
  validTill?: string;
  companyName?: string;
}

export interface HomePageBuilderConfig {
  /** When true, the public website renders this published Home Page Builder layout */
  enabled: boolean;
  /** True once Designer Manager explicitly configures company/product selections (prevents unintended fallback to unselected items) */
  strictSelectionMode: boolean;
  header: HomePageHeaderConfig;
  sections: HomePageSectionBlock[];
  theme: {
    colors: HomePageThemeColors;
    fonts: HomePageThemeFonts;
    layout: HomePageThemeLayout;
  };
  selectedCompanies: HomePageSelectedCompany[];
  selectedProducts: HomePageSelectedProduct[];
  productDisplay: HomePageProductFieldVisibility;
  banners: HomePagePromoBanner[];
  contactFields: HomePageContactField[];
  showEnquiryForm: boolean;
  aboutUs: HomePageAboutConfig;
  footer: HomePageFooterConfig;
  serviceStrip?: HomePageServiceStripItem[];
  whyChooseItems?: HomePageWhyChooseItem[];
  categoryConfigs?: HomePageCategoryConfig[];
  categoryGridCols?: 2 | 3 | 4;
  /** Admin-controlled only — Designer Manager cannot change this */
  availabilityPolicy: HomePageAvailabilityPolicy;
  updatedAt?: string;
  updatedBy?: string;
}

/** Real Company Master summary returned to Designer Manager (zero commercial/financial secrets) */
export interface MasterCompanySummary {
  companyKey: string;
  id: string;
  name: string;
  code: string;
  logoUrl?: string;
  description?: string;
  status: 'ACTIVE' | 'INACTIVE';
  totalSavedProducts: number;
  activeProductsCount: number;
  displayOrder: number;
}

/** Real Product Master summary returned to Designer Manager (strictly NO sellingRate/purchaseRate/wholesaleRate/stockQty) */
export interface MasterProductSummary {
  id: string;
  productCode: string;
  name: string;
  hindiName?: string;
  companyKey: string;
  companyName: string;
  category: string;
  mrp: number;
  packingSize?: string;
  unit?: string;
  casePack?: number;
  imageUrl?: string;
  description?: string;
  isActive: boolean;
  showOnWebsite: boolean;
  inStock: boolean;
  displayOrder: number;
}

/** Publicly safe resolved product — strictly stripped of ALL selling/wholesale/purchase rates & stock counts */
export interface PublicResolvedHomeProduct {
  id: string;
  productCode: string;
  companyKey: string;
  companyName: string;
  category: string;
  name?: string;
  hindiName?: string;
  imageUrl?: string;
  description?: string;
  mrp?: number;
  sizeWeight?: string;
  packagingInfo?: string;
  highlights?: string[];
  featured: boolean;
  displayOrder: number;
}

export interface PublicResolvedHomeCompany {
  companyKey: string;
  companyId: string;
  companyName: string;
  logoUrl?: string;
  bannerImageUrl?: string;
  publicDescription?: string;
  featured: boolean;
  displayOrder: number;
  layout: CompanyLayoutStyle;
  productsPerRow: 2 | 3 | 4 | 5;
  productsPerSection: number;
  maxProducts: number;
  sectionHeading?: string;
  sectionDescription?: string;
  showMoreButton: boolean;
  viewAllButton: boolean;
  imageRatio: '1:1' | '4:3' | '16:9' | '3:4';
  cardSize: 'SM' | 'MD' | 'LG';
  cardSpacing: 'TIGHT' | 'NORMAL' | 'RELAXED';
  backgroundColor?: string;
  borderColor?: string;
  borderStyle: 'NONE' | 'SOLID' | 'SUBTLE';
  shadow: 'NONE' | 'SM' | 'MD';
  alignment: 'LEFT' | 'CENTER' | 'RIGHT';
  totalEligibleProducts: number;
  products: PublicResolvedHomeProduct[];
}

export interface PublicResolvedHomePagePayload {
  enabled: boolean;
  config: HomePageBuilderConfig;
  companies: PublicResolvedHomeCompany[];
  featuredProducts: PublicResolvedHomeProduct[];
  disposableProducts?: PublicResolvedHomeProduct[];
  featuredTabs?: {
    bestsellers: PublicResolvedHomeProduct[];
    newArrivals: PublicResolvedHomeProduct[];
    offers: PublicResolvedHomeProduct[];
    corporatePack: PublicResolvedHomeProduct[];
  };
  activeSchemes?: PublicActiveSchemeSummary[];
  categories: Array<{
    key: string;
    label: string;
    productCount: number;
    imageUrl?: string;
    description?: string;
  }>;
  lastPublishedAt?: string;
  lastPublishedBy?: string;
}

export interface HomePageEligibilityAlert {
  id: string;
  severity: 'WARNING' | 'INFO';
  entityType: 'COMPANY' | 'PRODUCT';
  entityId: string;
  entityName: string;
  companyName?: string;
  reason: 'REMOVED_FROM_MASTER' | 'INACTIVE' | 'ARCHIVED' | 'HIDDEN_FROM_WEBSITE' | 'OUT_OF_STOCK';
  message: string;
}

export interface UploadedMediaSummary {
  id: string;
  url: string;
  filename: string;
  category: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: string;
  createdAt: string;
}

export const COMPANY_LAYOUT_OPTIONS: Array<{ value: CompanyLayoutStyle; label: string; description: string }> = [
  { value: 'LOGO_GRID', label: 'Logo Grid', description: 'Clean brand logo tiles in a structured grid' },
  { value: 'HORIZONTAL_SLIDER', label: 'Horizontal Company Slider', description: 'Scrollable company showcase strip with product preview' },
  { value: 'COMPANY_CARDS', label: 'Company Cards', description: 'Brand overview cards with description & product count' },
  { value: 'FEATURED_BANNER', label: 'Featured Company Banner', description: 'Wide editorial banner spotlighting the company & top SKUs' },
  { value: 'PRODUCT_GRID', label: 'Company-wise Product Grid', description: 'Dedicated multi-column product catalogue grid for this brand' },
  { value: 'PRODUCT_SLIDER', label: 'Company-wise Product Slider', description: 'Horizontal swipeable product shelf for this brand' },
  { value: 'COMPACT_LIST', label: 'Compact Product List', description: 'Dense scannable wholesale product rows with MRP' },
  { value: 'LARGE_CARDS', label: 'Large Product Cards', description: 'Showcase hero product cards with highlights & packaging' },
];

export const DEFAULT_HOME_PAGE_SERVICE_STRIP: HomePageServiceStripItem[] = [
  {
    id: 'svc-shipping',
    title: 'Scheduled Route Delivery',
    subtitle: 'Free delivery on eligible wholesale orders',
    icon: 'TRUCK',
    visible: true,
  },
  {
    id: 'svc-payment',
    title: 'Secure GST Billing',
    subtitle: 'Transparent BUSY invoicing & verified ledger',
    icon: 'SHIELD',
    visible: true,
  },
  {
    id: 'svc-range',
    title: 'Wide Brand Portfolio',
    subtitle: 'Authorized FMCG brands & in-house disposables',
    icon: 'LAYERS',
    visible: true,
  },
  {
    id: 'svc-support',
    title: 'Dedicated Retailer Support',
    subtitle: 'Direct trade desk & WhatsApp order assistance',
    icon: 'HEADSET',
    visible: true,
  },
];

export const DEFAULT_WHY_CHOOSE_ITEMS: HomePageWhyChooseItem[] = [
  {
    id: 'why-authorized',
    title: 'Authorized Brand Distribution',
    description: '100% genuine factory-sealed stock sourced directly from leading Indian FMCG companies.',
    icon: 'SHIELD_CHECK',
    visible: true,
    order: 0,
  },
  {
    id: 'why-disposable',
    title: 'In-House Disposable Manufacturing',
    description: 'Food-grade paper cups and wholesale disposable packs manufactured directly in Sojat City.',
    icon: 'FACTORY',
    visible: true,
    order: 1,
  },
  {
    id: 'why-dispatch',
    title: 'Reliable Beat-Wise Dispatch',
    description: 'Consistent village and town delivery routes across Sojat City and Pali District.',
    icon: 'TRUCK',
    visible: true,
    order: 2,
  },
  {
    id: 'why-pricing',
    title: 'Transparent Trade Billing',
    description: 'Clear MRP catalogues, official GST invoices, and genuine company schemes for registered retailers.',
    icon: 'BADGE_PERCENT',
    visible: true,
    order: 3,
  },
  {
    id: 'why-partnership',
    title: 'Long-Term Retailer Trust',
    description: 'Dedicated salesmen, simple mobile ordering, and accountable credit ledger management.',
    icon: 'HANDSHAKE',
    visible: true,
    order: 4,
  },
  {
    id: 'why-turnaround',
    title: 'Fast Order Fulfilment',
    description: 'Streamlined warehouse packing and rapid confirmation from our wholesale trade desk.',
    icon: 'CLOCK',
    visible: true,
    order: 5,
  },
];

export const DEFAULT_HOME_PAGE_SECTIONS: HomePageSectionBlock[] = [
  {
    id: 'hpb-header',
    kind: 'HEADER',
    label: 'Header',
    heading: 'Monika Industries',
    visible: true,
    order: 0,
    backgroundColor: '#3B241B',
    textColor: '#F6F1E8',
    heightMode: 'STANDARD',
    paddingMode: 'SM',
    alignment: 'LEFT',
    emptyStateMode: 'HIDE',
  },
  {
    id: 'hpb-logo',
    kind: 'LOGO',
    label: 'Logo',
    heading: 'Monika Industries',
    visible: true,
    order: 1,
    heightMode: 'AUTO',
    paddingMode: 'SM',
    alignment: 'LEFT',
    emptyStateMode: 'HIDE',
  },
  {
    id: 'hpb-navigation',
    kind: 'NAVIGATION',
    label: 'Navigation',
    heading: 'Primary Navigation',
    visible: true,
    order: 2,
    heightMode: 'AUTO',
    paddingMode: 'SM',
    alignment: 'LEFT',
    emptyStateMode: 'HIDE',
  },
  {
    id: 'hpb-hero',
    kind: 'HERO_BANNER',
    label: 'Hero Banner',
    heading: 'Your Trusted FMCG Distribution Partner',
    subheading: 'Leading Brands • Genuine Products • Competitive Rates • Reliable Supply',
    bodyText: 'Serving retail shops across Sojat City & Pali District with authorized FMCG brands, food-grade disposable manufacturing, and transparent B2B billing.',
    ctaLabel: 'Explore Products',
    ctaLink: '#featured-products',
    visible: true,
    order: 3,
    backgroundColor: '#3B241B',
    textColor: '#F6F1E8',
    heightMode: 'TALL',
    paddingMode: 'LG',
    alignment: 'LEFT',
    layoutVariant: 'SPLIT_EDITORIAL',
    emptyStateMode: 'MESSAGE',
  },
  {
    id: 'hpb-companies',
    kind: 'COMPANY_SECTION',
    label: 'Shop by Company',
    heading: 'Shop by Company',
    subheading: 'Authorized partner brands from our active FMCG wholesale distribution master.',
    visible: true,
    order: 4,
    backgroundColor: '#F6F1E8',
    heightMode: 'AUTO',
    paddingMode: 'MD',
    alignment: 'LEFT',
    layoutVariant: 'HORIZONTAL_SLIDER',
    emptyStateMode: 'MESSAGE',
    emptyStateMessage: 'No companies are currently selected for public showcase.',
  },
  {
    id: 'hpb-disposable',
    kind: 'DISPOSABLE_HIGHLIGHT',
    label: 'Disposable Manufacturing',
    heading: 'Disposable Products — Manufacturing & Wholesale',
    subheading: 'In-house food-grade paper cup manufacturing & bulk wholesale supply direct from our Sojat City facility.',
    bodyText: 'Engineered for tea stalls, caterers, events, and retail shops with hygienic packing, uniform GSM quality, and dependable carton availability.',
    ctaLabel: 'View Disposable Range',
    ctaLink: '#company-products',
    visible: true,
    order: 5,
    backgroundColor: '#291810',
    textColor: '#F6F1E8',
    heightMode: 'STANDARD',
    paddingMode: 'LG',
    alignment: 'LEFT',
    layoutVariant: 'EDITORIAL_DARK',
    emptyStateMode: 'MESSAGE',
    emptyStateMessage: 'Disposable products from our active catalogue will appear here.',
  },
  {
    id: 'hpb-categories',
    kind: 'PRODUCT_CATEGORIES',
    label: 'Shop by Category',
    heading: 'Shop by Category',
    subheading: 'Explore real product categories stocked across our FMCG and disposable lines.',
    visible: true,
    order: 6,
    backgroundColor: '#EEE5DA',
    heightMode: 'AUTO',
    paddingMode: 'MD',
    alignment: 'LEFT',
    layoutVariant: 'CARD_GRID',
    emptyStateMode: 'HIDE',
  },
  {
    id: 'hpb-featured',
    kind: 'FEATURED_PRODUCTS',
    label: 'Top Products',
    heading: 'Top Wholesale Products',
    subheading: 'Curated from our live Product Master — Bestsellers, New Arrivals, Active Offers & Bulk Packs.',
    visible: true,
    order: 7,
    backgroundColor: '#F6F1E8',
    heightMode: 'AUTO',
    paddingMode: 'MD',
    alignment: 'LEFT',
    layoutVariant: 'GRID_4',
    emptyStateMode: 'HIDE',
    emptyStateMessage: 'No featured products selected yet.',
  },
  {
    id: 'hpb-company-products',
    kind: 'COMPANY_PRODUCTS',
    label: 'Company-wise Products',
    heading: 'Company-wise Product Catalogue',
    subheading: 'Browse genuine branded SKUs organized by partner company with MRP reference.',
    visible: true,
    order: 8,
    backgroundColor: '#F6F1E8',
    heightMode: 'AUTO',
    paddingMode: 'MD',
    alignment: 'LEFT',
    layoutVariant: 'PER_COMPANY',
    emptyStateMode: 'MESSAGE',
    emptyStateMessage: 'Select active companies and products in Home Page Builder to display them here.',
  },
  {
    id: 'hpb-promo',
    kind: 'PROMO_BANNERS',
    label: 'Retailer Schemes & Offers',
    heading: 'Retailer Schemes & Offers',
    subheading: 'Active wholesale schemes and promotional trade offers configured for registered shopkeepers.',
    ctaLabel: 'Login to Claim Trade Schemes',
    ctaLink: '#login',
    visible: true,
    order: 9,
    backgroundColor: '#3B241B',
    textColor: '#F6F1E8',
    heightMode: 'STANDARD',
    paddingMode: 'MD',
    alignment: 'LEFT',
    layoutVariant: 'SLIDER',
    emptyStateMode: 'HIDE',
  },
  {
    id: 'hpb-why-choose',
    kind: 'WHY_CHOOSE_US',
    label: 'Why Choose Monika Industries',
    heading: 'Why Choose Monika Industries',
    subheading: 'Built for dependable retail supply across Rajasthan with authorized brands and factory-direct disposables.',
    visible: true,
    order: 10,
    backgroundColor: '#EEE5DA',
    textColor: '#29221E',
    heightMode: 'AUTO',
    paddingMode: 'MD',
    alignment: 'LEFT',
    layoutVariant: 'GRID_3',
    emptyStateMode: 'HIDE',
  },
  {
    id: 'hpb-about',
    kind: 'ABOUT_US',
    label: 'About Us',
    heading: 'About Monika Industries',
    subheading: 'Sojat City, Rajasthan · Wholesale FMCG & Food-Grade Paper Cup Manufacturing',
    bodyText: 'Monika Industries connects retail shopkeepers with authorized FMCG brands and in-house manufactured food-grade paper cups, backed by organized BUSY billing and dependable beat-wise delivery.',
    visible: true,
    order: 11,
    backgroundColor: '#FFFFFF',
    heightMode: 'AUTO',
    paddingMode: 'MD',
    alignment: 'LEFT',
    layoutVariant: 'EDITORIAL_SPLIT',
    emptyStateMode: 'HIDE',
  },
  {
    id: 'hpb-contact',
    kind: 'CONTACT_SECTION',
    label: 'Contact Section',
    heading: 'Contact Monika Industries',
    subheading: 'Reach our wholesale trade desk for shopkeeper onboarding, beat schedules, and bulk enquiries.',
    visible: true,
    order: 12,
    backgroundColor: '#F6F1E8',
    heightMode: 'AUTO',
    paddingMode: 'MD',
    alignment: 'LEFT',
    layoutVariant: 'TWO_COLUMN',
    emptyStateMode: 'HIDE',
  },
  {
    id: 'hpb-footer',
    kind: 'FOOTER',
    label: 'Footer',
    heading: 'Monika Industries',
    visible: true,
    order: 13,
    backgroundColor: '#291810',
    textColor: '#F6F1E8',
    heightMode: 'AUTO',
    paddingMode: 'MD',
    alignment: 'LEFT',
    emptyStateMode: 'HIDE',
  },
];

export const DEFAULT_HOME_PAGE_BUILDER_CONFIG: HomePageBuilderConfig = {
  enabled: true,
  strictSelectionMode: false,
  header: {
    logoText: 'Monika Industries',
    logoUrl: '/icon.svg',
    showLogo: true,
    showLoginButton: true,
    showRegisterButton: true,
    showVillageSelector: false,
    navLinks: [
      { id: 'nav-home', label: 'Home', href: '#top', visible: true, order: 0 },
      { id: 'nav-companies', label: 'Companies', href: '#companies', visible: true, order: 1 },
      { id: 'nav-categories', label: 'Categories', href: '#categories', visible: true, order: 2 },
      { id: 'nav-products', label: 'Products', href: '#featured-products', visible: true, order: 3 },
      { id: 'nav-schemes', label: 'Schemes', href: '#schemes', visible: true, order: 4 },
      { id: 'nav-about', label: 'About', href: '#about', visible: true, order: 5 },
      { id: 'nav-contact', label: 'Contact', href: '#contact', visible: true, order: 6 },
    ],
  },
  sections: DEFAULT_HOME_PAGE_SECTIONS.map((s) => ({ ...s })),
  theme: {
    colors: {
      primary: '#3B241B',
      secondary: '#5A3828',
      accent: '#C9A06A',
      background: '#F6F1E8',
      lightGreenBg: '#EEE5DA',
      header: '#3B241B',
      headerText: '#F6F1E8',
      heroBg: '#3B241B',
      heroText: '#F6F1E8',
      promoBg: '#291810',
      promoText: '#F6F1E8',
      footer: '#291810',
      footerText: '#F6F1E8',
      footerMuted: '#E8D5BD',
      sectionBg: '#F6F1E8',
      productCard: '#FFFFFF',
      button: '#C9A06A',
      buttonText: '#291810',
      text: '#29221E',
      secondaryText: '#786C62',
      heading: '#3B241B',
      border: '#E5D8C8',
      mobileHeaderBg: '#3B241B',
      mobileNavBg: '#291810',
    },
    fonts: {
      fontFamily: 'Plus Jakarta Sans',
      headingFont: 'Playfair Display',
      bodyFont: 'Plus Jakarta Sans',
      fontSizePx: 15,
      fontWeight: '400',
      lineHeight: 1.6,
    },
    layout: {
      headerHeightPx: 72,
      logoSizePx: 40,
      bannerHeightPx: 480,
      contentWidth: 'STANDARD',
      sectionSpacingPx: 48,
      cardRadiusPx: 14,
      productImageSizePx: 170,
      gridColumns: 4,
      mobileColumns: 2,
      buttonShape: 'ROUNDED',
      navigationStyle: 'CLASSIC',
    },
  },
  selectedCompanies: [],
  selectedProducts: [],
  productDisplay: {
    showProductImage: true,
    showProductName: true,
    showCompanyName: true,
    showProductDescription: true,
    showMrp: true,
    showSizeWeight: true,
    showPackagingInfo: true,
    showProductHighlights: true,
  },
  banners: [],
  contactFields: [
    {
      key: 'businessName',
      label: 'Business Name',
      value: 'Monika Industries',
      visible: true,
      location: 'CONTACT_AND_FOOTER',
      fontSizePx: 15,
      color: '#29221E',
      alignment: 'LEFT',
      desktopVisible: true,
      mobileVisible: true,
    },
    {
      key: 'contactPerson',
      label: 'Contact Person',
      value: 'Wholesale Trade Desk',
      visible: true,
      location: 'CONTACT',
      fontSizePx: 14,
      color: '#29221E',
      alignment: 'LEFT',
      desktopVisible: true,
      mobileVisible: true,
    },
    {
      key: 'mobileNumber',
      label: 'Mobile Number',
      value: '+91 96490 94777',
      visible: true,
      location: 'CONTACT_AND_FOOTER',
      fontSizePx: 14,
      color: '#3B241B',
      alignment: 'LEFT',
      desktopVisible: true,
      mobileVisible: true,
    },
    {
      key: 'whatsappNumber',
      label: 'WhatsApp Number',
      value: '+91 96490 94777',
      visible: true,
      location: 'HEADER',
      fontSizePx: 13,
      color: '#C9A06A',
      alignment: 'LEFT',
      desktopVisible: true,
      mobileVisible: true,
    },
    {
      key: 'email',
      label: 'Email',
      value: 'care@monikaindustries.in',
      visible: true,
      location: 'CONTACT_AND_FOOTER',
      fontSizePx: 14,
      color: '#29221E',
      alignment: 'LEFT',
      desktopVisible: true,
      mobileVisible: true,
    },
    {
      key: 'address',
      label: 'Address',
      value: 'RIICO Industrial Area, Sojat City, Dist. Pali, Rajasthan 306104',
      visible: true,
      location: 'CONTACT_AND_FOOTER',
      fontSizePx: 13,
      color: '#786C62',
      alignment: 'LEFT',
      desktopVisible: true,
      mobileVisible: true,
    },
    {
      key: 'businessHours',
      label: 'Business Hours',
      value: 'Mon – Sat · 9:00 AM to 7:00 PM',
      visible: true,
      location: 'CONTACT_AND_FOOTER',
      fontSizePx: 13,
      color: '#786C62',
      alignment: 'LEFT',
      desktopVisible: true,
      mobileVisible: true,
    },
  ],
  showEnquiryForm: true,
  aboutUs: {
    heading: 'About Monika Industries',
    body: 'Monika Industries is Sojat City’s B2B FMCG wholesale distribution house and food-grade paper cup manufacturing unit, serving retail shopkeepers with authorized brands, accurate BUSY billing, and scheduled route delivery.',
    imageUrl: '',
    highlights: [
      'Authorized multi-brand FMCG distribution',
      'In-house food-grade paper cup manufacturing',
      'Direct retail shopkeeper ordering & route delivery',
    ],
  },
  footer: {
    copyrightText: '© Monika Industries · Sojat City, Rajasthan. All rights reserved.',
    tagline: 'Authorized B2B FMCG Distribution & Disposable Manufacturing',
    showQuickLinks: true,
    showContactDetails: true,
    showLegalLinks: true,
    showMobileAppBlock: true,
  },
  serviceStrip: DEFAULT_HOME_PAGE_SERVICE_STRIP.map((s) => ({ ...s })),
  whyChooseItems: DEFAULT_WHY_CHOOSE_ITEMS.map((w) => ({ ...w })),
  categoryConfigs: [],
  categoryGridCols: 3,
  availabilityPolicy: 'ACTIVE_MASTER',
};

export function normalizeCompanyKey(name: string | undefined | null): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function createDefaultSelectedCompany(
  company: { companyKey: string; id?: string; name: string; logoUrl?: string; description?: string },
  order: number
): HomePageSelectedCompany {
  return {
    companyKey: company.companyKey,
    companyId: company.id,
    companyName: company.name,
    selected: true,
    displayOrder: order,
    featured: order < 3,
    displayLogoUrl: '',
    bannerImageUrl: '',
    publicDescription: company.description || '',
    layout: 'PRODUCT_GRID',
    productsPerRow: 4,
    productsPerSection: 8,
    maxProducts: 12,
    sectionHeading: company.name,
    sectionDescription: company.description || '',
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
  };
}

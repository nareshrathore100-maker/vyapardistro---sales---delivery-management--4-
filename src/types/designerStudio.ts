import type { HomePageBuilderConfig } from './homePageBuilder';

export interface DesignerColorTheme {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  headerBg: string;
  headerText: string;
  footerBg: string;
  footerText: string;
  sidebarBg: string;
  sidebarText: string;
  buttonBg: string;
  buttonText: string;
  textColor: string;
  headingColor: string;
  cardBg: string;
  borderColor: string;
  statusSuccess: string;
  statusWarning: string;
  statusDanger: string;
  statusInfo: string;
}

export interface DesignerTypography {
  fontFamily: string;
  headingFont: string;
  bodyFont: string;
  baseFontSizePx: number;
  headingSizeScale: 'COMPACT' | 'BALANCED' | 'EDITORIAL';
  textWeight: '400' | '500' | '600';
  lineHeight: number;
  letterSpacingEm: number;
}

export interface DesignerLayout {
  headerHeightPx: number;
  logoSizePx: number;
  logoPosition: 'LEFT' | 'CENTER';
  sidebarPosition: 'LEFT' | 'RIGHT';
  contentWidth: 'NARROW' | 'STANDARD' | 'WIDE' | 'FULL';
  cardStyle: 'FLAT_BORDER' | 'SOFT_SHADOW' | 'ELEVATED';
  borderRadiusPx: number;
  buttonStyle: 'SOLID' | 'OUTLINE' | 'ROUNDED_PILL' | 'SHARP';
  gridLayout: 'COMPACT' | 'STANDARD' | 'SPACIOUS';
  productCardLayout: 'VERTICAL' | 'HORIZONTAL' | 'MINIMAL';
  sectionSpacingPx: number;
}

export interface DesignerResponsiveSettings {
  desktopGridCols: number;
  tabletGridCols: number;
  mobileGridCols: number;
  desktopHeroHeightPx: number;
  tabletHeroHeightPx: number;
  mobileHeroHeightPx: number;
  mobileCompactHeader: boolean;
  mobileStickyBottomBar: boolean;
}

export interface DesignerCustomPreset {
  id: string;
  name: string;
  description?: string;
  colors: DesignerColorTheme;
  typography?: Partial<DesignerTypography>;
  isBuiltIn?: boolean;
}

export type HomeSectionType =
  | 'HEADER'
  | 'LOGO'
  | 'NAV_MENU'
  | 'HERO_BANNER'
  | 'PROMO_BANNER'
  | 'COMPANY_LIST'
  | 'COMPANY_CATEGORIES'
  | 'FEATURED_PRODUCTS'
  | 'POPULAR_PRODUCTS'
  | 'NEW_ARRIVALS'
  | 'PRODUCT_CATEGORIES'
  | 'ABOUT_MONIKA'
  | 'CONTACT_SECTION'
  | 'WHATSAPP_CONTACT'
  | 'PHONE_CONTACT'
  | 'ADDRESS_BLOCK'
  | 'BUSINESS_TIMINGS'
  | 'CATALOGUE_PDFS'
  | 'FOOTER'
  | 'TERMS_LINK_SECTION'
  | 'PRIVACY_LINK_SECTION'
  | 'CUSTOM_BLOCK';

export interface DesignerHomeSection {
  id: string;
  type: HomeSectionType;
  label: string;
  titleEn: string;
  titleHi: string;
  subtitleEn?: string;
  subtitleHi?: string;
  ctaLabelEn?: string;
  ctaLabelHi?: string;
  ctaTarget?: string;
  backgroundStyle?: 'LIGHT' | 'TINTED' | 'DARK' | 'BRAND';
  bodyTextEn?: string;
  bodyTextHi?: string;
  imageUrl?: string;
  maxItems?: number;
  visible: boolean;
  order: number;
}

export interface ProductCatalogueDisplayConfig {
  defaultView: 'GRID' | 'LIST';
  showCompanyName: boolean;
  showCompanyLogo: boolean;
  showProductImage: boolean;
  showProductName: boolean;
  showProductDetails: boolean;
  showProductDescription: boolean;
  showProductCategory: boolean;
  showMrp: boolean;
  showSizeWeight: boolean;
  showPackagingInfo: boolean;
  showProductHighlights: boolean;
  // Strictly default FALSE on public website; Admin-only override if ever enabled
  allowPublicSellingRate: boolean;
  allowPublicStockQty: boolean;
  showQuickViewButton: boolean;
  showSearchBar: boolean;
  imageAspect: 'SQUARE' | 'LANDSCAPE' | 'PORTRAIT';
  imagePosition: 'TOP' | 'LEFT';
  productNameSizePx: number;
  cardBgColor: string;
  cardBorderColor: string;
  desktopGridCols: number;
  mobileLayout: 'SINGLE_COL' | 'TWO_COL' | 'COMPACT_ROW';
  showCategoryBadge: boolean;
  showCompanyLabel: boolean;
  itemsPerPage: number;
}

export interface CompanyDisplayOverride {
  companyName: string;
  visible: boolean;
  showLogo: boolean;
  featured: boolean;
  displayOrder: number;
  bannerUrl?: string;
  descriptionEn?: string;
  descriptionHi?: string;
}

export interface CategoryDisplayOverride {
  categoryKey: string;
  labelEn: string;
  labelHi: string;
  visible: boolean;
  featured: boolean;
  displayOrder: number;
  descriptionEn?: string;
  descriptionHi?: string;
}

export interface CompanyCategoryDisplayConfig {
  companyDisplayMode: 'SLIDING_CAROUSEL' | 'BRAND_GRID' | 'SHOWCASE_STRIP';
  showCompanyLogos: boolean;
  showProductCounts: boolean;
  categoryCardStyle: 'PHOTO_CARD' | 'ICON_TILE' | 'MINIMAL_LIST';
  companyOverrides: CompanyDisplayOverride[];
  categoryOverrides: CategoryDisplayOverride[];
}

export type ContactDisplayLocation =
  | 'WEBSITE_HEADER'
  | 'PUBLIC_HOME'
  | 'CONTACT_PAGE'
  | 'FOOTER'
  | 'SHOPKEEPER_HOME'
  | 'SHOPKEEPER_DASHBOARD'
  | 'ABOUT_SECTION'
  | 'MOBILE_APP_HOME';

export type ContactFieldKey =
  | 'BUSINESS_NAME'
  | 'CONTACT_PERSON'
  | 'OWNER_NAME'
  | 'PRIMARY_MOBILE'
  | 'SECONDARY_MOBILE'
  | 'WHATSAPP_NUMBER'
  | 'OFFICE_NUMBER'
  | 'EMAIL'
  | 'BUSINESS_ADDRESS'
  | 'GOOGLE_MAPS_LINK'
  | 'BUSINESS_HOURS';

export type NumberDisplayPattern =
  | 'RAW'
  | 'SPACED'
  | 'INDIA_PREFIX'
  | 'MASKED'
  | 'CALL_US'
  | 'WHATSAPP_US';

export interface ContactFieldConfig {
  key: ContactFieldKey;
  label: string;
  value: string;
  visible: boolean;
  locations: ContactDisplayLocation[];
  order: number;
  displayFormat: NumberDisplayPattern | 'TEXT';
  desktopVisible: boolean;
  mobileVisible: boolean;
}

export interface ContactInfoControlConfig {
  fields: ContactFieldConfig[];
  showEnquiryForm: boolean;
  customSupportNoteEn: string;
  customSupportNoteHi: string;
}

export interface ShopkeeperDashboardSectionsConfig {
  welcomeSection: boolean;
  shopProfile: boolean;
  orderSummary: boolean;
  pendingOrders: boolean;
  deliveredOrders: boolean;
  outstanding: boolean;
  paymentHistory: boolean;
  productCatalogue: boolean;
  companyCategories: boolean;
  offers: boolean;
  notifications: boolean;
  contactSupport: boolean;
  termsAndConditions: boolean;
}

export interface ShopkeeperPortalDesignConfig {
  loginThemeBg: string;
  dashboardBg: string;
  headerBgColor: string;
  headerTextColor: string;
  sidebarBgColor: string;
  accentColor: string;
  buttonBgColor: string;
  buttonTextColor: string;
  fontFamily: string;
  cardStyle: 'FLAT_BORDER' | 'SOFT_SHADOW' | 'ELEVATED';
  cardCornerRadiusPx: number;
  orderPageLayout: 'STANDARD' | 'COMPACT_LIST' | 'CARD_GRID';
  profilePageLayout: 'TABS' | 'STACKED';
  paymentPageLayout: 'SPLIT_SUMMARY' | 'LEDGER_FIRST';
  mobileLayout: 'BOTTOM_NAV' | 'COMPACT_BAR';
  welcomeTitleEn: string;
  welcomeTitleHi: string;
  welcomeSubtitleEn: string;
  welcomeSubtitleHi: string;
  defaultEasyMode: boolean;
  sections: ShopkeeperDashboardSectionsConfig;
}

export interface ShopkeeperContactDisplayConfig {
  showContactNumber: boolean;
  showWhatsAppNumber: boolean;
  showOfficeNumber: boolean;
  showSupportNumber: boolean;
  contactName: string;
  contactLabel: string;
  primaryNumber: string;
  whatsappNumber: string;
  officeNumber: string;
  supportNumber: string;
  numberDisplayPattern: NumberDisplayPattern;
  fontSizePx: number;
  fontWeight: '500' | '600' | '700' | '800';
  numberColor: string;
  backgroundColor: string;
  position: 'TOP_BAR' | 'HOME_CARD' | 'SUPPORT_PANEL' | 'FLOATING_BOTTOM';
  alignment: 'LEFT' | 'CENTER' | 'RIGHT';
  showIcon: boolean;
  buttonStyle: 'SOLID' | 'OUTLINE' | 'SUBTLE';
  desktopVisible: boolean;
  mobileVisible: boolean;
  allowClickToCall: boolean;
  allowWhatsAppChat: boolean;
  allowCopyNumber: boolean;
  allowShowContactDetails: boolean;
  supportNoticeEn: string;
  supportNoticeHi: string;
}

export type TermsScopeKey =
  | 'PUBLIC_WEBSITE'
  | 'SHOPKEEPER_REGISTRATION'
  | 'SHOPKEEPER_PORTAL'
  | 'ORDER_PLACEMENT'
  | 'PAYMENT'
  | 'DELIVERY'
  | 'RETURN_POLICY'
  | 'CANCELLATION'
  | 'CREDIT_POLICY'
  | 'PRIVACY_POLICY';

export interface TermsSectionItem {
  id: string;
  heading: string;
  body: string;
  listStyle: 'PARAGRAPH' | 'BULLETS' | 'NUMBERED';
  order: number;
}

export interface ManagedTermsDocument {
  id: string;
  scope: TermsScopeKey;
  titleEn: string;
  titleHi: string;
  status: 'DRAFT' | 'PUBLISHED';
  versionNumber: number;
  requireReacceptance: boolean;
  sections: TermsSectionItem[];
  updatedBy: string;
  updatedAt: string;
  publishedAt?: string;
  publishedBy?: string;
  previousVersions: Array<{
    versionNumber: number;
    publishedAt: string;
    publishedBy: string;
    titleEn: string;
    sections: TermsSectionItem[];
  }>;
}

export interface ManagedTermsAcceptanceRecord {
  id: string;
  userId: string;
  retailerId?: string;
  userName: string;
  scope: TermsScopeKey;
  termsDocId: string;
  versionNumber: number;
  acceptedTitle: string;
  acceptedSnapshotJson: string;
  acceptedAt: string;
  contextRef?: string;
}

export interface DesignerBannerConfig {
  id: string;
  titleEn: string;
  titleHi: string;
  subtitleEn: string;
  subtitleHi?: string;
  desktopImageUrl: string;
  mobileImageUrl?: string;
  buttonText: string;
  buttonLink: string;
  placement: 'HERO_TOP' | 'PROMO_MID' | 'CATALOGUE_TOP' | 'SHOPKEEPER_HOME';
  startDate: string;
  endDate: string;
  isActive: boolean;
  displayOrder: number;
}

export interface DesignerNavItem {
  id: string;
  labelEn: string;
  labelHi: string;
  icon: string;
  href: string;
  visible: boolean;
  mobileVisible: boolean;
  order: number;
  parentId?: string;
  location: 'HEADER' | 'FOOTER';
}

export interface AppAppearanceConfig {
  appName: string;
  appShortName: string;
  appLogoUrl: string;
  splashBgColor: string;
  statusBarThemeColor: string;
  loginThemeBg: string;
  homeThemeBg: string;
  primaryColor: string;
  secondaryColor: string;
  navIconStyle: 'OUTLINE' | 'FILLED' | 'DUOTONE';
  bottomNavStyle: 'SOLID' | 'FLOATING' | 'MINIMAL';
  touchDensity: 'COMFORTABLE' | 'COMPACT';
  showProductCatalogueOnHome: boolean;
  showContactBarInApp: boolean;
  showBannersInApp: boolean;
  mobileWelcomeTaglineEn: string;
  mobileWelcomeTaglineHi: string;
}

export interface DesignerStudioConfig {
  activePresetId: string;
  colors: DesignerColorTheme;
  customPresets: DesignerCustomPreset[];
  typography: DesignerTypography;
  layout: DesignerLayout;
  responsive: DesignerResponsiveSettings;
  homeSections: DesignerHomeSection[];
  productCatalogueDisplay: ProductCatalogueDisplayConfig;
  companyCategoryDisplay: CompanyCategoryDisplayConfig;
  contactControl: ContactInfoControlConfig;
  shopkeeperPortalDesign: ShopkeeperPortalDesignConfig;
  shopkeeperContactDisplay: ShopkeeperContactDisplayConfig;
  banners: DesignerBannerConfig[];
  navigationItems: DesignerNavItem[];
  appAppearance: AppAppearanceConfig;
  homePageBuilder?: HomePageBuilderConfig;
  updatedAt?: string;
  updatedBy?: string;
}

export interface DesignerStudioVersionRecord {
  id: string;
  versionLabel: string;
  publishedAt: string;
  publishedBy: string;
  note: string;
  diffSummary: string[];
  snapshot: DesignerStudioConfig;
}

export interface UserIdChangeHistoryRecord {
  id: string;
  userId: string;
  accountName: string;
  accountRole: string;
  oldUserId: string;
  newUserId: string;
  changedById: string;
  changedByName: string;
  changedByRole: string;
  reason: string;
  notificationChannel: string;
  notificationStatus: string;
  createdAt: string;
}

/**
 * Pure display-only phone number formatter — NEVER mutates the stored phone number.
 */
export function formatDisplayPhoneNumber(
  rawNumber: string,
  pattern: NumberDisplayPattern | 'TEXT'
): string {
  const digits = String(rawNumber || '').replace(/\D/g, '').slice(-10);
  if (!digits) return String(rawNumber || '');
  switch (pattern) {
    case 'RAW':
      return digits;
    case 'SPACED':
      return digits.length === 10 ? `${digits.slice(0, 5)} ${digits.slice(5)}` : digits;
    case 'INDIA_PREFIX':
      return digits.length === 10 ? `+91 ${digits.slice(0, 5)} ${digits.slice(5)}` : `+91 ${digits}`;
    case 'MASKED':
      return digits.length === 10 ? `${digits.slice(0, 5)} XXXXX` : `${digits.slice(0, 4)} XXXX`;
    case 'CALL_US':
      return 'Call Us';
    case 'WHATSAPP_US':
      return 'WhatsApp Us';
    default:
      return String(rawNumber || '');
  }
}

export const BUILTIN_THEME_PRESETS: DesignerCustomPreset[] = [
  {
    id: 'monika-dark-chocolate-luxury',
    name: 'Monika Industries – Dark Chocolate Luxury',
    description: 'Official Monika Industries Dark Chocolate (#3B241B), Warm Beige (#E8D5BD), Soft Ivory (#F6F1E8) & Champagne Gold (#C9A06A) identity',
    isBuiltIn: true,
    colors: {
      primary: '#3B241B',
      secondary: '#5A3828',
      accent: '#C9A06A',
      background: '#F6F1E8',
      headerBg: '#3B241B',
      headerText: '#F6F1E8',
      footerBg: '#291810',
      footerText: '#F6F1E8',
      sidebarBg: '#3B241B',
      sidebarText: '#F6F1E8',
      buttonBg: '#C9A06A',
      buttonText: '#291810',
      textColor: '#29221E',
      headingColor: '#3B241B',
      cardBg: '#FFFFFF',
      borderColor: '#E5D8C8',
      statusSuccess: '#2F6F4E',
      statusWarning: '#C9A06A',
      statusDanger: '#9E3229',
      statusInfo: '#5A3828',
    },
  },
  {
    id: 'emerald-wholesale',
    name: 'Crisp Emerald Wholesale',
    description: 'Fresh FMCG distribution greens on pure neutral canvas',
    isBuiltIn: true,
    colors: {
      primary: '#065F46',
      secondary: '#047857',
      accent: '#D97706',
      background: '#F8FAFC',
      headerBg: '#064E3B',
      headerText: '#FFFFFF',
      footerBg: '#022C22',
      footerText: '#D1FAE5',
      sidebarBg: '#064E3B',
      sidebarText: '#ECFDF5',
      buttonBg: '#047857',
      buttonText: '#FFFFFF',
      textColor: '#1E293B',
      headingColor: '#0F172A',
      cardBg: '#FFFFFF',
      borderColor: '#E2E8F0',
      statusSuccess: '#15803D',
      statusWarning: '#D97706',
      statusDanger: '#DC2626',
      statusInfo: '#0284C7',
    },
  },
  {
    id: 'slate-minimal',
    name: 'Slate Editorial Minimal',
    description: 'High-contrast corporate slate with refined cobalt CTA',
    isBuiltIn: true,
    colors: {
      primary: '#0F172A',
      secondary: '#334155',
      accent: '#2563EB',
      background: '#F8FAFC',
      headerBg: '#FFFFFF',
      headerText: '#0F172A',
      footerBg: '#0F172A',
      footerText: '#CBD5E1',
      sidebarBg: '#1E293B',
      sidebarText: '#F1F5F9',
      buttonBg: '#2563EB',
      buttonText: '#FFFFFF',
      textColor: '#334155',
      headingColor: '#0F172A',
      cardBg: '#FFFFFF',
      borderColor: '#E2E8F0',
      statusSuccess: '#16A34A',
      statusWarning: '#EA580C',
      statusDanger: '#DC2626',
      statusInfo: '#2563EB',
    },
  },
  {
    id: 'saffron-trade',
    name: 'Rajasthan Saffron Trade',
    description: 'Warm industrial amber with deep charcoal authority',
    isBuiltIn: true,
    colors: {
      primary: '#7C2D12',
      secondary: '#9A3412',
      accent: '#EA580C',
      background: '#FFFBF7',
      headerBg: '#1C1917',
      headerText: '#FAFAF9',
      footerBg: '#1C1917',
      footerText: '#D6D3D1',
      sidebarBg: '#292524',
      sidebarText: '#F5F5F4',
      buttonBg: '#C2410C',
      buttonText: '#FFFFFF',
      textColor: '#292524',
      headingColor: '#1C1917',
      cardBg: '#FFFFFF',
      borderColor: '#E7E5E4',
      statusSuccess: '#15803D',
      statusWarning: '#D97706',
      statusDanger: '#B91C1C',
      statusInfo: '#0369A1',
    },
  },
];

export const DEFAULT_MANAGED_TERMS: ManagedTermsDocument[] = [
  {
    id: 'terms-public-website',
    scope: 'PUBLIC_WEBSITE',
    titleEn: 'Public Website Terms of Use',
    titleHi: 'वेबसाइट उपयोग की शर्तें',
    status: 'PUBLISHED',
    versionNumber: 1,
    requireReacceptance: false,
    sections: [
      {
        id: 'ts-1',
        heading: '1. Authorized B2B Information Portal',
        body: 'This website displays Monika Industries FMCG distribution brands and product MRP catalogues for informational purposes. Actual trade billing rates apply strictly to verified shopkeepers after login.',
        listStyle: 'PARAGRAPH',
        order: 0,
      },
      {
        id: 'ts-2',
        heading: '2. Product Availability & MRP',
        body: 'Displayed MRP values are indicative based on latest brand packs. Final GST invoicing is generated via BUSY Enterprises 21.',
        listStyle: 'PARAGRAPH',
        order: 1,
      },
    ],
    updatedBy: 'System Default',
    updatedAt: '2026-11-01T09:00:00Z',
    publishedAt: '2026-11-01T09:00:00Z',
    publishedBy: 'System Default',
    previousVersions: [],
  },
  {
    id: 'terms-shopkeeper-reg',
    scope: 'SHOPKEEPER_REGISTRATION',
    titleEn: 'Shopkeeper Registration & KYC Terms',
    titleHi: 'दुकानदार पंजीकरण एवं KYC शर्तें',
    status: 'PUBLISHED',
    versionNumber: 1,
    requireReacceptance: true,
    sections: [
      {
        id: 'ts-reg-1',
        heading: '1. Genuine Business Verification',
        body: 'All newly registered shopkeepers must submit authentic shop details, village master selection, and valid KYC documents before account activation.',
        listStyle: 'PARAGRAPH',
        order: 0,
      },
      {
        id: 'ts-reg-2',
        heading: '2. Unique User ID Security',
        body: 'Assigned User IDs are unique per business account and cannot be transferred or shared with unauthorized third parties.',
        listStyle: 'PARAGRAPH',
        order: 1,
      },
    ],
    updatedBy: 'System Default',
    updatedAt: '2026-11-01T09:00:00Z',
    publishedAt: '2026-11-01T09:00:00Z',
    publishedBy: 'System Default',
    previousVersions: [],
  },
  {
    id: 'terms-shopkeeper-portal',
    scope: 'SHOPKEEPER_PORTAL',
    titleEn: 'Shopkeeper Portal Usage Policy',
    titleHi: 'दुकानदार पोर्टल उपयोग नीति',
    status: 'PUBLISHED',
    versionNumber: 1,
    requireReacceptance: false,
    sections: [
      {
        id: 'ts-sp-1',
        heading: '1. Authorized Account Usage',
        body: 'Orders placed through your authenticated Monika Industries shopkeeper account are treated as confirmed wholesale purchase requests.',
        listStyle: 'PARAGRAPH',
        order: 0,
      },
    ],
    updatedBy: 'System Default',
    updatedAt: '2026-11-01T09:00:00Z',
    publishedAt: '2026-11-01T09:00:00Z',
    publishedBy: 'System Default',
    previousVersions: [],
  },
  {
    id: 'terms-order-placement',
    scope: 'ORDER_PLACEMENT',
    titleEn: 'Order Placement & Billing Terms',
    titleHi: 'ऑर्डर एवं बिलिंग शर्तें',
    status: 'PUBLISHED',
    versionNumber: 1,
    requireReacceptance: false,
    sections: [
      {
        id: 'ts-ord-1',
        heading: '1. Order Confirmation & Packing',
        body: 'Orders are subject to stock verification during warehouse packing. Shortages or substitutions are recorded transparently before BUSY invoicing.',
        listStyle: 'PARAGRAPH',
        order: 0,
      },
    ],
    updatedBy: 'System Default',
    updatedAt: '2026-11-01T09:00:00Z',
    publishedAt: '2026-11-01T09:00:00Z',
    publishedBy: 'System Default',
    previousVersions: [],
  },
  {
    id: 'terms-payment',
    scope: 'PAYMENT',
    titleEn: 'Payment & Settlement Policy',
    titleHi: 'भुगतान एवं सेटलमेंट नीति',
    status: 'PUBLISHED',
    versionNumber: 1,
    requireReacceptance: false,
    sections: [
      {
        id: 'ts-pay-1',
        heading: '1. Official Payment Channels',
        body: 'Payments must be remitted only to Monika Industries authorized bank accounts, UPI IDs, or verified field representatives with receipt numbers.',
        listStyle: 'PARAGRAPH',
        order: 0,
      },
    ],
    updatedBy: 'System Default',
    updatedAt: '2026-11-01T09:00:00Z',
    publishedAt: '2026-11-01T09:00:00Z',
    publishedBy: 'System Default',
    previousVersions: [],
  },
  {
    id: 'terms-delivery',
    scope: 'DELIVERY',
    titleEn: 'Delivery & Beat Schedule Policy',
    titleHi: 'डिलीवरी एवं रूट नीति',
    status: 'PUBLISHED',
    versionNumber: 1,
    requireReacceptance: false,
    sections: [
      {
        id: 'ts-del-1',
        heading: '1. Delivery Verification',
        body: 'Please inspect sealed cartons at the time of delivery and report any transit discrepancy within 48 hours via the Shopkeeper Support Desk.',
        listStyle: 'PARAGRAPH',
        order: 0,
      },
    ],
    updatedBy: 'System Default',
    updatedAt: '2026-11-01T09:00:00Z',
    publishedAt: '2026-11-01T09:00:00Z',
    publishedBy: 'System Default',
    previousVersions: [],
  },
  {
    id: 'terms-return',
    scope: 'RETURN_POLICY',
    titleEn: 'Damage & Return Policy',
    titleHi: 'क्षति एवं वापसी नीति',
    status: 'PUBLISHED',
    versionNumber: 1,
    requireReacceptance: false,
    sections: [
      {
        id: 'ts-ret-1',
        heading: '1. Claim Window',
        body: 'Damage or near-expiry return claims must follow company manufacturer policy and be logged within 48 hours of receipt with photo proof.',
        listStyle: 'PARAGRAPH',
        order: 0,
      },
    ],
    updatedBy: 'System Default',
    updatedAt: '2026-11-01T09:00:00Z',
    publishedAt: '2026-11-01T09:00:00Z',
    publishedBy: 'System Default',
    previousVersions: [],
  },
  {
    id: 'terms-cancellation',
    scope: 'CANCELLATION',
    titleEn: 'Order Cancellation Policy',
    titleHi: 'ऑर्डर रद्दीकरण नीति',
    status: 'PUBLISHED',
    versionNumber: 1,
    requireReacceptance: false,
    sections: [
      {
        id: 'ts-can-1',
        heading: '1. Pre-Billing Cancellations',
        body: 'Orders may be cancelled prior to BUSY invoice generation by contacting the Billing Desk.',
        listStyle: 'PARAGRAPH',
        order: 0,
      },
    ],
    updatedBy: 'System Default',
    updatedAt: '2026-11-01T09:00:00Z',
    publishedAt: '2026-11-01T09:00:00Z',
    publishedBy: 'System Default',
    previousVersions: [],
  },
  {
    id: 'terms-credit',
    scope: 'CREDIT_POLICY',
    titleEn: 'Wholesale Credit Policy',
    titleHi: 'होलसेल क्रेडिट नीति',
    status: 'PUBLISHED',
    versionNumber: 1,
    requireReacceptance: false,
    sections: [
      {
        id: 'ts-crd-1',
        heading: '1. Credit Limits & Overdue Controls',
        body: 'Credit limits and due days are managed exclusively by Monika Industries Admin & Accounts based on BUSY ledger history.',
        listStyle: 'PARAGRAPH',
        order: 0,
      },
    ],
    updatedBy: 'System Default',
    updatedAt: '2026-11-01T09:00:00Z',
    publishedAt: '2026-11-01T09:00:00Z',
    publishedBy: 'System Default',
    previousVersions: [],
  },
  {
    id: 'terms-privacy',
    scope: 'PRIVACY_POLICY',
    titleEn: 'Privacy & Data Protection Policy',
    titleHi: 'गोपनीयता एवं डेटा सुरक्षा नीति',
    status: 'PUBLISHED',
    versionNumber: 1,
    requireReacceptance: false,
    sections: [
      {
        id: 'ts-prv-1',
        heading: '1. Business Data Confidentiality',
        body: 'Shopkeeper KYC documents, GST details, and order ledgers are encrypted and used strictly for B2B wholesale billing, dispatch, and statutory compliance.',
        listStyle: 'PARAGRAPH',
        order: 0,
      },
    ],
    updatedBy: 'System Default',
    updatedAt: '2026-11-01T09:00:00Z',
    publishedAt: '2026-11-01T09:00:00Z',
    publishedBy: 'System Default',
    previousVersions: [],
  },
];

export const DEFAULT_DESIGNER_STUDIO_CONFIG: DesignerStudioConfig = {
  activePresetId: 'monika-dark-chocolate-luxury',
  colors: { ...BUILTIN_THEME_PRESETS[0].colors },
  customPresets: [],
  typography: {
    fontFamily: 'Plus Jakarta Sans',
    headingFont: 'Playfair Display',
    bodyFont: 'Plus Jakarta Sans',
    baseFontSizePx: 15,
    headingSizeScale: 'BALANCED',
    textWeight: '400',
    lineHeight: 1.6,
    letterSpacingEm: 0,
  },
  layout: {
    headerHeightPx: 68,
    logoSizePx: 40,
    logoPosition: 'LEFT',
    sidebarPosition: 'LEFT',
    contentWidth: 'STANDARD',
    cardStyle: 'FLAT_BORDER',
    borderRadiusPx: 12,
    buttonStyle: 'SOLID',
    gridLayout: 'STANDARD',
    productCardLayout: 'VERTICAL',
    sectionSpacingPx: 48,
  },
  responsive: {
    desktopGridCols: 4,
    tabletGridCols: 2,
    mobileGridCols: 1,
    desktopHeroHeightPx: 460,
    tabletHeroHeightPx: 380,
    mobileHeroHeightPx: 300,
    mobileCompactHeader: true,
    mobileStickyBottomBar: true,
  },
  homeSections: [
    { id: 'sec-header', type: 'HEADER', label: 'Header & Top Bar', titleEn: 'Monika Industries', titleHi: 'मोनिका इंडस्ट्रीज', visible: true, order: 0 },
    { id: 'sec-logo', type: 'LOGO', label: 'Brand Logo Lockup', titleEn: 'Monika Industries', titleHi: 'मोनिका इंडस्ट्रीज', visible: true, order: 1 },
    { id: 'sec-nav', type: 'NAV_MENU', label: 'Navigation Menu', titleEn: 'Primary Navigation', titleHi: 'मुख्य नेविगेशन', visible: true, order: 2 },
    {
      id: 'sec-hero',
      type: 'HERO_BANNER',
      label: 'Hero Banner',
      titleEn: 'Trusted FMCG Distributor & Paper Cup Manufacturer',
      titleHi: 'विश्वसनीय FMCG वितरक एवं पेपर कप निर्माता',
      subtitleEn: 'Serving retail shops across Sojat City & Pali District with genuine branded products and fast route delivery.',
      subtitleHi: 'सोजत सिटी व पाली जिले के दुकानदारों के लिए असली ब्रांडेड उत्पाद और समय पर डिलीवरी।',
      ctaLabelEn: 'Shopkeeper Login',
      ctaLabelHi: 'दुकानदार लॉगिन',
      ctaTarget: '#login',
      backgroundStyle: 'DARK',
      visible: true,
      order: 3,
    },
    {
      id: 'sec-promo',
      type: 'PROMO_BANNER',
      label: 'Promotional Banner',
      titleEn: 'Seasonal Wholesale Trade Schemes',
      titleHi: 'मौसमी होलसेल ट्रेड स्कीम्स',
      subtitleEn: 'Check active festival discounts, slab offers, and direct company schemes.',
      subtitleHi: 'वर्तमान त्योहार छूट, स्लैब ऑफर और सीधी कंपनी स्कीम देखें।',
      backgroundStyle: 'BRAND',
      visible: true,
      order: 4,
    },
    {
      id: 'sec-companies',
      type: 'COMPANY_LIST',
      label: 'Company List & Partner Brands',
      titleEn: 'Authorized Partner Companies',
      titleHi: 'अधिकृत पार्टनर कंपनियाँ',
      subtitleEn: 'Click any brand to explore its complete wholesale product catalogue.',
      subtitleHi: 'किसी भी कंपनी पर क्लिक कर उसके सभी उत्पाद देखें।',
      maxItems: 14,
      visible: true,
      order: 5,
    },
    {
      id: 'sec-company-cats',
      type: 'COMPANY_CATEGORIES',
      label: 'Company-wise Product Catalogue',
      titleEn: 'Company-wise Product Catalogue',
      titleHi: 'कंपनी-वार उत्पाद कैटलॉग',
      subtitleEn: 'Browse MRP & pack details by brand — no login required.',
      subtitleHi: 'बिना लॉगिन के ब्रांड अनुसार उत्पाद व MRP देखें।',
      maxItems: 12,
      visible: true,
      order: 6,
    },
    { id: 'sec-featured', type: 'FEATURED_PRODUCTS', label: 'Featured Products', titleEn: 'Featured Wholesale Products', titleHi: 'प्रमुख होलसेल उत्पाद', maxItems: 8, visible: true, order: 7 },
    { id: 'sec-popular', type: 'POPULAR_PRODUCTS', label: 'Popular Products', titleEn: 'Popular Products', titleHi: 'लोकप्रिय उत्पाद', maxItems: 8, visible: true, order: 8 },
    { id: 'sec-new-arrivals', type: 'NEW_ARRIVALS', label: 'New Arrivals', titleEn: 'New Arrivals & Fresh Stock', titleHi: 'नए उत्पाद', maxItems: 6, visible: true, order: 9 },
    { id: 'sec-categories', type: 'PRODUCT_CATEGORIES', label: 'Product Categories', titleEn: 'Product Categories', titleHi: 'उत्पाद श्रेणियाँ', maxItems: 8, visible: true, order: 10 },
    {
      id: 'sec-about',
      type: 'ABOUT_MONIKA',
      label: 'About Monika Industries',
      titleEn: 'About Monika Industries',
      titleHi: 'मोनिका इंडस्ट्रीज के बारे में',
      bodyTextEn: 'Monika Industries is Sojat City’s dedicated B2B FMCG wholesale distribution house and food-grade paper cup manufacturing unit, backed by transparent BUSY billing and dependable beat-wise delivery.',
      bodyTextHi: 'मोनिका इंडस्ट्रीज सोजत सिटी का प्रमुख B2B FMCG थोक वितरण केंद्र एवं फूड-ग्रेड पेपर कप निर्माण संस्थान है।',
      visible: true,
      order: 11,
    },
    { id: 'sec-catalogues', type: 'CATALOGUE_PDFS', label: 'Downloadable Catalogues', titleEn: 'Official Product Catalogues', titleHi: 'आधिकारिक कैटलॉग PDF', visible: true, order: 12 },
    { id: 'sec-contact', type: 'CONTACT_SECTION', label: 'Contact Section & Enquiry', titleEn: 'Contact Monika Industries', titleHi: 'मोनिका इंडस्ट्रीज से संपर्क करें', visible: true, order: 13 },
    { id: 'sec-whatsapp', type: 'WHATSAPP_CONTACT', label: 'WhatsApp Contact Strip', titleEn: 'WhatsApp Order Desk', titleHi: 'व्हाट्सएप ऑर्डर डेस्क', visible: true, order: 14 },
    { id: 'sec-phone', type: 'PHONE_CONTACT', label: 'Phone Contact Card', titleEn: 'Wholesale Helpline', titleHi: 'थोक हेल्पलाइन', visible: true, order: 15 },
    { id: 'sec-address', type: 'ADDRESS_BLOCK', label: 'Business Address', titleEn: 'Office & Warehouse Address', titleHi: 'कार्यालय एवं गोदाम पता', visible: true, order: 16 },
    { id: 'sec-timings', type: 'BUSINESS_TIMINGS', label: 'Business Timings', titleEn: 'Business Working Hours', titleHi: 'कार्य समय', visible: true, order: 17 },
    { id: 'sec-terms', type: 'TERMS_LINK_SECTION', label: 'Terms & Conditions Link', titleEn: 'Terms & Conditions', titleHi: 'नियम एवं शर्तें', visible: true, order: 18 },
    { id: 'sec-privacy', type: 'PRIVACY_LINK_SECTION', label: 'Privacy Policy Link', titleEn: 'Privacy Policy', titleHi: 'गोपनीयता नीति', visible: true, order: 19 },
    { id: 'sec-footer', type: 'FOOTER', label: 'Website Footer', titleEn: 'Monika Industries · Sojat City, Rajasthan', titleHi: 'मोनिका इंडस्ट्रीज · सोजत सिटी, राजस्थान', visible: true, order: 20 },
  ],
  productCatalogueDisplay: {
    defaultView: 'GRID',
    showCompanyName: true,
    showCompanyLogo: true,
    showProductImage: true,
    showProductName: true,
    showProductDetails: true,
    showProductDescription: true,
    showProductCategory: true,
    showMrp: true,
    showSizeWeight: true,
    showPackagingInfo: true,
    showProductHighlights: true,
    allowPublicSellingRate: false,
    allowPublicStockQty: false,
    showQuickViewButton: true,
    showSearchBar: true,
    imageAspect: 'SQUARE',
    imagePosition: 'TOP',
    productNameSizePx: 14,
    cardBgColor: '#FFFFFF',
    cardBorderColor: '#E5D8C8',
    desktopGridCols: 4,
    mobileLayout: 'TWO_COL',
    showCategoryBadge: true,
    showCompanyLabel: true,
    itemsPerPage: 24,
  },
  companyCategoryDisplay: {
    companyDisplayMode: 'SLIDING_CAROUSEL',
    showCompanyLogos: true,
    showProductCounts: true,
    categoryCardStyle: 'PHOTO_CARD',
    companyOverrides: [],
    categoryOverrides: [],
  },
  contactControl: {
    fields: [
      { key: 'BUSINESS_NAME', label: 'Business Name', value: 'Monika Industries', visible: true, locations: ['WEBSITE_HEADER', 'PUBLIC_HOME', 'CONTACT_PAGE', 'FOOTER', 'ABOUT_SECTION'], order: 0, displayFormat: 'TEXT', desktopVisible: true, mobileVisible: true },
      { key: 'CONTACT_PERSON', label: 'Contact Person', value: 'Wholesale Trade Desk', visible: true, locations: ['CONTACT_PAGE', 'SHOPKEEPER_DASHBOARD'], order: 1, displayFormat: 'TEXT', desktopVisible: true, mobileVisible: true },
      { key: 'OWNER_NAME', label: 'Proprietor / Management', value: 'Monika Industries Management', visible: false, locations: ['ABOUT_SECTION'], order: 2, displayFormat: 'TEXT', desktopVisible: true, mobileVisible: true },
      { key: 'PRIMARY_MOBILE', label: 'Primary Office Mobile', value: '9649094777', visible: true, locations: ['PUBLIC_HOME', 'CONTACT_PAGE', 'FOOTER', 'SHOPKEEPER_HOME', 'MOBILE_APP_HOME'], order: 3, displayFormat: 'INDIA_PREFIX', desktopVisible: true, mobileVisible: true },
      { key: 'SECONDARY_MOBILE', label: 'Secondary Mobile', value: '9829011223', visible: false, locations: ['SHOPKEEPER_DASHBOARD'], order: 4, displayFormat: 'SPACED', desktopVisible: true, mobileVisible: false },
      { key: 'WHATSAPP_NUMBER', label: 'WhatsApp Desk', value: '9649094777', visible: true, locations: ['WEBSITE_HEADER', 'PUBLIC_HOME', 'CONTACT_PAGE', 'SHOPKEEPER_HOME', 'MOBILE_APP_HOME'], order: 5, displayFormat: 'INDIA_PREFIX', desktopVisible: true, mobileVisible: true },
      { key: 'OFFICE_NUMBER', label: 'Billing Desk Number', value: '9649094777', visible: true, locations: ['FOOTER', 'CONTACT_PAGE', 'SHOPKEEPER_DASHBOARD'], order: 6, displayFormat: 'SPACED', desktopVisible: true, mobileVisible: true },
      { key: 'EMAIL', label: 'Official Email', value: 'care@monikaindustries.in', visible: true, locations: ['CONTACT_PAGE', 'FOOTER', 'SHOPKEEPER_DASHBOARD'], order: 7, displayFormat: 'TEXT', desktopVisible: true, mobileVisible: true },
      { key: 'BUSINESS_ADDRESS', label: 'Office & Warehouse Address', value: 'RIICO Industrial Area, Sojat City, Dist. Pali, Rajasthan 306104', visible: true, locations: ['CONTACT_PAGE', 'FOOTER', 'ABOUT_SECTION'], order: 8, displayFormat: 'TEXT', desktopVisible: true, mobileVisible: true },
      { key: 'GOOGLE_MAPS_LINK', label: 'Google Maps Directions', value: 'https://maps.google.com/?q=Sojat+City+Rajasthan', visible: true, locations: ['CONTACT_PAGE'], order: 9, displayFormat: 'TEXT', desktopVisible: true, mobileVisible: true },
      { key: 'BUSINESS_HOURS', label: 'Business Hours', value: 'Mon – Sat · 9:00 AM to 7:00 PM', visible: true, locations: ['PUBLIC_HOME', 'CONTACT_PAGE', 'FOOTER', 'SHOPKEEPER_HOME'], order: 10, displayFormat: 'TEXT', desktopVisible: true, mobileVisible: true },
    ],
    showEnquiryForm: true,
    customSupportNoteEn: 'Wholesale trade enquiries answered Mon–Sat, 9:00 AM – 7:00 PM.',
    customSupportNoteHi: 'थोक व्यापार सहायता: सोमवार–शनिवार, सुबह 9:00 से शाम 7:00 बजे तक।',
  },
  shopkeeperPortalDesign: {
    loginThemeBg: '#3B241B',
    dashboardBg: '#F6F1E8',
    headerBgColor: '#3B241B',
    headerTextColor: '#F6F1E8',
    sidebarBgColor: '#291810',
    accentColor: '#C9A06A',
    buttonBgColor: '#3B241B',
    buttonTextColor: '#FFFFFF',
    fontFamily: 'Plus Jakarta Sans',
    cardStyle: 'FLAT_BORDER',
    cardCornerRadiusPx: 14,
    orderPageLayout: 'STANDARD',
    profilePageLayout: 'TABS',
    paymentPageLayout: 'SPLIT_SUMMARY',
    mobileLayout: 'BOTTOM_NAV',
    welcomeTitleEn: 'Welcome to Monika Industries B2B Desk',
    welcomeTitleHi: 'मोनिका इंडस्ट्रीज B2B पोर्टल में आपका स्वागत है',
    welcomeSubtitleEn: 'Order genuine FMCG stock directly from Sojat City with instant dispatch tracking.',
    welcomeSubtitleHi: 'सोजत सिटी से सीधे असली FMCG स्टॉक ऑर्डर करें और लाइव डिलीवरी ट्रैक करें।',
    defaultEasyMode: false,
    sections: {
      welcomeSection: true,
      shopProfile: true,
      orderSummary: true,
      pendingOrders: true,
      deliveredOrders: true,
      outstanding: true,
      paymentHistory: true,
      productCatalogue: true,
      companyCategories: true,
      offers: true,
      notifications: true,
      contactSupport: true,
      termsAndConditions: true,
    },
  },
  shopkeeperContactDisplay: {
    showContactNumber: true,
    showWhatsAppNumber: true,
    showOfficeNumber: true,
    showSupportNumber: true,
    contactName: 'Monika Industries Support Desk',
    contactLabel: 'Wholesale Helpdesk',
    primaryNumber: '9649094777',
    whatsappNumber: '9649094777',
    officeNumber: '9649094777',
    supportNumber: '9829011223',
    numberDisplayPattern: 'INDIA_PREFIX',
    fontSizePx: 14,
    fontWeight: '700',
    numberColor: '#3B241B',
    backgroundColor: '#EEE5DA',
    position: 'HOME_CARD',
    alignment: 'LEFT',
    showIcon: true,
    buttonStyle: 'SOLID',
    desktopVisible: true,
    mobileVisible: true,
    allowClickToCall: true,
    allowWhatsAppChat: true,
    allowCopyNumber: true,
    allowShowContactDetails: true,
    supportNoticeEn: 'For urgent invoice, delivery or account unlock assistance, contact the authorized Billing Desk.',
    supportNoticeHi: 'बिल, डिलीवरी या खाता अनलॉक सहायता हेतु अधिकृत बिलिंग डेस्क से संपर्क करें।',
  },
  banners: [
    {
      id: 'bn-default-1',
      titleEn: 'Monika Industries Wholesale Trade Festival',
      titleHi: 'मोनिका इंडस्ट्रीज होलसेल ट्रेड फेस्टिवल',
      subtitleEn: 'Authorized FMCG distributor for Britannia, Nestlé, Everest, Cadbury, Bambino, Paper Boat & more.',
      subtitleHi: 'ब्रिटानिया, नेस्ले, एवरेस्ट, कैडबरी, बैम्बिनो व अन्य प्रमुख ब्रांड्स के अधिकृत वितरक।',
      desktopImageUrl: '',
      mobileImageUrl: '',
      buttonText: 'Explore Companies',
      buttonLink: '#companies',
      placement: 'HERO_TOP',
      startDate: '2026-01-01',
      endDate: '2027-12-31',
      isActive: true,
      displayOrder: 0,
    },
  ],
  navigationItems: [
    { id: 'nav-companies', labelEn: 'Companies', labelHi: 'कंपनियाँ', icon: 'Building2', href: '#companies', visible: true, mobileVisible: true, order: 0, location: 'HEADER' },
    { id: 'nav-catalogue', labelEn: 'Catalogue', labelHi: 'कैटलॉग', icon: 'ShoppingBag', href: '#catalogue', visible: true, mobileVisible: true, order: 1, location: 'HEADER' },
    { id: 'nav-categories', labelEn: 'Categories', labelHi: 'श्रेणियाँ', icon: 'LayoutGrid', href: '#categories', visible: true, mobileVisible: true, order: 2, location: 'HEADER' },
    { id: 'nav-about', labelEn: 'About', labelHi: 'हमारे बारे में', icon: 'Info', href: '#about', visible: true, mobileVisible: true, order: 3, location: 'HEADER' },
    { id: 'nav-contact', labelEn: 'Contact', labelHi: 'संपर्क', icon: 'Phone', href: '#contact', visible: true, mobileVisible: true, order: 4, location: 'HEADER' },
  ],
  appAppearance: {
    appName: 'Monika Industries ERP',
    appShortName: 'Monika B2B',
    appLogoUrl: '/icon.svg',
    splashBgColor: '#3B241B',
    statusBarThemeColor: '#291810',
    loginThemeBg: '#F6F1E8',
    homeThemeBg: '#F6F1E8',
    primaryColor: '#3B241B',
    secondaryColor: '#C9A06A',
    navIconStyle: 'OUTLINE',
    bottomNavStyle: 'SOLID',
    touchDensity: 'COMFORTABLE',
    showProductCatalogueOnHome: true,
    showContactBarInApp: true,
    showBannersInApp: true,
    mobileWelcomeTaglineEn: 'Fast wholesale ordering for verified retailers',
    mobileWelcomeTaglineHi: 'सत्यापित दुकानदारों के लिए त्वरित थोक ऑर्डरिंग',
  },
};

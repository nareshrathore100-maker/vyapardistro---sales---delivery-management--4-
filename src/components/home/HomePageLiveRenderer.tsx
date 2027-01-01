import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BadgePercent,
  Bell,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Factory,
  FileText,
  Handshake,
  Headphones,
  Home,
  Layers,
  LogIn,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  Package,
  Phone,
  Search,
  Send,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Store,
  Tag,
  Truck,
  User,
  X,
} from 'lucide-react';
import luxuryHeroImg from '../../assets/images/monika_luxury_hero_1798719724866.jpg';
import disposableMfgImg from '../../assets/images/monika_disposable_mfg_1798719723466.jpg';
import schemesBannerImg from '../../assets/images/monika_schemes_banner_1798719726322.jpg';
import categoriesEditorialImg from '../../assets/images/monika_categories_editorial_1798719726878.jpg';
import {
  DEFAULT_HOME_PAGE_SERVICE_STRIP,
  DEFAULT_WHY_CHOOSE_ITEMS,
  type ContactDisplayPlacement,
  type HomePageContactField,
  type HomePageSectionBlock,
  type HomePageServiceStripItem,
  type HomePageWhyChooseItem,
  type PublicResolvedHomeCompany,
  type PublicResolvedHomePagePayload,
  type PublicResolvedHomeProduct,
} from '../../types/homePageBuilder';

export interface HomePageLiveRendererProps {
  payload: PublicResolvedHomePagePayload;
  /** Preview mode inside Designer Manager Home Page Builder */
  editorMode?: boolean;
  viewportMode?: 'DESKTOP' | 'TABLET' | 'MOBILE';
  selectedSectionId?: string | null;
  onSelectSection?: (sectionId: string) => void;
  /** Live public site interactive hooks */
  onOpenLogin?: () => void;
  onOpenRegister?: () => void;
  onSelectProduct?: (product: PublicResolvedHomeProduct) => void;
  legalLinks?: Array<{ id: string; title: string; onClick: () => void }>;
  onSubmitEnquiry?: (data: {
    name: string;
    shopName: string;
    phone: string;
    city: string;
    message: string;
  }) => Promise<{ ok: boolean; msg: string }>;
}

function getContentWidthClass(
  w: PublicResolvedHomePagePayload['config']['theme']['layout']['contentWidth']
): string {
  switch (w) {
    case 'NARROW':
      return 'max-w-4xl';
    case 'WIDE':
      return 'max-w-[1440px]';
    case 'FULL':
      return 'max-w-full';
    default:
      return 'max-w-7xl';
  }
}

function getButtonRadius(shape: 'SHARP' | 'ROUNDED' | 'PILL', cardRadiusPx: number): string {
  if (shape === 'SHARP') return '4px';
  if (shape === 'PILL') return '9999px';
  return `${Math.min(14, Math.max(6, cardRadiusPx))}px`;
}

function getPaddingClass(mode: HomePageSectionBlock['paddingMode']): string {
  if (mode === 'SM') return 'py-7';
  if (mode === 'LG') return 'py-14 sm:py-16';
  return 'py-10 sm:py-12';
}

function getAlignClasses(align: 'LEFT' | 'CENTER' | 'RIGHT'): { text: string; flex: string } {
  if (align === 'CENTER') return { text: 'text-center', flex: 'justify-center items-center' };
  if (align === 'RIGHT') return { text: 'text-right', flex: 'justify-end items-end' };
  return { text: 'text-left', flex: 'justify-start items-start' };
}

function getImageRatioClass(ratio: PublicResolvedHomeCompany['imageRatio']): string {
  if (ratio === '4:3') return 'aspect-[4/3]';
  if (ratio === '16:9') return 'aspect-video';
  if (ratio === '3:4') return 'aspect-[3/4]';
  return 'aspect-square';
}

function getGridColsClass(
  cols: number,
  isMobile: boolean,
  isTablet: boolean,
  mobileCols: 1 | 2
): string {
  if (isMobile) return mobileCols === 1 ? 'grid-cols-1' : 'grid-cols-2';
  if (isTablet) return cols >= 3 ? 'grid-cols-2' : `grid-cols-${cols}`;
  if (cols === 2) return 'grid-cols-1 sm:grid-cols-2';
  if (cols === 3) return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';
  if (cols === 5) return 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5';
  return 'grid-cols-2 sm:grid-cols-2 lg:grid-cols-4';
}

function getGapClass(spacing: PublicResolvedHomeCompany['cardSpacing']): string {
  if (spacing === 'TIGHT') return 'gap-2.5';
  if (spacing === 'RELAXED') return 'gap-6';
  return 'gap-4';
}

function getShadowClass(shadow: PublicResolvedHomeCompany['shadow']): string {
  if (shadow === 'MD') return 'shadow-md';
  if (shadow === 'SM') return 'shadow-xs';
  return '';
}

function getContactIcon(key: HomePageContactField['key']): React.ReactNode {
  switch (key) {
    case 'mobileNumber':
      return <Phone className="w-3.5 h-3.5 shrink-0" />;
    case 'whatsappNumber':
      return <MessageCircle className="w-3.5 h-3.5 shrink-0" />;
    case 'email':
      return <Mail className="w-3.5 h-3.5 shrink-0" />;
    case 'address':
      return <MapPin className="w-3.5 h-3.5 shrink-0" />;
    case 'businessHours':
      return <Clock className="w-3.5 h-3.5 shrink-0" />;
    default:
      return <Building2 className="w-3.5 h-3.5 shrink-0" />;
  }
}

function getServiceIcon(icon: HomePageServiceStripItem['icon']): React.ReactNode {
  switch (icon) {
    case 'SHIELD':
      return <ShieldCheck className="w-5 h-5" />;
    case 'LAYERS':
      return <Layers className="w-5 h-5" />;
    case 'HEADSET':
      return <Headphones className="w-5 h-5" />;
    case 'AWARD':
      return <Award className="w-5 h-5" />;
    case 'SPARKLES':
      return <Sparkles className="w-5 h-5" />;
    default:
      return <Truck className="w-5 h-5" />;
  }
}

function getWhyChooseIcon(icon: HomePageWhyChooseItem['icon']): React.ReactNode {
  switch (icon) {
    case 'FACTORY':
      return <Factory className="w-5 h-5" />;
    case 'SHIELD_CHECK':
      return <ShieldCheck className="w-5 h-5" />;
    case 'TRUCK':
      return <Truck className="w-5 h-5" />;
    case 'HANDSHAKE':
      return <Handshake className="w-5 h-5" />;
    case 'BADGE_PERCENT':
      return <BadgePercent className="w-5 h-5" />;
    default:
      return <Clock className="w-5 h-5" />;
  }
}

type FeaturedTabKey = 'bestsellers' | 'newArrivals' | 'offers' | 'corporatePack';

export const HomePageLiveRenderer: React.FC<HomePageLiveRendererProps> = ({
  payload,
  editorMode = false,
  viewportMode = 'DESKTOP',
  selectedSectionId,
  onSelectSection,
  onOpenLogin,
  onOpenRegister,
  onSelectProduct,
  legalLinks = [],
  onSubmitEnquiry,
}) => {
  const { config, companies, featuredProducts, categories } = payload;
  const disposableProducts = payload.disposableProducts || [];
  const activeSchemes = payload.activeSchemes || [];
  const featuredTabs = payload.featuredTabs || {
    bestsellers: featuredProducts,
    newArrivals: featuredProducts,
    offers: [],
    corporatePack: disposableProducts,
  };

  const { colors, fonts, layout } = config.theme;
  const isMobile = viewportMode === 'MOBILE';
  const isTablet = viewportMode === 'TABLET';

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeNavHref, setActiveNavHref] = useState<string>('#top');
  const [activeCompanyFilter, setActiveCompanyFilter] = useState<string>('ALL');
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<string>('ALL');
  const [activeFeaturedTab, setActiveFeaturedTab] = useState<FeaturedTabKey>('bestsellers');
  const [featuredVisibleCount, setFeaturedVisibleCount] = useState<number>(8);
  const [expandedCompanies, setExpandedCompanies] = useState<Record<string, boolean>>({});
  const [promoIndex, setPromoIndex] = useState(0);
  const [heroBannerIndex, setHeroBannerIndex] = useState(0);
  const [quickProduct, setQuickProduct] = useState<PublicResolvedHomeProduct | null>(null);
  const [mobileBottomTab, setMobileBottomTab] = useState<'home' | 'products' | 'orders' | 'notifications' | 'account'>('home');
  const [enquiry, setEnquiry] = useState({
    name: '',
    shopName: '',
    phone: '',
    city: 'Sojat City',
    message: '',
  });
  const [enquiryBusy, setEnquiryBusy] = useState(false);
  const [enquiryStatus, setEnquiryStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  const sliderRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const brandCarouselRef = useRef<HTMLDivElement | null>(null);

  const heroBanners = useMemo(
    () =>
      (config.banners || [])
        .filter((b) => b.enabled && b.placement === 'HERO')
        .sort((a, b) => a.order - b.order),
    [config.banners]
  );
  const promoBanners = useMemo(
    () =>
      (config.banners || [])
        .filter((b) => b.enabled && b.placement === 'PROMO')
        .sort((a, b) => a.order - b.order),
    [config.banners]
  );

  useEffect(() => {
    if (heroBanners.length <= 1) return;
    const current = heroBanners[heroBannerIndex % heroBanners.length];
    const ms = Math.max(2000, (current?.durationSeconds || 5) * 1000);
    const id = setTimeout(() => setHeroBannerIndex((i) => (i + 1) % heroBanners.length), ms);
    return () => clearTimeout(id);
  }, [heroBanners, heroBannerIndex]);

  useEffect(() => {
    if (promoBanners.length <= 1) return;
    const current = promoBanners[promoIndex % promoBanners.length];
    const ms = Math.max(2000, (current?.durationSeconds || 5) * 1000);
    const id = setTimeout(() => setPromoIndex((i) => (i + 1) % promoBanners.length), ms);
    return () => clearTimeout(id);
  }, [promoBanners, promoIndex]);

  const orderedSections = useMemo(
    () => [...(config.sections || [])].filter((s) => s.visible).sort((a, b) => a.order - b.order),
    [config.sections]
  );

  const headerSection = orderedSections.find((s) => s.kind === 'HEADER');
  const logoSection = orderedSections.find((s) => s.kind === 'LOGO');
  const navSection = orderedSections.find((s) => s.kind === 'NAVIGATION');
  const showHeader = Boolean(headerSection);

  const visibleNavLinks = useMemo(
    () => (config.header.navLinks || []).filter((n) => n.visible).sort((a, b) => a.order - b.order),
    [config.header.navLinks]
  );

  const serviceStripItems = useMemo(
    () =>
      (config.serviceStrip && config.serviceStrip.length > 0
        ? config.serviceStrip
        : DEFAULT_HOME_PAGE_SERVICE_STRIP
      ).filter((s) => s.visible),
    [config.serviceStrip]
  );

  const whyChooseItems = useMemo(
    () =>
      [...(config.whyChooseItems && config.whyChooseItems.length > 0
        ? config.whyChooseItems
        : DEFAULT_WHY_CHOOSE_ITEMS
      )]
        .filter((w) => w.visible)
        .sort((a, b) => a.order - b.order),
    [config.whyChooseItems]
  );

  const allResolvedProducts = useMemo(
    () => companies.flatMap((c) => c.products),
    [companies]
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return allResolvedProducts
      .filter((p) =>
        `${p.name || ''} ${p.companyName || ''} ${p.category || ''} ${p.productCode || ''}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 12);
  }, [searchQuery, allResolvedProducts]);

  const getContacts = (place: ContactDisplayPlacement) =>
    (config.contactFields || []).filter((f) => {
      if (!f.visible) return false;
      if (isMobile && !f.mobileVisible) return false;
      if (!isMobile && !f.desktopVisible) return false;
      if (place === 'CONTACT' || place === 'FOOTER') {
        return f.location === place || f.location === 'CONTACT_AND_FOOTER';
      }
      return f.location === place;
    });

  const primaryPhone = useMemo(() => {
    const f = (config.contactFields || []).find(
      (cf) => cf.visible && (cf.key === 'mobileNumber' || cf.key === 'whatsappNumber')
    );
    return f?.value || '+91 96490 94777';
  }, [config.contactFields]);

  const whatsappDigits = useMemo(() => {
    const f = (config.contactFields || []).find((cf) => cf.visible && cf.key === 'whatsappNumber');
    const digits = String(f?.value || primaryPhone).replace(/\D/g, '');
    return digits.length === 10 ? `91${digits}` : digits || '919649094777';
  }, [config.contactFields, primaryPhone]);

  const addressField = useMemo(
    () => (config.contactFields || []).find((cf) => cf.visible && cf.key === 'address'),
    [config.contactFields]
  );

  const btnRadius = getButtonRadius(layout.buttonShape, layout.cardRadiusPx);
  const containerCls = `${getContentWidthClass(layout.contentWidth)} mx-auto px-4 sm:px-6`;

  const openProductDetail = (p: PublicResolvedHomeProduct) => {
    if (onSelectProduct && !editorMode) {
      onSelectProduct(p);
    } else {
      setQuickProduct(p);
    }
  };

  const jumpToCompany = (companyKey: string) => {
    setActiveCompanyFilter(companyKey);
    if (!editorMode) {
      const el = document.getElementById('company-products');
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const scrollBrandCarousel = (dir: -1 | 1) => {
    brandCarouselRef.current?.scrollBy({ left: dir * 320, behavior: 'smooth' });
  };

  const handleEnquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editorMode) {
      setEnquiryStatus({ ok: true, msg: 'Preview mode: Enquiry form submission verified.' });
      return;
    }
    if (!enquiry.name.trim() || !enquiry.phone.trim()) {
      setEnquiryStatus({ ok: false, msg: 'Please enter your name and mobile number.' });
      return;
    }
    if (!onSubmitEnquiry) {
      setEnquiryStatus({ ok: true, msg: 'Thank you! Your enquiry has been recorded.' });
      return;
    }
    setEnquiryBusy(true);
    const res = await onSubmitEnquiry(enquiry);
    setEnquiryBusy(false);
    setEnquiryStatus(res);
    if (res.ok) setEnquiry({ name: '', shopName: '', phone: '', city: 'Sojat City', message: '' });
  };

  const sectionWrapperProps = (sec: HomePageSectionBlock) => {
    if (!editorMode) return {};
    const isSel = selectedSectionId === sec.id;
    return {
      onClick: (e: React.MouseEvent) => {
        e.stopPropagation();
        onSelectSection?.(sec.id);
      },
      className: `relative cursor-pointer transition-shadow ${
        isSel
          ? 'ring-2 ring-inset ring-[#C9A06A] z-10'
          : 'hover:ring-1 hover:ring-inset hover:ring-[#C9A06A]/65'
      }`,
    };
  };

  const renderSectionEditBadge = (sec: HomePageSectionBlock) => {
    if (!editorMode) return null;
    const isSel = selectedSectionId === sec.id;
    return (
      <div
        className={`absolute top-2 right-2 z-20 px-2.5 py-0.5 text-[10px] font-mono font-bold tracking-wide pointer-events-none ${
          isSel ? 'bg-[#C9A06A] text-[#291810]' : 'bg-[#291810]/85 text-[#F6F1E8]'
        }`}
        style={{ borderRadius: '4px' }}
      >
        {sec.label}
      </div>
    );
  };

  // Pure White editorial product card on Soft Ivory canvas — ZERO selling rates / stock counts
  const renderProductCard = (
    p: PublicResolvedHomeProduct,
    companyCfg?: PublicResolvedHomeCompany,
    compact = false
  ) => {
    const cardPad =
      companyCfg?.cardSize === 'SM' ? 'p-2.5' : companyCfg?.cardSize === 'LG' ? 'p-4' : 'p-3.5';
    const borderCss =
      companyCfg?.borderStyle === 'NONE'
        ? 'none'
        : companyCfg?.borderStyle === 'SOLID'
        ? `2px solid ${companyCfg.borderColor || colors.border}`
        : `1px solid ${companyCfg?.borderColor || colors.border}`;
    const shadowCls = companyCfg ? getShadowClass(companyCfg.shadow) : 'shadow-[0_6px_22px_rgba(41,24,16,0.05)]';
    const ratioCls = companyCfg ? getImageRatioClass(companyCfg.imageRatio) : 'aspect-square';

    if (compact) {
      return (
        <div
          key={p.id}
          onClick={(e) => {
            e.stopPropagation();
            openProductDetail(p);
          }}
          className={`flex items-center justify-between gap-3 px-4 py-3 cursor-pointer transition hover:border-[#C9A06A] ${shadowCls}`}
          style={{
            backgroundColor: colors.productCard,
            border: borderCss,
            borderRadius: `${layout.cardRadiusPx}px`,
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            {p.imageUrl ? (
              <img
                src={p.imageUrl}
                alt={p.name || p.productCode}
                loading="lazy"
                className="w-12 h-12 rounded-lg object-contain bg-[#F6F1E8] p-1 shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-lg bg-[#EEE5DA] flex items-center justify-center shrink-0">
                <Package className="w-5 h-5 text-[#786C62]" />
              </div>
            )}
            <div className="min-w-0">
              {p.companyName && (
                <div className="text-[10px] font-bold uppercase tracking-[0.14em]" style={{ color: '#9A7240' }}>
                  {p.companyName}
                </div>
              )}
              {p.name && (
                <div className="font-semibold text-sm truncate" style={{ color: colors.heading }}>
                  {p.name}
                </div>
              )}
              <div className="text-[11px] truncate" style={{ color: colors.secondaryText }}>
                {[p.sizeWeight, p.packagingInfo].filter(Boolean).join(' · ') || p.productCode}
              </div>
            </div>
          </div>
          {typeof p.mrp === 'number' && p.mrp > 0 && (
            <div className="text-right shrink-0">
              <div className="text-[10px] uppercase tracking-wider" style={{ color: colors.secondaryText }}>
                MRP
              </div>
              <div className="font-mono font-bold text-sm tabular-nums" style={{ color: colors.primary }}>
                ₹{p.mrp.toLocaleString('en-IN')}
              </div>
            </div>
          )}
        </div>
      );
    }

    return (
      <article
        key={p.id}
        onClick={(e) => {
          e.stopPropagation();
          openProductDetail(p);
        }}
        className={`group flex flex-col justify-between overflow-hidden cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(41,24,16,0.10)] ${cardPad} ${shadowCls}`}
        style={{
          backgroundColor: colors.productCard,
          border: borderCss,
          borderRadius: `${layout.cardRadiusPx}px`,
        }}
      >
        <div className="space-y-3">
          {config.productDisplay.showProductImage && (
            <div
              className={`w-full ${ratioCls} rounded-xl bg-[#F6F1E8]/70 flex items-center justify-center overflow-hidden border border-[#E5D8C8]/60`}
              style={{ maxHeight: `${layout.productImageSizePx}px` }}
            >
              {p.imageUrl ? (
                <img
                  src={p.imageUrl}
                  alt={p.name || p.productCode}
                  className="w-full h-full object-contain p-2.5 transition-transform duration-300 group-hover:scale-[1.04]"
                  loading="lazy"
                />
              ) : (
                <ShoppingBag className="w-8 h-8 text-[#C9A06A]/60" />
              )}
            </div>
          )}
          <div className="space-y-1">
            {p.companyName && (
              <div className="text-[10px] font-bold uppercase tracking-[0.15em]" style={{ color: '#9A7240' }}>
                {p.companyName}
              </div>
            )}
            {p.name && (
              <h4
                className={`font-semibold leading-snug line-clamp-2 ${
                  companyCfg?.cardSize === 'LG' ? 'text-base' : 'text-sm'
                }`}
                style={{ color: colors.heading, fontFamily: fonts.headingFont }}
              >
                {p.name}
              </h4>
            )}
            {p.description && (
              <p className="text-xs line-clamp-2 leading-relaxed" style={{ color: colors.secondaryText }}>
                {p.description}
              </p>
            )}
            {(p.sizeWeight || p.packagingInfo) && (
              <div className="text-[11px] pt-0.5 truncate" style={{ color: colors.secondaryText }}>
                {[p.sizeWeight, p.packagingInfo].filter(Boolean).join(' · ')}
              </div>
            )}
          </div>
        </div>

        <div
          className="mt-3.5 pt-3 border-t flex items-center justify-between gap-2"
          style={{ borderColor: colors.border }}
        >
          {typeof p.mrp === 'number' && p.mrp > 0 ? (
            <div>
              <span
                className="text-[10px] uppercase tracking-wider block leading-none"
                style={{ color: colors.secondaryText }}
              >
                MRP
              </span>
              <span className="font-mono font-bold text-sm tabular-nums" style={{ color: colors.primary }}>
                ₹{p.mrp.toLocaleString('en-IN')}
              </span>
            </div>
          ) : (
            <span className="text-[11px] font-mono" style={{ color: colors.secondaryText }}>
              {p.productCode}
            </span>
          )}
          <span
            className="px-3 py-1.5 text-[11px] font-bold whitespace-nowrap shrink-0 transition group-hover:opacity-92"
            style={{
              backgroundColor: colors.primary,
              color: '#F6F1E8',
              borderRadius: btnRadius,
            }}
          >
            View Details
          </span>
        </div>
      </article>
    );
  };

  const renderCompanyBlock = (comp: PublicResolvedHomeCompany) => {
    const isExpanded = Boolean(expandedCompanies[comp.companyKey]);
    const initialCount = Math.max(1, comp.productsPerSection || 8);
    const filteredProds =
      activeCategoryFilter === 'ALL'
        ? comp.products
        : comp.products.filter((p) => p.category === activeCategoryFilter);
    const shownProducts = isExpanded ? filteredProds : filteredProds.slice(0, initialCount);
    const hasMore = filteredProds.length > shownProducts.length;
    const align = getAlignClasses(comp.alignment);
    const gapCls = getGapClass(comp.cardSpacing);
    const blockBg = comp.backgroundColor || '#FFFFFF';
    const blockBorder =
      comp.borderStyle === 'NONE'
        ? 'none'
        : comp.borderStyle === 'SOLID'
        ? `2px solid ${comp.borderColor || colors.border}`
        : `1px solid ${comp.borderColor || colors.border}`;

    const scrollSlider = (dir: -1 | 1) => {
      const el = sliderRefs.current[comp.companyKey];
      if (el) el.scrollBy({ left: dir * 300, behavior: 'smooth' });
    };

    return (
      <div
        key={comp.companyKey}
        className={`p-5 sm:p-6 ${getShadowClass(comp.shadow)}`}
        style={{
          backgroundColor: blockBg,
          border: blockBorder,
          borderRadius: `${layout.cardRadiusPx}px`,
        }}
      >
        {(comp.layout === 'FEATURED_BANNER' || comp.bannerImageUrl) && (
          <div
            className="mb-5 rounded-xl overflow-hidden border relative"
            style={{
              borderColor: comp.borderColor || colors.border,
              backgroundColor: '#3B241B',
              color: '#F6F1E8',
            }}
          >
            {comp.bannerImageUrl ? (
              <div className="relative h-36 sm:h-44 w-full">
                <img
                  src={comp.bannerImageUrl}
                  alt={comp.companyName}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#291810]/90 via-[#3B241B]/55 to-transparent flex items-center px-5">
                  <div className="max-w-lg space-y-1">
                    <div className="text-[10px] font-bold uppercase tracking-widest text-[#E5C493]">
                      Authorized Partner Brand
                    </div>
                    <div className="text-xl font-bold" style={{ fontFamily: fonts.headingFont }}>
                      {comp.sectionHeading || comp.companyName}
                    </div>
                    {comp.sectionDescription && (
                      <p className="text-xs text-[#E8D5BD] line-clamp-2">{comp.sectionDescription}</p>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  {comp.logoUrl ? (
                    <img
                      src={comp.logoUrl}
                      alt={comp.companyName}
                      className="w-12 h-12 rounded-xl bg-white object-contain p-1.5 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-[#C9A06A] text-[#291810] flex items-center justify-center font-bold text-base shrink-0">
                      {comp.companyName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-widest text-[#E5C493]">
                      Featured Brand Showcase
                    </div>
                    <h3 className="text-lg font-bold" style={{ fontFamily: fonts.headingFont }}>
                      {comp.sectionHeading || comp.companyName}
                    </h3>
                    {comp.sectionDescription && (
                      <p className="text-xs text-[#E8D5BD]">{comp.sectionDescription}</p>
                    )}
                  </div>
                </div>
                <span className="font-mono text-xs text-[#E5C493] tabular-nums">
                  {filteredProds.length} SKU{filteredProds.length === 1 ? '' : 's'}
                </span>
              </div>
            )}
          </div>
        )}

        <div className={`flex flex-wrap items-end justify-between gap-3 mb-4 ${align.text}`}>
          <div className="flex items-center gap-3 min-w-0">
            {comp.logoUrl ? (
              <img
                src={comp.logoUrl}
                alt={comp.companyName}
                className="w-11 h-11 rounded-xl border object-contain bg-[#F6F1E8] p-1.5 shrink-0"
                style={{ borderColor: colors.border }}
              />
            ) : (
              <div
                className="w-11 h-11 rounded-xl flex items-center justify-center font-bold text-xs shrink-0"
                style={{ backgroundColor: colors.primary, color: '#E5C493' }}
              >
                {comp.companyName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <h3
                className="text-lg sm:text-xl font-semibold leading-tight truncate"
                style={{ color: colors.heading, fontFamily: fonts.headingFont }}
              >
                {comp.sectionHeading || comp.companyName}
              </h3>
              {comp.sectionDescription && (
                <p className="text-xs line-clamp-2 mt-0.5" style={{ color: colors.secondaryText }}>
                  {comp.sectionDescription}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {(comp.layout === 'PRODUCT_SLIDER' || comp.layout === 'HORIZONTAL_SLIDER') &&
              shownProducts.length > 0 && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      scrollSlider(-1);
                    }}
                    aria-label="Scroll left"
                    className="w-9 h-9 rounded-lg border flex items-center justify-center cursor-pointer hover:bg-[#F6F1E8]"
                    style={{ borderColor: colors.border, color: colors.primary }}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      scrollSlider(1);
                    }}
                    aria-label="Scroll right"
                    className="w-9 h-9 rounded-lg border flex items-center justify-center cursor-pointer hover:bg-[#F6F1E8]"
                    style={{ borderColor: colors.border, color: colors.primary }}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            {comp.viewAllButton && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setExpandedCompanies((prev) => ({
                    ...prev,
                    [comp.companyKey]: !prev[comp.companyKey],
                  }));
                }}
                className="px-3.5 py-2 text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F6F1E8] transition"
                style={{
                  borderColor: colors.primary,
                  color: colors.primary,
                  borderRadius: btnRadius,
                }}
              >
                {isExpanded ? 'Show Less' : `View All (${filteredProds.length})`}
              </button>
            )}
          </div>
        </div>

        {shownProducts.length === 0 ? (
          <div
            className="py-8 px-4 text-center text-xs border border-dashed rounded-xl"
            style={{ borderColor: colors.border, color: colors.secondaryText }}
          >
            No active public products are currently selected for {comp.companyName}.
          </div>
        ) : comp.layout === 'COMPACT_LIST' ? (
          <div className="space-y-2">{shownProducts.map((p) => renderProductCard(p, comp, true))}</div>
        ) : comp.layout === 'PRODUCT_SLIDER' || comp.layout === 'HORIZONTAL_SLIDER' ? (
          <div
            ref={(el) => {
              sliderRefs.current[comp.companyKey] = el;
            }}
            className="flex gap-4 overflow-x-auto pb-2 snap-x snap-mandatory"
          >
            {shownProducts.map((p) => (
              <div key={p.id} className="w-[225px] sm:w-[250px] shrink-0 snap-start">
                {renderProductCard(p, comp, false)}
              </div>
            ))}
          </div>
        ) : comp.layout === 'LARGE_CARDS' ? (
          <div
            className={`grid ${getGridColsClass(
              Math.min(3, comp.productsPerRow),
              isMobile,
              isTablet,
              1
            )} ${gapCls}`}
          >
            {shownProducts.map((p) => renderProductCard(p, { ...comp, cardSize: 'LG' }, false))}
          </div>
        ) : (
          <div
            className={`grid ${getGridColsClass(
              comp.productsPerRow || layout.gridColumns,
              isMobile,
              isTablet,
              layout.mobileColumns
            )} ${gapCls}`}
          >
            {shownProducts.map((p) => renderProductCard(p, comp, false))}
          </div>
        )}

        {comp.showMoreButton && hasMore && !isExpanded && (
          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setExpandedCompanies((prev) => ({ ...prev, [comp.companyKey]: true }));
              }}
              className="px-5 py-2.5 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 transition hover:opacity-92"
              style={{
                backgroundColor: colors.button,
                color: colors.buttonText,
                borderRadius: btnRadius,
              }}
            >
              Show More {comp.companyName} Products ({filteredProds.length - shownProducts.length} more)
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      id="top"
      className={`min-h-full w-full transition-colors ${!editorMode ? 'pb-16 md:pb-0' : ''}`}
      style={{
        backgroundColor: colors.background,
        color: colors.text,
        fontFamily: `${fonts.bodyFont}, ${fonts.fontFamily}, sans-serif`,
        fontSize: `${fonts.fontSizePx}px`,
        fontWeight: Number(fonts.fontWeight),
        lineHeight: fonts.lineHeight,
      }}
    >
      {/* ==================== TOP INFORMATION STRIP (DEEP BROWN + WARM BEIGE + GOLD) ==================== */}
      {!isMobile && (
        <div
          className="hidden sm:block border-b text-[11px]"
          style={{
            backgroundColor: '#291810',
            color: '#E8D5BD',
            borderColor: 'rgba(201, 160, 106, 0.22)',
          }}
        >
          <div className={`${containerCls} py-2 flex items-center justify-between gap-4`}>
            <div className="flex items-center gap-4 min-w-0 truncate">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <MapPin className="w-3.5 h-3.5 text-[#C9A06A] shrink-0" />
                <span>Sojat City, Dist. Pali · Rajasthan</span>
              </span>
              <span className="opacity-40">·</span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <Truck className="w-3.5 h-3.5 text-[#C9A06A] shrink-0" />
                <span>Scheduled Route Delivery</span>
              </span>
              <span className="hidden lg:inline opacity-40">·</span>
              <span className="hidden lg:inline-flex items-center gap-1.5 whitespace-nowrap text-[#E5C493]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#C9A06A] shrink-0" />
                <span>Trusted FMCG Distribution Partner</span>
              </span>
            </div>
            <div className="flex items-center gap-4 shrink-0">
              <a
                href={editorMode ? undefined : `tel:${primaryPhone.replace(/\s+/g, '')}`}
                onClick={(e) => editorMode && e.preventDefault()}
                className="inline-flex items-center gap-1.5 font-mono text-[#F6F1E8] hover:text-[#E5C493] transition whitespace-nowrap"
              >
                <Phone className="w-3 h-3 text-[#C9A06A]" />
                <span>{primaryPhone}</span>
              </a>
              <a
                href={editorMode ? undefined : `https://wa.me/${whatsappDigits}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => editorMode && e.preventDefault()}
                className="inline-flex items-center gap-1.5 text-[#E5C493] hover:text-white font-semibold transition whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5 text-[#C9A06A]" />
                <span>WhatsApp Order Desk</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* ==================== STICKY DARK CHOCOLATE HEADER & NAVIGATION ==================== */}
      {showHeader && headerSection && (
        <header
          {...sectionWrapperProps(headerSection)}
          className={`sticky top-0 z-30 border-b backdrop-blur-md ${
            editorMode ? sectionWrapperProps(headerSection).className || '' : ''
          }`}
          style={{
            backgroundColor: isMobile
              ? colors.mobileHeaderBg || '#3B241B'
              : headerSection.backgroundColor || colors.header || '#3B241B',
            color: headerSection.textColor || colors.headerText || '#F6F1E8',
            borderColor: 'rgba(201, 160, 106, 0.25)',
          }}
        >
          {renderSectionEditBadge(headerSection)}
          <div
            className={`${containerCls} flex items-center justify-between gap-3`}
            style={{
              minHeight: `${isMobile ? 58 : Math.max(64, layout.headerHeightPx)}px`,
            }}
          >
            {/* Brand Logo Lockup */}
            {config.header.showLogo && logoSection !== undefined ? (
              <a
                href={editorMode ? undefined : '#top'}
                onClick={(e) => {
                  if (editorMode && logoSection) {
                    e.preventDefault();
                    e.stopPropagation();
                    onSelectSection?.(logoSection.id);
                  }
                }}
                className={`flex items-center gap-3 min-w-0 shrink-0 ${
                  editorMode && selectedSectionId === logoSection?.id
                    ? 'ring-2 ring-[#C9A06A] rounded-lg px-1.5 py-1'
                    : ''
                }`}
              >
                <div
                  className="rounded-xl flex items-center justify-center overflow-hidden shrink-0 border"
                  style={{
                    width: `${isMobile ? 36 : layout.logoSizePx}px`,
                    height: `${isMobile ? 36 : layout.logoSizePx}px`,
                    backgroundColor: '#291810',
                    borderColor: 'rgba(201, 160, 106, 0.55)',
                  }}
                >
                  {config.header.logoUrl ? (
                    <img
                      src={config.header.logoUrl}
                      alt={config.header.logoText}
                      className="w-full h-full object-contain p-1"
                    />
                  ) : (
                    <span className="font-bold text-xs text-[#E5C493]">
                      {(config.header.logoText || 'MI').slice(0, 2).toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="min-w-0">
                  <span
                    className="font-semibold text-sm sm:text-base tracking-tight block truncate"
                    style={{ fontFamily: fonts.headingFont, color: '#F6F1E8' }}
                  >
                    {config.header.logoText || 'Monika Industries'}
                  </span>
                  <span className="hidden sm:block text-[10px] uppercase tracking-[0.16em] text-[#C9A06A] leading-none mt-0.5">
                    FMCG Distribution · Disposables
                  </span>
                </div>
              </a>
            ) : (
              <div />
            )}

            {/* Desktop Navigation Links with Champagne Gold Active Indicator */}
            {!isMobile && navSection && (
              <nav
                onClick={(e) => {
                  if (editorMode && navSection) {
                    e.stopPropagation();
                    onSelectSection?.(navSection.id);
                  }
                }}
                className={`hidden lg:flex items-center gap-5 text-xs font-medium ${
                  editorMode && selectedSectionId === navSection.id
                    ? 'ring-2 ring-[#C9A06A] rounded-lg px-2 py-1'
                    : ''
                }`}
              >
                {visibleNavLinks.map((nl) => {
                  const isActive = activeNavHref === nl.href;
                  return (
                    <a
                      key={nl.id}
                      href={editorMode ? undefined : nl.href}
                      onClick={(e) => {
                        if (editorMode) e.preventDefault();
                        setActiveNavHref(nl.href);
                      }}
                      className={`py-1.5 border-b-2 transition whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'border-[#C9A06A] text-[#E5C493] font-semibold'
                          : 'border-transparent text-[#F6F1E8]/85 hover:text-[#E5C493]'
                      }`}
                    >
                      {nl.label}
                    </a>
                  );
                })}
              </nav>
            )}

            {/* Right Actions: Search, Register/Order Shortcut, Login/Account */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSearchOpen((v) => !v);
                }}
                aria-label="Search products"
                className="w-10 h-10 rounded-lg border border-[#C9A06A]/35 text-[#E8D5BD] hover:text-white hover:bg-white/10 flex items-center justify-center transition cursor-pointer"
              >
                {searchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
              </button>

              {config.header.showRegisterButton && !isMobile && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!editorMode) onOpenRegister?.();
                  }}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-[#C9A06A]/50 text-[#F6F1E8] hover:bg-white/10 transition whitespace-nowrap shrink-0 cursor-pointer"
                  style={{ borderRadius: btnRadius }}
                >
                  <Store className="w-3.5 h-3.5 text-[#C9A06A]" />
                  <span>Register Shop</span>
                </button>
              )}

              {config.header.showLoginButton && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!editorMode) onOpenLogin?.();
                  }}
                  className="px-4 py-2 min-h-[40px] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition hover:brightness-105"
                  style={{
                    backgroundColor: colors.button || '#C9A06A',
                    color: colors.buttonText || '#291810',
                    borderRadius: btnRadius,
                  }}
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{isMobile ? 'Login' : 'Account / Order'}</span>
                </button>
              )}

              {isMobile && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMobileNavOpen((v) => !v);
                  }}
                  aria-label="Toggle Menu"
                  className="w-10 h-10 rounded-lg border border-[#C9A06A]/40 text-[#F6F1E8] flex items-center justify-center cursor-pointer"
                >
                  {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
                </button>
              )}
            </div>
          </div>

          {/* Expandable Live Product Search Bar */}
          {searchOpen && (
            <div className="border-t border-[#C9A06A]/25 bg-[#291810] py-3">
              <div className={containerCls}>
                <div className="relative flex items-center">
                  <Search className="w-4 h-4 text-[#C9A06A] absolute left-3.5 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search companies, products, paper cups, biscuits, spices..."
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-[#3B241B] border border-[#C9A06A]/40 text-xs sm:text-sm text-[#F6F1E8] placeholder:text-[#E8D5BD]/60 focus:outline-none focus:border-[#C9A06A]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-3 text-[#E8D5BD] hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {searchQuery.trim() && (
                  <div className="mt-3 bg-[#FFFFFF] rounded-xl border border-[#E5D8C8] p-3 text-[#29221E] max-h-72 overflow-y-auto">
                    {searchResults.length === 0 ? (
                      <p className="text-xs text-[#786C62] py-2 text-center">
                        No matching active products found for "{searchQuery}".
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {searchResults.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setSearchOpen(false);
                              openProductDetail(p);
                            }}
                            className="flex items-center gap-3 p-2 rounded-lg hover:bg-[#F6F1E8] text-left border border-transparent hover:border-[#E5D8C8] transition cursor-pointer"
                          >
                            <div className="w-10 h-10 rounded-lg bg-[#F6F1E8] flex items-center justify-center overflow-hidden shrink-0">
                              {p.imageUrl ? (
                                <img src={p.imageUrl} alt={p.name || ''} className="w-full h-full object-contain p-1" />
                              ) : (
                                <Package className="w-4 h-4 text-[#C9A06A]" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-[10px] font-bold uppercase text-[#9A7240] truncate">
                                {p.companyName}
                              </p>
                              <p className="text-xs font-semibold text-[#29221E] truncate">{p.name}</p>
                              {typeof p.mrp === 'number' && p.mrp > 0 && (
                                <p className="text-[11px] font-mono font-bold text-[#3B241B]">MRP ₹{p.mrp}</p>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Mobile Drawer Menu */}
          {isMobile && mobileNavOpen && (
            <div className="px-4 py-3 border-t border-[#C9A06A]/25 bg-[#291810] flex flex-col gap-1 text-xs font-semibold">
              {visibleNavLinks.map((nl) => (
                <a
                  key={nl.id}
                  href={editorMode ? undefined : nl.href}
                  onClick={() => {
                    setActiveNavHref(nl.href);
                    setMobileNavOpen(false);
                  }}
                  className="py-2.5 px-2 rounded-lg text-[#F6F1E8] hover:bg-white/10"
                >
                  {nl.label}
                </a>
              ))}
              {config.header.showRegisterButton && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    if (!editorMode) onOpenRegister?.();
                  }}
                  className="text-left py-2.5 px-2 rounded-lg font-bold text-[#E5C493]"
                >
                  Register New Shop
                </button>
              )}
            </div>
          )}
        </header>
      )}

      {/* ==================== ORDERED EDITORIAL SECTIONS ==================== */}
      <main>
        {orderedSections.map((sec) => {
          if (sec.kind === 'HEADER' || sec.kind === 'LOGO' || sec.kind === 'NAVIGATION') {
            return null;
          }

          const wrap = sectionWrapperProps(sec);
          const padCls = getPaddingClass(sec.paddingMode);
          const align = getAlignClasses(sec.alignment);
          const sectionBg = sec.backgroundColor || undefined;
          const sectionText = sec.textColor || undefined;

          // 1. PREMIUM DARK CHOCOLATE EDITORIAL HERO + SERVICE BENEFIT STRIP
          if (sec.kind === 'HERO_BANNER') {
            const activeHero = heroBanners[heroBannerIndex % Math.max(1, heroBanners.length)];
            const heroPhoto = activeHero
              ? isMobile && activeHero.mobileImageUrl
                ? activeHero.mobileImageUrl
                : activeHero.desktopImageUrl
              : sec.imageUrl || sec.backgroundImageUrl || luxuryHeroImg;
            const resolvedHeroBg = sec.backgroundColor || colors.heroBg || '#3B241B';
            const resolvedHeroText = sec.textColor || colors.heroText || '#F6F1E8';

            return (
              <section
                key={sec.id}
                id="hero"
                {...wrap}
                className={`relative overflow-hidden border-b ${wrap.className || ''}`}
                style={{
                  background: `linear-gradient(135deg, ${resolvedHeroBg} 0%, #291810 100%)`,
                  color: resolvedHeroText,
                  borderColor: 'rgba(201, 160, 106, 0.28)',
                }}
              >
                {renderSectionEditBadge(sec)}
                <div className={`${containerCls} ${isMobile ? 'py-7' : 'py-12 lg:py-16'}`}>
                  <div
                    className={`grid ${
                      isMobile ? 'grid-cols-1 gap-6' : 'grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12'
                    } items-center`}
                  >
                    <div className={`${isMobile ? '' : 'lg:col-span-6'} space-y-5 ${align.text}`}>
                      <div className={`inline-flex items-center gap-2.5 ${align.flex}`}>
                        <span className="w-7 h-px bg-[#C9A06A]" />
                        <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#E5C493]">
                          {activeHero?.title || 'Monika Industries · Sojat City'}
                        </span>
                      </div>

                      <h1
                        className="font-semibold tracking-tight leading-[1.08]"
                        style={{
                          fontFamily: fonts.headingFont,
                          color: resolvedHeroText,
                          fontSize: isMobile ? '1.85rem' : 'clamp(2.25rem, 3.8vw, 3.5rem)',
                        }}
                      >
                        {sec.heading || 'Your Trusted FMCG Distribution Partner'}
                      </h1>

                      <p className="text-xs sm:text-sm font-semibold tracking-wide text-[#E5C493]">
                        {activeHero?.subtitle ||
                          sec.subheading ||
                          'Leading Brands • Genuine Products • Competitive Rates • Reliable Supply'}
                      </p>

                      {sec.bodyText && (
                        <p className="text-sm text-[#E8D5BD] max-w-xl leading-relaxed">
                          {sec.bodyText}
                        </p>
                      )}

                      <div className={`flex flex-wrap gap-3 pt-1 ${align.flex}`}>
                        <a
                          href={editorMode ? undefined : activeHero?.buttonLink || sec.ctaLink || '#featured-products'}
                          onClick={(e) => {
                            if (editorMode) e.preventDefault();
                          }}
                          className="px-6 py-3 min-h-[44px] text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition hover:brightness-105"
                          style={{
                            backgroundColor: colors.button || '#C9A06A',
                            color: colors.buttonText || '#291810',
                            borderRadius: btnRadius,
                          }}
                        >
                          <span>{activeHero?.buttonText || sec.ctaLabel || 'Explore Products'}</span>
                          <ArrowRight className="w-4 h-4" />
                        </a>

                        <a
                          href={editorMode ? undefined : '#companies'}
                          onClick={(e) => {
                            if (editorMode) e.preventDefault();
                          }}
                          className="px-5 py-3 min-h-[44px] text-xs sm:text-sm font-semibold border border-[#E8D5BD]/50 text-[#F6F1E8] hover:bg-white/10 inline-flex items-center gap-2 transition whitespace-nowrap shrink-0"
                          style={{ borderRadius: btnRadius }}
                        >
                          <span>Discover Our Brands</span>
                        </a>
                      </div>

                      {heroBanners.length > 1 && (
                        <div className="flex items-center gap-1.5 pt-1">
                          {heroBanners.map((b, idx) => (
                            <button
                              key={b.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setHeroBannerIndex(idx);
                              }}
                              aria-label={`Hero slide ${idx + 1}`}
                              className="h-1.5 rounded-full transition-all cursor-pointer"
                              style={{
                                width: idx === heroBannerIndex % heroBanners.length ? '28px' : '8px',
                                backgroundColor:
                                  idx === heroBannerIndex % heroBanners.length
                                    ? '#C9A06A'
                                    : 'rgba(232,213,189,0.35)',
                              }}
                            />
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Right Editorial Luxury FMCG Showcase Image */}
                    <div className={isMobile ? '' : 'lg:col-span-6'}>
                      <div
                        className="relative overflow-hidden border shadow-[0_24px_60px_rgba(0,0,0,0.45)]"
                        style={{
                          borderColor: 'rgba(201, 160, 106, 0.42)',
                          borderRadius: `${Math.max(14, layout.cardRadiusPx)}px`,
                          backgroundColor: '#291810',
                        }}
                      >
                        <img
                          src={heroPhoto}
                          alt={activeHero?.title || sec.heading || 'Monika Industries FMCG Showcase'}
                          className="w-full h-56 sm:h-72 lg:h-[400px] object-cover block"
                        />
                        <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#291810]/80 to-transparent pointer-events-none" />
                      </div>
                    </div>
                  </div>

                  {/* Mobile Quick Navigation Tiles (Mobile-First Experience) */}
                  {isMobile && (
                    <div className="grid grid-cols-4 gap-2 mt-5">
                      {[
                        { label: 'Brands', href: '#companies', icon: Building2 },
                        { label: 'Disposables', href: '#disposable-manufacturing', icon: Factory },
                        { label: 'Categories', href: '#categories', icon: Layers },
                        { label: 'Schemes', href: '#schemes', icon: BadgePercent },
                      ].map((tile) => {
                        const Icon = tile.icon;
                        return (
                          <a
                            key={tile.label}
                            href={editorMode ? undefined : tile.href}
                            onClick={(e) => editorMode && e.preventDefault()}
                            className="flex flex-col items-center justify-center gap-1.5 py-3 px-1 rounded-xl bg-white/8 border border-[#C9A06A]/30 text-[#F6F1E8] text-[10px] font-semibold"
                          >
                            <Icon className="w-4 h-4 text-[#C9A06A]" />
                            <span className="truncate">{tile.label}</span>
                          </a>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Translucent Service-Benefit Strip Below Hero */}
                {serviceStripItems.length > 0 && (
                  <div className="border-t border-[#C9A06A]/22 bg-[#291810]/70 backdrop-blur-xs">
                    <div
                      className={`${containerCls} py-4 grid ${
                        isMobile
                          ? 'grid-cols-2 gap-3'
                          : 'grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6'
                      }`}
                    >
                      {serviceStripItems.map((item) => (
                        <div key={item.id} className="flex items-start gap-3">
                          <div className="w-10 h-10 rounded-xl bg-[#3B241B] border border-[#C9A06A]/40 text-[#C9A06A] flex items-center justify-center shrink-0">
                            {getServiceIcon(item.icon)}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-semibold text-[#F6F1E8] leading-snug">
                              {item.title}
                            </p>
                            <p className="text-[11px] text-[#E8D5BD]/80 leading-snug mt-0.5">
                              {item.subtitle}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            );
          }

          // 2. SHOP BY COMPANY (REAL DB BRAND CAROUSEL)
          if (sec.kind === 'COMPANY_SECTION') {
            if (companies.length === 0 && sec.emptyStateMode === 'HIDE' && !editorMode) return null;
            const variant = sec.layoutVariant || 'HORIZONTAL_SLIDER';

            return (
              <section
                key={sec.id}
                id="companies"
                {...wrap}
                className={`border-b ${padCls} ${wrap.className || ''}`}
                style={{
                  backgroundColor: sectionBg || colors.sectionBg,
                  color: sectionText || colors.text,
                  borderColor: colors.border,
                }}
              >
                {renderSectionEditBadge(sec)}
                <div className={`${containerCls} space-y-6`}>
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div className={`space-y-1 ${align.text}`}>
                      <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#9A7240]">
                        Authorized Distribution Portfolio
                      </span>
                      <h2
                        className="text-2xl sm:text-3xl font-semibold tracking-tight"
                        style={{ color: sectionText || colors.heading, fontFamily: fonts.headingFont }}
                      >
                        {sec.heading || 'Shop by Company'}
                      </h2>
                      {sec.subheading && (
                        <p className="text-sm" style={{ color: colors.secondaryText }}>
                          {sec.subheading}
                        </p>
                      )}
                    </div>

                    {variant === 'HORIZONTAL_SLIDER' && companies.length > 2 && !isMobile && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            scrollBrandCarousel(-1);
                          }}
                          aria-label="Previous brands"
                          className="w-10 h-10 rounded-full bg-[#FFFFFF] border border-[#E5D8C8] text-[#3B241B] hover:border-[#C9A06A] flex items-center justify-center transition cursor-pointer shadow-xs"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            scrollBrandCarousel(1);
                          }}
                          aria-label="Next brands"
                          className="w-10 h-10 rounded-full bg-[#FFFFFF] border border-[#E5D8C8] text-[#3B241B] hover:border-[#C9A06A] flex items-center justify-center transition cursor-pointer shadow-xs"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  {companies.length === 0 ? (
                    <div
                      className="py-10 px-4 text-center text-sm border border-dashed rounded-xl"
                      style={{ borderColor: colors.border, color: colors.secondaryText }}
                    >
                      {sec.emptyStateMessage || 'No companies are currently available in this catalogue.'}
                    </div>
                  ) : variant === 'HORIZONTAL_SLIDER' ? (
                    <div
                      ref={brandCarouselRef}
                      className="flex gap-4 overflow-x-auto pb-3 snap-x snap-mandatory scroll-smooth"
                    >
                      {companies.map((c) => {
                        const isSelected = activeCompanyFilter === c.companyKey;
                        return (
                          <div
                            key={c.companyKey}
                            onClick={(e) => {
                              e.stopPropagation();
                              jumpToCompany(c.companyKey);
                            }}
                            className={`w-[220px] sm:w-[250px] shrink-0 snap-start p-5 flex flex-col justify-between gap-4 cursor-pointer transition-all hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(41,24,16,0.09)] ${
                              isSelected ? 'ring-2 ring-[#C9A06A]' : ''
                            }`}
                            style={{
                              backgroundColor: '#FFFFFF',
                              border: `1px solid ${c.featured ? '#C9A06A' : colors.border}`,
                              borderRadius: `${layout.cardRadiusPx}px`,
                            }}
                          >
                            <div className="space-y-3">
                              <div className="flex items-start justify-between gap-2">
                                {c.logoUrl ? (
                                  <img
                                    src={c.logoUrl}
                                    alt={c.companyName}
                                    className="w-14 h-14 rounded-xl object-contain bg-[#F6F1E8] p-2 border border-[#E5D8C8]"
                                  />
                                ) : (
                                  <div className="w-14 h-14 rounded-xl bg-[#3B241B] text-[#E5C493] flex items-center justify-center font-bold text-base">
                                    {c.companyName.slice(0, 2).toUpperCase()}
                                  </div>
                                )}
                                {c.featured && (
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#9A7240]">
                                    Featured
                                  </span>
                                )}
                              </div>

                              <div>
                                <h3
                                  className="font-semibold text-base text-[#3B241B] truncate"
                                  style={{ fontFamily: fonts.headingFont }}
                                >
                                  {c.companyName}
                                </h3>
                                {c.publicDescription ? (
                                  <p className="text-xs text-[#786C62] line-clamp-2 mt-1 leading-relaxed">
                                    {c.publicDescription}
                                  </p>
                                ) : (
                                  <p className="text-xs text-[#786C62] mt-1">
                                    {c.totalEligibleProducts} Active Product{c.totalEligibleProducts === 1 ? '' : 's'}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="pt-3 border-t border-[#E5D8C8] flex items-center justify-between text-xs font-semibold text-[#3B241B]">
                              <span className="font-mono text-[11px] text-[#786C62]">
                                {c.totalEligibleProducts} SKUs
                              </span>
                              <span className="inline-flex items-center gap-1 text-[#5A3828]">
                                View Products <ArrowRight className="w-3.5 h-3.5" />
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div
                      className={`grid ${getGridColsClass(
                        variant === 'COMPANY_CARDS' ? 3 : 4,
                        isMobile,
                        isTablet,
                        2
                      )} gap-4`}
                    >
                      {companies.map((c) => (
                        <button
                          key={c.companyKey}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            jumpToCompany(c.companyKey);
                          }}
                          className="p-4 text-left flex flex-col justify-between gap-3 cursor-pointer transition hover:-translate-y-0.5 hover:border-[#C9A06A]"
                          style={{
                            backgroundColor: '#FFFFFF',
                            border: `1px solid ${colors.border}`,
                            borderRadius: `${layout.cardRadiusPx}px`,
                          }}
                        >
                          <div className="flex items-center gap-3">
                            {c.logoUrl ? (
                              <img
                                src={c.logoUrl}
                                alt={c.companyName}
                                className="w-12 h-12 rounded-xl object-contain bg-[#F6F1E8] p-1.5 border border-[#E5D8C8] shrink-0"
                              />
                            ) : (
                              <div className="w-12 h-12 rounded-xl bg-[#3B241B] text-[#E5C493] flex items-center justify-center font-bold text-sm shrink-0">
                                {c.companyName.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div
                                className="font-semibold text-sm sm:text-base text-[#3B241B] truncate"
                                style={{ fontFamily: fonts.headingFont }}
                              >
                                {c.companyName}
                              </div>
                              <div className="text-[11px] text-[#786C62] font-mono">
                                {c.totalEligibleProducts} Products
                              </div>
                            </div>
                          </div>
                          {c.publicDescription && (
                            <p className="text-xs text-[#786C62] line-clamp-2">{c.publicDescription}</p>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            );
          }

          // 3. DISPOSABLE MANUFACTURING HIGHLIGHT (SEPARATE EDITORIAL SECTION — REAL DB PRODUCTS ONLY)
          if (sec.kind === 'DISPOSABLE_HIGHLIGHT') {
            const dispPhoto = sec.imageUrl || sec.backgroundImageUrl || disposableMfgImg;
            return (
              <section
                key={sec.id}
                id="disposable-manufacturing"
                {...wrap}
                className={`border-b ${padCls} ${wrap.className || ''}`}
                style={{
                  backgroundColor: sectionBg || '#291810',
                  color: sectionText || '#F6F1E8',
                  borderColor: 'rgba(201, 160, 106, 0.28)',
                }}
              >
                {renderSectionEditBadge(sec)}
                <div className={`${containerCls} space-y-8`}>
                  <div
                    className={`grid ${
                      isMobile ? 'grid-cols-1 gap-6' : 'grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10'
                    } items-center`}
                  >
                    <div className={isMobile ? '' : 'lg:col-span-5'}>
                      <div
                        className="overflow-hidden border shadow-[0_18px_45px_rgba(0,0,0,0.4)]"
                        style={{
                          borderColor: 'rgba(201, 160, 106, 0.4)',
                          borderRadius: `${Math.max(14, layout.cardRadiusPx)}px`,
                        }}
                      >
                        <img
                          src={dispPhoto}
                          alt={sec.heading || 'Disposable Manufacturing & Wholesale'}
                          loading="lazy"
                          className="w-full h-60 sm:h-72 object-cover block"
                        />
                      </div>
                    </div>

                    <div className={`${isMobile ? '' : 'lg:col-span-7'} space-y-4 ${align.text}`}>
                      <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[#E5C493]">
                        <Factory className="w-4 h-4 text-[#C9A06A]" />
                        <span>In-House Manufacturing · Sojat City</span>
                      </div>
                      <h2
                        className="text-2xl sm:text-3xl lg:text-4xl font-semibold tracking-tight leading-tight"
                        style={{ fontFamily: fonts.headingFont, color: sectionText || '#F6F1E8' }}
                      >
                        {sec.heading || 'Disposable Products — Manufacturing & Wholesale'}
                      </h2>
                      {sec.subheading && (
                        <p className="text-sm sm:text-base text-[#E5C493] font-medium">
                          {sec.subheading}
                        </p>
                      )}
                      {sec.bodyText && (
                        <p className="text-sm text-[#E8D5BD]/90 leading-relaxed max-w-2xl">
                          {sec.bodyText}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-3 pt-2">
                        <a
                          href={editorMode ? undefined : sec.ctaLink || '#company-products'}
                          onClick={(e) => {
                            if (editorMode) e.preventDefault();
                            else if (disposableProducts.length > 0 && disposableProducts[0].companyKey) {
                              setActiveCompanyFilter(disposableProducts[0].companyKey);
                            }
                          }}
                          className="px-5 py-2.5 min-h-[44px] text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition hover:brightness-105"
                          style={{
                            backgroundColor: '#C9A06A',
                            color: '#291810',
                            borderRadius: btnRadius,
                          }}
                        >
                          <span>{sec.ctaLabel || 'View Disposable Range'}</span>
                          <ArrowRight className="w-4 h-4" />
                        </a>
                        <a
                          href={editorMode ? undefined : '#contact'}
                          onClick={(e) => editorMode && e.preventDefault()}
                          className="px-5 py-2.5 min-h-[44px] text-xs sm:text-sm font-semibold border border-[#E8D5BD]/45 text-[#F6F1E8] hover:bg-white/10 inline-flex items-center gap-2 whitespace-nowrap transition"
                          style={{ borderRadius: btnRadius }}
                        >
                          <span>Wholesale Bulk Enquiry</span>
                        </a>
                      </div>
                    </div>
                  </div>

                  {/* Real DB Disposable Products Strip (ONLY shown when actual DB products exist) */}
                  {disposableProducts.length > 0 && (
                    <div className="pt-6 border-t border-[#C9A06A]/25">
                      <div className="flex items-center justify-between gap-2 mb-4">
                        <h3
                          className="text-base sm:text-lg font-semibold text-[#F6F1E8]"
                          style={{ fontFamily: fonts.headingFont }}
                        >
                          Active Disposable &amp; Paper Cup Range
                        </h3>
                        <span className="text-xs font-mono text-[#E5C493]">
                          {disposableProducts.length} Active SKU{disposableProducts.length === 1 ? '' : 's'}
                        </span>
                      </div>
                      <div
                        className={`grid ${getGridColsClass(4, isMobile, isTablet, layout.mobileColumns)} gap-4`}
                      >
                        {disposableProducts.slice(0, 4).map((p) => renderProductCard(p))}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            );
          }

          // 4. SHOP BY CATEGORY (REAL DB CATEGORIES ONLY — NEVER SHOW EMPTY CATEGORIES)
          if (sec.kind === 'PRODUCT_CATEGORIES') {
            if (categories.length === 0 && !editorMode) return null;
            const catCols = config.categoryGridCols || 3;

            return (
              <section
                key={sec.id}
                id="categories"
                {...wrap}
                className={`border-b ${padCls} ${wrap.className || ''}`}
                style={{
                  backgroundColor: sectionBg || '#EEE5DA',
                  color: sectionText || colors.text,
                  borderColor: colors.border,
                }}
              >
                {renderSectionEditBadge(sec)}
                <div className={`${containerCls} space-y-6`}>
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div className={`space-y-1 ${align.text}`}>
                      <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#9A7240]">
                        Curated Wholesale Lines
                      </span>
                      <h2
                        className="text-2xl sm:text-3xl font-semibold tracking-tight"
                        style={{ color: colors.heading, fontFamily: fonts.headingFont }}
                      >
                        {sec.heading || 'Shop by Category'}
                      </h2>
                      {sec.subheading && (
                        <p className="text-sm" style={{ color: colors.secondaryText }}>
                          {sec.subheading}
                        </p>
                      )}
                    </div>
                    {activeCategoryFilter !== 'ALL' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveCategoryFilter('ALL');
                        }}
                        className="px-3.5 py-2 text-xs font-semibold border border-[#3B241B] text-[#3B241B] hover:bg-[#3B241B] hover:text-white transition cursor-pointer"
                        style={{ borderRadius: btnRadius }}
                      >
                        Clear Category Filter
                      </button>
                    )}
                  </div>

                  {categories.length === 0 ? (
                    <div className="py-8 text-center text-xs text-[#786C62] border border-dashed border-[#E5D8C8] rounded-xl">
                      Active product categories from your database will appear here.
                    </div>
                  ) : (
                    <div
                      className={`grid ${getGridColsClass(catCols, isMobile, isTablet, 2)} gap-4 sm:gap-5`}
                    >
                      {categories.map((cat) => {
                        const active = activeCategoryFilter === cat.key;
                        return (
                          <button
                            key={cat.key}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveCategoryFilter(active ? 'ALL' : cat.key);
                              if (!editorMode) {
                                document
                                  .getElementById('company-products')
                                  ?.scrollIntoView({ behavior: 'smooth' });
                              }
                            }}
                            className={`group relative overflow-hidden text-left border transition-all cursor-pointer ${
                              active ? 'ring-2 ring-[#C9A06A]' : ''
                            }`}
                            style={{
                              borderColor: active ? '#C9A06A' : colors.border,
                              borderRadius: `${layout.cardRadiusPx}px`,
                              backgroundColor: '#3B241B',
                            }}
                          >
                            <div className="relative h-44 sm:h-52 w-full overflow-hidden">
                              <img
                                src={cat.imageUrl || categoriesEditorialImg}
                                alt={cat.label}
                                loading="lazy"
                                className="w-full h-full object-cover opacity-80 group-hover:scale-[1.05] transition-transform duration-500"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-[#291810]/92 via-[#291810]/45 to-transparent" />
                              <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5 text-[#F6F1E8]">
                                <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#E5C493] font-mono">
                                  {cat.productCount} Product{cat.productCount === 1 ? '' : 's'}
                                </span>
                                <h3
                                  className="text-lg sm:text-xl font-semibold mt-0.5 leading-snug"
                                  style={{ fontFamily: fonts.headingFont }}
                                >
                                  {cat.label}
                                </h3>
                                {cat.description && (
                                  <p className="text-xs text-[#E8D5BD] line-clamp-1 mt-1">
                                    {cat.description}
                                  </p>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            );
          }

          // 5. TOP PRODUCTS / FEATURED PRODUCTS (REAL DB TABS: BESTSELLERS, NEW ARRIVALS, OFFERS, CORPORATE PACK)
          if (sec.kind === 'FEATURED_PRODUCTS') {
            const tabItemsMap: Record<FeaturedTabKey, PublicResolvedHomeProduct[]> = {
              bestsellers: featuredTabs.bestsellers || featuredProducts,
              newArrivals: featuredTabs.newArrivals || featuredProducts,
              offers: featuredTabs.offers || [],
              corporatePack: featuredTabs.corporatePack || disposableProducts,
            };
            const currentTabProducts = tabItemsMap[activeFeaturedTab] || [];
            const visibleTabProducts = currentTabProducts.slice(0, featuredVisibleCount);

            if (featuredProducts.length === 0 && sec.emptyStateMode === 'HIDE' && !editorMode) {
              return null;
            }

            return (
              <section
                key={sec.id}
                id="featured-products"
                {...wrap}
                className={`border-b ${padCls} ${wrap.className || ''}`}
                style={{
                  backgroundColor: sectionBg || colors.background,
                  color: sectionText || colors.text,
                  borderColor: colors.border,
                }}
              >
                {renderSectionEditBadge(sec)}
                <div className={`${containerCls} space-y-6`}>
                  <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                    <div className={`space-y-1 ${align.text}`}>
                      <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#9A7240]">
                        Live Wholesale Product Master
                      </span>
                      <h2
                        className="text-2xl sm:text-3xl font-semibold tracking-tight"
                        style={{ color: colors.heading, fontFamily: fonts.headingFont }}
                      >
                        {sec.heading || 'Top Wholesale Products'}
                      </h2>
                      {sec.subheading && (
                        <p className="text-sm" style={{ color: colors.secondaryText }}>
                          {sec.subheading}
                        </p>
                      )}
                    </div>

                    {/* Real-DB Interactive Tab Strip */}
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                      {(
                        [
                          { key: 'bestsellers', label: 'Bestsellers' },
                          { key: 'newArrivals', label: 'New Arrivals' },
                          { key: 'offers', label: 'Offers' },
                          { key: 'corporatePack', label: 'Corporate Pack' },
                        ] as const
                      ).map((tab) => {
                        const isActive = activeFeaturedTab === tab.key;
                        return (
                          <button
                            key={tab.key}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveFeaturedTab(tab.key);
                              setFeaturedVisibleCount(8);
                            }}
                            className={`px-4 py-2 min-h-[40px] text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer border ${
                              isActive
                                ? 'bg-[#3B241B] text-[#F6F1E8] border-[#3B241B]'
                                : 'bg-[#FFFFFF] text-[#3B241B] border-[#E5D8C8] hover:border-[#C9A06A]'
                            }`}
                            style={{ borderRadius: btnRadius }}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {visibleTabProducts.length === 0 ? (
                    <div className="py-10 px-4 text-center text-xs text-[#786C62] bg-[#FFFFFF] border border-dashed border-[#E5D8C8] rounded-xl">
                      {activeFeaturedTab === 'offers'
                        ? 'No active scheme-linked products are published for this area right now.'
                        : sec.emptyStateMessage || 'No products found in this selection.'}
                    </div>
                  ) : (
                    <>
                      <div
                        className={`grid ${getGridColsClass(
                          layout.gridColumns,
                          isMobile,
                          isTablet,
                          layout.mobileColumns
                        )} gap-4`}
                      >
                        {visibleTabProducts.map((p) => renderProductCard(p))}
                      </div>

                      {currentTabProducts.length > visibleTabProducts.length && (
                        <div className="flex justify-center pt-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFeaturedVisibleCount((n) => n + 8);
                            }}
                            className="px-6 py-2.5 min-h-[44px] text-xs font-bold border border-[#3B241B] text-[#3B241B] hover:bg-[#3B241B] hover:text-[#F6F1E8] transition cursor-pointer"
                            style={{ borderRadius: btnRadius }}
                          >
                            Load More Products ({currentTabProducts.length - visibleTabProducts.length} remaining)
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </section>
            );
          }

          // 6. COMPANY-WISE PRODUCT CATALOGUE (PRESERVES ALL 8 INDEPENDENT LAYOUTS)
          if (sec.kind === 'COMPANY_PRODUCTS') {
            const targetCompanies = sec.targetCompanyKey
              ? companies.filter((c) => c.companyKey === sec.targetCompanyKey)
              : activeCompanyFilter === 'ALL'
              ? companies
              : companies.filter((c) => c.companyKey === activeCompanyFilter);

            if (targetCompanies.length === 0 && sec.emptyStateMode === 'HIDE' && !editorMode) {
              return null;
            }

            return (
              <section
                key={sec.id}
                id="company-products"
                {...wrap}
                className={`border-b ${padCls} ${wrap.className || ''}`}
                style={{
                  backgroundColor: sectionBg || colors.background,
                  color: sectionText || colors.text,
                  borderColor: colors.border,
                }}
              >
                {renderSectionEditBadge(sec)}
                <div className={`${containerCls} space-y-6`}>
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div className={`space-y-1 ${align.text}`}>
                      <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#9A7240]">
                        Brand-Wise Wholesale Shelves
                      </span>
                      <h2
                        className="text-2xl sm:text-3xl font-semibold tracking-tight"
                        style={{ color: colors.heading, fontFamily: fonts.headingFont }}
                      >
                        {sec.heading || 'Company-wise Product Catalogue'}
                      </h2>
                      {sec.subheading && (
                        <p className="text-sm" style={{ color: colors.secondaryText }}>
                          {sec.subheading}
                        </p>
                      )}
                    </div>

                    {!sec.targetCompanyKey && companies.length > 1 && (
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveCompanyFilter('ALL');
                          }}
                          className={`px-3.5 py-1.5 text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                            activeCompanyFilter === 'ALL'
                              ? 'bg-[#3B241B] text-[#F6F1E8] border-[#3B241B]'
                              : 'bg-[#FFFFFF] text-[#3B241B] border-[#E5D8C8]'
                          }`}
                          style={{ borderRadius: btnRadius }}
                        >
                          All Companies ({companies.length})
                        </button>
                        {companies.map((c) => (
                          <button
                            key={c.companyKey}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveCompanyFilter(c.companyKey);
                            }}
                            className={`px-3.5 py-1.5 text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                              activeCompanyFilter === c.companyKey
                                ? 'bg-[#3B241B] text-[#F6F1E8] border-[#3B241B]'
                                : 'bg-[#FFFFFF] text-[#3B241B] border-[#E5D8C8]'
                            }`}
                            style={{ borderRadius: btnRadius }}
                          >
                            {c.companyName}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {targetCompanies.length === 0 ? (
                    <div
                      className="py-10 px-4 text-center text-sm bg-[#FFFFFF] border border-dashed rounded-xl"
                      style={{ borderColor: colors.border, color: colors.secondaryText }}
                    >
                      {sec.emptyStateMessage || 'No companies matched this filter.'}
                    </div>
                  ) : (
                    <div className="space-y-6">{targetCompanies.map((c) => renderCompanyBlock(c))}</div>
                  )}
                </div>
              </section>
            );
          }

          // 7. RETAILER SCHEMES & OFFERS (GENUINE ACTIVE ADMIN SCHEMES + DESIGNER PROMO BANNERS ONLY)
          if (sec.kind === 'PROMO_BANNERS') {
            const activePromo = promoBanners[promoIndex % Math.max(1, promoBanners.length)];
            const bannerImg =
              (activePromo
                ? isMobile && activePromo.mobileImageUrl
                  ? activePromo.mobileImageUrl
                  : activePromo.desktopImageUrl
                : sec.imageUrl || sec.backgroundImageUrl) || schemesBannerImg;

            return (
              <section
                key={sec.id}
                id="schemes"
                {...wrap}
                className={`border-b ${padCls} ${wrap.className || ''}`}
                style={{
                  backgroundColor: sectionBg || colors.promoBg || '#3B241B',
                  color: sectionText || colors.promoText || '#F6F1E8',
                  borderColor: 'rgba(201, 160, 106, 0.28)',
                }}
              >
                {renderSectionEditBadge(sec)}
                <div className={`${containerCls} space-y-6`}>
                  <div
                    className="relative overflow-hidden border border-[#C9A06A]/35"
                    style={{ borderRadius: `${Math.max(16, layout.cardRadiusPx)}px` }}
                  >
                    <img
                      src={bannerImg}
                      alt={activePromo?.title || sec.heading || 'Retailer Schemes & Offers'}
                      loading="lazy"
                      className="w-full h-64 sm:h-80 object-cover block"
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-[#291810]/95 via-[#3B241B]/82 to-[#291810]/35 flex items-center p-6 sm:p-10">
                      <div className="max-w-xl space-y-3.5">
                        <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[#E5C493]">
                          <BadgePercent className="w-4 h-4 text-[#C9A06A]" />
                          <span>Official Trade Schemes</span>
                        </div>
                        <h2
                          className="text-2xl sm:text-3xl lg:text-4xl font-semibold text-[#F6F1E8] leading-tight"
                          style={{ fontFamily: fonts.headingFont }}
                        >
                          {activePromo?.title || sec.heading || 'Retailer Schemes & Offers'}
                        </h2>
                        <p className="text-xs sm:text-sm text-[#E8D5BD] leading-relaxed">
                          {activePromo?.subtitle ||
                            sec.subheading ||
                            'Verified slab offers and seasonal brand schemes configured directly by Monika Industries Admin.'}
                        </p>
                        <div className="pt-1 flex flex-wrap gap-3">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!editorMode) onOpenLogin?.();
                            }}
                            className="px-5 py-2.5 min-h-[44px] text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition hover:brightness-105"
                            style={{
                              backgroundColor: '#C9A06A',
                              color: '#291810',
                              borderRadius: btnRadius,
                            }}
                          >
                            <span>{activePromo?.buttonText || sec.ctaLabel || 'Login to Claim Trade Schemes'}</span>
                            <ArrowRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Active Admin-Configured Schemes (strictly real DB rows — never invented) */}
                  {activeSchemes.length > 0 && (
                    <div className={`grid ${getGridColsClass(3, isMobile, isTablet, 1)} gap-4`}>
                      {activeSchemes.slice(0, 6).map((sch) => (
                        <div
                          key={sch.id}
                          className="p-5 bg-[#291810]/75 border border-[#C9A06A]/35 flex flex-col justify-between gap-3"
                          style={{ borderRadius: `${layout.cardRadiusPx}px` }}
                        >
                          <div className="space-y-1.5">
                            {sch.companyName && (
                              <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#E5C493]">
                                {sch.companyName}
                              </span>
                            )}
                            <h3
                              className="text-base font-semibold text-[#F6F1E8]"
                              style={{ fontFamily: fonts.headingFont }}
                            >
                              {sch.title}
                            </h3>
                            {sch.description && (
                              <p className="text-xs text-[#E8D5BD] leading-relaxed">{sch.description}</p>
                            )}
                          </div>
                          <div className="pt-3 border-t border-[#C9A06A]/20 flex items-center justify-between text-[11px] text-[#E5C493] font-mono">
                            <span>{sch.minOrderQty ? `Min Qty: ${sch.minOrderQty}` : 'Registered Retailers'}</span>
                            {sch.validTill && <span>Valid till {sch.validTill.slice(0, 10)}</span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            );
          }

          // 8. WHY CHOOSE MONIKA INDUSTRIES (EDITORIAL 6-CARD SECTION)
          if (sec.kind === 'WHY_CHOOSE_US') {
            if (whyChooseItems.length === 0 && !editorMode) return null;
            return (
              <section
                key={sec.id}
                id="why-choose-us"
                {...wrap}
                className={`border-b ${padCls} ${wrap.className || ''}`}
                style={{
                  backgroundColor: sectionBg || '#EEE5DA',
                  color: sectionText || colors.text,
                  borderColor: colors.border,
                }}
              >
                {renderSectionEditBadge(sec)}
                <div className={`${containerCls} space-y-8`}>
                  <div className={`max-w-2xl space-y-1.5 ${align.text}`}>
                    <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#9A7240]">
                      Our Wholesale Commitment
                    </span>
                    <h2
                      className="text-2xl sm:text-3xl font-semibold tracking-tight"
                      style={{ color: colors.heading, fontFamily: fonts.headingFont }}
                    >
                      {sec.heading || 'Why Choose Monika Industries'}
                    </h2>
                    {sec.subheading && (
                      <p className="text-sm" style={{ color: colors.secondaryText }}>
                        {sec.subheading}
                      </p>
                    )}
                  </div>

                  <div className={`grid ${getGridColsClass(3, isMobile, isTablet, 1)} gap-4 sm:gap-5`}>
                    {whyChooseItems.map((item) => (
                      <div
                        key={item.id}
                        className="p-5 sm:p-6 bg-[#FFFFFF] border border-[#E5D8C8] space-y-3 shadow-[0_6px_20px_rgba(41,24,16,0.04)]"
                        style={{ borderRadius: `${layout.cardRadiusPx}px` }}
                      >
                        <div className="w-11 h-11 rounded-xl bg-[#3B241B] text-[#E5C493] flex items-center justify-center">
                          {getWhyChooseIcon(item.icon)}
                        </div>
                        <h3
                          className="text-base sm:text-lg font-semibold text-[#3B241B]"
                          style={{ fontFamily: fonts.headingFont }}
                        >
                          {item.title}
                        </h3>
                        <p className="text-xs sm:text-sm text-[#786C62] leading-relaxed">
                          {item.description}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            );
          }

          // 9. ABOUT US SECTION
          if (sec.kind === 'ABOUT_US') {
            const aboutPhoto = config.aboutUs.imageUrl || sec.imageUrl || disposableMfgImg;
            return (
              <section
                key={sec.id}
                id="about"
                {...wrap}
                className={`border-b ${padCls} ${wrap.className || ''}`}
                style={{
                  backgroundColor: sectionBg || '#FFFFFF',
                  color: sectionText || colors.text,
                  borderColor: colors.border,
                }}
              >
                {renderSectionEditBadge(sec)}
                <div
                  className={`${containerCls} grid ${
                    isMobile ? 'grid-cols-1 gap-6' : 'grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12'
                  } items-center`}
                >
                  <div className={`${isMobile ? '' : 'lg:col-span-7'} space-y-4 ${align.text}`}>
                    <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#9A7240]">
                      {sec.subheading || 'Sojat City, Rajasthan'}
                    </span>
                    <h2
                      className="text-2xl sm:text-3xl font-semibold tracking-tight"
                      style={{ color: colors.heading, fontFamily: fonts.headingFont }}
                    >
                      {config.aboutUs.heading || sec.heading || 'About Monika Industries'}
                    </h2>
                    <p className="text-sm text-[#786C62] leading-relaxed">
                      {config.aboutUs.body || sec.bodyText}
                    </p>
                    {config.aboutUs.highlights && config.aboutUs.highlights.length > 0 && (
                      <ul className="space-y-2.5 pt-2">
                        {config.aboutUs.highlights.map((hl, idx) => (
                          <li key={idx} className="flex items-start gap-2.5 text-sm text-[#29221E]">
                            <CheckCircle2 className="w-4 h-4 text-[#C9A06A] shrink-0 mt-0.5" />
                            <span>{hl}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className={isMobile ? '' : 'lg:col-span-5'}>
                    <div
                      className="overflow-hidden border border-[#E5D8C8] shadow-sm"
                      style={{ borderRadius: `${layout.cardRadiusPx}px` }}
                    >
                      <img
                        src={aboutPhoto}
                        alt={config.aboutUs.heading || 'About Monika Industries'}
                        loading="lazy"
                        className="w-full h-64 sm:h-72 object-cover block"
                      />
                    </div>
                  </div>
                </div>
              </section>
            );
          }

          // 10. CONTACT SECTION
          if (sec.kind === 'CONTACT_SECTION') {
            const contactItems = getContacts('CONTACT');
            return (
              <section
                key={sec.id}
                id="contact"
                {...wrap}
                className={`border-b ${padCls} ${wrap.className || ''}`}
                style={{
                  backgroundColor: sectionBg || colors.background,
                  color: sectionText || colors.text,
                  borderColor: colors.border,
                }}
              >
                {renderSectionEditBadge(sec)}
                <div
                  className={`${containerCls} grid ${
                    isMobile ? 'grid-cols-1 gap-6' : 'grid-cols-1 lg:grid-cols-12 gap-8'
                  } items-start`}
                >
                  <div className={`${isMobile ? '' : 'lg:col-span-5'} space-y-5`}>
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#9A7240]">
                        Wholesale Trade Desk
                      </span>
                      <h2
                        className="text-2xl sm:text-3xl font-semibold tracking-tight"
                        style={{ color: colors.heading, fontFamily: fonts.headingFont }}
                      >
                        {sec.heading || 'Contact Monika Industries'}
                      </h2>
                      {sec.subheading && (
                        <p className="text-sm text-[#786C62]">{sec.subheading}</p>
                      )}
                    </div>

                    <div className="space-y-3">
                      {contactItems.map((cf) => (
                        <div
                          key={cf.key}
                          className="p-3.5 bg-[#FFFFFF] border border-[#E5D8C8] flex items-start gap-3"
                          style={{ borderRadius: `${layout.cardRadiusPx}px` }}
                        >
                          <div className="w-9 h-9 rounded-lg bg-[#3B241B] text-[#E5C493] flex items-center justify-center shrink-0">
                            {getContactIcon(cf.key)}
                          </div>
                          <div className="min-w-0">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-[#786C62]">
                              {cf.label}
                            </p>
                            <p
                              className="font-semibold break-words mt-0.5"
                              style={{ fontSize: `${cf.fontSizePx}px`, color: cf.color || '#29221E' }}
                            >
                              {cf.value}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {config.showEnquiryForm && (
                    <div
                      className={`${isMobile ? '' : 'lg:col-span-7'} p-6 bg-[#FFFFFF] border border-[#E5D8C8] shadow-xs`}
                      style={{ borderRadius: `${layout.cardRadiusPx}px` }}
                    >
                      <h3
                        className="text-lg font-semibold text-[#3B241B] mb-1"
                        style={{ fontFamily: fonts.headingFont }}
                      >
                        Send a Wholesale Trade Enquiry
                      </h3>
                      <p className="text-xs text-[#786C62] mb-4">
                        New retail shopkeeper or bulk disposable buyer? Share your details for a callback.
                      </p>
                      <form onSubmit={handleEnquirySubmit} className="space-y-3.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            placeholder="Your Name *"
                            value={enquiry.name}
                            onChange={(e) => setEnquiry({ ...enquiry, name: e.target.value })}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5D8C8] bg-[#F6F1E8]/50 text-sm text-[#29221E] focus:outline-none focus:border-[#C9A06A]"
                          />
                          <input
                            type="text"
                            placeholder="Shop / Business Name"
                            value={enquiry.shopName}
                            onChange={(e) => setEnquiry({ ...enquiry, shopName: e.target.value })}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5D8C8] bg-[#F6F1E8]/50 text-sm text-[#29221E] focus:outline-none focus:border-[#C9A06A]"
                          />
                          <input
                            type="tel"
                            placeholder="Mobile Number *"
                            value={enquiry.phone}
                            onChange={(e) => setEnquiry({ ...enquiry, phone: e.target.value })}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5D8C8] bg-[#F6F1E8]/50 text-sm text-[#29221E] focus:outline-none focus:border-[#C9A06A]"
                          />
                          <input
                            type="text"
                            placeholder="Village / City"
                            value={enquiry.city}
                            onChange={(e) => setEnquiry({ ...enquiry, city: e.target.value })}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5D8C8] bg-[#F6F1E8]/50 text-sm text-[#29221E] focus:outline-none focus:border-[#C9A06A]"
                          />
                        </div>
                        <textarea
                          rows={3}
                          placeholder="Tell us the brands or disposable products you need..."
                          value={enquiry.message}
                          onChange={(e) => setEnquiry({ ...enquiry, message: e.target.value })}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5D8C8] bg-[#F6F1E8]/50 text-sm text-[#29221E] focus:outline-none focus:border-[#C9A06A]"
                        />
                        {enquiryStatus && (
                          <p
                            className={`text-xs font-semibold ${
                              enquiryStatus.ok ? 'text-[#2F6F4E]' : 'text-[#9E3229]'
                            }`}
                          >
                            {enquiryStatus.msg}
                          </p>
                        )}
                        <button
                          type="submit"
                          disabled={enquiryBusy}
                          className="px-6 py-3 min-h-[44px] text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition hover:opacity-92 disabled:opacity-50"
                          style={{
                            backgroundColor: '#3B241B',
                            color: '#F6F1E8',
                            borderRadius: btnRadius,
                          }}
                        >
                          <Send className="w-3.5 h-3.5 text-[#C9A06A]" />
                          <span>{enquiryBusy ? 'Submitting...' : 'Submit Enquiry'}</span>
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              </section>
            );
          }

          // 11. PREMIUM DARK CHOCOLATE FOOTER
          if (sec.kind === 'FOOTER') {
            const footerContacts = getContacts('FOOTER');
            return (
              <footer
                key={sec.id}
                {...wrap}
                className={`${padCls} ${wrap.className || ''}`}
                style={{
                  backgroundColor: sectionBg || colors.footer || '#291810',
                  color: sectionText || colors.footerText || '#F6F1E8',
                }}
              >
                {renderSectionEditBadge(sec)}
                <div className={`${containerCls} space-y-10`}>
                  <div
                    className={`grid ${
                      isMobile ? 'grid-cols-1 gap-8' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8'
                    }`}
                  >
                    {/* Brand Column */}
                    <div className={isMobile ? '' : 'lg:col-span-4 space-y-3'}>
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-[#3B241B] border border-[#C9A06A]/50 flex items-center justify-center overflow-hidden shrink-0">
                          {config.header.logoUrl ? (
                            <img
                              src={config.header.logoUrl}
                              alt={config.header.logoText}
                              className="w-full h-full object-contain p-1"
                            />
                          ) : (
                            <span className="font-bold text-xs text-[#E5C493]">MI</span>
                          )}
                        </div>
                        <div>
                          <div
                            className="text-lg font-semibold text-[#F6F1E8]"
                            style={{ fontFamily: fonts.headingFont }}
                          >
                            {config.header.logoText || 'Monika Industries'}
                          </div>
                          <div className="text-[10px] uppercase tracking-[0.16em] text-[#C9A06A]">
                            FMCG Distribution &amp; Disposables
                          </div>
                        </div>
                      </div>
                      <p className="text-xs leading-relaxed" style={{ color: colors.footerMuted || '#E8D5BD' }}>
                        {config.footer.tagline}
                      </p>
                      {addressField && (
                        <p className="text-xs flex items-start gap-2 text-[#E8D5BD]/85">
                          <MapPin className="w-3.5 h-3.5 text-[#C9A06A] shrink-0 mt-0.5" />
                          <span>{addressField.value}</span>
                        </p>
                      )}
                    </div>

                    {/* Quick Links & Services */}
                    {config.footer.showQuickLinks && (
                      <div className={isMobile ? '' : 'lg:col-span-2 space-y-2.5'}>
                        <h4 className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#C9A06A]">
                          Quick Links
                        </h4>
                        <ul className="space-y-2 text-xs text-[#E8D5BD]">
                          {visibleNavLinks.map((nl) => (
                            <li key={nl.id}>
                              <a
                                href={editorMode ? undefined : nl.href}
                                onClick={(e) => editorMode && e.preventDefault()}
                                className="hover:text-[#FFFFFF] transition"
                              >
                                {nl.label}
                              </a>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Contact Details */}
                    {config.footer.showContactDetails && (
                      <div className={isMobile ? '' : 'lg:col-span-3 space-y-2.5'}>
                        <h4 className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#C9A06A]">
                          Contact Desk
                        </h4>
                        <div className="space-y-2 text-xs text-[#E8D5BD]">
                          {footerContacts.slice(0, 4).map((cf) => (
                            <div key={cf.key} className="flex items-start gap-2">
                              <span className="text-[#C9A06A] mt-0.5">{getContactIcon(cf.key)}</span>
                              <span className="break-words">{cf.value}</span>
                            </div>
                          ))}
                        </div>
                        <a
                          href={editorMode ? undefined : `https://wa.me/${whatsappDigits}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => editorMode && e.preventDefault()}
                          className="inline-flex items-center gap-2 mt-2 px-3.5 py-2 rounded-lg bg-[#3B241B] border border-[#C9A06A]/45 text-xs font-semibold text-[#E5C493] hover:bg-[#5A3828] transition"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>WhatsApp Order Support</span>
                        </a>
                      </div>
                    )}

                    {/* Mobile App & Retailer Portal Block */}
                    {config.footer.showMobileAppBlock !== false && (
                      <div className={isMobile ? '' : 'lg:col-span-3 space-y-2.5'}>
                        <h4 className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#C9A06A]">
                          Shopkeeper Mobile App
                        </h4>
                        <div className="p-4 rounded-xl bg-[#3B241B] border border-[#C9A06A]/35 space-y-2.5">
                          <div className="flex items-center gap-2.5">
                            <div className="w-9 h-9 rounded-lg bg-[#291810] border border-[#C9A06A]/40 text-[#C9A06A] flex items-center justify-center shrink-0">
                              <Smartphone className="w-4 h-4" />
                            </div>
                            <div>
                              <p className="text-xs font-semibold text-[#F6F1E8]">Monika B2B Android App</p>
                              <p className="text-[10px] text-[#E8D5BD]">Fast beat ordering &amp; live bills</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!editorMode) onOpenLogin?.();
                            }}
                            className="w-full py-2 px-3 rounded-lg bg-[#C9A06A] text-[#291810] font-bold text-xs cursor-pointer hover:brightness-105 transition"
                          >
                            Open Retailer Portal
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Bottom Legal Bar */}
                  <div className="pt-6 border-t border-[#C9A06A]/22 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#E8D5BD]/80">
                    <p>{config.footer.copyrightText}</p>
                    {config.footer.showLegalLinks && legalLinks.length > 0 && (
                      <div className="flex flex-wrap items-center gap-4">
                        {legalLinks.map((lnk) => (
                          <button
                            key={lnk.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!editorMode) lnk.onClick();
                            }}
                            className="inline-flex items-center gap-1 hover:text-[#FFFFFF] cursor-pointer"
                          >
                            <FileText className="w-3 h-3 text-[#C9A06A]" />
                            <span>{lnk.title}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </footer>
            );
          }

          return null;
        })}
      </main>

      {/* ==================== MOBILE DARK CHOCOLATE BOTTOM NAVIGATION (PUBLIC MOBILE & APK) ==================== */}
      {(!editorMode || isMobile) && (
        <nav
          aria-label="Mobile Navigation"
          className={`${
            editorMode ? 'sticky bottom-0' : 'fixed bottom-0 inset-x-0 md:hidden'
          } z-40 border-t border-[#C9A06A]/30 px-1 py-1.5 flex items-center justify-around`}
          style={{
            backgroundColor: colors.mobileNavBg || '#291810',
            paddingBottom: editorMode ? '6px' : 'max(6px, env(safe-area-inset-bottom))',
          }}
        >
          {(
            [
              { id: 'home', label: 'Home', icon: Home, href: '#top' },
              { id: 'products', label: 'Products', icon: ShoppingBag, href: '#featured-products' },
              { id: 'orders', label: 'Orders', icon: Package, action: () => onOpenLogin?.() },
              { id: 'notifications', label: 'Offers', icon: Bell, href: '#schemes' },
              { id: 'account', label: 'Account', icon: User, action: () => onOpenLogin?.() },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = mobileBottomTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMobileBottomTab(item.id);
                  if (editorMode) return;
                  if ('action' in item && item.action) {
                    item.action();
                  } else if ('href' in item && item.href) {
                    const target = document.querySelector(item.href);
                    target?.scrollIntoView({ behavior: 'smooth' });
                  }
                }}
                className="min-w-[56px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-lg transition cursor-pointer"
              >
                <Icon
                  className="w-5 h-5"
                  style={{ color: active ? '#C9A06A' : 'rgba(246, 241, 232, 0.72)' }}
                />
                <span
                  className="text-[10px] font-semibold"
                  style={{ color: active ? '#E5C493' : 'rgba(246, 241, 232, 0.78)' }}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
      )}

      {/* ==================== BUILT-IN PRODUCT DETAIL MODAL (PREVIEW / DIRECT FALLBACK) ==================== */}
      {quickProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#291810]/80 p-4 backdrop-blur-xs"
          onClick={() => setQuickProduct(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-[#FFFFFF] rounded-2xl border border-[#E5D8C8] overflow-hidden shadow-2xl"
          >
            <div className="bg-[#3B241B] text-[#F6F1E8] px-5 py-3.5 flex items-center justify-between border-b border-[#C9A06A]/30">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#E5C493] truncate">
                  {quickProduct.companyName || 'Monika Industries'}
                </p>
                <p className="text-xs text-[#E8D5BD] truncate">{quickProduct.productCode}</p>
              </div>
              <div className="flex items-center gap-2">
                {quickProduct.companyKey && (
                  <button
                    type="button"
                    onClick={() => {
                      const k = quickProduct.companyKey;
                      setQuickProduct(null);
                      jumpToCompany(k);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[#C9A06A]/40 text-[11px] font-semibold text-[#E8D5BD] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Back to Company
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setQuickProduct(null)}
                  aria-label="Close"
                  className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-5 sm:p-6 bg-[#F6F1E8]/50 grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
              <div className="sm:col-span-5 aspect-square rounded-xl bg-[#FFFFFF] border border-[#E5D8C8] flex items-center justify-center overflow-hidden p-3">
                {quickProduct.imageUrl ? (
                  <img
                    src={quickProduct.imageUrl}
                    alt={quickProduct.name || ''}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <ShoppingBag className="w-10 h-10 text-[#C9A06A]/60" />
                )}
              </div>
              <div className="sm:col-span-7 space-y-3">
                <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.15em] text-[#9A7240]">
                  <Tag className="w-3 h-3" />
                  <span>{quickProduct.companyName}</span>
                </div>
                <h3
                  className="text-xl font-semibold text-[#29221E]"
                  style={{ fontFamily: fonts.headingFont }}
                >
                  {quickProduct.name}
                </h3>
                {quickProduct.description && (
                  <p className="text-xs text-[#786C62] leading-relaxed">{quickProduct.description}</p>
                )}
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  {typeof quickProduct.mrp === 'number' && quickProduct.mrp > 0 && (
                    <div className="p-3 rounded-xl bg-[#FFFFFF] border border-[#E5D8C8]">
                      <span className="text-[10px] uppercase text-[#786C62] block">Indicative MRP</span>
                      <span className="font-mono font-bold text-base text-[#3B241B]">
                        ₹{quickProduct.mrp.toLocaleString('en-IN')}
                      </span>
                    </div>
                  )}
                  {(quickProduct.sizeWeight || quickProduct.packagingInfo) && (
                    <div className="p-3 rounded-xl bg-[#FFFFFF] border border-[#E5D8C8]">
                      <span className="text-[10px] uppercase text-[#786C62] block">Packing</span>
                      <span className="font-semibold text-[#29221E]">
                        {[quickProduct.sizeWeight, quickProduct.packagingInfo].filter(Boolean).join(' · ')}
                      </span>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setQuickProduct(null);
                    if (!editorMode) onOpenLogin?.();
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#3B241B] text-[#F6F1E8] font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Shield className="w-3.5 h-3.5 text-[#C9A06A]" />
                  <span>Sign In to View Wholesale Rates &amp; Order</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Clock,
  Copy,
  FileText,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
} from 'lucide-react';
import {
  DesignerStudioConfig,
  ManagedTermsDocument,
  formatDisplayPhoneNumber,
} from '../../types/designerStudio';
import type { Product } from '../../types';

interface DesignerLivePreviewCanvasProps {
  config: DesignerStudioConfig;
  products: Product[];
  companyNames: string[];
  managedTerms: ManagedTermsDocument[];
  previewTarget: 'WEBSITE' | 'SHOPKEEPER' | 'APP';
  viewport: 'DESKTOP' | 'TABLET' | 'MOBILE';
  selectedSectionId?: string | null;
  onSelectSection?: (sectionId: string) => void;
}

function isBannerLive(b: { isActive: boolean; startDate: string; endDate: string }): boolean {
  if (!b.isActive) return false;
  const today = new Date().toISOString().slice(0, 10);
  if (b.startDate && today < b.startDate) return false;
  if (b.endDate && today > b.endDate) return false;
  return true;
}

export const DesignerLivePreviewCanvas: React.FC<DesignerLivePreviewCanvasProps> = ({
  config,
  products,
  companyNames,
  managedTerms,
  previewTarget,
  viewport,
  selectedSectionId,
  onSelectSection,
}) => {
  const [selectedBrand, setSelectedBrand] = useState<string>('ALL');
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [showContactDetailsModal, setShowContactDetailsModal] = useState(false);

  const widthClass =
    viewport === 'MOBILE'
      ? 'w-[375px] max-w-full'
      : viewport === 'TABLET'
      ? 'w-[768px] max-w-full'
      : 'w-full';

  const isMobileVp = viewport === 'MOBILE';
  const c = config.colors;
  const typo = config.typography;
  const layout = config.layout;
  const catCfg = config.productCatalogueDisplay;

  const visibleCompanies = useMemo(() => {
    const overrideMap = new Map(
      (config.companyCategoryDisplay.companyOverrides || []).map((o) => [o.companyName.toLowerCase(), o])
    );
    return companyNames
      .filter((name) => {
        const ov = overrideMap.get(name.toLowerCase());
        return ov ? ov.visible !== false : true;
      })
      .sort((a, b) => {
        const oa = overrideMap.get(a.toLowerCase())?.displayOrder ?? 999;
        const ob = overrideMap.get(b.toLowerCase())?.displayOrder ?? 999;
        return oa - ob || a.localeCompare(b);
      });
  }, [companyNames, config.companyCategoryDisplay.companyOverrides]);

  const publicPreviewProducts = useMemo(() => {
    const hiddenCompanies = new Set(
      (config.companyCategoryDisplay.companyOverrides || [])
        .filter((o) => o.visible === false)
        .map((o) => o.companyName.toLowerCase())
    );
    return products
      .filter((p) => !p.isArchived && p.isActive !== false)
      .filter((p) => !hiddenCompanies.has((p.brand || p.company || '').toLowerCase()))
      .filter((p) => selectedBrand === 'ALL' || (p.brand || p.company) === selectedBrand)
      .slice(0, 8);
  }, [products, selectedBrand, config.companyCategoryDisplay.companyOverrides]);

  const activeBanners = useMemo(
    () => (config.banners || []).filter(isBannerLive).sort((a, b) => a.displayOrder - b.displayOrder),
    [config.banners]
  );

  const headerNavs = useMemo(
    () =>
      (config.navigationItems || [])
        .filter((n) => n.visible && n.location === 'HEADER' && (!isMobileVp || n.mobileVisible))
        .sort((a, b) => a.order - b.order),
    [config.navigationItems, isMobileVp]
  );

  const getContactsFor = (loc: DesignerStudioConfig['contactControl']['fields'][number]['locations'][number]) =>
    (config.contactControl.fields || [])
      .filter((f) => f.visible && f.locations.includes(loc) && (isMobileVp ? f.mobileVisible : f.desktopVisible))
      .sort((a, b) => a.order - b.order);

  const orderedHomeSections = useMemo(
    () => [...(config.homeSections || [])].filter((s) => s.visible).sort((a, b) => a.order - b.order),
    [config.homeSections]
  );

  const sc = config.shopkeeperContactDisplay;
  const sp = config.shopkeeperPortalDesign;
  const formattedPrimaryShopkeeperNum = formatDisplayPhoneNumber(sc.primaryNumber, sc.numberDisplayPattern);
  const formattedWaShopkeeperNum = formatDisplayPhoneNumber(sc.whatsappNumber, sc.numberDisplayPattern);

  const handleCopyNumber = () => {
    try {
      navigator.clipboard?.writeText(sc.primaryNumber);
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 1800);
    } catch {
      // clipboard unavailable in preview
    }
  };

  return (
    <div className="flex flex-col items-center w-full h-full overflow-y-auto bg-slate-200/70 dark:bg-slate-900/60 p-3 sm:p-4 rounded-xl border border-slate-300/70">
      <div
        className={`${widthClass} transition-all duration-200 rounded-xl shadow-xl border overflow-hidden`}
        style={{
          backgroundColor:
            previewTarget === 'SHOPKEEPER'
              ? sp.dashboardBg
              : previewTarget === 'APP'
              ? config.appAppearance.homeThemeBg
              : c.background,
          color: c.textColor,
          borderColor: c.borderColor,
          fontFamily: `${typo.bodyFont}, ${typo.fontFamily}, sans-serif`,
          fontSize: `${typo.baseFontSizePx}px`,
          lineHeight: typo.lineHeight,
        }}
      >
        {/* ==================== PREVIEW MODE 1: PUBLIC WEBSITE ==================== */}
        {previewTarget === 'WEBSITE' && (
          <div className="divide-y" style={{ borderColor: c.borderColor }}>
            {/* Top Website Header */}
            <header
              className="px-4 flex items-center justify-between gap-3 border-b"
              style={{
                backgroundColor: c.headerBg,
                color: c.headerText,
                minHeight: `${Math.max(52, Math.min(84, layout.headerHeightPx))}px`,
                borderColor: c.borderColor,
              }}
            >
              <div className={`flex items-center gap-2.5 ${layout.logoPosition === 'CENTER' ? 'mx-auto' : ''}`}>
                <div
                  className="rounded-lg flex items-center justify-center font-black shrink-0"
                  style={{
                    width: `${Math.max(28, Math.min(48, layout.logoSizePx))}px`,
                    height: `${Math.max(28, Math.min(48, layout.logoSizePx))}px`,
                    backgroundColor: c.accent,
                    color: '#0B1528',
                  }}
                >
                  MI
                </div>
                <div className="leading-tight">
                  <div className="font-black text-sm tracking-tight" style={{ fontFamily: typo.headingFont }}>
                    Monika Industries
                  </div>
                  {!isMobileVp && (
                    <div className="text-[10px] opacity-75">Sojat City · B2B FMCG Wholesale</div>
                  )}
                </div>
              </div>
              {!isMobileVp && (
                <nav className="flex items-center gap-3 text-xs font-semibold">
                  {headerNavs.slice(0, 6).map((nav) => (
                    <span key={nav.id} className="opacity-90 hover:opacity-100 cursor-default">
                      {nav.labelEn}
                    </span>
                  ))}
                </nav>
              )}
              <button
                type="button"
                className="px-3 py-1.5 text-[11px] font-bold shrink-0"
                style={{
                  backgroundColor: c.buttonBg,
                  color: c.buttonText,
                  borderRadius: layout.buttonStyle === 'SHARP' ? '4px' : layout.buttonStyle === 'ROUNDED_PILL' ? '999px' : `${layout.borderRadiusPx}px`,
                }}
              >
                Login
              </button>
            </header>

            {/* Ordered Home Page Sections */}
            {orderedHomeSections.map((sec) => {
              const isSelected = selectedSectionId === sec.id;
              const wrapperCls = `relative cursor-pointer transition-all ${
                isSelected ? 'ring-2 ring-inset ring-amber-500' : 'hover:ring-1 hover:ring-inset hover:ring-blue-400/50'
              }`;

              if (sec.type === 'HEADER' || sec.type === 'LOGO' || sec.type === 'NAV_MENU') {
                return null;
              }

              if (sec.type === 'HERO_BANNER') {
                const heroBanner = activeBanners.find((b) => b.placement === 'HERO_TOP');
                return (
                  <section
                    key={sec.id}
                    onClick={() => onSelectSection?.(sec.id)}
                    className={`${wrapperCls} px-5 py-7`}
                    style={{
                      backgroundColor: sec.backgroundStyle === 'DARK' ? c.primary : c.cardBg,
                      color: sec.backgroundStyle === 'DARK' ? '#FFFFFF' : c.headingColor,
                    }}
                  >
                    <div className="max-w-3xl space-y-2.5">
                      <div className="text-[10px] font-bold uppercase tracking-widest" style={{ color: c.accent }}>
                        {heroBanner ? heroBanner.titleEn : 'Official B2B Distribution Portal'}
                      </div>
                      <h1
                        className="font-black tracking-tight leading-snug"
                        style={{
                          fontFamily: typo.headingFont,
                          fontSize: isMobileVp ? '20px' : typo.headingSizeScale === 'EDITORIAL' ? '30px' : '24px',
                        }}
                      >
                        {sec.titleEn}
                      </h1>
                      {sec.subtitleEn && <p className="text-xs opacity-85 max-w-2xl">{sec.subtitleEn}</p>}
                      <div className="flex flex-wrap gap-2 pt-2">
                        <span
                          className="px-4 py-2 text-xs font-bold inline-block"
                          style={{
                            backgroundColor: c.accent,
                            color: '#0B1528',
                            borderRadius: `${layout.borderRadiusPx}px`,
                          }}
                        >
                          {sec.ctaLabelEn || 'Shopkeeper Login'}
                        </span>
                        <span
                          className="px-4 py-2 text-xs font-bold border inline-block"
                          style={{
                            borderColor: 'rgba(255,255,255,0.35)',
                            borderRadius: `${layout.borderRadiusPx}px`,
                          }}
                        >
                          Browse MRP Catalogue
                        </span>
                      </div>
                    </div>
                  </section>
                );
              }

              if (sec.type === 'PROMO_BANNER') {
                return (
                  <section
                    key={sec.id}
                    onClick={() => onSelectSection?.(sec.id)}
                    className={`${wrapperCls} px-5 py-4`}
                    style={{ backgroundColor: c.secondary, color: '#FFFFFF' }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm">{sec.titleEn}</div>
                        {sec.subtitleEn && <div className="text-xs opacity-85">{sec.subtitleEn}</div>}
                      </div>
                      <span className="text-[11px] font-bold px-3 py-1 rounded bg-white/15">
                        {activeBanners.length} Active Banner(s)
                      </span>
                    </div>
                  </section>
                );
              }

              if (sec.type === 'COMPANY_LIST') {
                return (
                  <section
                    key={sec.id}
                    onClick={() => onSelectSection?.(sec.id)}
                    className={`${wrapperCls} px-5 py-5`}
                  >
                    <div className="mb-3">
                      <h2 className="font-black text-base" style={{ color: c.headingColor, fontFamily: typo.headingFont }}>
                        {sec.titleEn}
                      </h2>
                      {sec.subtitleEn && <p className="text-xs opacity-75">{sec.subtitleEn}</p>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedBrand('ALL');
                        }}
                        className="px-3 py-1.5 text-xs font-bold border cursor-pointer"
                        style={{
                          backgroundColor: selectedBrand === 'ALL' ? c.primary : c.cardBg,
                          color: selectedBrand === 'ALL' ? '#FFFFFF' : c.textColor,
                          borderColor: c.borderColor,
                          borderRadius: `${layout.borderRadiusPx}px`,
                        }}
                      >
                        All Companies ({visibleCompanies.length})
                      </button>
                      {visibleCompanies.slice(0, sec.maxItems || 12).map((brand) => (
                        <button
                          key={brand}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedBrand(brand);
                          }}
                          className="px-3 py-1.5 text-xs font-semibold border cursor-pointer"
                          style={{
                            backgroundColor: selectedBrand === brand ? c.primary : c.cardBg,
                            color: selectedBrand === brand ? '#FFFFFF' : c.textColor,
                            borderColor: c.borderColor,
                            borderRadius: `${layout.borderRadiusPx}px`,
                          }}
                        >
                          {brand}
                        </button>
                      ))}
                    </div>
                  </section>
                );
              }

              if (sec.type === 'COMPANY_CATEGORIES' || sec.type === 'FEATURED_PRODUCTS') {
                const cols = isMobileVp
                  ? catCfg.mobileLayout === 'SINGLE_COL'
                    ? 'grid-cols-1'
                    : 'grid-cols-2'
                  : viewport === 'TABLET'
                  ? 'grid-cols-2'
                  : catCfg.desktopGridCols <= 2
                  ? 'grid-cols-2'
                  : catCfg.desktopGridCols === 3
                  ? 'grid-cols-3'
                  : 'grid-cols-4';
                return (
                  <section
                    key={sec.id}
                    onClick={() => onSelectSection?.(sec.id)}
                    className={`${wrapperCls} px-5 py-5`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div>
                        <h2 className="font-black text-base" style={{ color: c.headingColor, fontFamily: typo.headingFont }}>
                          {sec.titleEn}
                        </h2>
                        <p className="text-[11px] opacity-70">
                          Public view: MRP visible · Trade Selling Rates &amp; Stock hidden automatically
                        </p>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                        Public Safe
                      </span>
                    </div>
                    <div className={`grid ${cols} gap-3`}>
                      {publicPreviewProducts.slice(0, sec.type === 'FEATURED_PRODUCTS' ? 4 : 8).map((p) => (
                        <div
                          key={p.id}
                          className="border p-2.5 flex flex-col justify-between gap-2"
                          style={{
                            backgroundColor: catCfg.cardBgColor || c.cardBg,
                            borderColor: catCfg.cardBorderColor || c.borderColor,
                            borderRadius: `${layout.borderRadiusPx}px`,
                          }}
                        >
                          {catCfg.showProductImage && (
                            <div className="h-24 rounded bg-slate-100 flex items-center justify-center overflow-hidden">
                              {p.imageUrl ? (
                                <img src={p.imageUrl} alt={p.name} className="h-full w-full object-contain p-1" />
                              ) : (
                                <ShoppingBag className="w-7 h-7 text-slate-300" />
                              )}
                            </div>
                          )}
                          <div className="space-y-1">
                            {catCfg.showCompanyName && (
                              <div className="text-[10px] font-bold uppercase tracking-wide" style={{ color: c.accent }}>
                                {p.brand || p.company || 'Monika'}
                              </div>
                            )}
                            {catCfg.showProductName && (
                              <div
                                className="font-bold leading-snug line-clamp-2"
                                style={{ fontSize: `${catCfg.productNameSizePx}px`, color: c.headingColor }}
                              >
                                {p.name}
                              </div>
                            )}
                            {catCfg.showProductCategory && (
                              <div className="text-[10px] opacity-70">{p.category}</div>
                            )}
                            {catCfg.showPackagingInfo && (p.packingSize || p.unit) && (
                              <div className="text-[10px] opacity-75">Pack: {p.packingSize || p.unit}</div>
                            )}
                          </div>
                          {catCfg.showMrp && (
                            <div className="pt-1.5 border-t flex items-center justify-between" style={{ borderColor: c.borderColor }}>
                              <span className="text-[10px] uppercase font-bold opacity-60">MRP</span>
                              <span className="font-mono font-black text-xs" style={{ color: c.primary }}>
                                ₹{p.mrp}
                              </span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                );
              }

              if (sec.type === 'ABOUT_MONIKA') {
                return (
                  <section
                    key={sec.id}
                    onClick={() => onSelectSection?.(sec.id)}
                    className={`${wrapperCls} px-5 py-5`}
                    style={{ backgroundColor: c.cardBg }}
                  >
                    <h2 className="font-black text-base mb-1.5" style={{ color: c.headingColor }}>
                      {sec.titleEn}
                    </h2>
                    <p className="text-xs opacity-85">{sec.bodyTextEn}</p>
                  </section>
                );
              }

              if (sec.type === 'CONTACT_SECTION') {
                const publicContacts = getContactsFor('PUBLIC_HOME');
                return (
                  <section
                    key={sec.id}
                    onClick={() => onSelectSection?.(sec.id)}
                    className={`${wrapperCls} px-5 py-5`}
                  >
                    <h2 className="font-black text-base mb-2" style={{ color: c.headingColor }}>
                      {sec.titleEn}
                    </h2>
                    <div className={`grid ${isMobileVp ? 'grid-cols-1' : 'grid-cols-2'} gap-2.5 text-xs`}>
                      {publicContacts.map((f) => (
                        <div
                          key={f.key}
                          className="p-2.5 border rounded-lg"
                          style={{ backgroundColor: c.cardBg, borderColor: c.borderColor }}
                        >
                          <div className="text-[10px] font-bold uppercase opacity-60">{f.label}</div>
                          <div className="font-bold mt-0.5">
                            {f.displayFormat === 'TEXT'
                              ? f.value
                              : formatDisplayPhoneNumber(f.value, f.displayFormat)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                );
              }

              if (sec.type === 'FOOTER') {
                const footerContacts = getContactsFor('FOOTER');
                return (
                  <footer
                    key={sec.id}
                    onClick={() => onSelectSection?.(sec.id)}
                    className={`${wrapperCls} px-5 py-5 text-xs`}
                    style={{ backgroundColor: c.footerBg, color: c.footerText }}
                  >
                    <div className="font-bold text-sm text-white mb-1">{sec.titleEn}</div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] opacity-85">
                      {footerContacts.slice(0, 4).map((f) => (
                        <span key={f.key}>
                          {f.label}:{' '}
                          {f.displayFormat === 'TEXT' ? f.value : formatDisplayPhoneNumber(f.value, f.displayFormat)}
                        </span>
                      ))}
                    </div>
                    <div className="mt-2 pt-2 border-t border-white/15 flex flex-wrap gap-3 text-[10px] opacity-75">
                      {managedTerms
                        .filter((t) => t.status === 'PUBLISHED')
                        .slice(0, 4)
                        .map((t) => (
                          <span key={t.scope}>{t.titleEn} (v{t.versionNumber})</span>
                        ))}
                    </div>
                  </footer>
                );
              }

              return (
                <section
                  key={sec.id}
                  onClick={() => onSelectSection?.(sec.id)}
                  className={`${wrapperCls} px-5 py-3 flex items-center justify-between gap-2 text-xs`}
                >
                  <div>
                    <span className="font-bold" style={{ color: c.headingColor }}>{sec.titleEn}</span>
                    {sec.subtitleEn && <span className="opacity-70 ml-2">{sec.subtitleEn}</span>}
                  </div>
                  <span className="text-[10px] font-mono opacity-55">{sec.type}</span>
                </section>
              );
            })}
          </div>
        )}

        {/* ==================== PREVIEW MODE 2: SHOPKEEPER PORTAL ==================== */}
        {previewTarget === 'SHOPKEEPER' && (
          <div style={{ backgroundColor: sp.dashboardBg, fontFamily: sp.fontFamily }}>
            <div
              className="px-4 py-3 flex items-center justify-between gap-2"
              style={{ backgroundColor: sp.headerBgColor, color: sp.headerTextColor }}
            >
              <div>
                <div className="font-black text-sm">Monika Industries · Shopkeeper Portal</div>
                <div className="text-[11px] opacity-80">{sp.welcomeTitleEn}</div>
              </div>
              <span
                className="px-2.5 py-1 text-[10px] font-bold rounded"
                style={{ backgroundColor: sp.accentColor, color: '#0B1528' }}
              >
                Verified Shop
              </span>
            </div>

            <div className="p-4 space-y-3">
              {sp.sections.welcomeSection && (
                <div
                  className="p-4 border bg-white"
                  style={{ borderRadius: `${sp.cardCornerRadiusPx}px`, borderColor: c.borderColor }}
                >
                  <div className="font-black text-sm" style={{ color: c.headingColor }}>{sp.welcomeTitleEn}</div>
                  <div className="text-xs text-slate-600 mt-0.5">{sp.welcomeSubtitleEn}</div>
                </div>
              )}

              {/* Live Shopkeeper Contact Display Settings Preview */}
              {sp.sections.contactSupport &&
                (sc.showContactNumber || sc.showWhatsAppNumber || sc.showOfficeNumber || sc.showSupportNumber) &&
                (isMobileVp ? sc.mobileVisible : sc.desktopVisible) && (
                  <div
                    className={`p-3.5 border ${
                      sc.alignment === 'CENTER'
                        ? 'text-center'
                        : sc.alignment === 'RIGHT'
                        ? 'text-right'
                        : 'text-left'
                    }`}
                    style={{
                      backgroundColor: sc.backgroundColor,
                      borderColor: c.borderColor,
                      borderRadius: `${sp.cardCornerRadiusPx}px`,
                    }}
                  >
                    <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                      {sc.contactLabel} · {sc.contactName}
                    </div>
                    <div
                      className="mt-1 flex flex-wrap items-center gap-3"
                      style={{
                        justifyContent:
                          sc.alignment === 'CENTER'
                            ? 'center'
                            : sc.alignment === 'RIGHT'
                            ? 'flex-end'
                            : 'flex-start',
                      }}
                    >
                      {sc.showContactNumber && (
                        <span
                          className="inline-flex items-center gap-1.5 font-mono"
                          style={{
                            fontSize: `${sc.fontSizePx}px`,
                            fontWeight: Number(sc.fontWeight),
                            color: sc.numberColor,
                          }}
                        >
                          {sc.showIcon && <Phone className="w-4 h-4" />}
                          <span>{formattedPrimaryShopkeeperNum}</span>
                        </span>
                      )}
                      {sc.showWhatsAppNumber && (
                        <span
                          className="inline-flex items-center gap-1.5 font-mono text-emerald-700"
                          style={{ fontSize: `${Math.max(12, sc.fontSizePx - 1)}px`, fontWeight: Number(sc.fontWeight) }}
                        >
                          {sc.showIcon && <MessageCircle className="w-4 h-4" />}
                          <span>{formattedWaShopkeeperNum}</span>
                        </span>
                      )}
                    </div>
                    <div
                      className="mt-2.5 flex flex-wrap gap-2"
                      style={{
                        justifyContent:
                          sc.alignment === 'CENTER'
                            ? 'center'
                            : sc.alignment === 'RIGHT'
                            ? 'flex-end'
                            : 'flex-start',
                      }}
                    >
                      {sc.allowClickToCall && (
                        <span
                          className="px-3 py-1 text-[11px] font-bold rounded"
                          style={{
                            backgroundColor: sc.buttonStyle === 'SOLID' ? sp.buttonBgColor : 'transparent',
                            color: sc.buttonStyle === 'SOLID' ? sp.buttonTextColor : sc.numberColor,
                            border: sc.buttonStyle === 'OUTLINE' ? `1px solid ${sc.numberColor}` : 'none',
                          }}
                        >
                          Call Now
                        </span>
                      )}
                      {sc.allowWhatsAppChat && (
                        <span className="px-3 py-1 text-[11px] font-bold rounded bg-emerald-600 text-white">
                          WhatsApp
                        </span>
                      )}
                      {sc.allowCopyNumber && (
                        <button
                          type="button"
                          onClick={handleCopyNumber}
                          className="px-2.5 py-1 text-[11px] font-bold rounded border border-slate-300 bg-white text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedPhone ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                          {copiedPhone ? 'Copied' : 'Copy'}
                        </button>
                      )}
                      {sc.allowShowContactDetails && (
                        <button
                          type="button"
                          onClick={() => setShowContactDetailsModal((v) => !v)}
                          className="px-2.5 py-1 text-[11px] font-bold rounded border border-slate-300 bg-white text-slate-700 cursor-pointer"
                        >
                          {showContactDetailsModal ? 'Hide Details' : 'Details'}
                        </button>
                      )}
                    </div>
                    {showContactDetailsModal && (
                      <div className="mt-2 pt-2 border-t border-slate-300/60 text-[11px] text-slate-700 space-y-0.5">
                        {sc.showOfficeNumber && <div>Office: {formatDisplayPhoneNumber(sc.officeNumber, sc.numberDisplayPattern)}</div>}
                        {sc.showSupportNumber && <div>Support: {formatDisplayPhoneNumber(sc.supportNumber, sc.numberDisplayPattern)}</div>}
                        <div className="opacity-75">{sc.supportNoticeEn}</div>
                      </div>
                    )}
                  </div>
                )}

              {/* Shopkeeper Dashboard Modules Visibility Grid */}
              <div className={`grid ${isMobileVp ? 'grid-cols-2' : 'grid-cols-3'} gap-2.5`}>
                {(
                  [
                    ['orderSummary', 'Order Summary', '14 Orders'],
                    ['pendingOrders', 'Pending Orders', '2 Active'],
                    ['deliveredOrders', 'Delivered Orders', '12 Completed'],
                    ['outstanding', 'Ledger / Due', '₹18,450'],
                    ['paymentHistory', 'Payment History', 'Synced'],
                    ['productCatalogue', 'Product Catalogue', `${products.length} Items`],
                    ['companyCategories', 'Companies', `${visibleCompanies.length} Brands`],
                    ['offers', 'Offers & Schemes', 'Live'],
                    ['notifications', 'Notifications', 'Up to date'],
                    ['shopProfile', 'Shop Profile', 'KYC Verified'],
                    ['termsAndConditions', 'Terms & Policy', 'Published'],
                  ] as const
                )
                  .filter(([k]) => sp.sections[k])
                  .map(([k, title, stat]) => (
                    <div
                      key={k}
                      className="p-3 border bg-white"
                      style={{ borderRadius: `${sp.cardCornerRadiusPx}px`, borderColor: c.borderColor }}
                    >
                      <div className="text-[10px] font-bold uppercase text-slate-500">{title}</div>
                      <div className="font-black text-sm mt-1" style={{ color: sp.headerBgColor }}>
                        {stat}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}

        {/* ==================== PREVIEW MODE 3: MOBILE APP ==================== */}
        {previewTarget === 'APP' && (
          <div className="max-w-[390px] mx-auto my-2 rounded-2xl overflow-hidden border-2 border-slate-800 shadow-lg">
            <div
              className="px-4 py-2 text-[10px] font-mono text-white flex justify-between"
              style={{ backgroundColor: config.appAppearance.statusBarThemeColor }}
            >
              <span>{config.appAppearance.appShortName}</span>
              <span>PWA / Android Live Theme</span>
            </div>
            <div
              className="p-5 text-white text-center space-y-2"
              style={{ backgroundColor: config.appAppearance.splashBgColor }}
            >
              <div
                className="w-12 h-12 mx-auto rounded-2xl flex items-center justify-center font-black text-base"
                style={{ backgroundColor: config.appAppearance.secondaryColor, color: '#0B1528' }}
              >
                MI
              </div>
              <div className="font-black text-base">{config.appAppearance.appName}</div>
              <div className="text-[11px] opacity-80">{config.appAppearance.mobileWelcomeTaglineEn}</div>
            </div>
            <div className="p-4 space-y-2.5" style={{ backgroundColor: config.appAppearance.homeThemeBg }}>
              {config.appAppearance.showBannersInApp && (
                <div
                  className="p-3 rounded-xl text-white text-xs font-bold"
                  style={{ backgroundColor: config.appAppearance.primaryColor }}
                >
                  {activeBanners[0]?.titleEn || 'Active App Promotional Banner'}
                </div>
              )}
              {config.appAppearance.showProductCatalogueOnHome && (
                <div className="p-3 rounded-xl bg-white border border-slate-200 text-xs">
                  <div className="font-bold text-slate-900">Product Catalogue Preview</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {visibleCompanies.length} Companies · MRP Display Only
                  </div>
                </div>
              )}
              {config.appAppearance.showContactBarInApp && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs flex items-center justify-between">
                  <span className="font-bold text-emerald-900">{sc.contactLabel}</span>
                  <span className="font-mono font-bold text-emerald-800">{formattedPrimaryShopkeeperNum}</span>
                </div>
              )}
            </div>
            <div
              className="px-4 py-2.5 border-t bg-white flex items-center justify-around text-[10px] font-bold"
              style={{ color: config.appAppearance.primaryColor }}
            >
              <span className="flex flex-col items-center gap-0.5"><Building2 className="w-3.5 h-3.5" />Home</span>
              <span className="flex flex-col items-center gap-0.5"><ShoppingBag className="w-3.5 h-3.5" />Catalog</span>
              <span className="flex flex-col items-center gap-0.5"><Smartphone className="w-3.5 h-3.5" />Orders</span>
              <span className="flex flex-col items-center gap-0.5"><Phone className="w-3.5 h-3.5" />Support</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

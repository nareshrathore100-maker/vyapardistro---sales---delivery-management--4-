import type { Express, Request, Response, NextFunction } from 'express';
import {
  loadState,
  saveState,
  getDesignerStudioState,
  saveDesignerStudioDraft,
  publishDesignerStudioConfig,
  restoreDesignerStudioVersion,
  listManagedTermsDocuments,
  saveManagedTermsDocument,
  restoreManagedTermsVersion,
  deleteDraftManagedTerms,
  recordTermsAcceptance,
  listTermsAcceptanceRecords,
  type DbState,
  type StoredUser,
} from './db.ts';
import { isAdminRole } from './rbac.ts';
import type { UserRole } from '../src/types/index.ts';
import type {
  DesignerStudioConfig,
  TermsScopeKey,
  TermsSectionItem,
} from '../src/types/designerStudio.ts';

interface AuthedReq extends Request {
  authUser?: StoredUser;
}

interface DesignerStudioRouteDeps {
  requireAuth: (req: AuthedReq, res: Response, next: NextFunction) => void;
  requireRoles: (...roles: UserRole[]) => (req: AuthedReq, res: Response, next: NextFunction) => void;
  pushAudit: (
    state: DbState,
    actor: { id?: string; name: string; role: UserRole },
    actionType: string,
    title: string,
    details: string,
    extra?: Record<string, unknown>
  ) => void;
}

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const VALID_TERMS_SCOPES: TermsScopeKey[] = [
  'PUBLIC_WEBSITE',
  'SHOPKEEPER_REGISTRATION',
  'SHOPKEEPER_PORTAL',
  'ORDER_PLACEMENT',
  'PAYMENT',
  'DELIVERY',
  'RETURN_POLICY',
  'CANCELLATION',
  'CREDIT_POLICY',
  'PRIVACY_POLICY',
];

function sanitizeHexColor(val: unknown, fallback: string): string {
  const s = String(val || '').trim();
  return HEX_COLOR_RE.test(s) ? s : fallback;
}

function sanitizeSafeUrl(val: unknown): string {
  const s = String(val || '').trim();
  if (!s) return '';
  if (/^(https?:\/\/|#|tel:|mailto:|data:image\/(?:png|jpeg|jpg|webp|svg\+xml);base64,)/i.test(s)) {
    return s.slice(0, 500_000);
  }
  return '';
}

function sanitizePublicNavHref(val: unknown): string {
  const s = String(val || '').trim();
  if (!s) return '#catalogue';
  // Allow public hash anchors, safe external https links, tel:, mailto: — never internal /api or admin routes
  if (/^#[a-zA-Z0-9_-]{1,64}$/.test(s)) return s;
  if (/^https?:\/\/[^\s"'<>]{3,300}$/i.test(s)) return s;
  if (/^(tel:|mailto:)[^\s"'<>]{3,120}$/i.test(s)) return s;
  return '#catalogue';
}

function isBannerCurrentlyActive(b: { isActive?: boolean; startDate?: string; endDate?: string }): boolean {
  if (!b.isActive) return false;
  const today = new Date().toISOString().slice(0, 10);
  if (b.startDate && today < b.startDate) return false;
  if (b.endDate && today > b.endDate) return false;
  return true;
}

function sanitizeDesignerStudioPayload(
  raw: Partial<DesignerStudioConfig>,
  isActorAdmin: boolean
): Partial<DesignerStudioConfig> {
  const clean: Partial<DesignerStudioConfig> = { ...raw };

  if (clean.colors) {
    const c = clean.colors;
    clean.colors = {
      primary: sanitizeHexColor(c.primary, '#0F2544'),
      secondary: sanitizeHexColor(c.secondary, '#1D3E6E'),
      accent: sanitizeHexColor(c.accent, '#C8A258'),
      background: sanitizeHexColor(c.background, '#FAF8F4'),
      headerBg: sanitizeHexColor(c.headerBg, '#0B1528'),
      headerText: sanitizeHexColor(c.headerText, '#FAF8F4'),
      footerBg: sanitizeHexColor(c.footerBg, '#0B1528'),
      footerText: sanitizeHexColor(c.footerText, '#CBD5E1'),
      sidebarBg: sanitizeHexColor(c.sidebarBg, '#0F1B33'),
      sidebarText: sanitizeHexColor(c.sidebarText, '#F8FAFC'),
      buttonBg: sanitizeHexColor(c.buttonBg, '#0F2544'),
      buttonText: sanitizeHexColor(c.buttonText, '#FFFFFF'),
      textColor: sanitizeHexColor(c.textColor, '#1E293B'),
      headingColor: sanitizeHexColor(c.headingColor, '#0B1528'),
      cardBg: sanitizeHexColor(c.cardBg, '#FFFFFF'),
      borderColor: sanitizeHexColor(c.borderColor, '#E2E8F0'),
      statusSuccess: sanitizeHexColor(c.statusSuccess, '#16A34A'),
      statusWarning: sanitizeHexColor(c.statusWarning, '#D97706'),
      statusDanger: sanitizeHexColor(c.statusDanger, '#DC2626'),
      statusInfo: sanitizeHexColor(c.statusInfo, '#2563EB'),
    };
  }

  if (Array.isArray(clean.customPresets)) {
    clean.customPresets = clean.customPresets.slice(0, 15).map((p, idx) => ({
      id: String(p.id || `custom-${idx}`).slice(0, 64),
      name: String(p.name || 'Custom Theme').trim().slice(0, 60),
      description: p.description ? String(p.description).slice(0, 160) : '',
      isBuiltIn: false,
      colors: {
        primary: sanitizeHexColor(p.colors?.primary, '#0F2544'),
        secondary: sanitizeHexColor(p.colors?.secondary, '#1D3E6E'),
        accent: sanitizeHexColor(p.colors?.accent, '#C8A258'),
        background: sanitizeHexColor(p.colors?.background, '#FAF8F4'),
        headerBg: sanitizeHexColor(p.colors?.headerBg, '#0B1528'),
        headerText: sanitizeHexColor(p.colors?.headerText, '#FAF8F4'),
        footerBg: sanitizeHexColor(p.colors?.footerBg, '#0B1528'),
        footerText: sanitizeHexColor(p.colors?.footerText, '#CBD5E1'),
        sidebarBg: sanitizeHexColor(p.colors?.sidebarBg, '#0F1B33'),
        sidebarText: sanitizeHexColor(p.colors?.sidebarText, '#F8FAFC'),
        buttonBg: sanitizeHexColor(p.colors?.buttonBg, '#0F2544'),
        buttonText: sanitizeHexColor(p.colors?.buttonText, '#FFFFFF'),
        textColor: sanitizeHexColor(p.colors?.textColor, '#1E293B'),
        headingColor: sanitizeHexColor(p.colors?.headingColor, '#0B1528'),
        cardBg: sanitizeHexColor(p.colors?.cardBg, '#FFFFFF'),
        borderColor: sanitizeHexColor(p.colors?.borderColor, '#E2E8F0'),
        statusSuccess: sanitizeHexColor(p.colors?.statusSuccess, '#16A34A'),
        statusWarning: sanitizeHexColor(p.colors?.statusWarning, '#D97706'),
        statusDanger: sanitizeHexColor(p.colors?.statusDanger, '#DC2626'),
        statusInfo: sanitizeHexColor(p.colors?.statusInfo, '#2563EB'),
      },
    }));
  }

  if (Array.isArray(clean.homeSections)) {
    clean.homeSections = clean.homeSections.slice(0, 35).map((sec, idx) => ({
      ...sec,
      id: String(sec.id || `sec-${idx}`).slice(0, 64),
      label: String(sec.label || 'Section').slice(0, 80),
      titleEn: String(sec.titleEn || '').slice(0, 180),
      titleHi: String(sec.titleHi || '').slice(0, 180),
      subtitleEn: sec.subtitleEn ? String(sec.subtitleEn).slice(0, 300) : '',
      subtitleHi: sec.subtitleHi ? String(sec.subtitleHi).slice(0, 300) : '',
      ctaLabelEn: sec.ctaLabelEn ? String(sec.ctaLabelEn).slice(0, 60) : '',
      ctaLabelHi: sec.ctaLabelHi ? String(sec.ctaLabelHi).slice(0, 60) : '',
      ctaTarget: sanitizePublicNavHref(sec.ctaTarget),
      bodyTextEn: sec.bodyTextEn ? String(sec.bodyTextEn).slice(0, 1500) : '',
      bodyTextHi: sec.bodyTextHi ? String(sec.bodyTextHi).slice(0, 1500) : '',
      imageUrl: sanitizeSafeUrl(sec.imageUrl),
      visible: Boolean(sec.visible),
      order: idx,
    }));
  }

  if (clean.productCatalogueDisplay) {
    clean.productCatalogueDisplay = {
      ...clean.productCatalogueDisplay,
      // Strict security rule: Designer Manager can NEVER expose selling rates or stock quantities publicly
      allowPublicSellingRate: isActorAdmin ? Boolean(clean.productCatalogueDisplay.allowPublicSellingRate) : false,
      allowPublicStockQty: isActorAdmin ? Boolean(clean.productCatalogueDisplay.allowPublicStockQty) : false,
      cardBgColor: sanitizeHexColor(clean.productCatalogueDisplay.cardBgColor, '#FFFFFF'),
      cardBorderColor: sanitizeHexColor(clean.productCatalogueDisplay.cardBorderColor, '#E2E8F0'),
      productNameSizePx: Math.min(24, Math.max(11, Number(clean.productCatalogueDisplay.productNameSizePx || 14))),
      desktopGridCols: Math.min(5, Math.max(2, Number(clean.productCatalogueDisplay.desktopGridCols || 4))),
      itemsPerPage: Math.min(60, Math.max(6, Number(clean.productCatalogueDisplay.itemsPerPage || 24))),
    };
  }

  if (clean.companyCategoryDisplay) {
    clean.companyCategoryDisplay = {
      ...clean.companyCategoryDisplay,
      companyOverrides: Array.isArray(clean.companyCategoryDisplay.companyOverrides)
        ? clean.companyCategoryDisplay.companyOverrides.slice(0, 60).map((co, idx) => ({
            companyName: String(co.companyName || '').trim().slice(0, 100),
            visible: co.visible !== false,
            showLogo: co.showLogo !== false,
            featured: Boolean(co.featured),
            displayOrder: Number.isFinite(Number(co.displayOrder)) ? Number(co.displayOrder) : idx,
            bannerUrl: sanitizeSafeUrl(co.bannerUrl),
            descriptionEn: co.descriptionEn ? String(co.descriptionEn).slice(0, 300) : '',
            descriptionHi: co.descriptionHi ? String(co.descriptionHi).slice(0, 300) : '',
          }))
        : [],
      categoryOverrides: Array.isArray(clean.companyCategoryDisplay.categoryOverrides)
        ? clean.companyCategoryDisplay.categoryOverrides.slice(0, 60).map((cat, idx) => ({
            categoryKey: String(cat.categoryKey || '').trim().slice(0, 80),
            labelEn: String(cat.labelEn || cat.categoryKey || '').trim().slice(0, 100),
            labelHi: String(cat.labelHi || '').trim().slice(0, 100),
            visible: cat.visible !== false,
            featured: Boolean(cat.featured),
            displayOrder: Number.isFinite(Number(cat.displayOrder)) ? Number(cat.displayOrder) : idx,
            descriptionEn: cat.descriptionEn ? String(cat.descriptionEn).slice(0, 300) : '',
            descriptionHi: cat.descriptionHi ? String(cat.descriptionHi).slice(0, 300) : '',
          }))
        : [],
    };
  }

  if (clean.contactControl && Array.isArray(clean.contactControl.fields)) {
    clean.contactControl = {
      ...clean.contactControl,
      fields: clean.contactControl.fields.slice(0, 20).map((f, idx) => ({
        ...f,
        label: String(f.label || f.key).trim().slice(0, 80),
        value: f.key === 'GOOGLE_MAPS_LINK'
          ? sanitizeSafeUrl(f.value)
          : String(f.value || '').trim().slice(0, 300),
        visible: Boolean(f.visible),
        locations: Array.isArray(f.locations) ? f.locations.slice(0, 10) : [],
        order: idx,
        desktopVisible: f.desktopVisible !== false,
        mobileVisible: f.mobileVisible !== false,
      })),
      showEnquiryForm: clean.contactControl.showEnquiryForm !== false,
      customSupportNoteEn: String(clean.contactControl.customSupportNoteEn || '').slice(0, 300),
      customSupportNoteHi: String(clean.contactControl.customSupportNoteHi || '').slice(0, 300),
    };
  }

  if (clean.shopkeeperPortalDesign) {
    const sp = clean.shopkeeperPortalDesign;
    clean.shopkeeperPortalDesign = {
      ...sp,
      loginThemeBg: sanitizeHexColor(sp.loginThemeBg, '#0B1528'),
      dashboardBg: sanitizeHexColor(sp.dashboardBg, '#F8FAFC'),
      headerBgColor: sanitizeHexColor(sp.headerBgColor, '#0B1528'),
      headerTextColor: sanitizeHexColor(sp.headerTextColor, '#FAF8F4'),
      sidebarBgColor: sanitizeHexColor(sp.sidebarBgColor, '#0F1B33'),
      accentColor: sanitizeHexColor(sp.accentColor, '#C8A258'),
      buttonBgColor: sanitizeHexColor(sp.buttonBgColor, '#0F2544'),
      buttonTextColor: sanitizeHexColor(sp.buttonTextColor, '#FFFFFF'),
      cardCornerRadiusPx: Math.min(28, Math.max(0, Number(sp.cardCornerRadiusPx ?? 14))),
      welcomeTitleEn: String(sp.welcomeTitleEn || '').slice(0, 160),
      welcomeTitleHi: String(sp.welcomeTitleHi || '').slice(0, 160),
      welcomeSubtitleEn: String(sp.welcomeSubtitleEn || '').slice(0, 300),
      welcomeSubtitleHi: String(sp.welcomeSubtitleHi || '').slice(0, 300),
    };
  }

  if (clean.shopkeeperContactDisplay) {
    const sc = clean.shopkeeperContactDisplay;
    clean.shopkeeperContactDisplay = {
      ...sc,
      contactName: String(sc.contactName || '').trim().slice(0, 100),
      contactLabel: String(sc.contactLabel || '').trim().slice(0, 60),
      primaryNumber: String(sc.primaryNumber || '').trim().slice(0, 24),
      whatsappNumber: String(sc.whatsappNumber || '').trim().slice(0, 24),
      officeNumber: String(sc.officeNumber || '').trim().slice(0, 24),
      supportNumber: String(sc.supportNumber || '').trim().slice(0, 24),
      fontSizePx: Math.min(28, Math.max(11, Number(sc.fontSizePx || 14))),
      numberColor: sanitizeHexColor(sc.numberColor, '#0F2544'),
      backgroundColor: sanitizeHexColor(sc.backgroundColor, '#F1F5F9'),
      supportNoticeEn: String(sc.supportNoticeEn || '').slice(0, 300),
      supportNoticeHi: String(sc.supportNoticeHi || '').slice(0, 300),
    };
  }

  if (Array.isArray(clean.banners)) {
    clean.banners = clean.banners.slice(0, 20).map((b, idx) => ({
      ...b,
      id: String(b.id || `bn-${Date.now()}-${idx}`).slice(0, 64),
      titleEn: String(b.titleEn || '').trim().slice(0, 160),
      titleHi: String(b.titleHi || '').trim().slice(0, 160),
      subtitleEn: String(b.subtitleEn || '').trim().slice(0, 300),
      subtitleHi: b.subtitleHi ? String(b.subtitleHi).trim().slice(0, 300) : '',
      desktopImageUrl: sanitizeSafeUrl(b.desktopImageUrl),
      mobileImageUrl: sanitizeSafeUrl(b.mobileImageUrl),
      buttonText: String(b.buttonText || '').trim().slice(0, 60),
      buttonLink: sanitizePublicNavHref(b.buttonLink),
      startDate: String(b.startDate || '').slice(0, 10),
      endDate: String(b.endDate || '').slice(0, 10),
      isActive: Boolean(b.isActive),
      displayOrder: idx,
    }));
  }

  if (Array.isArray(clean.navigationItems)) {
    clean.navigationItems = clean.navigationItems.slice(0, 24).map((nav, idx) => ({
      ...nav,
      id: String(nav.id || `nav-${idx}`).slice(0, 64),
      labelEn: String(nav.labelEn || 'Link').trim().slice(0, 60),
      labelHi: String(nav.labelHi || 'लिंक').trim().slice(0, 60),
      icon: String(nav.icon || 'Link').trim().slice(0, 40),
      href: sanitizePublicNavHref(nav.href),
      visible: Boolean(nav.visible),
      mobileVisible: nav.mobileVisible !== false,
      order: idx,
      parentId: nav.parentId ? String(nav.parentId).slice(0, 64) : undefined,
      location: nav.location === 'FOOTER' ? 'FOOTER' : 'HEADER',
    }));
  }

  if (clean.appAppearance) {
    const appCfg = clean.appAppearance;
    clean.appAppearance = {
      ...appCfg,
      appName: String(appCfg.appName || 'Monika Industries ERP').trim().slice(0, 80),
      appShortName: String(appCfg.appShortName || 'Monika B2B').trim().slice(0, 32),
      appLogoUrl: sanitizeSafeUrl(appCfg.appLogoUrl),
      splashBgColor: sanitizeHexColor(appCfg.splashBgColor, '#0B1528'),
      statusBarThemeColor: sanitizeHexColor(appCfg.statusBarThemeColor, '#0F2544'),
      loginThemeBg: sanitizeHexColor(appCfg.loginThemeBg, '#0B1528'),
      homeThemeBg: sanitizeHexColor(appCfg.homeThemeBg, '#FAF8F4'),
      primaryColor: sanitizeHexColor(appCfg.primaryColor, '#0F2544'),
      secondaryColor: sanitizeHexColor(appCfg.secondaryColor, '#C8A258'),
      mobileWelcomeTaglineEn: String(appCfg.mobileWelcomeTaglineEn || '').slice(0, 160),
      mobileWelcomeTaglineHi: String(appCfg.mobileWelcomeTaglineHi || '').slice(0, 160),
    };
  }

  return clean;
}

export function registerDesignerStudioRoutes(app: Express, deps: DesignerStudioRouteDeps): void {
  const { requireAuth, requireRoles, pushAudit } = deps;

  // Public live published design payload (no auth required — strips hidden contacts & expired banners)
  app.get('/api/designer-studio/public', (_req: Request, res: Response) => {
    const studio = getDesignerStudioState();
    const state = loadState();
    const pub = structuredClone(studio.published);
    // Filter out hidden contact fields & expired/inactive banners on public response
    pub.contactControl.fields = (pub.contactControl.fields || []).filter((f) => f.visible);
    pub.banners = (pub.banners || []).filter(isBannerCurrentlyActive);
    pub.productCatalogueDisplay.allowPublicSellingRate = false;
    pub.productCatalogueDisplay.allowPublicStockQty = false;

    const publishedTerms = listManagedTermsDocuments().filter((d) => d.status === 'PUBLISHED');

    res.json({
      published: pub,
      lastPublishedAt: studio.lastPublishedAt,
      lastPublishedBy: studio.lastPublishedBy,
      contactSettings: state.contactSettings.status === 'PUBLISHED' ? state.contactSettings : null,
      managedTerms: publishedTerms,
    });
  });

  // Public published Terms & Conditions (all published scopes)
  app.get('/api/terms/public', (_req: Request, res: Response) => {
    const docs = listManagedTermsDocuments().filter((d) => d.status === 'PUBLISHED');
    res.json({ documents: docs });
  });

  // Authenticated Terms Acceptance — preserves immutable historical snapshot of exact accepted terms
  app.post('/api/terms/:scope/accept', requireAuth, (req: AuthedReq, res: Response) => {
    const actor = req.authUser!;
    const scope = String(req.params.scope || '').toUpperCase() as TermsScopeKey;
    if (!VALID_TERMS_SCOPES.includes(scope)) {
      res.status(400).json({ error: 'Invalid terms scope.' });
      return;
    }
    const contextRef = req.body?.contextRef ? String(req.body.contextRef).trim().slice(0, 120) : undefined;
    const rec = recordTermsAcceptance({
      userId: actor.id,
      retailerId: actor.retailerId,
      userName: actor.name,
      scope,
      contextRef,
    });
    if (!rec) {
      res.status(404).json({ error: 'No published Terms & Conditions found for this scope.' });
      return;
    }
    res.status(201).json({ success: true, acceptance: rec });
  });

  // Designer Manager & Admin full workbench state
  app.get(
    '/api/designer-studio/state',
    requireAuth,
    requireRoles('DESIGN_MANAGER', 'ADMIN'),
    (req: AuthedReq, res: Response) => {
      const actor = req.authUser!;
      const studio = getDesignerStudioState();
      const state = loadState();
      const companyNames = Array.from(
        new Set(
          state.products
            .filter((p) => !p.isArchived && p.brand)
            .map((p) => p.brand)
        )
      ).sort();
      const categoryKeys = Array.from(
        new Set(
          state.products
            .filter((p) => !p.isArchived && p.category)
            .map((p) => p.category)
        )
      ).sort();

      const canPublish =
        isAdminRole(actor.role) || actor.designPermissions?.publishContent !== false;

      res.json({
        ...studio,
        canPublish,
        isAdminActor: isAdminRole(actor.role),
        contactSettings: state.contactSettings,
        managedTerms: listManagedTermsDocuments(),
        termsAcceptances: listTermsAcceptanceRecords({ limit: 50 }),
        companyNames,
        categoryKeys,
      });
    }
  );

  // Save Draft (does NOT affect live public site until Published)
  app.put(
    '/api/designer-studio/draft',
    requireAuth,
    requireRoles('DESIGN_MANAGER', 'ADMIN'),
    (req: AuthedReq, res: Response) => {
      const actor = req.authUser!;
      const body = (req.body?.config || req.body || {}) as Partial<DesignerStudioConfig>;
      const sanitized = sanitizeDesignerStudioPayload(body, isAdminRole(actor.role));
      const savedDraft = saveDesignerStudioDraft(sanitized, actor.name);

      const state = loadState();
      pushAudit(
        state,
        actor,
        'DESIGN_STUDIO_UPDATE',
        'Saved Designer Studio Draft',
        `Theme preset: ${savedDraft.activePresetId} · Sections: ${savedDraft.homeSections.length}`,
        { module: 'CMS' }
      );
      saveState(state);

      res.json({
        success: true,
        draft: savedDraft,
        message: 'Design draft saved. Live customers will not see changes until you click "Publish Live".',
      });
    }
  );

  // Publish Live + create immutable version snapshot + sync safe portal presentation settings
  app.post(
    '/api/designer-studio/publish',
    requireAuth,
    requireRoles('DESIGN_MANAGER', 'ADMIN'),
    (req: AuthedReq, res: Response) => {
      const actor = req.authUser!;
      if (!isAdminRole(actor.role) && actor.designPermissions?.publishContent === false) {
        res.status(403).json({
          error: 'Direct Publish permission is disabled for your account. Save as Draft and ask Admin to publish.',
        });
        return;
      }

      const incoming = req.body?.config
        ? sanitizeDesignerStudioPayload(req.body.config as Partial<DesignerStudioConfig>, isAdminRole(actor.role))
        : undefined;
      const note = String(req.body?.note || 'Published via Designer Manager Studio').trim().slice(0, 200);
      const { published, version } = publishDesignerStudioConfig(incoming, actor.name, note);

      const state = loadState();
      if (state.companySettings.shopkeeperPortalSettings) {
        state.companySettings.shopkeeperPortalSettings.homeWelcomeMessageEn =
          published.shopkeeperPortalDesign.welcomeSubtitleEn;
        state.companySettings.shopkeeperPortalSettings.homeWelcomeMessageHi =
          published.shopkeeperPortalDesign.welcomeSubtitleHi;
      }
      if (state.cmsState?.published) {
        state.cmsState.published.primaryColor = published.colors.primary;
        state.cmsState.published.accentColor = published.colors.accent;
        const heroSec = published.homeSections.find((s) => s.type === 'HERO_BANNER');
        if (heroSec) {
          state.cmsState.published.frontPageHeadline = heroSec.titleEn;
          state.cmsState.published.frontPageSubheading =
            heroSec.subtitleEn || state.cmsState.published.frontPageSubheading;
        }
      }

      pushAudit(
        state,
        actor,
        'CMS_PUBLISH',
        `Published Designer Studio ${version.versionLabel}`,
        `${version.diffSummary.join(', ')} — ${note}`,
        { module: 'CMS' }
      );
      saveState(state);

      const fullState = getDesignerStudioState();
      res.json({
        success: true,
        published,
        version,
        versions: fullState.versions,
        lastPublishedAt: fullState.lastPublishedAt,
        lastPublishedBy: fullState.lastPublishedBy,
        message: `Published live (${version.versionLabel}) to Public Website, App & Shopkeeper Portal.`,
      });
    }
  );

  // Restore previous version snapshot
  app.post(
    '/api/designer-studio/restore',
    requireAuth,
    requireRoles('DESIGN_MANAGER', 'ADMIN'),
    (req: AuthedReq, res: Response) => {
      const actor = req.authUser!;
      if (!isAdminRole(actor.role) && actor.designPermissions?.publishContent === false) {
        res.status(403).json({ error: 'Restore permission requires Publish access or Admin approval.' });
        return;
      }
      const versionId = String(req.body?.versionId || '').trim();
      if (!versionId) {
        res.status(400).json({ error: 'versionId is required.' });
        return;
      }
      const result = restoreDesignerStudioVersion(versionId, actor.name);
      if (!result.ok) {
        res.status(404).json({ error: result.error });
        return;
      }
      const state = loadState();
      pushAudit(
        state,
        actor,
        'CMS_PUBLISH',
        'Restored Previous Design Version',
        `Restored version ${versionId} by ${actor.name}`,
        { module: 'CMS' }
      );
      saveState(state);
      const fullState = getDesignerStudioState();
      res.json({
        success: true,
        ...fullState,
        message: 'Previous design version restored and published live.',
      });
    }
  );

  // Managed Terms & Conditions — List all 10 scopes + acceptance audit records
  app.get(
    '/api/designer-studio/terms',
    requireAuth,
    requireRoles('DESIGN_MANAGER', 'ADMIN'),
    (_req: AuthedReq, res: Response) => {
      res.json({
        documents: listManagedTermsDocuments(),
        acceptances: listTermsAcceptanceRecords({ limit: 80 }),
      });
    }
  );

  // Save Draft or Publish a Terms & Conditions scope
  app.put(
    '/api/designer-studio/terms/:scope',
    requireAuth,
    requireRoles('DESIGN_MANAGER', 'ADMIN'),
    (req: AuthedReq, res: Response) => {
      const actor = req.authUser!;
      const scope = String(req.params.scope || '').toUpperCase() as TermsScopeKey;
      if (!VALID_TERMS_SCOPES.includes(scope)) {
        res.status(400).json({ error: 'Invalid Terms & Conditions scope.' });
        return;
      }
      const publish = Boolean(req.body?.publish);
      if (publish && !isAdminRole(actor.role) && actor.designPermissions?.publishContent === false) {
        res.status(403).json({ error: 'Publish permission is disabled for your account. Save as Draft instead.' });
        return;
      }
      const sections: TermsSectionItem[] = Array.isArray(req.body?.sections) ? req.body.sections : [];
      const doc = saveManagedTermsDocument({
        scope,
        titleEn: String(req.body?.titleEn || '').trim(),
        titleHi: String(req.body?.titleHi || '').trim(),
        sections,
        publish,
        requireReacceptance: typeof req.body?.requireReacceptance === 'boolean' ? req.body.requireReacceptance : undefined,
        actorName: actor.name,
      });

      const state = loadState();
      pushAudit(
        state,
        actor,
        publish ? 'CMS_PUBLISH' : 'DESIGN_STUDIO_UPDATE',
        `${publish ? 'Published' : 'Saved Draft'} Terms (${scope} v${doc.versionNumber})`,
        `${doc.titleEn} · Sections: ${doc.sections.length}`,
        { module: 'CMS' }
      );
      saveState(state);

      res.json({
        success: true,
        document: doc,
        documents: listManagedTermsDocuments(),
        message: publish
          ? `Terms (${scope}) published as v${doc.versionNumber}. Previous historical acceptances remain preserved.`
          : `Draft saved for ${scope}.`,
      });
    }
  );

  // Restore historical Terms version
  app.post(
    '/api/designer-studio/terms/:scope/restore',
    requireAuth,
    requireRoles('DESIGN_MANAGER', 'ADMIN'),
    (req: AuthedReq, res: Response) => {
      const actor = req.authUser!;
      const scope = String(req.params.scope || '').toUpperCase() as TermsScopeKey;
      if (!VALID_TERMS_SCOPES.includes(scope)) {
        res.status(400).json({ error: 'Invalid Terms scope.' });
        return;
      }
      const versionNumber = Number(req.body?.versionNumber);
      if (!Number.isFinite(versionNumber)) {
        res.status(400).json({ error: 'Valid versionNumber is required.' });
        return;
      }
      const result = restoreManagedTermsVersion(scope, versionNumber, actor.name);
      if (!result.ok) {
        res.status(404).json({ error: result.error });
        return;
      }
      const state = loadState();
      pushAudit(
        state,
        actor,
        'CMS_PUBLISH',
        `Restored Terms (${scope}) from v${versionNumber}`,
        `Published as v${result.document.versionNumber} by ${actor.name}`,
        { module: 'CMS' }
      );
      saveState(state);
      res.json({
        success: true,
        document: result.document,
        documents: listManagedTermsDocuments(),
      });
    }
  );

  // Delete unpublished DRAFT Terms (never deletes published terms or accepted history)
  app.delete(
    '/api/designer-studio/terms/:scope/draft',
    requireAuth,
    requireRoles('DESIGN_MANAGER', 'ADMIN'),
    (req: AuthedReq, res: Response) => {
      const scope = String(req.params.scope || '').toUpperCase() as TermsScopeKey;
      if (!VALID_TERMS_SCOPES.includes(scope)) {
        res.status(400).json({ error: 'Invalid Terms scope.' });
        return;
      }
      const result = deleteDraftManagedTerms(scope);
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ success: true, documents: listManagedTermsDocuments() });
    }
  );

  // Safe Contact Info update for Designer Manager (strictly contact presentation fields, never financial/auth)
  app.put(
    '/api/designer-studio/contact-settings',
    requireAuth,
    requireRoles('DESIGN_MANAGER', 'ADMIN'),
    (req: AuthedReq, res: Response) => {
      const actor = req.authUser!;
      if (!isAdminRole(actor.role) && actor.designPermissions?.editContactFooterInfo === false) {
        res.status(403).json({ error: 'Edit Contact & Footer permission is disabled for your account.' });
        return;
      }
      const b = req.body || {};
      const state = loadState();
      const cs = state.contactSettings;
      if (typeof b.companyName === 'string') cs.companyName = b.companyName.trim().slice(0, 120);
      if (typeof b.phone === 'string') cs.companyPhone = b.phone.trim().slice(0, 40);
      if (typeof b.companyPhone === 'string') cs.companyPhone = b.companyPhone.trim().slice(0, 40);
      if (typeof b.alternatePhone === 'string') cs.customerSupportPhone = b.alternatePhone.trim().slice(0, 40);
      if (typeof b.whatsappNumber === 'string') cs.whatsappNumber = b.whatsappNumber.trim().slice(0, 40);
      if (typeof b.email === 'string') cs.email = b.email.trim().slice(0, 120);
      if (typeof b.address === 'string') cs.officeAddress = b.address.trim().slice(0, 300);
      if (typeof b.officeHours === 'string') cs.businessHours = b.officeHours.trim().slice(0, 120);
      if (typeof b.mapLink === 'string') cs.googleMapsUrl = sanitizeSafeUrl(b.mapLink);
      if (b.status === 'PUBLISHED' || b.status === 'UNPUBLISHED') cs.status = b.status;
      cs.updatedAt = new Date().toISOString();
      cs.updatedBy = actor.name;

      pushAudit(
        state,
        actor,
        'FRONT_PAGE_UPDATE',
        'Updated Public & Portal Contact Information',
        `Phone: ${cs.companyPhone} · Email: ${cs.email} · Status: ${cs.status}`,
        { module: 'CMS' }
      );
      saveState(state);
      res.json({ success: true, contactSettings: cs });
    }
  );
}

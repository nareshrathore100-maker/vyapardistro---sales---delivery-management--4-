import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Building2,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FileText,
  Globe,
  History,
  Image as ImageIcon,
  Layout,
  Menu,
  Monitor,
  Palette,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Store,
  Tablet,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { erpApiFetch } from '../../utils/erpApi';
import {
  BUILTIN_THEME_PRESETS,
  ContactDisplayLocation,
  DEFAULT_DESIGNER_STUDIO_CONFIG,
  DesignerBannerConfig,
  DesignerColorTheme,
  DesignerHomeSection,
  DesignerNavItem,
  DesignerStudioConfig,
  DesignerStudioVersionRecord,
  ManagedTermsDocument,
  ManagedTermsAcceptanceRecord,
  NumberDisplayPattern,
  ShopkeeperDashboardSectionsConfig,
  TermsScopeKey,
  formatDisplayPhoneNumber,
} from '../../types/designerStudio';
import { DesignerLivePreviewCanvas } from './DesignerLivePreviewCanvas';

type StudioSectionId =
  | 'THEME'
  | 'HOME_BUILDER'
  | 'CATALOGUE'
  | 'COMPANIES_CATEGORIES'
  | 'CONTACT_CONTROL'
  | 'SHOPKEEPER_PORTAL'
  | 'SHOPKEEPER_CONTACT'
  | 'TERMS'
  | 'BANNERS'
  | 'NAVIGATION'
  | 'APP_APPEARANCE'
  | 'PUBLISH'
  | 'HISTORY';

const STUDIO_SECTIONS: Array<{
  id: StudioSectionId;
  num: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  defaultTarget: 'WEBSITE' | 'SHOPKEEPER' | 'APP';
}> = [
  { id: 'THEME', num: '01', label: 'Website Theme & Appearance', icon: Palette, defaultTarget: 'WEBSITE' },
  { id: 'HOME_BUILDER', num: '02', label: 'Public Home Page Builder', icon: Layout, defaultTarget: 'WEBSITE' },
  { id: 'CATALOGUE', num: '03', label: 'Product Catalogue Display', icon: ShoppingBag, defaultTarget: 'WEBSITE' },
  { id: 'COMPANIES_CATEGORIES', num: '04', label: 'Company & Category Display', icon: Building2, defaultTarget: 'WEBSITE' },
  { id: 'CONTACT_CONTROL', num: '05', label: 'Contact Information Control', icon: Phone, defaultTarget: 'WEBSITE' },
  { id: 'SHOPKEEPER_PORTAL', num: '06', label: 'Shopkeeper Portal Design', icon: Store, defaultTarget: 'SHOPKEEPER' },
  { id: 'SHOPKEEPER_CONTACT', num: '07', label: 'Shopkeeper Contact Display', icon: Phone, defaultTarget: 'SHOPKEEPER' },
  { id: 'TERMS', num: '08', label: 'Terms & Conditions Manager', icon: FileText, defaultTarget: 'WEBSITE' },
  { id: 'BANNERS', num: '09', label: 'Banners & Promotions', icon: ImageIcon, defaultTarget: 'WEBSITE' },
  { id: 'NAVIGATION', num: '10', label: 'Navigation & Menu Manager', icon: Menu, defaultTarget: 'WEBSITE' },
  { id: 'APP_APPEARANCE', num: '11', label: 'App Appearance', icon: Smartphone, defaultTarget: 'APP' },
  { id: 'PUBLISH', num: '12', label: 'Preview & Publish Live', icon: Send, defaultTarget: 'WEBSITE' },
  { id: 'HISTORY', num: '13', label: 'Design History & Restore', icon: History, defaultTarget: 'WEBSITE' },
];

const COLOR_LABELS: Array<{ key: keyof DesignerColorTheme; label: string }> = [
  { key: 'primary', label: 'Primary Brand Color' },
  { key: 'secondary', label: 'Secondary Color' },
  { key: 'accent', label: 'Accent Color' },
  { key: 'background', label: 'Page Background' },
  { key: 'headerBg', label: 'Header Background' },
  { key: 'headerText', label: 'Header Text' },
  { key: 'footerBg', label: 'Footer Background' },
  { key: 'footerText', label: 'Footer Text' },
  { key: 'sidebarBg', label: 'Sidebar Background' },
  { key: 'sidebarText', label: 'Sidebar Text' },
  { key: 'buttonBg', label: 'Button Background' },
  { key: 'buttonText', label: 'Button Text' },
  { key: 'headingColor', label: 'Heading Text' },
  { key: 'textColor', label: 'Body Text' },
  { key: 'cardBg', label: 'Card Surface' },
  { key: 'borderColor', label: 'Border Color' },
  { key: 'statusSuccess', label: 'Success Status' },
  { key: 'statusWarning', label: 'Warning Status' },
  { key: 'statusDanger', label: 'Danger Status' },
  { key: 'statusInfo', label: 'Info Status' },
];

const ALL_CONTACT_LOCATIONS: Array<{ key: ContactDisplayLocation; label: string }> = [
  { key: 'WEBSITE_HEADER', label: 'Header' },
  { key: 'PUBLIC_HOME', label: 'Public Home' },
  { key: 'CONTACT_PAGE', label: 'Contact Page' },
  { key: 'FOOTER', label: 'Footer' },
  { key: 'SHOPKEEPER_HOME', label: 'Shopkeeper Home' },
  { key: 'SHOPKEEPER_DASHBOARD', label: 'Shopkeeper Dashboard' },
  { key: 'ABOUT_SECTION', label: 'About Section' },
  { key: 'MOBILE_APP_HOME', label: 'Mobile App' },
];

const NUMBER_PATTERNS: Array<{ key: NumberDisplayPattern; label: string; sample: string }> = [
  { key: 'RAW', label: 'Plain Digits', sample: '9649094777' },
  { key: 'SPACED', label: 'Spaced', sample: '96490 94777' },
  { key: 'INDIA_PREFIX', label: 'India +91', sample: '+91 96490 94777' },
  { key: 'MASKED', label: 'Masked', sample: '96490 XXXXX' },
  { key: 'CALL_US', label: 'Action Label: Call Us', sample: 'Call Us' },
  { key: 'WHATSAPP_US', label: 'Action Label: WhatsApp Us', sample: 'WhatsApp Us' },
];

const SHOPKEEPER_SECTION_LABELS: Array<{ key: keyof ShopkeeperDashboardSectionsConfig; label: string }> = [
  { key: 'welcomeSection', label: 'Welcome Section' },
  { key: 'shopProfile', label: 'Shop Profile Card' },
  { key: 'orderSummary', label: 'Order Summary' },
  { key: 'pendingOrders', label: 'Pending Orders' },
  { key: 'deliveredOrders', label: 'Delivered Orders' },
  { key: 'outstanding', label: 'Outstanding / Ledger Balance' },
  { key: 'paymentHistory', label: 'Payment History' },
  { key: 'productCatalogue', label: 'Product Catalogue' },
  { key: 'companyCategories', label: 'Company Categories' },
  { key: 'offers', label: 'Offers & Schemes' },
  { key: 'notifications', label: 'Notifications' },
  { key: 'contactSupport', label: 'Contact & Support Desk' },
  { key: 'termsAndConditions', label: 'Terms & Conditions' },
];

function computeChangedSections(draft: DesignerStudioConfig, published: DesignerStudioConfig): string[] {
  const diffs: string[] = [];
  if (JSON.stringify(draft.colors) !== JSON.stringify(published.colors)) diffs.push('Website Colors & Theme');
  if (JSON.stringify(draft.typography) !== JSON.stringify(published.typography)) diffs.push('Typography & Fonts');
  if (JSON.stringify(draft.layout) !== JSON.stringify(published.layout)) diffs.push('Layout & Spacing');
  if (JSON.stringify(draft.responsive) !== JSON.stringify(published.responsive)) diffs.push('Responsive Grid & Breakpoints');
  if (JSON.stringify(draft.homeSections) !== JSON.stringify(published.homeSections)) diffs.push('Public Home Page Sections');
  if (JSON.stringify(draft.productCatalogueDisplay) !== JSON.stringify(published.productCatalogueDisplay)) diffs.push('Product Catalogue Display');
  if (JSON.stringify(draft.companyCategoryDisplay) !== JSON.stringify(published.companyCategoryDisplay)) diffs.push('Company & Category Display');
  if (JSON.stringify(draft.contactControl) !== JSON.stringify(published.contactControl)) diffs.push('Contact Information Visibility');
  if (JSON.stringify(draft.shopkeeperPortalDesign) !== JSON.stringify(published.shopkeeperPortalDesign)) diffs.push('Shopkeeper Portal Design');
  if (JSON.stringify(draft.shopkeeperContactDisplay) !== JSON.stringify(published.shopkeeperContactDisplay)) diffs.push('Shopkeeper Contact Display Settings');
  if (JSON.stringify(draft.banners) !== JSON.stringify(published.banners)) diffs.push('Banners & Promotions');
  if (JSON.stringify(draft.navigationItems) !== JSON.stringify(published.navigationItems)) diffs.push('Navigation & Menu');
  if (JSON.stringify(draft.appAppearance) !== JSON.stringify(published.appAppearance)) diffs.push('Mobile App Appearance');
  return diffs;
}

export const DesignerStudioWorkbench: React.FC = () => {
  const { products } = useApp();

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<DesignerStudioConfig>(DEFAULT_DESIGNER_STUDIO_CONFIG);
  const [published, setPublished] = useState<DesignerStudioConfig>(DEFAULT_DESIGNER_STUDIO_CONFIG);
  const [versions, setVersions] = useState<DesignerStudioVersionRecord[]>([]);
  const [companyNames, setCompanyNames] = useState<string[]>([]);
  const [categoryKeys, setCategoryKeys] = useState<string[]>([]);
  const [managedTerms, setManagedTerms] = useState<ManagedTermsDocument[]>([]);
  const [termsAcceptances, setTermsAcceptances] = useState<ManagedTermsAcceptanceRecord[]>([]);
  const [canPublish, setCanPublish] = useState(true);
  const [lastPublishedAt, setLastPublishedAt] = useState<string | null>(null);
  const [lastPublishedBy, setLastPublishedBy] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<StudioSectionId>('THEME');
  const [previewTarget, setPreviewTarget] = useState<'WEBSITE' | 'SHOPKEEPER' | 'APP'>('WEBSITE');
  const [viewport, setViewport] = useState<'DESKTOP' | 'TABLET' | 'MOBILE'>('DESKTOP');
  const [selectedHomeSectionId, setSelectedHomeSectionId] = useState<string | null>('sec-hero');
  const [selectedTermsScope, setSelectedTermsScope] = useState<TermsScopeKey>('PUBLIC_WEBSITE');
  const [termsDraftTitleEn, setTermsDraftTitleEn] = useState('');
  const [termsDraftTitleHi, setTermsDraftTitleHi] = useState('');
  const [termsDraftReaccept, setTermsDraftReaccept] = useState(false);
  const [termsDraftSections, setTermsDraftSections] = useState<ManagedTermsDocument['sections']>([]);

  const [customPresetName, setCustomPresetName] = useState('');
  const [publishNote, setPublishNote] = useState('');
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const notify = (ok: boolean, msg: string) => {
    setFeedback({ ok, msg });
    setTimeout(() => setFeedback(null), 5000);
  };

  const loadStudioState = useCallback(async () => {
    setLoading(true);
    try {
      const json = await erpApiFetch<{
        draft?: DesignerStudioConfig;
        published?: DesignerStudioConfig;
        versions?: DesignerStudioVersionRecord[];
        companyNames?: string[];
        categoryKeys?: string[];
        managedTerms?: ManagedTermsDocument[];
        termsAcceptances?: ManagedTermsAcceptanceRecord[];
        canPublish?: boolean;
        lastPublishedAt?: string | null;
        lastPublishedBy?: string | null;
      }>('/api/designer-studio/state');
      setDraft(json.draft || DEFAULT_DESIGNER_STUDIO_CONFIG);
      setPublished(json.published || DEFAULT_DESIGNER_STUDIO_CONFIG);
      setVersions(json.versions || []);
      setCompanyNames(json.companyNames || []);
      setCategoryKeys(json.categoryKeys || []);
      setManagedTerms(json.managedTerms || []);
      setTermsAcceptances(json.termsAcceptances || []);
      setCanPublish(json.canPublish !== false);
      setLastPublishedAt(json.lastPublishedAt || null);
      setLastPublishedBy(json.lastPublishedBy || null);
    } catch (e) {
      notify(false, e instanceof Error ? e.message : 'Unable to load Designer Studio');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStudioState();
  }, [loadStudioState]);

  // Sync Terms editor when selectedTermsScope or managedTerms updates
  useEffect(() => {
    const doc = managedTerms.find((d) => d.scope === selectedTermsScope);
    if (doc) {
      setTermsDraftTitleEn(doc.titleEn);
      setTermsDraftTitleHi(doc.titleHi);
      setTermsDraftReaccept(Boolean(doc.requireReacceptance));
      setTermsDraftSections(doc.sections || []);
    }
  }, [selectedTermsScope, managedTerms]);

  const changedSections = useMemo(() => computeChangedSections(draft, published), [draft, published]);
  const hasUnsavedDiffVsLive = changedSections.length > 0;

  const handleSaveDraft = async () => {
    setBusy(true);
    try {
      const json = await erpApiFetch<{ draft: DesignerStudioConfig; message?: string }>(
        '/api/designer-studio/draft',
        {
          method: 'PUT',
          body: JSON.stringify({ config: draft }),
        }
      );
      setDraft(json.draft);
      notify(true, json.message || 'Draft saved (live site unchanged until published).');
    } catch (e) {
      notify(false, e instanceof Error ? e.message : 'Save draft failed');
    } finally {
      setBusy(false);
    }
  };

  const handlePublishLive = async () => {
    setBusy(true);
    try {
      const json = await erpApiFetch<{
        published: DesignerStudioConfig;
        versions?: DesignerStudioVersionRecord[];
        lastPublishedAt?: string | null;
        lastPublishedBy?: string | null;
        message?: string;
      }>('/api/designer-studio/publish', {
        method: 'POST',
        body: JSON.stringify({
          config: draft,
          note: publishNote.trim() || `Published ${changedSections.join(', ') || 'design update'}`,
        }),
      });
      setPublished(json.published);
      setDraft(json.published);
      setVersions(json.versions || []);
      setLastPublishedAt(json.lastPublishedAt || new Date().toISOString());
      setLastPublishedBy(json.lastPublishedBy || null);
      setPublishNote('');
      setShowPublishModal(false);
      notify(true, json.message || 'Published live to Public Website, App & Shopkeeper Portal.');
    } catch (e) {
      notify(false, e instanceof Error ? e.message : 'Publish failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreVersion = async (versionId: string) => {
    setBusy(true);
    try {
      const json = await erpApiFetch<{
        draft: DesignerStudioConfig;
        published: DesignerStudioConfig;
        versions?: DesignerStudioVersionRecord[];
        lastPublishedAt?: string | null;
        lastPublishedBy?: string | null;
        message?: string;
      }>('/api/designer-studio/restore', {
        method: 'POST',
        body: JSON.stringify({ versionId }),
      });
      setDraft(json.draft);
      setPublished(json.published);
      setVersions(json.versions || []);
      setLastPublishedAt(json.lastPublishedAt || null);
      setLastPublishedBy(json.lastPublishedBy || null);
      notify(true, json.message || 'Previous version restored and published live.');
    } catch (e) {
      notify(false, e instanceof Error ? e.message : 'Restore failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTerms = async (publish: boolean) => {
    setBusy(true);
    try {
      const json = await erpApiFetch<{ documents?: ManagedTermsDocument[]; message?: string }>(
        `/api/designer-studio/terms/${selectedTermsScope}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            titleEn: termsDraftTitleEn,
            titleHi: termsDraftTitleHi,
            sections: termsDraftSections,
            requireReacceptance: termsDraftReaccept,
            publish,
          }),
        }
      );
      setManagedTerms(json.documents || []);
      notify(true, json.message || 'Terms saved.');
    } catch (e) {
      notify(false, e instanceof Error ? e.message : 'Terms save failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreTerms = async (versionNumber: number) => {
    setBusy(true);
    try {
      const json = await erpApiFetch<{ documents?: ManagedTermsDocument[] }>(
        `/api/designer-studio/terms/${selectedTermsScope}/restore`,
        {
          method: 'POST',
          body: JSON.stringify({ versionNumber }),
        }
      );
      setManagedTerms(json.documents || []);
      notify(true, `Restored ${selectedTermsScope} from v${versionNumber}.`);
    } catch (e) {
      notify(false, e instanceof Error ? e.message : 'Terms restore failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTermsDraft = async () => {
    setBusy(true);
    try {
      const json = await erpApiFetch<{ documents?: ManagedTermsDocument[] }>(
        `/api/designer-studio/terms/${selectedTermsScope}/draft`,
        {
          method: 'DELETE',
        }
      );
      setManagedTerms(json.documents || []);
      notify(true, 'Unpublished draft deleted; reverted to system default.');
    } catch (e) {
      notify(false, e instanceof Error ? e.message : 'Delete draft failed');
    } finally {
      setBusy(false);
    }
  };

  // Helpers for reordering arrays
  const moveHomeSection = (idx: number, dir: -1 | 1) => {
    setDraft((prev) => {
      const arr = [...prev.homeSections].sort((a, b) => a.order - b.order);
      const target = idx + dir;
      if (target < 0 || target >= arr.length) return prev;
      [arr[idx], arr[target]] = [arr[target], arr[idx]];
      return { ...prev, homeSections: arr.map((s, i) => ({ ...s, order: i })) };
    });
  };

  const duplicateHomeSection = (sec: DesignerHomeSection) => {
    const clone: DesignerHomeSection = {
      ...sec,
      id: `sec-custom-${Date.now()}`,
      type: 'CUSTOM_BLOCK',
      label: `${sec.label} (Copy)`,
      order: draft.homeSections.length,
    };
    setDraft((prev) => ({ ...prev, homeSections: [...prev.homeSections, clone] }));
    setSelectedHomeSectionId(clone.id);
  };

  const addCustomHomeSection = () => {
    const newSec: DesignerHomeSection = {
      id: `sec-custom-${Date.now()}`,
      type: 'CUSTOM_BLOCK',
      label: 'Custom Highlight Section',
      titleEn: 'New Promotional Section',
      titleHi: 'नया प्रचार अनुभाग',
      subtitleEn: 'Add custom distributor highlights or festival announcements here.',
      subtitleHi: '',
      bodyTextEn: '',
      visible: true,
      order: draft.homeSections.length,
    };
    setDraft((prev) => ({ ...prev, homeSections: [...prev.homeSections, newSec] }));
    setSelectedHomeSectionId(newSec.id);
  };

  const orderedHomeSections = useMemo(
    () => [...draft.homeSections].sort((a, b) => a.order - b.order),
    [draft.homeSections]
  );

  const selectedHomeSection = useMemo(
    () => orderedHomeSections.find((s) => s.id === selectedHomeSectionId) || orderedHomeSections[0] || null,
    [orderedHomeSections, selectedHomeSectionId]
  );

  const currentTermsDoc = useMemo(
    () => managedTerms.find((d) => d.scope === selectedTermsScope) || null,
    [managedTerms, selectedTermsScope]
  );

  if (loading) {
    return (
      <div className="mi-card p-10 text-center text-sm text-[var(--erp-muted)]">
        Loading Monika Industries Visual Designer Studio...
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* ==================== TOP STUDIO COMMAND BAR ==================== */}
      <div className="bg-[#0B1528] text-white rounded-2xl p-3.5 border border-slate-700/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#C8A258] text-[#0B1528] flex items-center justify-center shrink-0">
            <Palette className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-black text-sm tracking-tight flex items-center gap-2 flex-wrap">
              <span>Designer Manager Studio — Website, App &amp; Shopkeeper Builder</span>
              {hasUnsavedDiffVsLive ? (
                <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold border border-amber-400/40">
                  Draft Ahead of Live ({changedSections.length} changed)
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold border border-emerald-400/40">
                  Live Synced
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-300">
              {lastPublishedAt
                ? `Last Published: ${new Date(lastPublishedAt).toLocaleString('en-IN')} by ${lastPublishedBy || 'Designer'}`
                : 'Presentation-only Studio · Financial, Auth, User ID & Stock APIs remain protected'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Preview Target Switcher */}
          <div className="flex rounded-lg bg-slate-900 border border-slate-700 p-0.5 text-[11px] font-bold">
            {(
              [
                ['WEBSITE', 'Website', Globe],
                ['SHOPKEEPER', 'Shopkeeper', Store],
                ['APP', 'App', Smartphone],
              ] as const
            ).map(([k, lbl, Icon]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPreviewTarget(k)}
                className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 cursor-pointer ${
                  previewTarget === k ? 'bg-[#C8A258] text-[#0B1528]' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {lbl}
              </button>
            ))}
          </div>

          {/* Viewport Switcher */}
          <div className="flex rounded-lg bg-slate-900 border border-slate-700 p-0.5 text-[11px]">
            {(
              [
                ['DESKTOP', Monitor],
                ['TABLET', Tablet],
                ['MOBILE', Smartphone],
              ] as const
            ).map(([vp, Icon]) => (
              <button
                key={vp}
                type="button"
                onClick={() => setViewport(vp)}
                title={`${vp} Preview`}
                className={`p-1.5 rounded-md cursor-pointer ${
                  viewport === vp ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void handleSaveDraft()}
            disabled={busy}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" /> Save Draft
          </button>

          <button
            type="button"
            onClick={() => setShowPublishModal(true)}
            disabled={busy || !canPublish}
            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            title={canPublish ? 'Review changes and publish live' : 'Direct publish disabled — save Draft for Admin'}
          >
            <Send className="w-3.5 h-3.5" /> Publish Live
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center justify-between ${
            feedback.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
            {feedback.msg}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ==================== 3-PANEL STUDIO WORKBENCH ==================== */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
        {/* LEFT PANEL: 13 SECTIONS NAVIGATION */}
        <aside className="xl:col-span-2 bg-white dark:bg-slate-900 border border-[var(--erp-border)] rounded-2xl p-2 space-y-1">
          <div className="px-2.5 py-1.5 text-[10px] font-black uppercase tracking-wider text-[var(--erp-muted)]">
            Studio Controls (13)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-1 gap-1">
            {STUDIO_SECTIONS.map((sec) => {
              const Icon = sec.icon;
              const active = activeSection === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => {
                    setActiveSection(sec.id);
                    setPreviewTarget(sec.defaultTarget);
                  }}
                  className={`w-full text-left px-2.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0F2544] text-white'
                      : 'text-[var(--erp-text)] hover:bg-[var(--erp-surface-2)]'
                  }`}
                >
                  <span className={`font-mono text-[10px] ${active ? 'text-[#C8A258]' : 'text-[var(--erp-muted)]'}`}>
                    {sec.num}
                  </span>
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{sec.label}</span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* CENTRE PANEL: LIVE INTERACTIVE PREVIEW */}
        <section className="xl:col-span-6 h-[740px] flex flex-col">
          <DesignerLivePreviewCanvas
            config={draft}
            products={products}
            companyNames={companyNames}
            managedTerms={managedTerms}
            previewTarget={previewTarget}
            viewport={viewport}
            selectedSectionId={selectedHomeSectionId}
            onSelectSection={(id) => {
              setSelectedHomeSectionId(id);
              setActiveSection('HOME_BUILDER');
            }}
          />
        </section>

        {/* RIGHT PANEL: CONTEXTUAL INSPECTOR */}
        <aside className="xl:col-span-4 bg-white dark:bg-slate-900 border border-[var(--erp-border)] rounded-2xl p-4 h-[740px] overflow-y-auto space-y-4 text-xs">
          {/* 01. THEME & APPEARANCE */}
          {activeSection === 'THEME' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--erp-border)] pb-2">
                <h3 className="font-black text-sm text-[var(--erp-text)]">01. Theme, Colors, Typography &amp; Layout</h3>
                <button
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, colors: { ...DEFAULT_DESIGNER_STUDIO_CONFIG.colors }, typography: { ...DEFAULT_DESIGNER_STUDIO_CONFIG.typography }, layout: { ...DEFAULT_DESIGNER_STUDIO_CONFIG.layout }, activePresetId: 'royal-navy-gold' }))}
                  className="text-[11px] font-bold text-rose-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Reset Default
                </button>
              </div>

              {/* Built-in & Custom Theme Presets */}
              <div className="space-y-2">
                <div className="font-bold text-[11px] uppercase text-[var(--erp-muted)]">Theme Presets</div>
                <div className="grid grid-cols-2 gap-2">
                  {[...BUILTIN_THEME_PRESETS, ...(draft.customPresets || [])].map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          activePresetId: preset.id,
                          colors: { ...preset.colors },
                        }))
                      }
                      className={`p-2 rounded-xl border text-left cursor-pointer ${
                        draft.activePresetId === preset.id
                          ? 'border-blue-600 ring-2 ring-blue-200 bg-blue-50/40'
                          : 'border-[var(--erp-border)] hover:bg-[var(--erp-surface-2)]'
                      }`}
                    >
                      <div className="flex items-center gap-1 mb-1">
                        <span className="w-3.5 h-3.5 rounded-full border" style={{ backgroundColor: preset.colors.primary }} />
                        <span className="w-3.5 h-3.5 rounded-full border" style={{ backgroundColor: preset.colors.accent }} />
                        <span className="w-3.5 h-3.5 rounded-full border" style={{ backgroundColor: preset.colors.background }} />
                      </div>
                      <div className="font-bold text-[11px] truncate">{preset.name}</div>
                    </button>
                  ))}
                </div>
                <div className="flex gap-1.5 pt-1">
                  <input
                    type="text"
                    value={customPresetName}
                    onChange={(e) => setCustomPresetName(e.target.value)}
                    placeholder="Save current palette as custom preset..."
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const nm = customPresetName.trim();
                      if (!nm) return;
                      const id = `custom-${Date.now()}`;
                      setDraft((prev) => ({
                        ...prev,
                        activePresetId: id,
                        customPresets: [
                          ...(prev.customPresets || []),
                          { id, name: nm, colors: { ...prev.colors }, isBuiltIn: false },
                        ],
                      }));
                      setCustomPresetName('');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#0F2544] text-white font-bold cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              </div>

              {/* 20 Color Pickers + HEX */}
              <div className="space-y-2">
                <div className="font-bold text-[11px] uppercase text-[var(--erp-muted)]">Color System (Picker + HEX)</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {COLOR_LABELS.map(({ key, label }) => (
                    <div key={key} className="p-2 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] space-y-1">
                      <div className="text-[10px] font-bold text-[var(--erp-muted)]">{label}</div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={draft.colors[key]}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              colors: { ...p.colors, [key]: e.target.value },
                            }))
                          }
                          className="w-7 h-7 rounded border cursor-pointer"
                        />
                        <input
                          type="text"
                          value={draft.colors[key]}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              colors: { ...p.colors, [key]: e.target.value },
                            }))
                          }
                          className="w-full px-2 py-1 rounded border border-[var(--erp-border)] bg-white dark:bg-slate-800 font-mono text-[11px]"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Typography & Layout */}
              <div className="space-y-2 border-t border-[var(--erp-border)] pt-3">
                <div className="font-bold text-[11px] uppercase text-[var(--erp-muted)]">Typography &amp; Layout</div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[10px] font-bold">Heading Font</span>
                    <select
                      value={draft.typography.headingFont}
                      onChange={(e) => setDraft((p) => ({ ...p, typography: { ...p.typography, headingFont: e.target.value } }))}
                      className="w-full px-2 py-1.5 rounded-lg border border-[var(--erp-border)]"
                    >
                      <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                      <option value="Inter">Inter</option>
                      <option value="DM Sans">DM Sans</option>
                      <option value="Georgia">Georgia Serif</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] font-bold">Body Font</span>
                    <select
                      value={draft.typography.bodyFont}
                      onChange={(e) => setDraft((p) => ({ ...p, typography: { ...p.typography, bodyFont: e.target.value } }))}
                      className="w-full px-2 py-1.5 rounded-lg border border-[var(--erp-border)]"
                    >
                      <option value="DM Sans">DM Sans</option>
                      <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                      <option value="Inter">Inter</option>
                      <option value="system-ui">System Sans</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] font-bold">Base Size ({draft.typography.baseFontSizePx}px)</span>
                    <input
                      type="range"
                      min={12}
                      max={19}
                      value={draft.typography.baseFontSizePx}
                      onChange={(e) => setDraft((p) => ({ ...p, typography: { ...p.typography, baseFontSizePx: Number(e.target.value) } }))}
                      className="w-full"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] font-bold">Corner Radius ({draft.layout.borderRadiusPx}px)</span>
                    <input
                      type="range"
                      min={0}
                      max={24}
                      value={draft.layout.borderRadiusPx}
                      onChange={(e) => setDraft((p) => ({ ...p, layout: { ...p.layout, borderRadiusPx: Number(e.target.value) } }))}
                      className="w-full"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] font-bold">Logo Position</span>
                    <select
                      value={draft.layout.logoPosition}
                      onChange={(e) => setDraft((p) => ({ ...p, layout: { ...p.layout, logoPosition: e.target.value as 'LEFT' | 'CENTER' } }))}
                      className="w-full px-2 py-1.5 rounded-lg border border-[var(--erp-border)]"
                    >
                      <option value="LEFT">Left Aligned</option>
                      <option value="CENTER">Center Aligned</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] font-bold">Button Style</span>
                    <select
                      value={draft.layout.buttonStyle}
                      onChange={(e) => setDraft((p) => ({ ...p, layout: { ...p.layout, buttonStyle: e.target.value as DesignerStudioConfig['layout']['buttonStyle'] } }))}
                      className="w-full px-2 py-1.5 rounded-lg border border-[var(--erp-border)]"
                    >
                      <option value="SOLID">Solid</option>
                      <option value="OUTLINE">Outline</option>
                      <option value="ROUNDED_PILL">Rounded Pill</option>
                      <option value="SHARP">Sharp</option>
                    </select>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* 02. PUBLIC HOME PAGE BUILDER */}
          {activeSection === 'HOME_BUILDER' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--erp-border)] pb-2">
                <h3 className="font-black text-sm">02. Public Home Page Builder ({orderedHomeSections.length})</h3>
                <button
                  type="button"
                  onClick={addCustomHomeSection}
                  className="px-2.5 py-1 rounded-lg bg-[#0F2544] text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Section
                </button>
              </div>

              <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
                {orderedHomeSections.map((sec, idx) => (
                  <div
                    key={sec.id}
                    onClick={() => setSelectedHomeSectionId(sec.id)}
                    className={`p-2 rounded-xl border flex items-center justify-between gap-2 cursor-pointer ${
                      selectedHomeSection?.id === sec.id
                        ? 'border-amber-500 bg-amber-50/60'
                        : 'border-[var(--erp-border)] bg-[var(--erp-surface-2)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold truncate">{sec.label}</div>
                      <div className="text-[10px] text-[var(--erp-muted)] truncate">{sec.titleEn}</div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDraft((prev) => ({
                            ...prev,
                            homeSections: prev.homeSections.map((s) =>
                              s.id === sec.id ? { ...s, visible: !s.visible } : s
                            ),
                          }));
                        }}
                        className={`p-1 rounded cursor-pointer ${sec.visible ? 'text-emerald-700 bg-emerald-100' : 'text-slate-500 bg-slate-200'}`}
                        title={sec.visible ? 'Visible — click to hide' : 'Hidden — click to show'}
                      >
                        {sec.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveHomeSection(idx, -1);
                        }}
                        className="p-1 rounded bg-white border border-slate-200 cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveHomeSection(idx, 1);
                        }}
                        className="p-1 rounded bg-white border border-slate-200 cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          duplicateHomeSection(sec);
                        }}
                        className="p-1 rounded bg-white border border-slate-200 cursor-pointer"
                        title="Duplicate section"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      {sec.type === 'CUSTOM_BLOCK' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDraft((prev) => ({
                              ...prev,
                              homeSections: prev.homeSections.filter((s) => s.id !== sec.id),
                            }));
                          }}
                          className="p-1 rounded bg-rose-100 text-rose-700 cursor-pointer"
                          title="Remove custom section"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {selectedHomeSection && (
                <div className="p-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] space-y-2.5">
                  <div className="font-black text-xs">Editing: {selectedHomeSection.label}</div>
                  <input
                    type="text"
                    value={selectedHomeSection.titleEn}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        homeSections: p.homeSections.map((s) =>
                          s.id === selectedHomeSection.id ? { ...s, titleEn: e.target.value } : s
                        ),
                      }))
                    }
                    placeholder="Section Title (English)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-white"
                  />
                  <input
                    type="text"
                    value={selectedHomeSection.titleHi}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        homeSections: p.homeSections.map((s) =>
                          s.id === selectedHomeSection.id ? { ...s, titleHi: e.target.value } : s
                        ),
                      }))
                    }
                    placeholder="Section Title (Hindi)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-white"
                  />
                  <input
                    type="text"
                    value={selectedHomeSection.subtitleEn || ''}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        homeSections: p.homeSections.map((s) =>
                          s.id === selectedHomeSection.id ? { ...s, subtitleEn: e.target.value } : s
                        ),
                      }))
                    }
                    placeholder="Subtitle (English)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-white"
                  />
                  <textarea
                    rows={3}
                    value={selectedHomeSection.bodyTextEn || ''}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        homeSections: p.homeSections.map((s) =>
                          s.id === selectedHomeSection.id ? { ...s, bodyTextEn: e.target.value } : s
                        ),
                      }))
                    }
                    placeholder="Body Text / Description"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-white"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={selectedHomeSection.ctaLabelEn || ''}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          homeSections: p.homeSections.map((s) =>
                            s.id === selectedHomeSection.id ? { ...s, ctaLabelEn: e.target.value } : s
                          ),
                        }))
                      }
                      placeholder="CTA Label"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-white"
                    />
                    <input
                      type="text"
                      value={selectedHomeSection.ctaTarget || ''}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          homeSections: p.homeSections.map((s) =>
                            s.id === selectedHomeSection.id ? { ...s, ctaTarget: e.target.value } : s
                          ),
                        }))
                      }
                      placeholder="#contact or #catalogue"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-white font-mono"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 03. PRODUCT CATALOGUE DISPLAY */}
          {activeSection === 'CATALOGUE' && (
            <div className="space-y-3">
              <h3 className="font-black text-sm border-b border-[var(--erp-border)] pb-2">
                03. Public Product Catalogue Display
              </h3>
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                <div>
                  <strong>Strict Public Price &amp; Stock Guard Active:</strong> Trade Selling Rate, Wholesale/Distributor/Special Rates, and Stock Quantities are stripped on the server from all public website APIs. Only approved MRP &amp; product details are shown publicly.
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['showCompanyName', 'Company Name'],
                    ['showCompanyLogo', 'Company Logo'],
                    ['showProductImage', 'Product Image'],
                    ['showProductName', 'Product Name'],
                    ['showProductDetails', 'Product Details'],
                    ['showProductDescription', 'Description'],
                    ['showProductCategory', 'Category'],
                    ['showMrp', 'MRP (Public Safe)'],
                    ['showSizeWeight', 'Size / Weight'],
                    ['showPackagingInfo', 'Packaging Info'],
                    ['showProductHighlights', 'Highlights'],
                    ['showSearchBar', 'Search Bar'],
                    ['showQuickViewButton', 'Quick View Button'],
                    ['showCategoryBadge', 'Category Badge'],
                  ] as const
                ).map(([k, lbl]) => (
                  <label key={k} className="flex items-center gap-2 p-2 rounded-lg border border-[var(--erp-border)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(draft.productCatalogueDisplay[k])}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          productCatalogueDisplay: { ...p.productCatalogueDisplay, [k]: e.target.checked },
                        }))
                      }
                    />
                    <span className="font-semibold text-[11px]">{lbl}</span>
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--erp-border)]">
                <label className="space-y-1">
                  <span className="text-[10px] font-bold">Default View</span>
                  <select
                    value={draft.productCatalogueDisplay.defaultView}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        productCatalogueDisplay: { ...p.productCatalogueDisplay, defaultView: e.target.value as 'GRID' | 'LIST' },
                      }))
                    }
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--erp-border)]"
                  >
                    <option value="GRID">Grid View</option>
                    <option value="LIST">List View</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-bold">Desktop Columns</span>
                  <select
                    value={draft.productCatalogueDisplay.desktopGridCols}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        productCatalogueDisplay: { ...p.productCatalogueDisplay, desktopGridCols: Number(e.target.value) },
                      }))
                    }
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--erp-border)]"
                  >
                    <option value={2}>2 Columns</option>
                    <option value={3}>3 Columns</option>
                    <option value={4}>4 Columns</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-bold">Mobile Layout</span>
                  <select
                    value={draft.productCatalogueDisplay.mobileLayout}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        productCatalogueDisplay: {
                          ...p.productCatalogueDisplay,
                          mobileLayout: e.target.value as DesignerStudioConfig['productCatalogueDisplay']['mobileLayout'],
                        },
                      }))
                    }
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--erp-border)]"
                  >
                    <option value="TWO_COL">2-Column Compact</option>
                    <option value="SINGLE_COL">1-Column Large</option>
                    <option value="COMPACT_ROW">Compact List Rows</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-bold">Name Size ({draft.productCatalogueDisplay.productNameSizePx}px)</span>
                  <input
                    type="range"
                    min={12}
                    max={20}
                    value={draft.productCatalogueDisplay.productNameSizePx}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        productCatalogueDisplay: { ...p.productCatalogueDisplay, productNameSizePx: Number(e.target.value) },
                      }))
                    }
                    className="w-full"
                  />
                </label>
              </div>
            </div>
          )}

          {/* 04. COMPANY & CATEGORY DISPLAY */}
          {activeSection === 'COMPANIES_CATEGORIES' && (
            <div className="space-y-3">
              <h3 className="font-black text-sm border-b border-[var(--erp-border)] pb-2">
                04. Company &amp; Category Display (Display-Only)
              </h3>
              <p className="text-[11px] text-[var(--erp-muted)]">
                Show/hide companies or categories on public pages, feature brands, and set display order without altering or deleting product master records.
              </p>
              <div className="space-y-1.5">
                {companyNames.map((company, idx) => {
                  const existing = draft.companyCategoryDisplay.companyOverrides.find(
                    (o) => o.companyName.toLowerCase() === company.toLowerCase()
                  ) || { companyName: company, visible: true, showLogo: true, featured: false, displayOrder: idx };

                  const updateCompany = (patch: Partial<typeof existing>) => {
                    setDraft((prev) => {
                      const list = [...prev.companyCategoryDisplay.companyOverrides];
                      const i = list.findIndex((o) => o.companyName.toLowerCase() === company.toLowerCase());
                      const nextItem = { ...existing, ...patch };
                      if (i >= 0) list[i] = nextItem;
                      else list.push(nextItem);
                      return {
                        ...prev,
                        companyCategoryDisplay: { ...prev.companyCategoryDisplay, companyOverrides: list },
                      };
                    });
                  };

                  return (
                    <div key={company} className="p-2.5 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold">{company}</span>
                        <div className="flex items-center gap-2 text-[11px]">
                          <label className="flex items-center gap-1 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={existing.visible}
                              onChange={(e) => updateCompany({ visible: e.target.checked })}
                            />
                            Show
                          </label>
                          <label className="flex items-center gap-1 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={existing.featured}
                              onChange={(e) => updateCompany({ featured: e.target.checked })}
                            />
                            Featured
                          </label>
                          <input
                            type="number"
                            value={existing.displayOrder}
                            onChange={(e) => updateCompany({ displayOrder: Number(e.target.value) })}
                            className="w-14 px-1.5 py-0.5 rounded border border-[var(--erp-border)] bg-white font-mono"
                            title="Display Order"
                          />
                        </div>
                      </div>
                      <input
                        type="text"
                        value={existing.descriptionEn || ''}
                        onChange={(e) => updateCompany({ descriptionEn: e.target.value })}
                        placeholder="Short brand showcase description (optional)"
                        className="w-full px-2 py-1 rounded border border-[var(--erp-border)] bg-white text-[11px]"
                      />
                    </div>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-[var(--erp-border)] space-y-1.5">
                <div className="font-bold text-[11px] uppercase text-[var(--erp-muted)]">Product Categories ({categoryKeys.length})</div>
                {categoryKeys.map((cat, idx) => {
                  const existing = draft.companyCategoryDisplay.categoryOverrides.find(
                    (o) => o.categoryKey === cat
                  ) || { categoryKey: cat, labelEn: cat, labelHi: '', visible: true, featured: false, displayOrder: idx };

                  const updateCat = (patch: Partial<typeof existing>) => {
                    setDraft((prev) => {
                      const list = [...prev.companyCategoryDisplay.categoryOverrides];
                      const i = list.findIndex((o) => o.categoryKey === cat);
                      const nextItem = { ...existing, ...patch };
                      if (i >= 0) list[i] = nextItem;
                      else list.push(nextItem);
                      return {
                        ...prev,
                        companyCategoryDisplay: { ...prev.companyCategoryDisplay, categoryOverrides: list },
                      };
                    });
                  };

                  return (
                    <div key={cat} className="p-2 rounded-lg border border-[var(--erp-border)] flex items-center justify-between gap-2">
                      <span className="font-semibold truncate">{cat}</span>
                      <div className="flex items-center gap-2 text-[11px]">
                        <label className="flex items-center gap-1 cursor-pointer">
                          <input type="checkbox" checked={existing.visible} onChange={(e) => updateCat({ visible: e.target.checked })} />
                          Show
                        </label>
                        <input
                          type="number"
                          value={existing.displayOrder}
                          onChange={(e) => updateCat({ displayOrder: Number(e.target.value) })}
                          className="w-12 px-1 py-0.5 rounded border border-[var(--erp-border)] font-mono"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 05. CONTACT INFORMATION CONTROL */}
          {activeSection === 'CONTACT_CONTROL' && (
            <div className="space-y-3">
              <h3 className="font-black text-sm border-b border-[var(--erp-border)] pb-2">
                05. Contact Information Control (11 Fields · 8 Locations)
              </h3>
              <p className="text-[11px] text-[var(--erp-muted)]">
                Control exactly which official contact fields appear on Website, Footer, Shopkeeper Portal &amp; App. Hidden fields are stripped server-side from public payloads.
              </p>
              <div className="space-y-2.5">
                {draft.contactControl.fields.map((field, idx) => (
                  <div key={field.key} className="p-2.5 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={field.visible}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              contactControl: {
                                ...p.contactControl,
                                fields: p.contactControl.fields.map((f, i) =>
                                  i === idx ? { ...f, visible: e.target.checked } : f
                                ),
                              },
                            }))
                          }
                        />
                        <span>{field.label}</span>
                      </label>
                      <div className="flex items-center gap-2 text-[10px]">
                        <label className="flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={field.desktopVisible}
                            onChange={(e) =>
                              setDraft((p) => ({
                                ...p,
                                contactControl: {
                                  ...p.contactControl,
                                  fields: p.contactControl.fields.map((f, i) =>
                                    i === idx ? { ...f, desktopVisible: e.target.checked } : f
                                  ),
                                },
                              }))
                            }
                          />
                          Desktop
                        </label>
                        <label className="flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={field.mobileVisible}
                            onChange={(e) =>
                              setDraft((p) => ({
                                ...p,
                                contactControl: {
                                  ...p.contactControl,
                                  fields: p.contactControl.fields.map((f, i) =>
                                    i === idx ? { ...f, mobileVisible: e.target.checked } : f
                                  ),
                                },
                              }))
                            }
                          />
                          Mobile
                        </label>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={field.label}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            contactControl: {
                              ...p.contactControl,
                              fields: p.contactControl.fields.map((f, i) =>
                                i === idx ? { ...f, label: e.target.value } : f
                              ),
                            },
                          }))
                        }
                        className="px-2 py-1 rounded border border-[var(--erp-border)] bg-white text-[11px]"
                        placeholder="Display Label"
                      />
                      <input
                        type="text"
                        value={field.value}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            contactControl: {
                              ...p.contactControl,
                              fields: p.contactControl.fields.map((f, i) =>
                                i === idx ? { ...f, value: e.target.value } : f
                              ),
                            },
                          }))
                        }
                        className="px-2 py-1 rounded border border-[var(--erp-border)] bg-white text-[11px] font-mono"
                        placeholder="Value"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {ALL_CONTACT_LOCATIONS.map((loc) => {
                        const checked = field.locations.includes(loc.key);
                        return (
                          <label
                            key={loc.key}
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                              checked ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-slate-300 text-slate-600'
                            }`}
                          >
                            <input
                              type="checkbox"
                              className="hidden"
                              checked={checked}
                              onChange={() =>
                                setDraft((p) => ({
                                  ...p,
                                  contactControl: {
                                    ...p.contactControl,
                                    fields: p.contactControl.fields.map((f, i) => {
                                      if (i !== idx) return f;
                                      const locs = checked
                                        ? f.locations.filter((l) => l !== loc.key)
                                        : [...f.locations, loc.key];
                                      return { ...f, locations: locs };
                                    }),
                                  },
                                }))
                              }
                            />
                            {loc.label}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 06. SHOPKEEPER PORTAL DESIGN */}
          {activeSection === 'SHOPKEEPER_PORTAL' && (
            <div className="space-y-3">
              <h3 className="font-black text-sm border-b border-[var(--erp-border)] pb-2">
                06. Shopkeeper Portal Design &amp; Dashboard Sections
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['headerBgColor', 'Header BG'],
                    ['headerTextColor', 'Header Text'],
                    ['dashboardBg', 'Dashboard BG'],
                    ['accentColor', 'Accent Color'],
                    ['buttonBgColor', 'Button BG'],
                    ['buttonTextColor', 'Button Text'],
                  ] as const
                ).map(([k, lbl]) => (
                  <label key={k} className="space-y-1">
                    <span className="text-[10px] font-bold">{lbl}</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={draft.shopkeeperPortalDesign[k]}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            shopkeeperPortalDesign: { ...p.shopkeeperPortalDesign, [k]: e.target.value },
                          }))
                        }
                        className="w-7 h-7 rounded border"
                      />
                      <input
                        type="text"
                        value={draft.shopkeeperPortalDesign[k]}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            shopkeeperPortalDesign: { ...p.shopkeeperPortalDesign, [k]: e.target.value },
                          }))
                        }
                        className="w-full px-2 py-1 rounded border border-[var(--erp-border)] font-mono text-[11px]"
                      />
                    </div>
                  </label>
                ))}
              </div>

              <div className="space-y-2">
                <input
                  type="text"
                  value={draft.shopkeeperPortalDesign.welcomeTitleEn}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      shopkeeperPortalDesign: { ...p.shopkeeperPortalDesign, welcomeTitleEn: e.target.value },
                    }))
                  }
                  placeholder="Welcome Title (English)"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)]"
                />
                <input
                  type="text"
                  value={draft.shopkeeperPortalDesign.welcomeSubtitleEn}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      shopkeeperPortalDesign: { ...p.shopkeeperPortalDesign, welcomeSubtitleEn: e.target.value },
                    }))
                  }
                  placeholder="Welcome Subtitle (English)"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)]"
                />
                <label className="block space-y-1">
                  <span className="text-[10px] font-bold">
                    Card Corner Radius ({draft.shopkeeperPortalDesign.cardCornerRadiusPx}px)
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={24}
                    value={draft.shopkeeperPortalDesign.cardCornerRadiusPx}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        shopkeeperPortalDesign: {
                          ...p.shopkeeperPortalDesign,
                          cardCornerRadiusPx: Number(e.target.value),
                        },
                      }))
                    }
                    className="w-full"
                  />
                </label>
              </div>

              <div className="pt-2 border-t border-[var(--erp-border)] space-y-1.5">
                <div className="font-bold text-[11px] uppercase text-[var(--erp-muted)]">
                  Shopkeeper Dashboard Section Visibility (13)
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {SHOPKEEPER_SECTION_LABELS.map(({ key, label }) => (
                    <label key={key} className="flex items-center gap-2 p-1.5 rounded-lg border border-[var(--erp-border)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.shopkeeperPortalDesign.sections[key]}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            shopkeeperPortalDesign: {
                              ...p.shopkeeperPortalDesign,
                              sections: { ...p.shopkeeperPortalDesign.sections, [key]: e.target.checked },
                            },
                          }))
                        }
                      />
                      <span className="text-[11px] font-semibold">{label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 07. SHOPKEEPER CONTACT DISPLAY SETTINGS */}
          {activeSection === 'SHOPKEEPER_CONTACT' && (
            <div className="space-y-3">
              <h3 className="font-black text-sm border-b border-[var(--erp-border)] pb-2">
                07. Shopkeeper Contact Display &amp; Pattern Settings
              </h3>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ['showContactNumber', 'Show Primary Mobile'],
                    ['showWhatsAppNumber', 'Show WhatsApp'],
                    ['showOfficeNumber', 'Show Office Number'],
                    ['showSupportNumber', 'Show Support Number'],
                    ['desktopVisible', 'Show on Desktop'],
                    ['mobileVisible', 'Show on Mobile'],
                    ['showIcon', 'Show Phone/WA Icons'],
                    ['allowClickToCall', 'Click to Call'],
                    ['allowWhatsAppChat', 'Click to WhatsApp'],
                    ['allowCopyNumber', 'Copy Number Button'],
                    ['allowShowContactDetails', 'Expand Contact Details'],
                  ] as const
                ).map(([k, lbl]) => (
                  <label key={k} className="flex items-center gap-2 p-1.5 rounded-lg border border-[var(--erp-border)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(draft.shopkeeperContactDisplay[k])}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          shopkeeperContactDisplay: { ...p.shopkeeperContactDisplay, [k]: e.target.checked },
                        }))
                      }
                    />
                    <span className="text-[11px] font-semibold">{lbl}</span>
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={draft.shopkeeperContactDisplay.contactLabel}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, shopkeeperContactDisplay: { ...p.shopkeeperContactDisplay, contactLabel: e.target.value } }))
                  }
                  placeholder="Contact Label"
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)]"
                />
                <input
                  type="text"
                  value={draft.shopkeeperContactDisplay.contactName}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, shopkeeperContactDisplay: { ...p.shopkeeperContactDisplay, contactName: e.target.value } }))
                  }
                  placeholder="Contact Name"
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)]"
                />
                <input
                  type="text"
                  value={draft.shopkeeperContactDisplay.primaryNumber}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, shopkeeperContactDisplay: { ...p.shopkeeperContactDisplay, primaryNumber: e.target.value } }))
                  }
                  placeholder="Primary Number"
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] font-mono"
                />
                <input
                  type="text"
                  value={draft.shopkeeperContactDisplay.whatsappNumber}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, shopkeeperContactDisplay: { ...p.shopkeeperContactDisplay, whatsappNumber: e.target.value } }))
                  }
                  placeholder="WhatsApp Number"
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] font-mono"
                />
              </div>

              {/* Number Display Pattern (Display-Only) */}
              <div className="space-y-1.5 pt-1 border-t border-[var(--erp-border)]">
                <div className="font-bold text-[11px]">Number Display Pattern (Display-Only — Original Stored Number Unchanged)</div>
                <select
                  value={draft.shopkeeperContactDisplay.numberDisplayPattern}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      shopkeeperContactDisplay: {
                        ...p.shopkeeperContactDisplay,
                        numberDisplayPattern: e.target.value as NumberDisplayPattern,
                      },
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] font-semibold"
                >
                  {NUMBER_PATTERNS.map((np) => (
                    <option key={np.key} value={np.key}>
                      {np.label} — e.g. {np.sample}
                    </option>
                  ))}
                </select>
                <div className="text-[11px] font-mono text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded border border-emerald-200">
                  Preview Output: {formatDisplayPhoneNumber(draft.shopkeeperContactDisplay.primaryNumber, draft.shopkeeperContactDisplay.numberDisplayPattern)}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[10px] font-bold">Font Size ({draft.shopkeeperContactDisplay.fontSizePx}px)</span>
                  <input
                    type="range"
                    min={11}
                    max={24}
                    value={draft.shopkeeperContactDisplay.fontSizePx}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, shopkeeperContactDisplay: { ...p.shopkeeperContactDisplay, fontSizePx: Number(e.target.value) } }))
                    }
                    className="w-full"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-bold">Alignment</span>
                  <select
                    value={draft.shopkeeperContactDisplay.alignment}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, shopkeeperContactDisplay: { ...p.shopkeeperContactDisplay, alignment: e.target.value as 'LEFT' | 'CENTER' | 'RIGHT' } }))
                    }
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--erp-border)]"
                  >
                    <option value="LEFT">Left</option>
                    <option value="CENTER">Center</option>
                    <option value="RIGHT">Right</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-bold">Number Text Color</span>
                  <input
                    type="color"
                    value={draft.shopkeeperContactDisplay.numberColor}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, shopkeeperContactDisplay: { ...p.shopkeeperContactDisplay, numberColor: e.target.value } }))
                    }
                    className="w-full h-8 rounded border"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-bold">Card Background</span>
                  <input
                    type="color"
                    value={draft.shopkeeperContactDisplay.backgroundColor}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, shopkeeperContactDisplay: { ...p.shopkeeperContactDisplay, backgroundColor: e.target.value } }))
                    }
                    className="w-full h-8 rounded border"
                  />
                </label>
              </div>
            </div>
          )}

          {/* 08. TERMS & CONDITIONS MANAGER */}
          {activeSection === 'TERMS' && (
            <div className="space-y-3">
              <h3 className="font-black text-sm border-b border-[var(--erp-border)] pb-2">
                08. Terms &amp; Conditions Manager (10 Scopes + Immutable History)
              </h3>

              <select
                value={selectedTermsScope}
                onChange={(e) => setSelectedTermsScope(e.target.value as TermsScopeKey)}
                className="w-full px-2.5 py-2 rounded-xl border border-[var(--erp-border)] font-bold"
              >
                {managedTerms.map((d) => (
                  <option key={d.scope} value={d.scope}>
                    {d.scope.replace(/_/g, ' ')} — {d.status} (v{d.versionNumber})
                  </option>
                ))}
              </select>

              <div className="space-y-2">
                <input
                  type="text"
                  value={termsDraftTitleEn}
                  onChange={(e) => setTermsDraftTitleEn(e.target.value)}
                  placeholder="Terms Title (English)"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] font-bold"
                />
                <input
                  type="text"
                  value={termsDraftTitleHi}
                  onChange={(e) => setTermsDraftTitleHi(e.target.value)}
                  placeholder="Terms Title (Hindi)"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)]"
                />
                <label className="flex items-center gap-2 text-[11px] font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={termsDraftReaccept}
                    onChange={(e) => setTermsDraftReaccept(e.target.checked)}
                  />
                  Require renewed shopkeeper acceptance on new published version
                </label>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[11px]">Sections ({termsDraftSections.length})</span>
                  <button
                    type="button"
                    onClick={() =>
                      setTermsDraftSections((prev) => [
                        ...prev,
                        {
                          id: `ts-${Date.now()}`,
                          heading: `${prev.length + 1}. New Clause`,
                          body: '',
                          listStyle: 'PARAGRAPH',
                          order: prev.length,
                        },
                      ])
                    }
                    className="px-2 py-1 rounded bg-[#0F2544] text-white text-[10px] font-bold cursor-pointer"
                  >
                    + Add Clause
                  </button>
                </div>
                {termsDraftSections.map((sec, idx) => (
                  <div key={sec.id} className="p-2.5 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={sec.heading}
                        onChange={(e) =>
                          setTermsDraftSections((prev) =>
                            prev.map((s, i) => (i === idx ? { ...s, heading: e.target.value } : s))
                          )
                        }
                        className="flex-1 px-2 py-1 rounded border border-[var(--erp-border)] bg-white font-bold"
                      />
                      <button
                        type="button"
                        onClick={() => setTermsDraftSections((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 rounded bg-rose-100 text-rose-700 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <textarea
                      rows={3}
                      value={sec.body}
                      onChange={(e) =>
                        setTermsDraftSections((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, body: e.target.value } : s))
                        )
                      }
                      className="w-full px-2 py-1 rounded border border-[var(--erp-border)] bg-white"
                    />
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveTerms(false)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--erp-border)] font-bold cursor-pointer"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  disabled={busy || !canPublish}
                  onClick={() => void handleSaveTerms(true)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                >
                  Publish New Version
                </button>
                {currentTermsDoc?.status === 'DRAFT' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDeleteTermsDraft()}
                    className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-bold cursor-pointer"
                  >
                    Delete Draft
                  </button>
                )}
              </div>

              {currentTermsDoc && currentTermsDoc.previousVersions.length > 0 && (
                <div className="pt-2 border-t border-[var(--erp-border)] space-y-1.5">
                  <div className="font-bold text-[11px] text-[var(--erp-muted)]">
                    Version History (Restore Anytime — Accepted Records Preserved)
                  </div>
                  {currentTermsDoc.previousVersions.map((pv) => (
                    <div key={pv.versionNumber} className="p-2 rounded-lg border border-[var(--erp-border)] flex items-center justify-between">
                      <div>
                        <span className="font-mono font-bold">v{pv.versionNumber}</span> · {pv.publishedBy}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRestoreTerms(pv.versionNumber)}
                        className="px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold cursor-pointer"
                      >
                        Restore
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2 border-t border-[var(--erp-border)] space-y-1">
                <div className="font-bold text-[11px] text-[var(--erp-muted)]">
                  Immutable Historical Acceptance Records ({termsAcceptances.length})
                </div>
                {termsAcceptances.slice(0, 5).map((acc) => (
                  <div key={acc.id} className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-[10px] font-mono">
                    {acc.userName} accepted {acc.scope} v{acc.versionNumber} · {new Date(acc.acceptedAt).toLocaleString('en-IN')}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 09. BANNERS & PROMOTIONS */}
          {activeSection === 'BANNERS' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--erp-border)] pb-2">
                <h3 className="font-black text-sm">09. Banners &amp; Promotional Sections</h3>
                <button
                  type="button"
                  onClick={() =>
                    setDraft((p) => ({
                      ...p,
                      banners: [
                        ...p.banners,
                        {
                          id: `bn-${Date.now()}`,
                          titleEn: 'New Seasonal Wholesale Offer',
                          titleHi: 'नया मौसमी ऑफर',
                          subtitleEn: 'Limited period B2B distributor scheme.',
                          desktopImageUrl: '',
                          mobileImageUrl: '',
                          buttonText: 'Explore Catalogue',
                          buttonLink: '#catalogue',
                          placement: 'HERO_TOP',
                          startDate: new Date().toISOString().slice(0, 10),
                          endDate: '2027-12-31',
                          isActive: true,
                          displayOrder: p.banners.length,
                        } as DesignerBannerConfig,
                      ],
                    }))
                  }
                  className="px-2.5 py-1 rounded-lg bg-[#0F2544] text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Banner
                </button>
              </div>
              <p className="text-[11px] text-[var(--erp-muted)]">
                Expired banners (past End Date) or inactive banners are automatically excluded from all public APIs.
              </p>
              {draft.banners.map((b, idx) => {
                const today = new Date().toISOString().slice(0, 10);
                const expired = Boolean(b.endDate && today > b.endDate);
                return (
                  <div key={b.id} className="p-2.5 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-1.5 font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={b.isActive}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              banners: p.banners.map((x, i) => (i === idx ? { ...x, isActive: e.target.checked } : x)),
                            }))
                          }
                        />
                        <span>{expired ? 'EXPIRED' : b.isActive ? 'ACTIVE' : 'INACTIVE'}</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setDraft((p) => ({ ...p, banners: p.banners.filter((_, i) => i !== idx) }))}
                        className="p-1 rounded bg-rose-100 text-rose-700 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={b.titleEn}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          banners: p.banners.map((x, i) => (i === idx ? { ...x, titleEn: e.target.value } : x)),
                        }))
                      }
                      placeholder="Banner Title"
                      className="w-full px-2 py-1 rounded border border-[var(--erp-border)] bg-white font-bold"
                    />
                    <input
                      type="text"
                      value={b.subtitleEn}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          banners: p.banners.map((x, i) => (i === idx ? { ...x, subtitleEn: e.target.value } : x)),
                        }))
                      }
                      placeholder="Banner Subtitle"
                      className="w-full px-2 py-1 rounded border border-[var(--erp-border)] bg-white"
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="date"
                        value={b.startDate}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            banners: p.banners.map((x, i) => (i === idx ? { ...x, startDate: e.target.value } : x)),
                          }))
                        }
                        className="px-2 py-1 rounded border border-[var(--erp-border)] bg-white font-mono text-[11px]"
                      />
                      <input
                        type="date"
                        value={b.endDate}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            banners: p.banners.map((x, i) => (i === idx ? { ...x, endDate: e.target.value } : x)),
                          }))
                        }
                        className="px-2 py-1 rounded border border-[var(--erp-border)] bg-white font-mono text-[11px]"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 10. NAVIGATION & MENU MANAGER */}
          {activeSection === 'NAVIGATION' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--erp-border)] pb-2">
                <h3 className="font-black text-sm">10. Navigation &amp; Menu Manager</h3>
                <button
                  type="button"
                  onClick={() =>
                    setDraft((p) => ({
                      ...p,
                      navigationItems: [
                        ...p.navigationItems,
                        {
                          id: `nav-${Date.now()}`,
                          labelEn: 'New Link',
                          labelHi: 'नया लिंक',
                          icon: 'Link',
                          href: '#catalogue',
                          visible: true,
                          mobileVisible: true,
                          order: p.navigationItems.length,
                          location: 'HEADER',
                        } as DesignerNavItem,
                      ],
                    }))
                  }
                  className="px-2.5 py-1 rounded-lg bg-[#0F2544] text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Menu
                </button>
              </div>
              <p className="text-[11px] text-[var(--erp-muted)]">
                Public navigation links accept safe public anchors (#companies, #catalogue, #about, #contact) and never bypass backend role authorization.
              </p>
              {draft.navigationItems.map((nav, idx) => (
                <div key={nav.id} className="p-2.5 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={nav.visible}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            navigationItems: p.navigationItems.map((n, i) => (i === idx ? { ...n, visible: e.target.checked } : n)),
                          }))
                        }
                      />
                      <span>{nav.labelEn}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((p) => ({ ...p, navigationItems: p.navigationItems.filter((_, i) => i !== idx) }))
                      }
                      className="p-1 rounded bg-rose-100 text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={nav.labelEn}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          navigationItems: p.navigationItems.map((n, i) => (i === idx ? { ...n, labelEn: e.target.value } : n)),
                        }))
                      }
                      placeholder="Label (EN)"
                      className="px-2 py-1 rounded border border-[var(--erp-border)] bg-white"
                    />
                    <input
                      type="text"
                      value={nav.href}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          navigationItems: p.navigationItems.map((n, i) => (i === idx ? { ...n, href: e.target.value } : n)),
                        }))
                      }
                      placeholder="#catalogue"
                      className="px-2 py-1 rounded border border-[var(--erp-border)] bg-white font-mono"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 11. APP APPEARANCE */}
          {activeSection === 'APP_APPEARANCE' && (
            <div className="space-y-3">
              <h3 className="font-black text-sm border-b border-[var(--erp-border)] pb-2">
                11. Mobile App &amp; PWA Appearance
              </h3>
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-[11px] space-y-1">
                <div className="font-bold">Dynamic Live Update vs Android APK Rebuild:</div>
                <div><strong>Updates Dynamically Instantly:</strong> App Colors, Home/Login Theme, Welcome Tagline, Banners, Product Catalogue &amp; Contact Bar.</div>
                <div><strong>Requires Native APK Rebuild:</strong> Android Launcher Icon binary, Native OS Splash Screen drawable, and Android Package ID.</div>
              </div>

              <div className="space-y-2">
                <input
                  type="text"
                  value={draft.appAppearance.appName}
                  onChange={(e) => setDraft((p) => ({ ...p, appAppearance: { ...p.appAppearance, appName: e.target.value } }))}
                  placeholder="App Display Name"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)]"
                />
                <input
                  type="text"
                  value={draft.appAppearance.mobileWelcomeTaglineEn}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, appAppearance: { ...p.appAppearance, mobileWelcomeTaglineEn: e.target.value } }))
                  }
                  placeholder="Mobile Welcome Tagline"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)]"
                />
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['splashBgColor', 'Splash BG'],
                      ['statusBarThemeColor', 'Status Bar'],
                      ['primaryColor', 'App Primary'],
                      ['secondaryColor', 'App Accent'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <label key={k} className="space-y-1">
                      <span className="text-[10px] font-bold">{lbl}</span>
                      <input
                        type="color"
                        value={draft.appAppearance[k]}
                        onChange={(e) => setDraft((p) => ({ ...p, appAppearance: { ...p.appAppearance, [k]: e.target.value } }))}
                        className="w-full h-8 rounded border"
                      />
                    </label>
                  ))}
                </div>
                <div className="space-y-1.5 pt-1">
                  {(
                    [
                      ['showProductCatalogueOnHome', 'Show Product Catalogue on App Home'],
                      ['showContactBarInApp', 'Show Contact Bar in Mobile App'],
                      ['showBannersInApp', 'Show Active Promotional Banners in App'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <label key={k} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.appAppearance[k]}
                        onChange={(e) => setDraft((p) => ({ ...p, appAppearance: { ...p.appAppearance, [k]: e.target.checked } }))}
                      />
                      <span className="font-semibold text-[11px]">{lbl}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 12. PREVIEW & PUBLISH */}
          {activeSection === 'PUBLISH' && (
            <div className="space-y-3">
              <h3 className="font-black text-sm border-b border-[var(--erp-border)] pb-2">
                12. Preview &amp; Publish Live
              </h3>
              <div className="p-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] space-y-2">
                <div className="font-bold text-xs">Draft vs Live Summary ({changedSections.length} section changes)</div>
                {changedSections.length === 0 ? (
                  <p className="text-[11px] text-emerald-700 font-semibold">
                    Draft matches currently published live design.
                  </p>
                ) : (
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-amber-800 font-semibold">
                    {changedSections.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                )}
              </div>
              <textarea
                rows={3}
                value={publishNote}
                onChange={(e) => setPublishNote(e.target.value)}
                placeholder="Release note for version history (e.g. Diwali Theme & Updated Contact Pattern)"
                className="w-full px-3 py-2 rounded-xl border border-[var(--erp-border)]"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleSaveDraft()}
                  disabled={busy}
                  className="flex-1 py-2 rounded-xl border border-[var(--erp-border)] font-bold cursor-pointer"
                >
                  Save Draft Only
                </button>
                <button
                  type="button"
                  onClick={() => setShowPublishModal(true)}
                  disabled={busy || !canPublish}
                  className="flex-1 py-2 rounded-xl bg-emerald-600 text-white font-black cursor-pointer disabled:opacity-40"
                >
                  Review &amp; Publish Live
                </button>
              </div>
            </div>
          )}

          {/* 13. DESIGN HISTORY & RESTORE */}
          {activeSection === 'HISTORY' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--erp-border)] pb-2">
                <h3 className="font-black text-sm">13. Design History &amp; 1-Click Restore</h3>
                <button type="button" onClick={() => void loadStudioState()} className="p-1.5 rounded-lg border cursor-pointer">
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
              {versions.length === 0 ? (
                <p className="text-[11px] text-[var(--erp-muted)]">No published versions recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {versions.map((v) => (
                    <div key={v.id} className="p-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-2)] space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-black text-xs text-[#0F2544]">{v.versionLabel}</span>
                        <span className="text-[10px] font-mono text-[var(--erp-muted)]">
                          {new Date(v.publishedAt).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="text-[11px] font-semibold">By {v.publishedBy} · {v.note}</div>
                      {v.diffSummary?.length > 0 && (
                        <div className="text-[10px] text-[var(--erp-muted)]">{v.diffSummary.join(' · ')}</div>
                      )}
                      <button
                        type="button"
                        disabled={busy || !canPublish}
                        onClick={() => void handleRestoreVersion(v.id)}
                        className="mt-1 px-3 py-1 rounded-lg bg-[#0F2544] hover:bg-blue-800 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <RotateCcw className="w-3 h-3" /> Restore This Version Live
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* ==================== PUBLISH CONFIRMATION MODAL ==================== */}
      {showPublishModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-[#0B1528] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h3 className="font-black text-sm">Confirm Publish Live</h3>
                <p className="text-[11px] text-slate-300">
                  Changes will immediately update Public Website, Shopkeeper Portal &amp; Dynamic App Theme.
                </p>
              </div>
              <button type="button" onClick={() => setShowPublishModal(false)} className="text-slate-300 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="font-bold text-slate-900">Sections Changed ({changedSections.length}):</div>
                {changedSections.length === 0 ? (
                  <p className="text-slate-600">Republishing current verified snapshot as a new version.</p>
                ) : (
                  <ul className="list-disc pl-4 space-y-0.5 text-slate-800 font-semibold">
                    {changedSections.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Version Release Note</label>
                <input
                  type="text"
                  value={publishNote}
                  onChange={(e) => setPublishNote(e.target.value)}
                  placeholder="Describe this live update..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPublishModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handlePublishLive()}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" /> {busy ? 'Publishing...' : 'Confirm & Publish Live'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

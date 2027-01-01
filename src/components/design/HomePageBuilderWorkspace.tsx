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
  GripVertical,
  History,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Minimize2,
  Monitor,
  Palette,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ContactDisplayPlacement,
  DEFAULT_HOME_PAGE_BUILDER_CONFIG,
  DEFAULT_HOME_PAGE_SERVICE_STRIP,
  DEFAULT_WHY_CHOOSE_ITEMS,
  HomePageAvailabilityPolicy,
  HomePageBuilderConfig,
  HomePageContactField,
  HomePageEligibilityAlert,
  HomePagePromoBanner,
  HomePageSectionBlock,
  HomePageSectionKind,
  MasterCompanySummary,
  MasterProductSummary,
  UploadedMediaSummary,
} from '../../types/homePageBuilder';
import { resolveDraftHomePageForPreview } from '../../utils/homePagePreviewResolver';
import { HomePageLiveRenderer } from '../home/HomePageLiveRenderer';
import { HomePageThemeControlsPanel } from './HomePageThemeControlsPanel';
import { HomePageCatalogueControlPanel } from './HomePageCatalogueControlPanel';

type InspectorTab = 'SECTIONS' | 'CATALOGUE' | 'THEME' | 'BANNERS' | 'CONTACT' | 'POLICY';
type PreviewViewport = 'DESKTOP' | 'TABLET' | 'MOBILE';

interface VersionSummary {
  id: string;
  versionLabel: string;
  publishedAt: string;
  publishedBy: string;
  note?: string;
  diffSummary?: string[];
  hasHomePageBuilder?: boolean;
}

const ADDABLE_SECTION_KINDS: Array<{ kind: HomePageSectionKind; label: string; heading: string }> = [
  { kind: 'HERO_BANNER', label: 'Hero Banner', heading: 'Your Trusted FMCG Distribution Partner' },
  { kind: 'COMPANY_SECTION', label: 'Shop by Company', heading: 'Shop by Company' },
  { kind: 'DISPOSABLE_HIGHLIGHT', label: 'Disposable Manufacturing', heading: 'Disposable Products — Manufacturing & Wholesale' },
  { kind: 'PRODUCT_CATEGORIES', label: 'Shop by Category', heading: 'Shop by Category' },
  { kind: 'FEATURED_PRODUCTS', label: 'Top Products', heading: 'Top Wholesale Products' },
  { kind: 'COMPANY_PRODUCTS', label: 'Company-wise Products', heading: 'Company-wise Product Catalogue' },
  { kind: 'PROMO_BANNERS', label: 'Retailer Schemes & Offers', heading: 'Retailer Schemes & Offers' },
  { kind: 'WHY_CHOOSE_US', label: 'Why Choose Monika Industries', heading: 'Why Choose Monika Industries' },
  { kind: 'ABOUT_US', label: 'About Us', heading: 'About Monika Industries' },
  { kind: 'CONTACT_SECTION', label: 'Contact Section', heading: 'Contact Monika Industries' },
];

export const HomePageBuilderWorkspace: React.FC = () => {
  const [draft, setDraft] = useState<HomePageBuilderConfig>(() =>
    structuredClone(DEFAULT_HOME_PAGE_BUILDER_CONFIG)
  );
  const [masterCompanies, setMasterCompanies] = useState<MasterCompanySummary[]>([]);
  const [masterProducts, setMasterProducts] = useState<MasterProductSummary[]>([]);
  const [uploadedMedia, setUploadedMedia] = useState<UploadedMediaSummary[]>([]);
  const [eligibilityAlerts, setEligibilityAlerts] = useState<HomePageEligibilityAlert[]>([]);
  const [versions, setVersions] = useState<VersionSummary[]>([]);
  const [lastPublishedAt, setLastPublishedAt] = useState<string | undefined>();
  const [lastPublishedBy, setLastPublishedBy] = useState<string | undefined>();
  const [canPublish, setCanPublish] = useState(true);
  const [canRestoreVersion, setCanRestoreVersion] = useState(false);
  const [canChangePolicy, setCanChangePolicy] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [activeTab, setActiveTab] = useState<InspectorTab>('SECTIONS');
  const [selectedSectionId, setSelectedSectionId] = useState<string>('hpb-hero');
  const [viewport, setViewport] = useState<PreviewViewport>('DESKTOP');
  const [fullScreenPreview, setFullScreenPreview] = useState(false);
  const [showAddSectionMenu, setShowAddSectionMenu] = useState(false);
  const [showAlertsModal, setShowAlertsModal] = useState(false);
  const [showVersionsModal, setShowVersionsModal] = useState(false);
  const [publishNote, setPublishNote] = useState('');
  const [draggedSectionId, setDraggedSectionId] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);

  const notify = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  const fetchBuilderState = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await fetch('/api/designer-studio/homepage-builder', {
        credentials: 'include',
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || 'Failed to load Home Page Builder');
      if (data.draft) setDraft(data.draft);
      setMasterCompanies(Array.isArray(data.masterCompanies) ? data.masterCompanies : []);
      setMasterProducts(Array.isArray(data.masterProducts) ? data.masterProducts : []);
      setUploadedMedia(Array.isArray(data.uploadedMedia) ? data.uploadedMedia : []);
      setEligibilityAlerts(Array.isArray(data.eligibilityAlerts) ? data.eligibilityAlerts : []);
      setVersions(Array.isArray(data.versions) ? data.versions : []);
      setLastPublishedAt(data.lastPublishedAt);
      setLastPublishedBy(data.lastPublishedBy);
      setCanPublish(data.canPublish !== false);
      setCanRestoreVersion(Boolean(data.canRestoreVersion));
      setCanChangePolicy(Boolean(data.canChangeAvailabilityPolicy));
      setDirty(false);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Unable to load builder');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBuilderState();
  }, [fetchBuilderState]);

  const updateDraft = useCallback(
    (updater: HomePageBuilderConfig | ((prev: HomePageBuilderConfig) => HomePageBuilderConfig)) => {
      setDraft((prev) => (typeof updater === 'function' ? updater(prev) : updater));
      setDirty(true);
    },
    []
  );

  // Live preview computed strictly from real DB masterCompanies & masterProducts
  const previewPayload = useMemo(
    () => resolveDraftHomePageForPreview(draft, masterCompanies, masterProducts),
    [draft, masterCompanies, masterProducts]
  );

  const sortedSections = useMemo(
    () => [...draft.sections].sort((a, b) => a.order - b.order),
    [draft.sections]
  );

  const selectedSection = useMemo(
    () => sortedSections.find((s) => s.id === selectedSectionId) || sortedSections[0] || null,
    [sortedSections, selectedSectionId]
  );

  // Upload real image to /api/media/upload
  const handleUploadImage = async (file: File): Promise<string | null> => {
    setUploadingImage(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
      });
      const resp = await fetch('/api/media/upload', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataUrl,
          filename: file.name,
          category: 'CMS_BANNER',
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.url) {
        throw new Error(data.error || 'Image upload failed');
      }
      const nextMedia: UploadedMediaSummary = {
        id: data.id || `m-${Date.now()}`,
        url: data.url,
        filename: file.name,
        category: 'CMS_BANNER',
        mimeType: file.type || 'image/jpeg',
        sizeBytes: file.size || 0,
        uploadedBy: 'Designer',
        createdAt: new Date().toISOString(),
      };
      setUploadedMedia((prev) => [nextMedia, ...prev]);
      notify('ok', `Uploaded ${file.name}`);
      return data.url as string;
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Upload failed');
      return null;
    } finally {
      setUploadingImage(false);
    }
  };

  // Save Draft (does NOT affect live public website)
  const handleSaveDraft = async () => {
    setSaving(true);
    try {
      const resp = await fetch('/api/designer-studio/homepage-builder/draft', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: draft }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || 'Draft save failed');
      if (data.draft) setDraft(data.draft);
      if (Array.isArray(data.eligibilityAlerts)) setEligibilityAlerts(data.eligibilityAlerts);
      setDirty(false);
      notify('ok', data.message || 'Draft saved. Live website remains unchanged until Publish.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Draft save failed');
    } finally {
      setSaving(false);
    }
  };

  // Publish Changes (updates live public website immediately + saves version snapshot)
  const handlePublish = async () => {
    setPublishing(true);
    try {
      const payloadToPublish: HomePageBuilderConfig = { ...draft, enabled: true };
      const resp = await fetch('/api/designer-studio/homepage-builder/publish', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config: payloadToPublish,
          note: publishNote.trim() || 'Published from Home Page Builder',
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || 'Publish failed');
      if (data.draft) setDraft(data.draft);
      if (Array.isArray(data.versions)) setVersions(data.versions);
      if (Array.isArray(data.eligibilityAlerts)) setEligibilityAlerts(data.eligibilityAlerts);
      setLastPublishedAt(data.lastPublishedAt);
      setLastPublishedBy(data.lastPublishedBy);
      setPublishNote('');
      setDirty(false);
      notify('ok', data.message || 'Home Page published live!');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Publish failed');
    } finally {
      setPublishing(false);
    }
  };

  // Admin-authorized Version Restore
  const handleRestoreVersion = async (versionId: string) => {
    try {
      const resp = await fetch('/api/designer-studio/homepage-builder/restore', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ versionId }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || 'Restore failed');
      if (data.draft) setDraft(data.draft);
      if (Array.isArray(data.versions)) setVersions(data.versions);
      if (Array.isArray(data.eligibilityAlerts)) setEligibilityAlerts(data.eligibilityAlerts);
      setLastPublishedAt(data.lastPublishedAt);
      setLastPublishedBy(data.lastPublishedBy);
      setDirty(false);
      setShowVersionsModal(false);
      notify('ok', data.message || 'Previous Home Page version restored live.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Restore failed');
    }
  };

  // Admin-only Availability Policy Update
  const handleAvailabilityPolicyChange = async (policy: HomePageAvailabilityPolicy) => {
    try {
      const resp = await fetch('/api/designer-studio/homepage-builder/availability-policy', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ availabilityPolicy: policy }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || 'Policy update failed');
      if (data.draft) setDraft(data.draft);
      if (Array.isArray(data.eligibilityAlerts)) setEligibilityAlerts(data.eligibilityAlerts);
      notify('ok', `Public availability policy updated to ${policy.replace('_', ' ')}.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Policy update failed');
    }
  };

  // Remove invalid / ineligible selected items detected in alerts
  const handleCleanupIneligible = () => {
    const invalidProdIds = new Set(
      eligibilityAlerts.filter((a) => a.entityType === 'PRODUCT').map((a) => a.entityId)
    );
    const invalidCompKeys = new Set(
      eligibilityAlerts.filter((a) => a.entityType === 'COMPANY').map((a) => a.entityId)
    );
    updateDraft((prev) => ({
      ...prev,
      selectedCompanies: prev.selectedCompanies.filter((c) => !invalidCompKeys.has(c.companyKey)),
      selectedProducts: prev.selectedProducts.filter((p) => !invalidProdIds.has(p.productId)),
    }));
    setEligibilityAlerts([]);
    setShowAlertsModal(false);
    notify('ok', 'Cleaned ineligible companies/products from draft. Save or Publish to persist.');
  };

  // Section Manipulation Helpers
  const updateSection = (id: string, patch: Partial<HomePageSectionBlock>) => {
    updateDraft((prev) => ({
      ...prev,
      sections: prev.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const moveSection = (id: string, dir: -1 | 1) => {
    const list = [...sortedSections];
    const idx = list.findIndex((s) => s.id === id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= list.length) return;
    const tmp = list[idx];
    list[idx] = list[target];
    list[target] = tmp;
    updateDraft((prev) => ({
      ...prev,
      sections: list.map((s, i) => ({ ...s, order: i })),
    }));
  };

  const reorderSectionsByDrag = (fromId: string, toId: string) => {
    if (!fromId || fromId === toId) return;
    const list = [...sortedSections];
    const fromIdx = list.findIndex((s) => s.id === fromId);
    const toIdx = list.findIndex((s) => s.id === toId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    updateDraft((prev) => ({
      ...prev,
      sections: list.map((s, i) => ({ ...s, order: i })),
    }));
  };

  const duplicateSection = (sec: HomePageSectionBlock) => {
    const copy: HomePageSectionBlock = {
      ...sec,
      id: `hpb-${sec.kind.toLowerCase()}-${Date.now()}`,
      label: `${sec.label} (Copy)`,
      order: sortedSections.length,
    };
    updateDraft((prev) => ({
      ...prev,
      sections: [...prev.sections, copy],
    }));
    setSelectedSectionId(copy.id);
    setActiveTab('SECTIONS');
  };

  const deleteSection = (id: string) => {
    if (draft.sections.length <= 1) return;
    const remaining = sortedSections.filter((s) => s.id !== id).map((s, i) => ({ ...s, order: i }));
    updateDraft((prev) => ({ ...prev, sections: remaining }));
    if (selectedSectionId === id && remaining[0]) {
      setSelectedSectionId(remaining[0].id);
    }
  };

  const addSection = (tpl: { kind: HomePageSectionKind; label: string; heading: string }) => {
    const created: HomePageSectionBlock = {
      id: `hpb-${tpl.kind.toLowerCase()}-${Date.now()}`,
      kind: tpl.kind,
      label: tpl.label,
      heading: tpl.heading,
      subheading: '',
      visible: true,
      order: sortedSections.length,
      backgroundColor: tpl.kind === 'PROMO_BANNERS' ? '#3B241B' : '#F6F1E8',
      textColor: tpl.kind === 'PROMO_BANNERS' ? '#FFFFFF' : '#29221E',
      heightMode: tpl.kind === 'HERO_BANNER' ? 'TALL' : 'AUTO',
      paddingMode: 'MD',
      alignment: 'LEFT',
      emptyStateMode: 'MESSAGE',
    };
    updateDraft((prev) => ({
      ...prev,
      sections: [...prev.sections, created],
    }));
    setSelectedSectionId(created.id);
    setActiveTab('SECTIONS');
    setShowAddSectionMenu(false);
  };

  // Banners Helpers
  const addBanner = () => {
    const b: HomePagePromoBanner = {
      id: `bn-${Date.now()}`,
      title: 'Festive Wholesale Offer',
      subtitle: 'Special carton schemes for authorized retail partners',
      desktopImageUrl: uploadedMedia[0]?.url || '',
      mobileImageUrl: '',
      buttonText: 'Explore Catalogue',
      buttonLink: '#company-products',
      durationSeconds: 5,
      enabled: true,
      order: draft.banners.length,
      placement: 'PROMO',
    };
    updateDraft((prev) => ({ ...prev, banners: [...prev.banners, b] }));
  };

  const updateBanner = (id: string, patch: Partial<HomePagePromoBanner>) => {
    updateDraft((prev) => ({
      ...prev,
      banners: prev.banners.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    }));
  };

  const removeBanner = (id: string) => {
    updateDraft((prev) => ({
      ...prev,
      banners: prev.banners.filter((b) => b.id !== id).map((b, i) => ({ ...b, order: i })),
    }));
  };

  // Contact Field Helper
  const updateContactField = (key: HomePageContactField['key'], patch: Partial<HomePageContactField>) => {
    updateDraft((prev) => ({
      ...prev,
      contactFields: prev.contactFields.map((f) => (f.key === key ? { ...f, ...patch } : f)),
    }));
  };

  const previewWidthClass =
    viewport === 'MOBILE'
      ? 'w-[390px] max-w-full'
      : viewport === 'TABLET'
      ? 'w-[768px] max-w-full'
      : 'w-full';

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#E5D8C8] bg-white p-10 text-center space-y-2">
        <RefreshCw className="w-6 h-6 text-[#3B241B] animate-spin mx-auto" />
        <p className="text-sm font-semibold text-[#29221E]">Loading Visual Home Page Builder...</p>
        <p className="text-xs text-[#786C62]">Fetching real Company Master, Product Master, and saved layout.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* TOP STUDIO TOOLBAR */}
      <div className="rounded-2xl border border-[#E5D8C8] bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#3B241B] text-[#C9A06A] flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-bold text-[#29221E] truncate">
                Monika Visual Home Page Builder
              </h2>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                  dirty
                    ? 'bg-[#F6F1E8] text-[#3B241B] border border-[#C9A06A]'
                    : draft.enabled
                    ? 'bg-[#EEE5DA] text-[#3B241B]'
                    : 'bg-[#F6F1E8] text-[#786C62]'
                }`}
              >
                {dirty ? 'Unsaved Draft' : draft.enabled ? 'Published Live' : 'Draft Only'}
              </span>
            </div>
            <p className="text-[11px] text-[#786C62] truncate">
              {lastPublishedAt
                ? `Last published ${new Date(lastPublishedAt).toLocaleString()} by ${lastPublishedBy || 'Designer'}`
                : 'Edit sections, select real DB companies & products, preview live, then Publish.'}
            </p>
          </div>
        </div>

        {/* Viewport Switcher */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F6F1E8] border border-[#E5D8C8]">
          {(
            [
              ['DESKTOP', Monitor, 'Desktop'],
              ['TABLET', Tablet, 'Tablet'],
              ['MOBILE', Smartphone, 'Mobile'],
            ] as Array<[PreviewViewport, React.ComponentType<{ className?: string }>, string]>
          ).map(([mode, Icon, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setViewport(mode)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
                viewport === mode
                  ? 'bg-[#3B241B] text-white shadow-2xs'
                  : 'text-[#29221E] hover:bg-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => setFullScreenPreview(true)}
            title="Full Screen Preview"
            className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 text-[#3B241B] hover:bg-white transition cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Full Screen</span>
          </button>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {eligibilityAlerts.length > 0 && (
            <button
              type="button"
              onClick={() => setShowAlertsModal(true)}
              className="px-2.5 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>{eligibilityAlerts.length} Alert{eligibilityAlerts.length > 1 ? 's' : ''}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowVersionsModal(true)}
            className="px-3 py-2 rounded-xl border border-[#E5D8C8] bg-[#F6F1E8] hover:border-[#3B241B] text-[#29221E] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <History className="w-3.5 h-3.5 text-[#3B241B]" />
            <span>Versions ({versions.length})</span>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={handleSaveDraft}
            className="px-3.5 py-2 rounded-xl border border-[#3B241B] bg-white hover:bg-[#EEE5DA] text-[#3B241B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Save Draft'}</span>
          </button>

          <button
            type="button"
            disabled={publishing || !canPublish}
            onClick={handlePublish}
            className="px-4 py-2 rounded-xl bg-[#3B241B] hover:bg-[#5A3828] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
          >
            <Send className="w-3.5 h-3.5 text-[#C9A06A]" />
            <span>{publishing ? 'Publishing...' : canPublish ? 'Publish Changes' : 'Admin Approval Needed'}</span>
          </button>
        </div>
      </div>

      {/* Feedback Toast */}
      {toast && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            toast.type === 'ok'
              ? 'bg-[#EEE5DA] border-[#3B241B]/30 text-[#3B241B]'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {toast.text}
          </span>
          <button type="button" onClick={() => setToast(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 3-PANEL VISUAL BUILDER WORKSPACE */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
        {/* ================= LEFT PANEL: PAGE STRUCTURE & STUDIO RAIL ================= */}
        <aside className="xl:col-span-3 rounded-2xl border border-[#E5D8C8] bg-white overflow-hidden flex flex-col max-h-[calc(100vh-195px)]">
          {/* Studio Mode Tabs */}
          <div className="p-2 bg-[#F6F1E8] border-b border-[#E5D8C8] grid grid-cols-3 gap-1">
            {(
              [
                ['SECTIONS', Layers, 'Sections'],
                ['CATALOGUE', Building2, 'Companies'],
                ['THEME', Palette, 'Colours'],
                ['BANNERS', ImageIcon, 'Banners'],
                ['CONTACT', Phone, 'Contact'],
                ['POLICY', ShieldCheck, 'Policy'],
              ] as Array<[InspectorTab, React.ComponentType<{ className?: string }>, string]>
            ).map(([tabKey, Icon, label]) => (
              <button
                key={tabKey}
                type="button"
                onClick={() => setActiveTab(tabKey)}
                className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition cursor-pointer ${
                  activeTab === tabKey
                    ? 'bg-[#3B241B] text-white'
                    : 'bg-white text-[#29221E] border border-[#E5D8C8] hover:border-[#3B241B]'
                }`}
              >
                <Icon className="w-3 h-3 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            ))}
          </div>

          {/* Left Panel Header */}
          <div className="px-3 py-2.5 border-b border-[#E5D8C8] flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#3B241B]">
                Page Structure ({sortedSections.length})
              </h3>
              <p className="text-[10px] text-[#786C62]">Drag &amp; drop to reorder sections</p>
            </div>
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowAddSectionMenu((v) => !v)}
                className="px-2 py-1 rounded-lg bg-[#3B241B] hover:bg-[#5A3828] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Add
              </button>
              {showAddSectionMenu && (
                <div className="absolute right-0 top-full mt-1.5 w-52 rounded-xl border border-[#E5D8C8] bg-white shadow-xl z-30 p-1.5 space-y-0.5">
                  {ADDABLE_SECTION_KINDS.map((tpl) => (
                    <button
                      key={tpl.kind}
                      type="button"
                      onClick={() => addSection(tpl)}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#EEE5DA] text-xs font-medium text-[#29221E] cursor-pointer flex items-center justify-between"
                    >
                      <span>{tpl.label}</span>
                      <Plus className="w-3 h-3 text-[#3B241B]" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Draggable 12-Section Structure Tree */}
          <div className="p-2 overflow-y-auto space-y-1 flex-1">
            {sortedSections.map((sec, idx) => {
              const isSelected = selectedSection?.id === sec.id && activeTab === 'SECTIONS';
              return (
                <div
                  key={sec.id}
                  draggable
                  onDragStart={() => setDraggedSectionId(sec.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (draggedSectionId) reorderSectionsByDrag(draggedSectionId, sec.id);
                    setDraggedSectionId(null);
                  }}
                  onClick={() => {
                    setSelectedSectionId(sec.id);
                    setActiveTab('SECTIONS');
                  }}
                  className={`group p-2 rounded-xl border transition cursor-pointer flex items-center justify-between gap-1.5 ${
                    isSelected
                      ? 'bg-[#EEE5DA] border-[#3B241B]'
                      : 'bg-[#F6F1E8]/70 border-[#E5D8C8] hover:bg-white hover:border-[#3B241B]/40'
                  } ${!sec.visible ? 'opacity-55' : ''}`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <GripVertical className="w-3.5 h-3.5 text-[#786C62] shrink-0 cursor-grab" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#29221E] truncate">{sec.label}</div>
                      <div className="text-[10px] text-[#786C62] truncate">{sec.kind.replace(/_/g, ' ')}</div>
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-0.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => updateSection(sec.id, { visible: !sec.visible })}
                      title={sec.visible ? 'Hide section' : 'Show section'}
                      className="p-1 rounded hover:bg-white cursor-pointer"
                    >
                      {sec.visible ? (
                        <Eye className="w-3.5 h-3.5 text-[#3B241B]" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5 text-[#786C62]" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveSection(sec.id, -1)}
                      title="Move Up"
                      className="p-1 rounded hover:bg-white text-[#786C62] hover:text-[#3B241B] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === sortedSections.length - 1}
                      onClick={() => moveSection(sec.id, 1)}
                      title="Move Down"
                      className="p-1 rounded hover:bg-white text-[#786C62] hover:text-[#3B241B] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => duplicateSection(sec)}
                      title="Duplicate Section"
                      className="p-1 rounded hover:bg-white text-[#786C62] hover:text-[#3B241B] cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSection(sec.id)}
                      title="Delete Section"
                      className="p-1 rounded hover:bg-white text-[#786C62] hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* ================= CENTRE PANEL: ACTUAL LIVE HOME PAGE PREVIEW ================= */}
        <section className="xl:col-span-6 rounded-2xl border border-[#E5D8C8] bg-[#EAE7DF] overflow-hidden flex flex-col max-h-[calc(100vh-195px)]">
          <div className="px-3.5 py-2 bg-white border-b border-[#E5D8C8] flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-[#3B241B]" />
              <span className="font-bold text-[#29221E] truncate">
                Live Website Home Page Preview ({viewport})
              </span>
            </div>
            <span className="text-[#786C62] truncate hidden sm:inline">
              Click any section in preview to edit its settings
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-3 flex justify-center">
            <div
              className={`${previewWidthClass} bg-white rounded-xl shadow-lg border border-[#E5D8C8] overflow-hidden transition-all duration-200 self-start`}
            >
              <HomePageLiveRenderer
                payload={previewPayload}
                editorMode
                viewportMode={viewport}
                selectedSectionId={selectedSection?.id || null}
                onSelectSection={(secId) => {
                  setSelectedSectionId(secId);
                  setActiveTab('SECTIONS');
                }}
              />
            </div>
          </div>
        </section>

        {/* ================= RIGHT PANEL: SELECTED SECTION & STUDIO INSPECTOR ================= */}
        <aside className="xl:col-span-3 rounded-2xl border border-[#E5D8C8] bg-white overflow-hidden flex flex-col max-h-[calc(100vh-195px)]">
          <div className="px-3.5 py-2.5 bg-[#F6F1E8] border-b border-[#E5D8C8] flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#3B241B]">
              {activeTab === 'SECTIONS' && (selectedSection ? `Edit: ${selectedSection.label}` : 'Section Settings')}
              {activeTab === 'CATALOGUE' && 'Companies & Products'}
              {activeTab === 'THEME' && 'Colours, Fonts & Layout'}
              {activeTab === 'BANNERS' && 'Banners & Media Manager'}
              {activeTab === 'CONTACT' && 'Contact Information Control'}
              {activeTab === 'POLICY' && 'Availability & Publishing'}
            </h3>
          </div>

          <div className="p-3.5 overflow-y-auto flex-1 space-y-4">
            {/* TAB 1: SELECTED SECTION SETTINGS */}
            {activeTab === 'SECTIONS' && selectedSection && (
              <div className="space-y-3">
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#EEE5DA] border border-[#3B241B]/20">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-[#3B241B]">
                      {selectedSection.kind.replace(/_/g, ' ')}
                    </div>
                    <div className="text-xs font-semibold text-[#29221E]">{selectedSection.label}</div>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3B241B] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedSection.visible}
                      onChange={(e) => updateSection(selectedSection.id, { visible: e.target.checked })}
                      className="accent-[#3B241B]"
                    />
                    Visible
                  </label>
                </div>

                {/* Quick Jump Buttons for Company / Product / Contact / Banner sections */}
                {(selectedSection.kind === 'COMPANY_SECTION' ||
                  selectedSection.kind === 'FEATURED_PRODUCTS' ||
                  selectedSection.kind === 'COMPANY_PRODUCTS') && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('CATALOGUE')}
                    className="w-full py-2 px-3 rounded-xl bg-[#3B241B] hover:bg-[#5A3828] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Building2 className="w-3.5 h-3.5 text-[#C9A06A]" />
                    <span>Select Real Companies &amp; Products</span>
                  </button>
                )}

                {selectedSection.kind === 'PROMO_BANNERS' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('BANNERS')}
                    className="w-full py-2 px-3 rounded-xl bg-[#3B241B] text-white text-xs font-semibold cursor-pointer"
                  >
                    Open Banners &amp; Images Manager
                  </button>
                )}

                {selectedSection.kind === 'CONTACT_SECTION' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('CONTACT')}
                    className="w-full py-2 px-3 rounded-xl bg-[#3B241B] text-white text-xs font-semibold cursor-pointer"
                  >
                    Manage All 7 Contact Fields
                  </button>
                )}

                {/* Header / Logo / Navigation Specific Editor */}
                {(selectedSection.kind === 'HEADER' ||
                  selectedSection.kind === 'LOGO' ||
                  selectedSection.kind === 'NAVIGATION') && (
                  <div className="p-3 rounded-xl bg-[#F6F1E8] border border-[#E5D8C8] space-y-2.5">
                    <div className="text-[11px] font-bold text-[#3B241B]">Header, Logo &amp; Navigation</div>
                    <label className="block text-[11px] font-semibold text-[#29221E] space-y-1">
                      <span>Brand / Logo Title</span>
                      <input
                        type="text"
                        value={draft.header.logoText}
                        onChange={(e) =>
                          updateDraft((prev) => ({
                            ...prev,
                            header: { ...prev.header, logoText: e.target.value },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs"
                      />
                    </label>
                    <label className="px-2.5 py-1.5 rounded-lg border border-dashed border-[#3B241B]/40 bg-white text-[11px] font-semibold text-[#3B241B] flex items-center justify-center gap-1.5 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingImage ? 'Uploading...' : 'Upload Custom Brand Logo'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const url = await handleUploadImage(file);
                          if (url) {
                            updateDraft((prev) => ({
                              ...prev,
                              header: { ...prev.header, logoUrl: url },
                            }));
                          }
                        }}
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                      {(
                        [
                          ['showLogo', 'Show Logo'],
                          ['showLoginButton', 'Login Button'],
                          ['showRegisterButton', 'Register Button'],
                        ] as const
                      ).map(([k, lbl]) => (
                        <label key={k} className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={draft.header[k]}
                            onChange={(e) =>
                              updateDraft((prev) => ({
                                ...prev,
                                header: { ...prev.header, [k]: e.target.checked },
                              }))
                            }
                            className="accent-[#3B241B]"
                          />
                          <span>{lbl}</span>
                        </label>
                      ))}
                    </div>

                    {/* Nav Links */}
                    <div className="space-y-1.5 pt-2 border-t border-[#E5D8C8]">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-[#29221E]">Navigation Links</span>
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft((prev) => ({
                              ...prev,
                              header: {
                                ...prev.header,
                                navLinks: [
                                  ...prev.header.navLinks,
                                  {
                                    id: `nav-${Date.now()}`,
                                    label: 'New Link',
                                    href: '#company-products',
                                    visible: true,
                                    order: prev.header.navLinks.length,
                                  },
                                ],
                              },
                            }))
                          }
                          className="text-[10px] font-bold text-[#3B241B] hover:underline cursor-pointer"
                        >
                          + Add Link
                        </button>
                      </div>
                      {draft.header.navLinks.map((lnk) => (
                        <div key={lnk.id} className="flex items-center gap-1">
                          <input
                            type="text"
                            value={lnk.label}
                            onChange={(e) =>
                              updateDraft((prev) => ({
                                ...prev,
                                header: {
                                  ...prev.header,
                                  navLinks: prev.header.navLinks.map((n) =>
                                    n.id === lnk.id ? { ...n, label: e.target.value } : n
                                  ),
                                },
                              }))
                            }
                            className="w-1/2 px-2 py-1 rounded border border-[#E5D8C8] bg-white text-[11px]"
                          />
                          <input
                            type="text"
                            value={lnk.href}
                            onChange={(e) =>
                              updateDraft((prev) => ({
                                ...prev,
                                header: {
                                  ...prev.header,
                                  navLinks: prev.header.navLinks.map((n) =>
                                    n.id === lnk.id ? { ...n, href: e.target.value } : n
                                  ),
                                },
                              }))
                            }
                            className="flex-1 px-2 py-1 rounded border border-[#E5D8C8] bg-white text-[11px] font-mono"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft((prev) => ({
                                ...prev,
                                header: {
                                  ...prev.header,
                                  navLinks: prev.header.navLinks.filter((n) => n.id !== lnk.id),
                                },
                              }))
                            }
                            className="p-1 text-[#786C62] hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Common Editable Section Fields */}
                <label className="block text-[11px] font-semibold text-[#29221E] space-y-1">
                  <span>Section Label</span>
                  <input
                    type="text"
                    value={selectedSection.label}
                    onChange={(e) => updateSection(selectedSection.id, { label: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs"
                  />
                </label>

                <label className="block text-[11px] font-semibold text-[#29221E] space-y-1">
                  <span>Heading</span>
                  <input
                    type="text"
                    value={selectedSection.heading}
                    onChange={(e) => updateSection(selectedSection.id, { heading: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs"
                  />
                </label>

                <label className="block text-[11px] font-semibold text-[#29221E] space-y-1">
                  <span>Subheading</span>
                  <textarea
                    rows={2}
                    value={selectedSection.subheading || ''}
                    onChange={(e) => updateSection(selectedSection.id, { subheading: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs"
                  />
                </label>

                <label className="block text-[11px] font-semibold text-[#29221E] space-y-1">
                  <span>Body Text</span>
                  <textarea
                    rows={3}
                    value={selectedSection.bodyText || ''}
                    onChange={(e) => updateSection(selectedSection.id, { bodyText: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[11px] font-semibold text-[#29221E] space-y-1">
                    <span>Button Label</span>
                    <input
                      type="text"
                      value={selectedSection.ctaLabel || ''}
                      onChange={(e) => updateSection(selectedSection.id, { ctaLabel: e.target.value })}
                      className="w-full px-2 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs"
                    />
                  </label>
                  <label className="text-[11px] font-semibold text-[#29221E] space-y-1">
                    <span>Button Link</span>
                    <input
                      type="text"
                      value={selectedSection.ctaLink || ''}
                      onChange={(e) => updateSection(selectedSection.id, { ctaLink: e.target.value })}
                      placeholder="#company-products"
                      className="w-full px-2 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs font-mono"
                    />
                  </label>
                </div>

                {/* Section Colours */}
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[11px] font-semibold text-[#29221E] space-y-1">
                    <span>Section Background</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={
                          /^#[0-9A-Fa-f]{6}$/.test(selectedSection.backgroundColor || '')
                            ? selectedSection.backgroundColor
                            : '#F6F1E8'
                        }
                        onChange={(e) =>
                          updateSection(selectedSection.id, { backgroundColor: e.target.value.toUpperCase() })
                        }
                        className="w-7 h-7 rounded border border-[#E5D8C8] cursor-pointer"
                      />
                      <input
                        type="text"
                        value={selectedSection.backgroundColor || ''}
                        placeholder="Theme default"
                        onChange={(e) =>
                          updateSection(selectedSection.id, { backgroundColor: e.target.value.toUpperCase() })
                        }
                        className="flex-1 min-w-0 px-2 py-1 rounded border border-[#E5D8C8] text-[11px] font-mono"
                      />
                    </div>
                  </label>
                  <label className="text-[11px] font-semibold text-[#29221E] space-y-1">
                    <span>Section Text</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={
                          /^#[0-9A-Fa-f]{6}$/.test(selectedSection.textColor || '')
                            ? selectedSection.textColor
                            : '#29221E'
                        }
                        onChange={(e) =>
                          updateSection(selectedSection.id, { textColor: e.target.value.toUpperCase() })
                        }
                        className="w-7 h-7 rounded border border-[#E5D8C8] cursor-pointer"
                      />
                      <input
                        type="text"
                        value={selectedSection.textColor || ''}
                        placeholder="Theme default"
                        onChange={(e) =>
                          updateSection(selectedSection.id, { textColor: e.target.value.toUpperCase() })
                        }
                        className="flex-1 min-w-0 px-2 py-1 rounded border border-[#E5D8C8] text-[11px] font-mono"
                      />
                    </div>
                  </label>
                </div>

                {/* Height, Padding, Alignment */}
                <div className="grid grid-cols-3 gap-2">
                  <label className="text-[10px] font-semibold text-[#29221E] space-y-0.5">
                    <span>Height</span>
                    <select
                      value={selectedSection.heightMode}
                      onChange={(e) =>
                        updateSection(selectedSection.id, {
                          heightMode: e.target.value as HomePageSectionBlock['heightMode'],
                        })
                      }
                      className="w-full px-1.5 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs"
                    >
                      <option value="AUTO">Auto</option>
                      <option value="COMPACT">Compact</option>
                      <option value="STANDARD">Standard</option>
                      <option value="TALL">Tall</option>
                    </select>
                  </label>
                  <label className="text-[10px] font-semibold text-[#29221E] space-y-0.5">
                    <span>Padding</span>
                    <select
                      value={selectedSection.paddingMode}
                      onChange={(e) =>
                        updateSection(selectedSection.id, {
                          paddingMode: e.target.value as HomePageSectionBlock['paddingMode'],
                        })
                      }
                      className="w-full px-1.5 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs"
                    >
                      <option value="SM">Small</option>
                      <option value="MD">Medium</option>
                      <option value="LG">Large</option>
                    </select>
                  </label>
                  <label className="text-[10px] font-semibold text-[#29221E] space-y-0.5">
                    <span>Alignment</span>
                    <select
                      value={selectedSection.alignment}
                      onChange={(e) =>
                        updateSection(selectedSection.id, {
                          alignment: e.target.value as HomePageSectionBlock['alignment'],
                        })
                      }
                      className="w-full px-1.5 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs"
                    >
                      <option value="LEFT">Left</option>
                      <option value="CENTER">Center</option>
                      <option value="RIGHT">Right</option>
                    </select>
                  </label>
                </div>

                {/* Section Image Upload / Picker */}
                <div className="space-y-1.5 pt-1">
                  <span className="text-[11px] font-semibold text-[#29221E]">Section Feature Image</span>
                  <div className="flex items-center gap-2">
                    <label className="flex-1 py-1.5 px-2.5 rounded-lg border border-dashed border-[#3B241B]/40 bg-[#F6F1E8] hover:bg-[#EEE5DA] text-[11px] font-semibold text-[#3B241B] flex items-center justify-center gap-1.5 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingImage ? 'Uploading...' : 'Upload Image'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const url = await handleUploadImage(file);
                          if (url) updateSection(selectedSection.id, { imageUrl: url });
                        }}
                      />
                    </label>
                    {selectedSection.imageUrl && (
                      <button
                        type="button"
                        onClick={() => updateSection(selectedSection.id, { imageUrl: '' })}
                        className="px-2 py-1.5 rounded-lg border border-[#E5D8C8] text-[11px] text-rose-600 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  {uploadedMedia.length > 0 && (
                    <select
                      value={selectedSection.imageUrl || ''}
                      onChange={(e) => updateSection(selectedSection.id, { imageUrl: e.target.value })}
                      className="w-full px-2 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-[11px]"
                    >
                      <option value="">Default Section Image</option>
                      {uploadedMedia.map((m) => (
                        <option key={m.id} value={m.url}>
                          {m.filename}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Pin COMPANY_PRODUCTS to a specific real company (optional) */}
                {selectedSection.kind === 'COMPANY_PRODUCTS' && (
                  <label className="block text-[11px] font-semibold text-[#29221E] space-y-1">
                    <span>Target Company Filter</span>
                    <select
                      value={selectedSection.targetCompanyKey || ''}
                      onChange={(e) =>
                        updateSection(selectedSection.id, {
                          targetCompanyKey: e.target.value || undefined,
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs"
                    >
                      <option value="">Show All Selected Companies (Each with Own Layout)</option>
                      {masterCompanies.map((mc) => (
                        <option key={mc.companyKey} value={mc.companyKey}>
                          Only {mc.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {/* Hero Service Benefit Strip Editor */}
                {selectedSection.kind === 'HERO_BANNER' && (
                  <div className="p-3 rounded-xl bg-[#F6F1E8] border border-[#E5D8C8] space-y-2">
                    <div className="text-[11px] font-bold text-[#3B241B]">
                      Hero Service Benefit Strip
                    </div>
                    {(draft.serviceStrip && draft.serviceStrip.length > 0
                      ? draft.serviceStrip
                      : DEFAULT_HOME_PAGE_SERVICE_STRIP
                    ).map((svc, idx) => (
                      <div
                        key={svc.id}
                        className="p-2 rounded-lg bg-white border border-[#E5D8C8] space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase text-[#9A7240]">
                            Benefit #{idx + 1}
                          </span>
                          <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#3B241B] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={svc.visible}
                              onChange={(e) => {
                                const base =
                                  draft.serviceStrip && draft.serviceStrip.length > 0
                                    ? draft.serviceStrip
                                    : DEFAULT_HOME_PAGE_SERVICE_STRIP;
                                updateDraft((p) => ({
                                  ...p,
                                  serviceStrip: base.map((item) =>
                                    item.id === svc.id
                                      ? { ...item, visible: e.target.checked }
                                      : item
                                  ),
                                }));
                              }}
                              className="accent-[#3B241B]"
                            />
                            Show
                          </label>
                        </div>
                        <input
                          type="text"
                          value={svc.title}
                          onChange={(e) => {
                            const base =
                              draft.serviceStrip && draft.serviceStrip.length > 0
                                ? draft.serviceStrip
                                : DEFAULT_HOME_PAGE_SERVICE_STRIP;
                            updateDraft((p) => ({
                              ...p,
                              serviceStrip: base.map((item) =>
                                item.id === svc.id ? { ...item, title: e.target.value } : item
                              ),
                            }));
                          }}
                          placeholder="Benefit title"
                          className="w-full px-2 py-1 rounded border border-[#E5D8C8] text-xs"
                        />
                        <input
                          type="text"
                          value={svc.subtitle}
                          onChange={(e) => {
                            const base =
                              draft.serviceStrip && draft.serviceStrip.length > 0
                                ? draft.serviceStrip
                                : DEFAULT_HOME_PAGE_SERVICE_STRIP;
                            updateDraft((p) => ({
                              ...p,
                              serviceStrip: base.map((item) =>
                                item.id === svc.id ? { ...item, subtitle: e.target.value } : item
                              ),
                            }));
                          }}
                          placeholder="Short subtitle"
                          className="w-full px-2 py-1 rounded border border-[#E5D8C8] text-[11px]"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {/* Product Categories Grid Columns & Per-Category Controls */}
                {selectedSection.kind === 'PRODUCT_CATEGORIES' && (
                  <div className="p-3 rounded-xl bg-[#F6F1E8] border border-[#E5D8C8] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#3B241B]">Category Grid Columns</span>
                      <div className="flex gap-1">
                        {([2, 3, 4] as const).map((cols) => (
                          <button
                            key={cols}
                            type="button"
                            onClick={() => updateDraft((p) => ({ ...p, categoryGridCols: cols }))}
                            className={`px-2 py-1 rounded text-[11px] font-bold border cursor-pointer ${
                              (draft.categoryGridCols || 3) === cols
                                ? 'bg-[#3B241B] text-[#F6F1E8] border-[#3B241B]'
                                : 'bg-white text-[#29221E] border-[#E5D8C8]'
                            }`}
                          >
                            {cols} Col
                          </button>
                        ))}
                      </div>
                    </div>
                    <p className="text-[10px] text-[#786C62]">
                      Only non-empty real DB categories are shown on the live website. Customize labels, images, or hide categories below:
                    </p>
                    <div className="space-y-1.5 max-h-56 overflow-y-auto">
                      {previewPayload.categories.map((cat, idx) => {
                        const existing = (draft.categoryConfigs || []).find(
                          (cc) => cc.categoryKey.toUpperCase() === cat.key.toUpperCase()
                        );
                        const upsertCat = (patch: Partial<{ label: string; description: string; imageUrl: string; visible: boolean }>) => {
                          updateDraft((p) => {
                            const prevList = p.categoryConfigs || [];
                            const found = prevList.some(
                              (cc) => cc.categoryKey.toUpperCase() === cat.key.toUpperCase()
                            );
                            const nextList = found
                              ? prevList.map((cc) =>
                                  cc.categoryKey.toUpperCase() === cat.key.toUpperCase()
                                    ? { ...cc, ...patch }
                                    : cc
                                )
                              : [
                                  ...prevList,
                                  {
                                    categoryKey: cat.key,
                                    label: cat.label,
                                    visible: true,
                                    order: idx,
                                    ...patch,
                                  },
                                ];
                            return { ...p, categoryConfigs: nextList };
                          });
                        };
                        return (
                          <div key={cat.key} className="p-2 rounded-lg bg-white border border-[#E5D8C8] space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-[#3B241B] truncate">
                                {cat.label} ({cat.productCount})
                              </span>
                              <label className="inline-flex items-center gap-1 text-[10px] font-semibold cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={existing ? existing.visible : true}
                                  onChange={(e) => upsertCat({ visible: e.target.checked })}
                                  className="accent-[#3B241B]"
                                />
                                Show
                              </label>
                            </div>
                            <input
                              type="text"
                              value={existing?.description || ''}
                              onChange={(e) => upsertCat({ description: e.target.value })}
                              placeholder="Optional category tagline"
                              className="w-full px-2 py-1 rounded border border-[#E5D8C8] text-[11px]"
                            />
                            {uploadedMedia.length > 0 && (
                              <select
                                value={existing?.imageUrl || ''}
                                onChange={(e) => upsertCat({ imageUrl: e.target.value })}
                                className="w-full px-2 py-1 rounded border border-[#E5D8C8] text-[11px] bg-white"
                              >
                                <option value="">Default Editorial Category Photo</option>
                                {uploadedMedia.map((m) => (
                                  <option key={m.id} value={m.url}>
                                    {m.filename}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Why Choose Monika Industries Highlights Editor */}
                {selectedSection.kind === 'WHY_CHOOSE_US' && (
                  <div className="p-3 rounded-xl bg-[#F6F1E8] border border-[#E5D8C8] space-y-2">
                    <div className="text-[11px] font-bold text-[#3B241B]">
                      Why Choose Monika Industries Cards
                    </div>
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {(draft.whyChooseItems && draft.whyChooseItems.length > 0
                        ? draft.whyChooseItems
                        : DEFAULT_WHY_CHOOSE_ITEMS
                      ).map((item, idx) => (
                        <div key={item.id} className="p-2 rounded-lg bg-white border border-[#E5D8C8] space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold uppercase text-[#9A7240]">
                              Highlight #{idx + 1}
                            </span>
                            <label className="inline-flex items-center gap-1 text-[10px] font-semibold cursor-pointer">
                              <input
                                type="checkbox"
                                checked={item.visible}
                                onChange={(e) => {
                                  const base =
                                    draft.whyChooseItems && draft.whyChooseItems.length > 0
                                      ? draft.whyChooseItems
                                      : DEFAULT_WHY_CHOOSE_ITEMS;
                                  updateDraft((p) => ({
                                    ...p,
                                    whyChooseItems: base.map((w) =>
                                      w.id === item.id ? { ...w, visible: e.target.checked } : w
                                    ),
                                  }));
                                }}
                                className="accent-[#3B241B]"
                              />
                              Show
                            </label>
                          </div>
                          <input
                            type="text"
                            value={item.title}
                            onChange={(e) => {
                              const base =
                                draft.whyChooseItems && draft.whyChooseItems.length > 0
                                  ? draft.whyChooseItems
                                  : DEFAULT_WHY_CHOOSE_ITEMS;
                              updateDraft((p) => ({
                                ...p,
                                whyChooseItems: base.map((w) =>
                                  w.id === item.id ? { ...w, title: e.target.value } : w
                                ),
                              }));
                            }}
                            className="w-full px-2 py-1 rounded border border-[#E5D8C8] text-xs font-semibold"
                          />
                          <textarea
                            rows={2}
                            value={item.description}
                            onChange={(e) => {
                              const base =
                                draft.whyChooseItems && draft.whyChooseItems.length > 0
                                  ? draft.whyChooseItems
                                  : DEFAULT_WHY_CHOOSE_ITEMS;
                              updateDraft((p) => ({
                                ...p,
                                whyChooseItems: base.map((w) =>
                                  w.id === item.id ? { ...w, description: e.target.value } : w
                                ),
                              }));
                            }}
                            className="w-full px-2 py-1 rounded border border-[#E5D8C8] text-[11px]"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Footer Specific Controls */}
                {selectedSection.kind === 'FOOTER' && (
                  <div className="p-3 rounded-xl bg-[#F6F1E8] border border-[#E5D8C8] space-y-2">
                    <div className="text-[11px] font-bold text-[#3B241B]">Footer Content</div>
                    <input
                      type="text"
                      value={draft.footer.tagline}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          footer: { ...p.footer, tagline: e.target.value },
                        }))
                      }
                      placeholder="Footer tagline"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs"
                    />
                    <input
                      type="text"
                      value={draft.footer.copyrightText}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          footer: { ...p.footer, copyrightText: e.target.value },
                        }))
                      }
                      placeholder="Copyright notice"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs"
                    />
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#29221E] cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={draft.footer.showMobileAppBlock !== false}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            footer: { ...p.footer, showMobileAppBlock: e.target.checked },
                          }))
                        }
                        className="accent-[#3B241B]"
                      />
                      <span>Show Mobile App / Portal Block</span>
                    </label>
                  </div>
                )}

                {/* Empty State Handling */}
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E5D8C8]">
                  <label className="text-[10px] font-semibold text-[#29221E] space-y-0.5">
                    <span>When Empty</span>
                    <select
                      value={selectedSection.emptyStateMode}
                      onChange={(e) =>
                        updateSection(selectedSection.id, {
                          emptyStateMode: e.target.value as 'HIDE' | 'MESSAGE',
                        })
                      }
                      className="w-full px-2 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs"
                    >
                      <option value="HIDE">Hide Section</option>
                      <option value="MESSAGE">Show Message</option>
                    </select>
                  </label>
                  <label className="text-[10px] font-semibold text-[#29221E] space-y-0.5">
                    <span>Empty Message</span>
                    <input
                      type="text"
                      value={selectedSection.emptyStateMessage || ''}
                      onChange={(e) =>
                        updateSection(selectedSection.id, { emptyStateMessage: e.target.value })
                      }
                      className="w-full px-2 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* TAB 2: REAL COMPANIES & PRODUCTS */}
            {activeTab === 'CATALOGUE' && (
              <HomePageCatalogueControlPanel
                config={draft}
                masterCompanies={masterCompanies}
                masterProducts={masterProducts}
                uploadedMedia={uploadedMedia}
                onChange={(next) => updateDraft(next)}
                onUploadImage={handleUploadImage}
              />
            )}

            {/* TAB 3: FULL COLOUR & THEME CONTROLS */}
            {activeTab === 'THEME' && (
              <HomePageThemeControlsPanel
                theme={draft.theme}
                onChange={(nextTheme) => updateDraft((prev) => ({ ...prev, theme: nextTheme }))}
              />
            )}

            {/* TAB 4: BANNERS & MEDIA MANAGER */}
            {activeTab === 'BANNERS' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#3B241B]">
                    Promotional &amp; Hero Banners ({draft.banners.length})
                  </span>
                  <button
                    type="button"
                    onClick={addBanner}
                    className="px-2.5 py-1 rounded-lg bg-[#3B241B] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Add Banner
                  </button>
                </div>

                {draft.banners.length === 0 && (
                  <p className="text-xs text-[#786C62] bg-[#F6F1E8] p-3 rounded-xl border border-[#E5D8C8]">
                    No banners configured yet. Click <strong>+ Add Banner</strong> to upload desktop and mobile promotional slides.
                  </p>
                )}

                {draft.banners.map((bn) => (
                  <div
                    key={bn.id}
                    className="p-3 rounded-xl border border-[#E5D8C8] bg-[#F6F1E8] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3B241B] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={bn.enabled}
                          onChange={(e) => updateBanner(bn.id, { enabled: e.target.checked })}
                          className="accent-[#3B241B]"
                        />
                        <span>Enabled</span>
                      </label>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={bn.placement}
                          onChange={(e) =>
                            updateBanner(bn.id, { placement: e.target.value as 'HERO' | 'PROMO' })
                          }
                          className="px-2 py-0.5 rounded border border-[#E5D8C8] bg-white text-[10px] font-semibold"
                        >
                          <option value="PROMO">Promo Section</option>
                          <option value="HERO">Hero Slider</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => removeBanner(bn.id)}
                          className="p-1 text-[#786C62] hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <input
                      type="text"
                      value={bn.title}
                      onChange={(e) => updateBanner(bn.id, { title: e.target.value })}
                      placeholder="Banner Title"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs"
                    />
                    <input
                      type="text"
                      value={bn.subtitle || ''}
                      onChange={(e) => updateBanner(bn.id, { subtitle: e.target.value })}
                      placeholder="Banner Subtitle"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs"
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={bn.buttonText || ''}
                        onChange={(e) => updateBanner(bn.id, { buttonText: e.target.value })}
                        placeholder="Button Text"
                        className="px-2 py-1 rounded border border-[#E5D8C8] bg-white text-[11px]"
                      />
                      <input
                        type="number"
                        min={2}
                        max={20}
                        value={bn.durationSeconds}
                        onChange={(e) =>
                          updateBanner(bn.id, { durationSeconds: Number(e.target.value) || 5 })
                        }
                        title="Slide Duration (seconds)"
                        className="px-2 py-1 rounded border border-[#E5D8C8] bg-white text-[11px]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="px-2 py-1.5 rounded-lg border border-dashed border-[#3B241B]/40 bg-white text-[10px] font-semibold text-[#3B241B] text-center cursor-pointer">
                        Desktop Image
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const url = await handleUploadImage(f);
                            if (url) updateBanner(bn.id, { desktopImageUrl: url });
                          }}
                        />
                      </label>
                      <label className="px-2 py-1.5 rounded-lg border border-dashed border-[#3B241B]/40 bg-white text-[10px] font-semibold text-[#3B241B] text-center cursor-pointer">
                        Mobile Image
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const url = await handleUploadImage(f);
                            if (url) updateBanner(bn.id, { mobileImageUrl: url });
                          }}
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* TAB 5: CONTACT INFORMATION CONTROL */}
            {activeTab === 'CONTACT' && (
              <div className="space-y-3">
                <label className="flex items-center justify-between p-2.5 rounded-xl bg-[#EEE5DA] border border-[#3B241B]/20 text-xs font-semibold text-[#3B241B] cursor-pointer">
                  <span>Show Public Enquiry Form</span>
                  <input
                    type="checkbox"
                    checked={draft.showEnquiryForm}
                    onChange={(e) =>
                      updateDraft((p) => ({ ...p, showEnquiryForm: e.target.checked }))
                    }
                    className="accent-[#3B241B]"
                  />
                </label>

                {draft.contactFields.map((cf) => (
                  <div
                    key={cf.key}
                    className="p-2.5 rounded-xl border border-[#E5D8C8] bg-[#F6F1E8] space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#29221E]">{cf.label}</span>
                      <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3B241B] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cf.visible}
                          onChange={(e) => updateContactField(cf.key, { visible: e.target.checked })}
                          className="accent-[#3B241B]"
                        />
                        Show
                      </label>
                    </div>

                    <input
                      type="text"
                      value={cf.value}
                      onChange={(e) => updateContactField(cf.key, { value: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs"
                    />

                    <div className="grid grid-cols-3 gap-1.5">
                      <select
                        value={cf.location}
                        onChange={(e) =>
                          updateContactField(cf.key, {
                            location: e.target.value as ContactDisplayPlacement,
                          })
                        }
                        className="px-1.5 py-1 rounded border border-[#E5D8C8] bg-white text-[10px]"
                      >
                        <option value="HEADER">Header</option>
                        <option value="CONTACT">Contact</option>
                        <option value="FOOTER">Footer</option>
                        <option value="CONTACT_AND_FOOTER">Contact + Footer</option>
                      </select>
                      <input
                        type="number"
                        min={11}
                        max={26}
                        value={cf.fontSizePx}
                        onChange={(e) =>
                          updateContactField(cf.key, { fontSizePx: Number(e.target.value) || 14 })
                        }
                        className="px-2 py-1 rounded border border-[#E5D8C8] bg-white text-[10px]"
                      />
                      <input
                        type="color"
                        value={/^#[0-9A-Fa-f]{6}$/.test(cf.color) ? cf.color : '#29221E'}
                        onChange={(e) =>
                          updateContactField(cf.key, { color: e.target.value.toUpperCase() })
                        }
                        className="w-full h-7 rounded border border-[#E5D8C8] bg-white cursor-pointer"
                      />
                    </div>

                    <div className="flex items-center gap-3 text-[10px] text-[#29221E]">
                      <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cf.desktopVisible}
                          onChange={(e) =>
                            updateContactField(cf.key, { desktopVisible: e.target.checked })
                          }
                          className="accent-[#3B241B]"
                        />
                        Desktop
                      </label>
                      <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cf.mobileVisible}
                          onChange={(e) =>
                            updateContactField(cf.key, { mobileVisible: e.target.checked })
                          }
                          className="accent-[#3B241B]"
                        />
                        Mobile
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* TAB 6: POLICY & PUBLISHING */}
            {activeTab === 'POLICY' && (
              <div className="space-y-3">
                <label className="flex items-center justify-between p-3 rounded-xl bg-[#EEE5DA] border border-[#3B241B]/25 cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-[#3B241B]">Enable Visual Home Page Live</div>
                    <div className="text-[10px] text-[#29221E]">
                      Render this Home Page Builder design on the public website
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={draft.enabled}
                    onChange={(e) => updateDraft((p) => ({ ...p, enabled: e.target.checked }))}
                    className="accent-[#3B241B] w-4 h-4"
                  />
                </label>

                <div className="p-3 rounded-xl border border-[#E5D8C8] bg-[#F6F1E8] space-y-2">
                  <div className="text-xs font-bold text-[#3B241B]">
                    Product Availability Policy (Admin-Controlled)
                  </div>
                  <p className="text-[10px] text-[#786C62] leading-relaxed">
                    Controls whether public catalogues display all active Product Master items or only items currently in stock.
                  </p>
                  <div className="grid grid-cols-1 gap-1.5">
                    {(
                      [
                        ['ACTIVE_MASTER', 'All Active Master Products (Default)'],
                        ['AVAILABLE_STOCK', 'In-Stock Products Only'],
                      ] as Array<[HomePageAvailabilityPolicy, string]>
                    ).map(([pol, lbl]) => (
                      <button
                        key={pol}
                        type="button"
                        disabled={!canChangePolicy}
                        onClick={() => handleAvailabilityPolicyChange(pol)}
                        className={`px-3 py-2 rounded-lg text-left text-xs font-semibold border transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                          draft.availabilityPolicy === pol
                            ? 'bg-[#3B241B] text-white border-[#3B241B]'
                            : 'bg-white text-[#29221E] border-[#E5D8C8]'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  {!canChangePolicy && (
                    <p className="text-[10px] text-[#786C62]">
                      Only Admin can modify this policy setting.
                    </p>
                  )}
                </div>

                <div className="p-3 rounded-xl border border-[#E5D8C8] bg-white space-y-2">
                  <label className="block text-[11px] font-bold text-[#29221E]">
                    Publish Release Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={publishNote}
                    onChange={(e) => setPublishNote(e.target.value)}
                    placeholder="e.g. Updated Britannia & Nestlé showcase with Ivory & Emerald palette"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5D8C8] text-xs"
                  />
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* FULL SCREEN LIVE PREVIEW MODAL */}
      {fullScreenPreview && (
        <div className="fixed inset-0 z-50 bg-[#3B241B]/80 backdrop-blur-xs flex flex-col">
          <div className="bg-[#3B241B] text-white px-5 py-3 flex items-center justify-between gap-3 border-b border-[#C9A06A]/30">
            <div className="flex items-center gap-3">
              <span className="text-sm font-bold">Full Screen Live Home Page Preview</span>
              <div className="flex items-center gap-1 bg-white/10 p-1 rounded-lg">
                {(['DESKTOP', 'TABLET', 'MOBILE'] as PreviewViewport[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setViewport(m)}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                      viewport === m ? 'bg-white text-[#3B241B]' : 'text-white/80 hover:text-white'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFullScreenPreview(false)}
              className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Minimize2 className="w-3.5 h-3.5" /> Exit Full Screen
            </button>
          </div>
          <div className="flex-1 overflow-y-auto bg-[#F6F1E8] p-4 flex justify-center">
            <div className={`${previewWidthClass} bg-white rounded-xl shadow-2xl overflow-hidden self-start`}>
              <HomePageLiveRenderer payload={previewPayload} viewportMode={viewport} />
            </div>
          </div>
        </div>
      )}

      {/* ELIGIBILITY ALERTS MODAL */}
      {showAlertsModal && (
        <div
          className="fixed inset-0 z-50 bg-[#3B241B]/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowAlertsModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-white border border-[#E5D8C8] shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-[#3B241B] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#C9A06A]" />
                <h3 className="text-sm font-bold">Product &amp; Company Eligibility Alerts</h3>
              </div>
              <button type="button" onClick={() => setShowAlertsModal(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 max-h-80 overflow-y-auto space-y-2">
              {eligibilityAlerts.map((al) => (
                <div
                  key={al.id}
                  className="p-3 rounded-xl bg-[#F6F1E8] border border-[#E5D8C8] text-xs space-y-0.5"
                >
                  <div className="font-bold text-[#29221E] flex items-center justify-between">
                    <span>{al.entityName}</span>
                    <span className="text-[10px] font-mono text-amber-700">{al.reason}</span>
                  </div>
                  <p className="text-[11px] text-[#786C62]">{al.message}</p>
                </div>
              ))}
            </div>
            <div className="px-4 py-3 bg-[#F6F1E8] border-t border-[#E5D8C8] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAlertsModal(false)}
                className="px-3 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleCleanupIneligible}
                className="px-3.5 py-1.5 rounded-lg bg-[#3B241B] text-white text-xs font-semibold cursor-pointer"
              >
                Remove Invalid Items from Draft
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VERSION HISTORY & ADMIN RESTORE MODAL */}
      {showVersionsModal && (
        <div
          className="fixed inset-0 z-50 bg-[#3B241B]/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowVersionsModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl bg-white border border-[#E5D8C8] shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-[#3B241B] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[#C9A06A]" />
                <h3 className="text-sm font-bold">Published Theme &amp; Home Page Versions</h3>
              </div>
              <button type="button" onClick={() => setShowVersionsModal(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 max-h-96 overflow-y-auto space-y-2">
              {!canRestoreVersion && (
                <div className="p-2.5 rounded-xl bg-[#EEE5DA] border border-[#3B241B]/20 text-[11px] text-[#3B241B]">
                  Version history is visible for audit. Restoring a previous published version requires Administrator authorization.
                </div>
              )}
              {versions.map((ver) => (
                <div
                  key={ver.id}
                  className="p-3 rounded-xl bg-[#F6F1E8] border border-[#E5D8C8] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#29221E]">
                      {ver.versionLabel} · <span className="font-normal text-[#786C62]">{ver.publishedBy}</span>
                    </div>
                    <div className="text-[10px] text-[#786C62]">
                      {new Date(ver.publishedAt).toLocaleString()}
                      {ver.note ? ` — ${ver.note}` : ''}
                    </div>
                  </div>
                  {canRestoreVersion && (
                    <button
                      type="button"
                      onClick={() => handleRestoreVersion(ver.id)}
                      className="px-3 py-1.5 rounded-lg bg-[#3B241B] hover:bg-[#5A3828] text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" /> Restore
                    </button>
                  )}
                </div>
              ))}
              {versions.length === 0 && (
                <p className="text-xs text-[#786C62] text-center py-6">
                  No published versions archived yet. Click Publish Changes to create Version 1.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

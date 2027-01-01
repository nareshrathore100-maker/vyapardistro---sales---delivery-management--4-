import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  History,
  Layers,
  Lock,
  MapPin,
  Package,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { erpApiFetch } from '../../utils/erpApi';
import {
  CompanyVillageVisibilityRule,
  ProductVillageVisibilityRule,
  VillageVisibilityAuditEntry,
  isAdminRole,
} from '../../types';
import {
  evaluateCompanyVillageVisibility,
  evaluateProductVillageVisibility,
  normalizeCompanyKey,
} from '../../utils/villageVisibility';

interface SummaryCompany {
  id: string;
  name: string;
  companyKey: string;
  hindiName?: string;
  status: 'ACTIVE' | 'INACTIVE';
  displayOrder: number;
  productCount: number;
  activeProductCount: number;
}

interface SummaryProduct {
  id: string;
  name: string;
  hindiName?: string;
  company: string;
  brand?: string;
  category?: string;
  unit?: string;
  casePack?: string;
  productCode?: string;
  isActive: boolean;
  availability: 'AVAILABLE' | 'OUT_OF_STOCK' | 'DISCONTINUED' | 'HIDDEN';
  imageUrl?: string;
}

interface SummaryVillage {
  id: string;
  name: string;
  hindiName?: string;
  tehsil?: string;
  district?: string;
  pincode?: string;
  isActive: boolean;
  villageKey: string;
  retailerCount: number;
}

interface SummaryResponse {
  canManage: boolean;
  actorRole: 'ADMIN' | 'BILLER';
  companies: SummaryCompany[];
  products: SummaryProduct[];
  villages: SummaryVillage[];
  companyRules: CompanyVillageVisibilityRule[];
  productRules: ProductVillageVisibilityRule[];
  stats: {
    totalCompanies: number;
    activeCompanies: number;
    totalProducts: number;
    activeProducts: number;
    totalVillages: number;
    activeVillages: number;
    hiddenCompanyRulesCount: number;
    hiddenProductRulesCount: number;
  };
}

interface HistoryResponse {
  entries: VillageVisibilityAuditEntry[];
  actors: Array<{ id: string; name: string; role: string }>;
}

type ActiveTab = 'COMPANY' | 'VILLAGE' | 'BULK' | 'HISTORY';

type BulkActionType =
  | 'HIDE_COMPANY_IN_VILLAGE'
  | 'SHOW_COMPANY_IN_VILLAGE'
  | 'HIDE_PRODUCTS_IN_VILLAGES'
  | 'SHOW_PRODUCTS_IN_VILLAGES'
  | 'HIDE_COMPANY_PRODUCTS_IN_VILLAGES'
  | 'RESTORE_DEFAULT';

const BULK_ACTION_META: Record<
  BulkActionType,
  {
    label: string;
    desc: string;
    needsCompany: boolean;
    needsProducts: boolean;
    needsVillages: boolean;
    allowEmptyScope?: boolean;
    danger?: boolean;
  }
> = {
  HIDE_COMPANY_IN_VILLAGE: {
    label: 'Hide Entire Company in Village(s)',
    desc: 'Hides the selected company and all its products in the selected village(s).',
    needsCompany: true,
    needsProducts: false,
    needsVillages: true,
    danger: true,
  },
  SHOW_COMPANY_IN_VILLAGE: {
    label: 'Show Entire Company in Village(s)',
    desc: 'Makes the selected company visible again in the selected village(s).',
    needsCompany: true,
    needsProducts: false,
    needsVillages: true,
  },
  HIDE_PRODUCTS_IN_VILLAGES: {
    label: 'Hide Selected Products in Multiple Villages',
    desc: 'Hides only the chosen products across the selected villages without hiding their parent company.',
    needsCompany: false,
    needsProducts: true,
    needsVillages: true,
    danger: true,
  },
  SHOW_PRODUCTS_IN_VILLAGES: {
    label: 'Show Selected Products in Multiple Villages',
    desc: 'Enables the chosen products in the selected villages (parent company must also be visible there).',
    needsCompany: false,
    needsProducts: true,
    needsVillages: true,
  },
  HIDE_COMPANY_PRODUCTS_IN_VILLAGES: {
    label: 'Hide All Products of a Company in Selected Villages',
    desc: 'Sets product-level hidden rules for every product under the chosen company in the selected villages.',
    needsCompany: true,
    needsProducts: false,
    needsVillages: true,
    danger: true,
  },
  RESTORE_DEFAULT: {
    label: 'Restore Default Visibility',
    desc: 'Restores hidden village rules back to Visible. Leave filters empty to restore all hidden village rules.',
    needsCompany: false,
    needsProducts: false,
    needsVillages: false,
    allowEmptyScope: true,
  },
};

export interface ProductAreaVisibilityPanelProps {
  portalMode: 'ADMIN' | 'BILLER';
}

export const ProductAreaVisibilityPanel: React.FC<ProductAreaVisibilityPanelProps> = ({ portalMode }) => {
  const { currentUser, companySettings, refreshVillageVisibility, refreshBootstrap } = useApp();

  const canManage = useMemo(() => {
    if (isAdminRole(currentUser.role)) return true;
    if (currentUser.role === 'BILLER') {
      const roleAllowed = companySettings.rolePermissions?.billerCanManageVillageVisibility !== false;
      return Boolean(roleAllowed && currentUser.billerPermissions?.manageVillageVisibility === true);
    }
    return false;
  }, [currentUser.role, currentUser.billerPermissions?.manageVillageVisibility, companySettings.rolePermissions?.billerCanManageVillageVisibility]);

  const [activeTab, setActiveTab] = useState<ActiveTab>('COMPANY');
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [summary, setSummary] = useState<SummaryResponse | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err' | 'warn'; text: string } | null>(null);

  // Company-wise View state
  const [selectedCompanyKey, setSelectedCompanyKey] = useState<string>('');
  const [companyVillageSearch, setCompanyVillageSearch] = useState<string>('');
  const [companyStatusFilter, setCompanyStatusFilter] = useState<'ALL' | 'VISIBLE' | 'HIDDEN'>('ALL');
  const [pendingCompanyChanges, setPendingCompanyChanges] = useState<Record<string, boolean>>({});
  const [companyChangeReason, setCompanyChangeReason] = useState<string>('');
  const [selectedProductForMatrix, setSelectedProductForMatrix] = useState<string>('');
  const [pendingProdMatrixChanges, setPendingProdMatrixChanges] = useState<Record<string, boolean>>({});
  const [prodMatrixReason, setProdMatrixReason] = useState<string>('');

  // Village-wise View state
  const [selectedVillageKey, setSelectedVillageKey] = useState<string>('');
  const [villageSearch, setVillageSearch] = useState<string>('');
  const [villageStatusFilter, setVillageStatusFilter] = useState<'ALL' | 'VISIBLE' | 'HIDDEN'>('ALL');
  const [expandedCompaniesInVillage, setExpandedCompaniesInVillage] = useState<Record<string, boolean>>({});
  const [pendingVillageCompChanges, setPendingVillageCompChanges] = useState<Record<string, boolean>>({});
  const [pendingVillageProdChanges, setPendingVillageProdChanges] = useState<Record<string, boolean>>({});
  const [villageChangeReason, setVillageChangeReason] = useState<string>('');

  // Bulk Control state
  const [bulkAction, setBulkAction] = useState<BulkActionType>('HIDE_COMPANY_IN_VILLAGE');
  const [bulkCompanyName, setBulkCompanyName] = useState<string>('');
  const [bulkProductSearch, setBulkProductSearch] = useState<string>('');
  const [bulkSelectedProductIds, setBulkSelectedProductIds] = useState<string[]>([]);
  const [bulkVillageSearch, setBulkVillageSearch] = useState<string>('');
  const [bulkSelectedVillageKeys, setBulkSelectedVillageKeys] = useState<string[]>([]);
  const [bulkReason, setBulkReason] = useState<string>('');
  const [confirmBulkOpen, setConfirmBulkOpen] = useState<boolean>(false);

  // History View state
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [historyData, setHistoryData] = useState<HistoryResponse>({ entries: [], actors: [] });
  const [histSearch, setHistSearch] = useState<string>('');
  const [histDateFrom, setHistDateFrom] = useState<string>('');
  const [histDateTo, setHistDateTo] = useState<string>('');
  const [histChangedBy, setHistChangedBy] = useState<string>('');
  const [histRoleFilter, setHistRoleFilter] = useState<string>('');
  const [histEntityFilter, setHistEntityFilter] = useState<string>('');
  const [restoreTarget, setRestoreTarget] = useState<VillageVisibilityAuditEntry | null>(null);
  const [restoreReason, setRestoreReason] = useState<string>('');

  const showBanner = useCallback((type: 'ok' | 'err' | 'warn', text: string) => {
    setBanner({ type, text });
  }, []);

  const loadSummary = useCallback(async () => {
    if (!canManage) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await erpApiFetch<SummaryResponse>('/api/village-visibility/summary');
      setSummary(data);
      setSelectedCompanyKey((prev) =>
        prev && data.companies.some((c) => c.companyKey === prev)
          ? prev
          : data.companies[0]?.companyKey || ''
      );
      setSelectedVillageKey((prev) =>
        prev && data.villages.some((v) => v.villageKey === prev)
          ? prev
          : data.villages[0]?.villageKey || ''
      );
      setBulkCompanyName((prev) => prev || data.companies[0]?.name || '');
    } catch (err) {
      showBanner('err', err instanceof Error ? err.message : 'Failed to load village visibility data.');
    } finally {
      setLoading(false);
    }
  }, [canManage, showBanner]);

  const loadHistory = useCallback(async () => {
    if (!canManage) return;
    setHistoryLoading(true);
    try {
      const qs = new URLSearchParams();
      if (histSearch.trim()) qs.set('search', histSearch.trim());
      if (histDateFrom) qs.set('dateFrom', histDateFrom);
      if (histDateTo) qs.set('dateTo', histDateTo);
      if (histChangedBy) qs.set('changedBy', histChangedBy);
      if (histRoleFilter) qs.set('changedByRole', histRoleFilter);
      if (histEntityFilter) qs.set('entityType', histEntityFilter);
      const data = await erpApiFetch<HistoryResponse>(`/api/village-visibility/history?${qs.toString()}`);
      setHistoryData(data);
    } catch (err) {
      showBanner('err', err instanceof Error ? err.message : 'Failed to load visibility history.');
    } finally {
      setHistoryLoading(false);
    }
  }, [canManage, histSearch, histDateFrom, histDateTo, histChangedBy, histRoleFilter, histEntityFilter, showBanner]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    if (activeTab === 'HISTORY') {
      void loadHistory();
    }
  }, [activeTab, loadHistory]);

  // Derived lookups
  const companyRuleMap = useMemo(() => {
    const map = new Map<string, CompanyVillageVisibilityRule>();
    for (const r of summary?.companyRules || []) {
      map.set(`${r.companyKey}::${r.villageKey}`, r);
    }
    return map;
  }, [summary?.companyRules]);

  const productRuleMap = useMemo(() => {
    const map = new Map<string, ProductVillageVisibilityRule>();
    for (const r of summary?.productRules || []) {
      map.set(`${r.productId}::${r.villageKey}`, r);
    }
    return map;
  }, [summary?.productRules]);

  const companiesForEval = useMemo(
    () =>
      (summary?.companies || []).map((c) => ({
        id: c.id,
        name: c.name,
        status: c.status,
      })),
    [summary?.companies]
  );

  const selectedCompany = useMemo(
    () => summary?.companies.find((c) => c.companyKey === selectedCompanyKey) || null,
    [summary?.companies, selectedCompanyKey]
  );

  const selectedCompanyProducts = useMemo(() => {
    if (!summary || !selectedCompany) return [];
    return summary.products.filter(
      (p) => normalizeCompanyKey(p.company || p.brand) === selectedCompany.companyKey
    );
  }, [summary, selectedCompany]);

  useEffect(() => {
    if (selectedCompanyProducts.length === 0) {
      setSelectedProductForMatrix('');
    } else if (!selectedCompanyProducts.some((p) => p.id === selectedProductForMatrix)) {
      setSelectedProductForMatrix(selectedCompanyProducts[0].id);
    }
    setPendingCompanyChanges({});
    setPendingProdMatrixChanges({});
  }, [selectedCompanyKey, selectedCompanyProducts.length]);

  const selectedProductObj = useMemo(
    () => selectedCompanyProducts.find((p) => p.id === selectedProductForMatrix) || null,
    [selectedCompanyProducts, selectedProductForMatrix]
  );

  const selectedVillage = useMemo(
    () => summary?.villages.find((v) => v.villageKey === selectedVillageKey) || null,
    [summary?.villages, selectedVillageKey]
  );

  useEffect(() => {
    setPendingVillageCompChanges({});
    setPendingVillageProdChanges({});
  }, [selectedVillageKey]);

  // Filtered villages in Company-wise View
  const companyViewVillages = useMemo(() => {
    if (!summary || !selectedCompany) return [];
    const q = companyVillageSearch.trim().toLowerCase();
    return summary.villages.filter((v) => {
      if (
        q &&
        !v.name.toLowerCase().includes(q) &&
        !(v.hindiName || '').toLowerCase().includes(q) &&
        !(v.district || '').toLowerCase().includes(q) &&
        !(v.tehsil || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      const existing = companyRuleMap.get(`${selectedCompany.companyKey}::${v.villageKey}`);
      const storedVisible = existing ? existing.isVisible : true;
      const effectiveToggle =
        v.villageKey in pendingCompanyChanges ? pendingCompanyChanges[v.villageKey] : storedVisible;
      const isVisibleNow = selectedCompany.status === 'ACTIVE' && effectiveToggle;
      if (companyStatusFilter === 'VISIBLE') return isVisibleNow;
      if (companyStatusFilter === 'HIDDEN') return !isVisibleNow;
      return true;
    });
  }, [summary, selectedCompany, companyVillageSearch, companyStatusFilter, companyRuleMap, pendingCompanyChanges]);

  // Save Company-wise changes
  const handleSaveCompanyChanges = async () => {
    if (!selectedCompany || !summary) return;
    const keys = Object.keys(pendingCompanyChanges);
    if (keys.length === 0) return;
    setSaving(true);
    setBanner(null);
    try {
      const updates = keys
        .map((vKey) => {
          const v = summary.villages.find((item) => item.villageKey === vKey);
          if (!v) return null;
          return {
            companyName: selectedCompany.name,
            villageId: v.id,
            villageName: v.name,
            isVisible: pendingCompanyChanges[vKey],
          };
        })
        .filter(Boolean);

      const res = await erpApiFetch<{ success: boolean; changedCount: number }>('/api/village-visibility/company', {
        method: 'POST',
        body: JSON.stringify({
          updates,
          reason: companyChangeReason.trim() || undefined,
        }),
      });
      setPendingCompanyChanges({});
      setCompanyChangeReason('');
      await Promise.all([loadSummary(), refreshVillageVisibility(), refreshBootstrap()]);
      showBanner(
        'ok',
        `Saved ${res.changedCount} company visibility rule(s) for ${selectedCompany.name}. Historical orders remain untouched.`
      );
    } catch (err) {
      showBanner('err', err instanceof Error ? err.message : 'Failed to save company visibility changes.');
    } finally {
      setSaving(false);
    }
  };

  // Save Product-wise matrix changes (inside Company-wise view)
  const handleSaveProductMatrixChanges = async () => {
    if (!selectedProductObj || !summary) return;
    const keys = Object.keys(pendingProdMatrixChanges);
    if (keys.length === 0) return;
    setSaving(true);
    setBanner(null);
    try {
      const updates = keys
        .map((vKey) => {
          const v = summary.villages.find((item) => item.villageKey === vKey);
          if (!v) return null;
          return {
            productId: selectedProductObj.id,
            villageId: v.id,
            villageName: v.name,
            isVisible: pendingProdMatrixChanges[vKey],
          };
        })
        .filter(Boolean);

      const res = await erpApiFetch<{ success: boolean; changedCount: number; warnings?: string[] }>(
        '/api/village-visibility/product',
        {
          method: 'POST',
          body: JSON.stringify({
            updates,
            reason: prodMatrixReason.trim() || undefined,
          }),
        }
      );
      setPendingProdMatrixChanges({});
      setProdMatrixReason('');
      await Promise.all([loadSummary(), refreshVillageVisibility(), refreshBootstrap()]);
      if (res.warnings && res.warnings.length > 0) {
        showBanner('warn', `Saved ${res.changedCount} rule(s). Note: ${res.warnings[0]}`);
      } else {
        showBanner('ok', `Saved ${res.changedCount} product visibility rule(s) for ${selectedProductObj.name}.`);
      }
    } catch (err) {
      showBanner('err', err instanceof Error ? err.message : 'Failed to save product visibility changes.');
    } finally {
      setSaving(false);
    }
  };

  // Save Village-wise View changes (companies + products together)
  const handleSaveVillageViewChanges = async () => {
    if (!selectedVillage || !summary) return;
    const compKeys = Object.keys(pendingVillageCompChanges);
    const prodIds = Object.keys(pendingVillageProdChanges);
    if (compKeys.length === 0 && prodIds.length === 0) return;

    setSaving(true);
    setBanner(null);
    try {
      let totalChanged = 0;
      const warnings: string[] = [];

      if (compKeys.length > 0) {
        const compUpdates = compKeys
          .map((cKey) => {
            const comp = summary.companies.find((c) => c.companyKey === cKey);
            if (!comp) return null;
            return {
              companyName: comp.name,
              villageId: selectedVillage.id,
              villageName: selectedVillage.name,
              isVisible: pendingVillageCompChanges[cKey],
            };
          })
          .filter(Boolean);
        const res = await erpApiFetch<{ changedCount: number }>('/api/village-visibility/company', {
          method: 'POST',
          body: JSON.stringify({ updates: compUpdates, reason: villageChangeReason.trim() || undefined }),
        });
        totalChanged += res.changedCount || 0;
      }

      if (prodIds.length > 0) {
        const prodUpdates = prodIds.map((pid) => ({
          productId: pid,
          villageId: selectedVillage.id,
          villageName: selectedVillage.name,
          isVisible: pendingVillageProdChanges[pid],
        }));
        const res = await erpApiFetch<{ changedCount: number; warnings?: string[] }>('/api/village-visibility/product', {
          method: 'POST',
          body: JSON.stringify({ updates: prodUpdates, reason: villageChangeReason.trim() || undefined }),
        });
        totalChanged += res.changedCount || 0;
        if (res.warnings?.length) warnings.push(...res.warnings);
      }

      setPendingVillageCompChanges({});
      setPendingVillageProdChanges({});
      setVillageChangeReason('');
      await Promise.all([loadSummary(), refreshVillageVisibility(), refreshBootstrap()]);
      if (warnings.length > 0) {
        showBanner('warn', `Saved ${totalChanged} change(s) for ${selectedVillage.name}. Note: ${warnings[0]}`);
      } else {
        showBanner('ok', `Saved ${totalChanged} visibility change(s) for ${selectedVillage.name}.`);
      }
    } catch (err) {
      showBanner('err', err instanceof Error ? err.message : 'Failed to save village visibility changes.');
    } finally {
      setSaving(false);
    }
  };

  // Bulk execution after confirmation
  const handleConfirmBulkApply = async () => {
    if (!summary) return;
    setSaving(true);
    setBanner(null);
    try {
      const selectedVillagesPayload = bulkSelectedVillageKeys
        .map((vk) => summary.villages.find((v) => v.villageKey === vk))
        .filter((v): v is SummaryVillage => Boolean(v))
        .map((v) => ({ villageId: v.id, villageName: v.name }));

      const res = await erpApiFetch<{ success: boolean; changedCount: number; action: string }>(
        '/api/village-visibility/bulk',
        {
          method: 'POST',
          body: JSON.stringify({
            action: bulkAction,
            companyName: bulkCompanyName || undefined,
            productIds: bulkSelectedProductIds,
            villages: selectedVillagesPayload,
            reason: bulkReason.trim() || undefined,
          }),
        }
      );

      setConfirmBulkOpen(false);
      setBulkReason('');
      await Promise.all([loadSummary(), refreshVillageVisibility(), refreshBootstrap()]);
      showBanner(
        'ok',
        `Bulk action applied (${BULK_ACTION_META[bulkAction].label}): ${res.changedCount} rule(s) updated.`
      );
    } catch (err) {
      setConfirmBulkOpen(false);
      showBanner('err', err instanceof Error ? err.message : 'Bulk visibility update failed.');
    } finally {
      setSaving(false);
    }
  };

  // History Restore execution
  const handleConfirmRestore = async () => {
    if (!restoreTarget) return;
    setSaving(true);
    setBanner(null);
    try {
      const res = await erpApiFetch<{ success: boolean; changed: boolean; restoredTo: string }>(
        `/api/village-visibility/history/${encodeURIComponent(restoreTarget.id)}/restore`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: restoreReason.trim() || undefined }),
        }
      );
      setRestoreTarget(null);
      setRestoreReason('');
      await Promise.all([loadSummary(), loadHistory(), refreshVillageVisibility(), refreshBootstrap()]);
      showBanner(
        'ok',
        res.changed
          ? `Restored ${restoreTarget.productName || restoreTarget.companyName} in ${restoreTarget.villageName} to ${res.restoredTo}.`
          : `Setting was already ${res.restoredTo}.`
      );
    } catch (err) {
      showBanner('err', err instanceof Error ? err.message : 'Failed to restore previous setting.');
    } finally {
      setSaving(false);
    }
  };

  // Bulk validation before opening confirmation modal
  const bulkMeta = BULK_ACTION_META[bulkAction];
  const bulkCanSubmit = useMemo(() => {
    if (bulkMeta.needsCompany && !bulkCompanyName) return false;
    if (bulkMeta.needsProducts && bulkSelectedProductIds.length === 0) return false;
    if (bulkMeta.needsVillages && bulkSelectedVillageKeys.length === 0) return false;
    return true;
  }, [bulkMeta, bulkCompanyName, bulkSelectedProductIds.length, bulkSelectedVillageKeys.length]);

  const filteredBulkProducts = useMemo(() => {
    if (!summary) return [];
    const q = bulkProductSearch.trim().toLowerCase();
    return summary.products.filter((p) => {
      if (bulkCompanyName && bulkAction !== 'HIDE_PRODUCTS_IN_VILLAGES' && bulkAction !== 'SHOW_PRODUCTS_IN_VILLAGES') {
        if (normalizeCompanyKey(p.company || p.brand) !== normalizeCompanyKey(bulkCompanyName)) return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.company || '').toLowerCase().includes(q) ||
        (p.productCode || '').toLowerCase().includes(q)
      );
    });
  }, [summary, bulkProductSearch, bulkCompanyName, bulkAction]);

  const filteredBulkVillages = useMemo(() => {
    if (!summary) return [];
    const q = bulkVillageSearch.trim().toLowerCase();
    return summary.villages.filter(
      (v) =>
        !q ||
        v.name.toLowerCase().includes(q) ||
        (v.district || '').toLowerCase().includes(q) ||
        (v.tehsil || '').toLowerCase().includes(q)
    );
  }, [summary, bulkVillageSearch]);

  // Village-wise filtered companies
  const villageViewCompanies = useMemo(() => {
    if (!summary || !selectedVillage) return [];
    const q = villageSearch.trim().toLowerCase();
    return summary.companies.filter((comp) => {
      const compProducts = summary.products.filter(
        (p) => normalizeCompanyKey(p.company || p.brand) === comp.companyKey
      );
      const matchesSearch =
        !q ||
        comp.name.toLowerCase().includes(q) ||
        (comp.hindiName || '').toLowerCase().includes(q) ||
        compProducts.some(
          (p) => p.name.toLowerCase().includes(q) || (p.productCode || '').toLowerCase().includes(q)
        );
      if (!matchesSearch) return false;

      const existingRule = companyRuleMap.get(`${comp.companyKey}::${selectedVillage.villageKey}`);
      const storedVis = existingRule ? existingRule.isVisible : true;
      const effectiveCompToggle =
        comp.companyKey in pendingVillageCompChanges ? pendingVillageCompChanges[comp.companyKey] : storedVis;
      const compEffectiveVisible = comp.status === 'ACTIVE' && effectiveCompToggle;

      if (villageStatusFilter === 'VISIBLE') return compEffectiveVisible;
      if (villageStatusFilter === 'HIDDEN') {
        if (!compEffectiveVisible) return true;
        return compProducts.some((p) => {
          const pr = productRuleMap.get(`${p.id}::${selectedVillage.villageKey}`);
          const pStored = pr ? pr.isVisible : true;
          const pToggle = p.id in pendingVillageProdChanges ? pendingVillageProdChanges[p.id] : pStored;
          return !p.isActive || p.availability === 'DISCONTINUED' || !pToggle;
        });
      }
      return true;
    });
  }, [
    summary,
    selectedVillage,
    villageSearch,
    villageStatusFilter,
    companyRuleMap,
    productRuleMap,
    pendingVillageCompChanges,
    pendingVillageProdChanges,
  ]);

  if (!canManage) {
    return (
      <div className="bg-[var(--erp-surface)] border border-[var(--erp-border)] rounded-xl p-8 text-center space-y-3">
        <div className="w-11 h-11 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5" />
        </div>
        <h2 className="text-base font-bold text-[var(--erp-text)]">
          Product &amp; Area Visibility — Access Restricted
        </h2>
        <p className="text-xs text-[var(--erp-text-muted)] max-w-md mx-auto">
          Only Admin or a Biller with explicit Admin-granted permission (
          <strong>Manage Product &amp; Area Village Visibility</strong>) can view or modify village-wise company and
          product visibility rules.
        </p>
      </div>
    );
  }

  const pendingVillageTotal =
    Object.keys(pendingVillageCompChanges).length + Object.keys(pendingVillageProdChanges).length;
  const pendingCompanyTotal = Object.keys(pendingCompanyChanges).length;
  const pendingProdMatrixTotal = Object.keys(pendingProdMatrixChanges).length;

  return (
    <div className="space-y-4 text-xs">
      {/* Header & KPI Strip */}
      <div className="bg-[var(--erp-surface)] border border-[var(--erp-border)] rounded-xl overflow-hidden">
        <div className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[var(--erp-border)]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[var(--erp-primary,#13a89e)] shrink-0" />
              <h2 className="text-base font-bold text-[var(--erp-text)] truncate">
                Product &amp; Area Visibility Control
              </h2>
              <span className="text-[11px] font-medium text-[var(--erp-text-muted)] whitespace-nowrap">
                · {portalMode === 'ADMIN' ? 'Admin Full Override' : 'Biller Authorized Access'}
              </span>
            </div>
            <p className="text-[11px] text-[var(--erp-text-muted)] mt-1">
              Priority Hierarchy: Global Company → Global Product → Company Village Rule → Product Village Rule. Existing
              orders, invoices, stock &amp; payment records are never altered.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                void loadSummary();
                if (activeTab === 'HISTORY') void loadHistory();
              }}
              disabled={loading}
              className="px-3 py-1.5 rounded-lg border border-[var(--erp-border)] hover:bg-[var(--erp-surface-2)] text-[var(--erp-text)] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Hairline-divided KPI summary strip */}
        {summary && (
          <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[var(--erp-border)] bg-[var(--erp-surface-2)]/40">
            <div className="px-4 py-3">
              <p className="text-[11px] text-[var(--erp-text-muted)] font-medium">Active Companies</p>
              <p className="text-lg font-bold text-[var(--erp-text)] font-mono tabular-nums mt-0.5">
                {summary.stats.activeCompanies}
                <span className="text-[11px] font-normal text-[var(--erp-text-muted)]">
                  /{summary.stats.totalCompanies}
                </span>
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[11px] text-[var(--erp-text-muted)] font-medium">Active Products</p>
              <p className="text-lg font-bold text-[var(--erp-text)] font-mono tabular-nums mt-0.5">
                {summary.stats.activeProducts}
                <span className="text-[11px] font-normal text-[var(--erp-text-muted)]">
                  /{summary.stats.totalProducts}
                </span>
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[11px] text-[var(--erp-text-muted)] font-medium">Managed Villages</p>
              <p className="text-lg font-bold text-[var(--erp-text)] font-mono tabular-nums mt-0.5">
                {summary.stats.totalVillages}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[11px] text-[var(--erp-text-muted)] font-medium">Hidden Company Rules</p>
              <p className="text-lg font-bold text-rose-600 dark:text-rose-400 font-mono tabular-nums mt-0.5">
                {summary.stats.hiddenCompanyRulesCount}
              </p>
            </div>
            <div className="px-4 py-3 col-span-2 sm:col-span-1">
              <p className="text-[11px] text-[var(--erp-text-muted)] font-medium">Hidden Product Rules</p>
              <p className="text-lg font-bold text-amber-600 dark:text-amber-400 font-mono tabular-nums mt-0.5">
                {summary.stats.hiddenProductRulesCount}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`px-4 py-3 rounded-xl border flex items-center justify-between gap-3 ${
            banner.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
              : banner.type === 'warn'
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0 font-semibold">
            {banner.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span className="truncate">{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 border-b border-[var(--erp-border)] overflow-x-auto">
        {(
          [
            { id: 'COMPANY', label: 'Company-wise View', icon: Building2 },
            { id: 'VILLAGE', label: 'Village-wise View', icon: MapPin },
            { id: 'BULK', label: 'Bulk Visibility Control', icon: Layers },
            { id: 'HISTORY', label: 'Visibility History', icon: History },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2.5 text-xs font-semibold inline-flex items-center gap-2 border-b-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'border-[var(--erp-primary,#13a89e)] text-[var(--erp-text)]'
                  : 'border-transparent text-[var(--erp-text-muted)] hover:text-[var(--erp-text)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {loading && !summary ? (
        <div className="bg-[var(--erp-surface)] border border-[var(--erp-border)] rounded-xl p-10 text-center text-[var(--erp-text-muted)]">
          Loading village visibility configuration...
        </div>
      ) : !summary ? null : (
        <>
          {/* =============================================================== */}
          {/* VIEW A: COMPANY-WISE VIEW                                       */}
          {/* =============================================================== */}
          {activeTab === 'COMPANY' && (
            <div className="space-y-4">
              {/* Company selector & village filters */}
              <div className="bg-[var(--erp-surface)] border border-[var(--erp-border)] rounded-xl overflow-hidden">
                <div className="p-4 border-b border-[var(--erp-border)] flex flex-col lg:flex-row lg:items-end justify-between gap-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--erp-text-muted)] mb-1">
                        Select Company
                      </label>
                      <select
                        value={selectedCompanyKey}
                        onChange={(e) => setSelectedCompanyKey(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-text)] font-semibold"
                      >
                        {summary.companies.map((c) => (
                          <option key={c.companyKey} value={c.companyKey}>
                            {c.name} ({c.activeProductCount} products{c.status === 'INACTIVE' ? ' · Inactive Globally' : ''})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--erp-text-muted)] mb-1">
                        Search Village / Tehsil / District
                      </label>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-[var(--erp-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={companyVillageSearch}
                          onChange={(e) => setCompanyVillageSearch(e.target.value)}
                          placeholder="Filter villages (e.g. Sojat, Chandawal)..."
                          className="w-full pl-8 pr-3 py-2 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-text)]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--erp-text-muted)] mb-1">
                        Status Filter
                      </label>
                      <select
                        value={companyStatusFilter}
                        onChange={(e) => setCompanyStatusFilter(e.target.value as 'ALL' | 'VISIBLE' | 'HIDDEN')}
                        className="w-full px-3 py-2 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-text)] font-medium"
                      >
                        <option value="ALL">All Villages ({summary.villages.length})</option>
                        <option value="VISIBLE">Visible Villages Only</option>
                        <option value="HIDDEN">Hidden Villages Only</option>
                      </select>
                    </div>
                  </div>
                </div>

                {selectedCompany && selectedCompany.status === 'INACTIVE' && (
                  <div className="px-4 py-2.5 bg-amber-500/10 border-b border-amber-500/20 text-amber-800 dark:text-amber-300 flex items-center gap-2 font-medium">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>
                      <strong>{selectedCompany.name}</strong> is currently <strong>INACTIVE globally</strong>. Globally
                      inactive companies never appear in any village regardless of village-level rules.
                    </span>
                  </div>
                )}

                {/* Staging Action Bar */}
                {pendingCompanyTotal > 0 && selectedCompany && (
                  <div className="px-4 py-3 bg-teal-500/10 border-b border-teal-500/25 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="flex items-center gap-2 font-semibold text-[var(--erp-text)]">
                      <span>
                        {pendingCompanyTotal} unsaved village rule change(s) for{' '}
                        <strong>{selectedCompany.name}</strong>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={companyChangeReason}
                        onChange={(e) => setCompanyChangeReason(e.target.value)}
                        placeholder="Optional reason (e.g. Distributor territory agreement)..."
                        className="px-3 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] text-[var(--erp-text)] w-64"
                      />
                      <button
                        type="button"
                        onClick={() => setPendingCompanyChanges({})}
                        className="px-3 py-1.5 rounded-lg border border-[var(--erp-border)] text-[var(--erp-text-muted)] hover:text-[var(--erp-text)] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Discard
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleSaveCompanyChanges}
                        className="px-3.5 py-1.5 rounded-lg bg-[var(--erp-primary,#13a89e)] hover:opacity-90 disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{saving ? 'Saving...' : 'Save Changes'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Company across Villages Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--erp-border)] bg-[var(--erp-surface-2)]/50 text-[11px] font-semibold text-[var(--erp-text-muted)]">
                        <th className="py-2.5 px-4">Village</th>
                        <th className="py-2.5 px-4">Area / District</th>
                        <th className="py-2.5 px-4 text-right">Approved Shops</th>
                        <th className="py-2.5 px-4">Effective Status</th>
                        <th className="py-2.5 px-4">Last Updated</th>
                        <th className="py-2.5 px-4 text-right">Visibility Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--erp-border)]">
                      {companyViewVillages.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-[var(--erp-text-muted)]">
                            No villages match the current filter.
                          </td>
                        </tr>
                      ) : (
                        companyViewVillages.map((v) => {
                          const existing = selectedCompany
                            ? companyRuleMap.get(`${selectedCompany.companyKey}::${v.villageKey}`)
                            : undefined;
                          const storedVisible = existing ? existing.isVisible : true;
                          const hasPending = v.villageKey in pendingCompanyChanges;
                          const currentVisible = hasPending ? pendingCompanyChanges[v.villageKey] : storedVisible;
                          const globallyInactive = selectedCompany?.status === 'INACTIVE';

                          return (
                            <tr
                              key={v.villageKey}
                              className={`hover:bg-[var(--erp-surface-2)]/40 transition ${
                                hasPending ? 'bg-teal-500/5' : ''
                              }`}
                            >
                              <td className="py-2.5 px-4">
                                <p className="font-semibold text-[var(--erp-text)]">{v.name}</p>
                                {v.hindiName && v.hindiName !== v.name && (
                                  <p className="text-[11px] text-[var(--erp-text-muted)]">{v.hindiName}</p>
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-[var(--erp-text-muted)]">
                                {[v.tehsil, v.district].filter(Boolean).join(' · ') || '—'}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[var(--erp-text)]">
                                {v.retailerCount}
                              </td>
                              <td className="py-2.5 px-4">
                                {globallyInactive ? (
                                  <span className="inline-flex items-center gap-1.5 font-semibold text-amber-600 dark:text-amber-400">
                                    <ShieldAlert className="w-3.5 h-3.5" />
                                    Inactive Globally
                                  </span>
                                ) : currentVisible ? (
                                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                                    <Eye className="w-3.5 h-3.5" />
                                    Visible{hasPending ? ' (Unsaved)' : ''}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 font-semibold text-rose-600 dark:text-rose-400">
                                    <EyeOff className="w-3.5 h-3.5" />
                                    Hidden{hasPending ? ' (Unsaved)' : ''}
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-[11px] text-[var(--erp-text-muted)]">
                                {existing ? (
                                  <span>
                                    {existing.updatedByName} ({existing.updatedByRole}) ·{' '}
                                    <span className="font-mono tabular-nums">
                                      {new Date(existing.updatedAt).toLocaleDateString('en-IN')}
                                    </span>
                                  </span>
                                ) : (
                                  <span>Default (Visible)</span>
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-right">
                                <button
                                  type="button"
                                  disabled={globallyInactive}
                                  onClick={() => {
                                    const nextVal = !currentVisible;
                                    setPendingCompanyChanges((prev) => {
                                      const copy = { ...prev };
                                      if (nextVal === storedVisible) {
                                        delete copy[v.villageKey];
                                      } else {
                                        copy[v.villageKey] = nextVal;
                                      }
                                      return copy;
                                    });
                                  }}
                                  className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${
                                    currentVisible
                                      ? 'border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
                                      : 'border border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10'
                                  }`}
                                >
                                  {currentVisible ? (
                                    <>
                                      <EyeOff className="w-3.5 h-3.5" />
                                      <span>Hide Company</span>
                                    </>
                                  ) : (
                                    <>
                                      <Eye className="w-3.5 h-3.5" />
                                      <span>Show Company</span>
                                    </>
                                  )}
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Product-wise Village Control for Selected Company */}
              {selectedCompany && (
                <div className="bg-[var(--erp-surface)] border border-[var(--erp-border)] rounded-xl overflow-hidden">
                  <div className="p-4 border-b border-[var(--erp-border)] flex flex-col lg:flex-row lg:items-end justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-[var(--erp-text)] flex items-center gap-2">
                        <Package className="w-4 h-4 text-[var(--erp-primary,#13a89e)]" />
                        <span>Individual Product Visibility — {selectedCompany.name}</span>
                      </h3>
                      <p className="text-[11px] text-[var(--erp-text-muted)] mt-0.5">
                        Hide or show a specific product in individual villages without hiding the entire company.
                      </p>
                    </div>
                    <div className="w-full lg:w-96">
                      <label className="block text-[11px] font-semibold text-[var(--erp-text-muted)] mb-1">
                        Select Product ({selectedCompanyProducts.length})
                      </label>
                      <select
                        value={selectedProductForMatrix}
                        onChange={(e) => {
                          setSelectedProductForMatrix(e.target.value);
                          setPendingProdMatrixChanges({});
                        }}
                        className="w-full px-3 py-2 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-text)] font-semibold"
                      >
                        {selectedCompanyProducts.length === 0 ? (
                          <option value="">No products under this company</option>
                        ) : (
                          selectedCompanyProducts.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                              {p.casePack ? ` (${p.casePack})` : ''}
                              {!p.isActive || p.availability === 'DISCONTINUED' ? ' · Inactive Globally' : ''}
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                  </div>

                  {pendingProdMatrixTotal > 0 && selectedProductObj && (
                    <div className="px-4 py-3 bg-teal-500/10 border-b border-teal-500/25 flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <span className="font-semibold text-[var(--erp-text)]">
                        {pendingProdMatrixTotal} unsaved village change(s) for{' '}
                        <strong>{selectedProductObj.name}</strong>
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={prodMatrixReason}
                          onChange={(e) => setProdMatrixReason(e.target.value)}
                          placeholder="Optional reason..."
                          className="px-3 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] text-[var(--erp-text)] w-56"
                        />
                        <button
                          type="button"
                          onClick={() => setPendingProdMatrixChanges({})}
                          className="px-3 py-1.5 rounded-lg border border-[var(--erp-border)] text-[var(--erp-text-muted)] font-semibold cursor-pointer"
                        >
                          Discard
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={handleSaveProductMatrixChanges}
                          className="px-3.5 py-1.5 rounded-lg bg-[var(--erp-primary,#13a89e)] hover:opacity-90 disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>{saving ? 'Saving...' : 'Save Changes'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {selectedProductObj ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[var(--erp-border)] bg-[var(--erp-surface-2)]/50 text-[11px] font-semibold text-[var(--erp-text-muted)]">
                            <th className="py-2.5 px-4">Village</th>
                            <th className="py-2.5 px-4">Parent Company Rule</th>
                            <th className="py-2.5 px-4">Effective Product Status</th>
                            <th className="py-2.5 px-4 text-right">Product Visibility Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--erp-border)]">
                          {summary.villages.map((v) => {
                            const compRule = companyRuleMap.get(`${selectedCompany.companyKey}::${v.villageKey}`);
                            const compVisible =
                              selectedCompany.status === 'ACTIVE' && (compRule ? compRule.isVisible : true);

                            const prodRule = productRuleMap.get(`${selectedProductObj.id}::${v.villageKey}`);
                            const storedProdVisible = prodRule ? prodRule.isVisible : true;
                            const hasPending = v.villageKey in pendingProdMatrixChanges;
                            const currentProdVisible = hasPending
                              ? pendingProdMatrixChanges[v.villageKey]
                              : storedProdVisible;

                            const prodGloballyInactive =
                              !selectedProductObj.isActive || selectedProductObj.availability === 'DISCONTINUED';
                            const blockedByParent = !compVisible;

                            return (
                              <tr
                                key={v.villageKey}
                                className={`hover:bg-[var(--erp-surface-2)]/40 ${hasPending ? 'bg-teal-500/5' : ''}`}
                              >
                                <td className="py-2.5 px-4 font-semibold text-[var(--erp-text)]">{v.name}</td>
                                <td className="py-2.5 px-4 text-[var(--erp-text-muted)]">
                                  {selectedCompany.status === 'INACTIVE'
                                    ? 'Inactive Globally'
                                    : compVisible
                                    ? 'Company Visible'
                                    : 'Company Hidden in Village'}
                                </td>
                                <td className="py-2.5 px-4">
                                  {prodGloballyInactive ? (
                                    <span className="font-semibold text-amber-600 dark:text-amber-400">
                                      Inactive Globally
                                    </span>
                                  ) : blockedByParent ? (
                                    <span className="font-semibold text-rose-600 dark:text-rose-400">
                                      Hidden by Parent Company
                                    </span>
                                  ) : currentProdVisible ? (
                                    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                                      <Eye className="w-3.5 h-3.5" />
                                      Visible{hasPending ? ' (Unsaved)' : ''}
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1.5 font-semibold text-rose-600 dark:text-rose-400">
                                      <EyeOff className="w-3.5 h-3.5" />
                                      Hidden (Product){hasPending ? ' (Unsaved)' : ''}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-4 text-right">
                                  {blockedByParent ? (
                                    <span className="text-[11px] text-[var(--erp-text-muted)]">
                                      Enable {selectedCompany.name} in {v.name} first
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={prodGloballyInactive}
                                      onClick={() => {
                                        const nextVal = !currentProdVisible;
                                        setPendingProdMatrixChanges((prev) => {
                                          const copy = { ...prev };
                                          if (nextVal === storedProdVisible) {
                                            delete copy[v.villageKey];
                                          } else {
                                            copy[v.villageKey] = nextVal;
                                          }
                                          return copy;
                                        });
                                      }}
                                      className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${
                                        currentProdVisible
                                          ? 'border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
                                          : 'border border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10'
                                      }`}
                                    >
                                      {currentProdVisible ? (
                                        <>
                                          <EyeOff className="w-3.5 h-3.5" />
                                          <span>Hide Product</span>
                                        </>
                                      ) : (
                                        <>
                                          <Eye className="w-3.5 h-3.5" />
                                          <span>Show Product</span>
                                        </>
                                      )}
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="p-6 text-center text-[var(--erp-text-muted)]">
                      No active products available under {selectedCompany.name}.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* =============================================================== */}
          {/* VIEW B: VILLAGE-WISE VIEW                                       */}
          {/* =============================================================== */}
          {activeTab === 'VILLAGE' && (
            <div className="bg-[var(--erp-surface)] border border-[var(--erp-border)] rounded-xl overflow-hidden">
              <div className="p-4 border-b border-[var(--erp-border)] grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--erp-text-muted)] mb-1">
                    Select Village
                  </label>
                  <select
                    value={selectedVillageKey}
                    onChange={(e) => setSelectedVillageKey(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-text)] font-semibold"
                  >
                    {summary.villages.map((v) => (
                      <option key={v.villageKey} value={v.villageKey}>
                        {v.name} ({v.retailerCount} shops{v.district ? ` · ${v.district}` : ''})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--erp-text-muted)] mb-1">
                    Search Company or Product
                  </label>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[var(--erp-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={villageSearch}
                      onChange={(e) => setVillageSearch(e.target.value)}
                      placeholder="Filter Britannia, Good Day, Nestlé..."
                      className="w-full pl-8 pr-3 py-2 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-text)]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--erp-text-muted)] mb-1">
                    Visibility Filter
                  </label>
                  <select
                    value={villageStatusFilter}
                    onChange={(e) => setVillageStatusFilter(e.target.value as 'ALL' | 'VISIBLE' | 'HIDDEN')}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-text)] font-medium"
                  >
                    <option value="ALL">All Companies &amp; Products</option>
                    <option value="VISIBLE">Visible Companies</option>
                    <option value="HIDDEN">Companies with Hidden Rules</option>
                  </select>
                </div>
              </div>

              {pendingVillageTotal > 0 && selectedVillage && (
                <div className="px-4 py-3 bg-teal-500/10 border-b border-teal-500/25 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <span className="font-semibold text-[var(--erp-text)]">
                    {pendingVillageTotal} unsaved change(s) for <strong>{selectedVillage.name}</strong>
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={villageChangeReason}
                      onChange={(e) => setVillageChangeReason(e.target.value)}
                      placeholder="Optional reason for audit log..."
                      className="px-3 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] text-[var(--erp-text)] w-64"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setPendingVillageCompChanges({});
                        setPendingVillageProdChanges({});
                      }}
                      className="px-3 py-1.5 rounded-lg border border-[var(--erp-border)] text-[var(--erp-text-muted)] font-semibold cursor-pointer"
                    >
                      Discard
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleSaveVillageViewChanges}
                      className="px-3.5 py-1.5 rounded-lg bg-[var(--erp-primary,#13a89e)] hover:opacity-90 disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{saving ? 'Saving...' : 'Save Changes'}</span>
                    </button>
                  </div>
                </div>
              )}

              {selectedVillage && (
                <div className="divide-y divide-[var(--erp-border)]">
                  {villageViewCompanies.length === 0 ? (
                    <div className="p-8 text-center text-[var(--erp-text-muted)]">
                      No companies match this filter in {selectedVillage.name}.
                    </div>
                  ) : (
                    villageViewCompanies.map((comp) => {
                      const compRule = companyRuleMap.get(`${comp.companyKey}::${selectedVillage.villageKey}`);
                      const storedCompVis = compRule ? compRule.isVisible : true;
                      const compHasPending = comp.companyKey in pendingVillageCompChanges;
                      const currentCompVis = compHasPending
                        ? pendingVillageCompChanges[comp.companyKey]
                        : storedCompVis;
                      const compEffectiveVisible = comp.status === 'ACTIVE' && currentCompVis;

                      const compProducts = summary.products.filter(
                        (p) => normalizeCompanyKey(p.company || p.brand) === comp.companyKey
                      );
                      const visibleProdCount = compProducts.filter((p) => {
                        if (!compEffectiveVisible) return false;
                        if (!p.isActive || p.availability === 'DISCONTINUED') return false;
                        const pr = productRuleMap.get(`${p.id}::${selectedVillage.villageKey}`);
                        const pStored = pr ? pr.isVisible : true;
                        const pVis = p.id in pendingVillageProdChanges ? pendingVillageProdChanges[p.id] : pStored;
                        return pVis;
                      }).length;

                      const isExpanded = Boolean(expandedCompaniesInVillage[comp.companyKey]);

                      return (
                        <div key={comp.companyKey}>
                          <div
                            className={`px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[var(--erp-surface-2)]/40 ${
                              compHasPending ? 'bg-teal-500/5' : ''
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedCompaniesInVillage((prev) => ({
                                  ...prev,
                                  [comp.companyKey]: !prev[comp.companyKey],
                                }))
                              }
                              className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer flex-1"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4 text-[var(--erp-text-muted)] shrink-0" />
                              ) : (
                                <ChevronRight className="w-4 h-4 text-[var(--erp-text-muted)] shrink-0" />
                              )}
                              <div className="min-w-0">
                                <p className="font-bold text-[var(--erp-text)] truncate">{comp.name}</p>
                                <p className="text-[11px] text-[var(--erp-text-muted)] font-mono tabular-nums">
                                  {visibleProdCount}/{compProducts.length} products visible in {selectedVillage.name}
                                  {comp.status === 'INACTIVE' ? ' · Inactive Globally' : ''}
                                </p>
                              </div>
                            </button>

                            <div className="flex items-center gap-3 shrink-0">
                              {comp.status === 'INACTIVE' ? (
                                <span className="font-semibold text-amber-600 dark:text-amber-400">
                                  Inactive Globally
                                </span>
                              ) : currentCompVis ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                                  <Eye className="w-3.5 h-3.5" />
                                  Visible{compHasPending ? ' *' : ''}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400">
                                  <EyeOff className="w-3.5 h-3.5" />
                                  Hidden{compHasPending ? ' *' : ''}
                                </span>
                              )}

                              <button
                                type="button"
                                disabled={comp.status === 'INACTIVE'}
                                onClick={() => {
                                  const nextVal = !currentCompVis;
                                  setPendingVillageCompChanges((prev) => {
                                    const copy = { ...prev };
                                    if (nextVal === storedCompVis) delete copy[comp.companyKey];
                                    else copy[comp.companyKey] = nextVal;
                                    return copy;
                                  });
                                }}
                                className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${
                                  currentCompVis
                                    ? 'border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
                                    : 'border border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10'
                                }`}
                              >
                                {currentCompVis ? 'Hide Company' : 'Show Company'}
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="bg-[var(--erp-surface-2)]/30 border-t border-[var(--erp-border)] overflow-x-auto">
                              {compProducts.length === 0 ? (
                                <p className="py-4 px-10 text-[var(--erp-text-muted)]">
                                  No products registered under {comp.name}.
                                </p>
                              ) : (
                                <table className="w-full text-left border-collapse">
                                  <thead>
                                    <tr className="border-b border-[var(--erp-border)] text-[11px] text-[var(--erp-text-muted)]">
                                      <th className="py-2 pl-10 pr-4 font-semibold">Product</th>
                                      <th className="py-2 px-4 font-semibold">Pack / Unit</th>
                                      <th className="py-2 px-4 font-semibold">Effective Status</th>
                                      <th className="py-2 px-4 font-semibold text-right">Product Action</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-[var(--erp-border)]">
                                    {compProducts.map((prod) => {
                                      const pr = productRuleMap.get(`${prod.id}::${selectedVillage.villageKey}`);
                                      const storedProdVis = pr ? pr.isVisible : true;
                                      const pHasPending = prod.id in pendingVillageProdChanges;
                                      const currentProdVis = pHasPending
                                        ? pendingVillageProdChanges[prod.id]
                                        : storedProdVis;
                                      const prodGloballyInactive =
                                        !prod.isActive || prod.availability === 'DISCONTINUED';
                                      const hiddenByParent = !compEffectiveVisible;

                                      return (
                                        <tr
                                          key={prod.id}
                                          className={pHasPending ? 'bg-teal-500/5' : undefined}
                                        >
                                          <td className="py-2 pl-10 pr-4">
                                            <p className="font-semibold text-[var(--erp-text)]">{prod.name}</p>
                                            {prod.productCode && (
                                              <p className="text-[11px] font-mono text-[var(--erp-text-muted)]">
                                                {prod.productCode}
                                              </p>
                                            )}
                                          </td>
                                          <td className="py-2 px-4 text-[var(--erp-text-muted)]">
                                            {[prod.casePack, prod.unit].filter(Boolean).join(' · ') || '—'}
                                          </td>
                                          <td className="py-2 px-4">
                                            {prodGloballyInactive ? (
                                              <span className="font-semibold text-amber-600 dark:text-amber-400">
                                                Inactive Globally
                                              </span>
                                            ) : hiddenByParent ? (
                                              <span className="font-semibold text-rose-600 dark:text-rose-400">
                                                Hidden by Company
                                              </span>
                                            ) : currentProdVis ? (
                                              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                                Visible{pHasPending ? ' *' : ''}
                                              </span>
                                            ) : (
                                              <span className="font-semibold text-rose-600 dark:text-rose-400">
                                                Hidden (Product){pHasPending ? ' *' : ''}
                                              </span>
                                            )}
                                          </td>
                                          <td className="py-2 px-4 text-right">
                                            {hiddenByParent ? (
                                              <span className="text-[11px] text-[var(--erp-text-muted)]">
                                                Parent company hidden
                                              </span>
                                            ) : (
                                              <button
                                                type="button"
                                                disabled={prodGloballyInactive}
                                                onClick={() => {
                                                  const nextVal = !currentProdVis;
                                                  setPendingVillageProdChanges((prev) => {
                                                    const copy = { ...prev };
                                                    if (nextVal === storedProdVis) delete copy[prod.id];
                                                    else copy[prod.id] = nextVal;
                                                    return copy;
                                                  });
                                                }}
                                                className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${
                                                  currentProdVis
                                                    ? 'border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
                                                    : 'border border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10'
                                                }`}
                                              >
                                                {currentProdVis ? 'Hide' : 'Show'}
                                              </button>
                                            )}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}

          {/* =============================================================== */}
          {/* VIEW C: BULK VISIBILITY CONTROL                                 */}
          {/* =============================================================== */}
          {activeTab === 'BULK' && (
            <div className="bg-[var(--erp-surface)] border border-[var(--erp-border)] rounded-xl p-5 space-y-5">
              <div className="border-b border-[var(--erp-border)] pb-4">
                <h3 className="text-sm font-bold text-[var(--erp-text)]">Bulk Visibility Operations</h3>
                <p className="text-[11px] text-[var(--erp-text-muted)] mt-0.5">
                  Apply company or product visibility changes across multiple villages in one atomic transaction.
                  Confirmation is required before saving.
                </p>
              </div>

              {/* Action selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {(Object.keys(BULK_ACTION_META) as BulkActionType[]).map((key) => {
                  const meta = BULK_ACTION_META[key];
                  const active = bulkAction === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setBulkAction(key)}
                      className={`p-3 rounded-lg border text-left transition cursor-pointer ${
                        active
                          ? 'border-[var(--erp-primary,#13a89e)] bg-teal-500/10 text-[var(--erp-text)]'
                          : 'border-[var(--erp-border)] hover:bg-[var(--erp-surface-2)] text-[var(--erp-text)]'
                      }`}
                    >
                      <p className="font-bold text-xs">{meta.label}</p>
                      <p className="text-[11px] text-[var(--erp-text-muted)] mt-1">{meta.desc}</p>
                    </button>
                  );
                })}
              </div>

              {/* Selectors */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Left: Company / Products */}
                <div className="space-y-3">
                  {(bulkMeta.needsCompany || bulkAction === 'RESTORE_DEFAULT') && (
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--erp-text-muted)] mb-1">
                        {bulkAction === 'RESTORE_DEFAULT' ? 'Filter by Company (Optional)' : 'Select Company *'}
                      </label>
                      <select
                        value={bulkCompanyName}
                        onChange={(e) => setBulkCompanyName(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-text)] font-semibold"
                      >
                        {bulkAction === 'RESTORE_DEFAULT' && <option value="">All Companies</option>}
                        {summary.companies.map((c) => (
                          <option key={c.companyKey} value={c.name}>
                            {c.name} ({c.activeProductCount} products)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {(bulkMeta.needsProducts || bulkAction === 'RESTORE_DEFAULT') && (
                    <div className="border border-[var(--erp-border)] rounded-lg overflow-hidden">
                      <div className="px-3 py-2 bg-[var(--erp-surface-2)]/60 border-b border-[var(--erp-border)] flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--erp-text)]">
                          Select Products ({bulkSelectedProductIds.length} selected)
                        </span>
                        <div className="flex items-center gap-2 text-[11px]">
                          <button
                            type="button"
                            onClick={() => setBulkSelectedProductIds(filteredBulkProducts.map((p) => p.id))}
                            className="text-[var(--erp-primary,#13a89e)] font-semibold hover:underline cursor-pointer"
                          >
                            Select All
                          </button>
                          <button
                            type="button"
                            onClick={() => setBulkSelectedProductIds([])}
                            className="text-[var(--erp-text-muted)] hover:underline cursor-pointer"
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                      <div className="p-2 border-b border-[var(--erp-border)]">
                        <input
                          type="text"
                          value={bulkProductSearch}
                          onChange={(e) => setBulkProductSearch(e.target.value)}
                          placeholder="Search products..."
                          className="w-full px-2.5 py-1.5 rounded border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-text)]"
                        />
                      </div>
                      <div className="max-h-56 overflow-y-auto divide-y divide-[var(--erp-border)]">
                        {filteredBulkProducts.map((p) => {
                          const checked = bulkSelectedProductIds.includes(p.id);
                          return (
                            <label
                              key={p.id}
                              className="px-3 py-2 flex items-center gap-2.5 hover:bg-[var(--erp-surface-2)]/50 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setBulkSelectedProductIds((prev) =>
                                    checked ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                                  )
                                }
                                className="rounded"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="font-semibold text-[var(--erp-text)] truncate">{p.name}</p>
                                <p className="text-[11px] text-[var(--erp-text-muted)] truncate">
                                  {p.company}
                                  {p.casePack ? ` · ${p.casePack}` : ''}
                                </p>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Right: Multi-select Villages */}
                <div className="border border-[var(--erp-border)] rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-[var(--erp-surface-2)]/60 border-b border-[var(--erp-border)] flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--erp-text)]">
                      {bulkAction === 'RESTORE_DEFAULT'
                        ? `Filter Villages — Optional (${bulkSelectedVillageKeys.length} selected)`
                        : `Select Villages * (${bulkSelectedVillageKeys.length} selected)`}
                    </span>
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setBulkSelectedVillageKeys(filteredBulkVillages.map((v) => v.villageKey))}
                        className="text-[var(--erp-primary,#13a89e)] font-semibold hover:underline cursor-pointer"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() => setBulkSelectedVillageKeys([])}
                        className="text-[var(--erp-text-muted)] hover:underline cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <div className="p-2 border-b border-[var(--erp-border)]">
                    <input
                      type="text"
                      value={bulkVillageSearch}
                      onChange={(e) => setBulkVillageSearch(e.target.value)}
                      placeholder="Search villages..."
                      className="w-full px-2.5 py-1.5 rounded border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-text)]"
                    />
                  </div>
                  <div className="max-h-64 overflow-y-auto divide-y divide-[var(--erp-border)]">
                    {filteredBulkVillages.map((v) => {
                      const checked = bulkSelectedVillageKeys.includes(v.villageKey);
                      return (
                        <label
                          key={v.villageKey}
                          className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-[var(--erp-surface-2)]/50 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setBulkSelectedVillageKeys((prev) =>
                                  checked ? prev.filter((k) => k !== v.villageKey) : [...prev, v.villageKey]
                                )
                              }
                              className="rounded"
                            />
                            <div className="min-w-0">
                              <p className="font-semibold text-[var(--erp-text)] truncate">{v.name}</p>
                              {(v.tehsil || v.district) && (
                                <p className="text-[11px] text-[var(--erp-text-muted)] truncate">
                                  {[v.tehsil, v.district].filter(Boolean).join(' · ')}
                                </p>
                              )}
                            </div>
                          </div>
                          <span className="text-[11px] font-mono tabular-nums text-[var(--erp-text-muted)] shrink-0">
                            {v.retailerCount} shops
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Reason + Submit */}
              <div className="pt-3 border-t border-[var(--erp-border)] flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="flex-1">
                  <label className="block text-[11px] font-semibold text-[var(--erp-text-muted)] mb-1">
                    Audit Reason (Optional)
                  </label>
                  <input
                    type="text"
                    value={bulkReason}
                    onChange={(e) => setBulkReason(e.target.value)}
                    placeholder="e.g. Regional supply restriction for Q4..."
                    className="w-full px-3 py-2 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-text)]"
                  />
                </div>
                <button
                  type="button"
                  disabled={!bulkCanSubmit || saving}
                  onClick={() => setConfirmBulkOpen(true)}
                  className={`px-5 py-2 rounded-lg font-semibold text-white inline-flex items-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${
                    bulkMeta.danger
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-[var(--erp-primary,#13a89e)] hover:opacity-90'
                  }`}
                >
                  <Check className="w-4 h-4" />
                  <span>Review &amp; Apply Bulk Change</span>
                </button>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* VIEW D: VISIBILITY HISTORY & RESTORE                            */}
          {/* =============================================================== */}
          {activeTab === 'HISTORY' && (
            <div className="bg-[var(--erp-surface)] border border-[var(--erp-border)] rounded-xl overflow-hidden">
              <div className="p-4 border-b border-[var(--erp-border)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-semibold text-[var(--erp-text-muted)] mb-1">Search</label>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[var(--erp-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={histSearch}
                      onChange={(e) => setHistSearch(e.target.value)}
                      placeholder="Company, product, village, reason..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-text)]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--erp-text-muted)] mb-1">
                    From Date
                  </label>
                  <input
                    type="date"
                    value={histDateFrom}
                    onChange={(e) => setHistDateFrom(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-text)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--erp-text-muted)] mb-1">To Date</label>
                  <input
                    type="date"
                    value={histDateTo}
                    onChange={(e) => setHistDateTo(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-text)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--erp-text-muted)] mb-1">
                    Changed By
                  </label>
                  <select
                    value={histChangedBy}
                    onChange={(e) => setHistChangedBy(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-text)]"
                  >
                    <option value="">All Users</option>
                    {historyData.actors.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.role})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--erp-text-muted)] mb-1">
                    Role / Type
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      value={histRoleFilter}
                      onChange={(e) => setHistRoleFilter(e.target.value)}
                      className="w-1/2 px-2 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-text)]"
                    >
                      <option value="">All Roles</option>
                      <option value="ADMIN">Admin</option>
                      <option value="BILLER">Biller</option>
                    </select>
                    <select
                      value={histEntityFilter}
                      onChange={(e) => setHistEntityFilter(e.target.value)}
                      className="w-1/2 px-2 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-text)]"
                    >
                      <option value="">All</option>
                      <option value="COMPANY">Company</option>
                      <option value="PRODUCT">Product</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--erp-border)] bg-[var(--erp-surface-2)]/50 text-[11px] font-semibold text-[var(--erp-text-muted)]">
                      <th className="py-2.5 px-4">Date &amp; Time</th>
                      <th className="py-2.5 px-4">Company / Product</th>
                      <th className="py-2.5 px-4">Village</th>
                      <th className="py-2.5 px-4">Visibility Change</th>
                      <th className="py-2.5 px-4">Changed By</th>
                      <th className="py-2.5 px-4">Reason</th>
                      <th className="py-2.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--erp-border)]">
                    {historyLoading ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-[var(--erp-text-muted)]">
                          Loading audit history...
                        </td>
                      </tr>
                    ) : historyData.entries.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-[var(--erp-text-muted)]">
                          No visibility changes logged for the selected filters.
                        </td>
                      </tr>
                    ) : (
                      historyData.entries.map((entry) => (
                        <tr key={entry.id} className="hover:bg-[var(--erp-surface-2)]/40">
                          <td className="py-2.5 px-4 font-mono tabular-nums text-[11px] text-[var(--erp-text-muted)] whitespace-nowrap">
                            {new Date(entry.createdAt).toLocaleString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          <td className="py-2.5 px-4">
                            <p className="font-semibold text-[var(--erp-text)]">
                              {entry.entityType === 'PRODUCT' ? entry.productName : entry.companyName}
                            </p>
                            <p className="text-[11px] text-[var(--erp-text-muted)]">
                              {entry.entityType === 'PRODUCT'
                                ? `Product · ${entry.companyName || ''}`
                                : 'Company-level Rule'}
                            </p>
                          </td>
                          <td className="py-2.5 px-4 font-medium text-[var(--erp-text)]">{entry.villageName}</td>
                          <td className="py-2.5 px-4 whitespace-nowrap font-semibold">
                            <span
                              className={
                                entry.previousVisibility === 'VISIBLE'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }
                            >
                              {entry.previousVisibility}
                            </span>
                            <span className="mx-1.5 text-[var(--erp-text-muted)]">→</span>
                            <span
                              className={
                                entry.newVisibility === 'VISIBLE'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }
                            >
                              {entry.newVisibility}
                            </span>
                          </td>
                          <td className="py-2.5 px-4">
                            <p className="font-semibold text-[var(--erp-text)]">{entry.changedByName}</p>
                            <p className="text-[11px] text-[var(--erp-text-muted)]">
                              {entry.changedByRole} · {entry.actionSource}
                            </p>
                          </td>
                          <td className="py-2.5 px-4 text-[var(--erp-text-muted)] max-w-xs truncate">
                            {entry.reason || '—'}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setRestoreTarget(entry);
                                setRestoreReason('');
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] hover:bg-[var(--erp-surface-2)] text-[var(--erp-text)] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Restore Previous</span>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Bulk Confirmation Modal */}
      {confirmBulkOpen && summary && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-[var(--erp-surface)] border border-[var(--erp-border)] rounded-xl max-w-lg w-full p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[var(--erp-text)]">Confirm Bulk Visibility Update</h3>
                <p className="text-[11px] text-[var(--erp-text-muted)] mt-0.5">{bulkMeta.label}</p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmBulkOpen(false)}
                className="p-1 rounded hover:bg-[var(--erp-surface-2)] cursor-pointer"
              >
                <X className="w-4 h-4 text-[var(--erp-text-muted)]" />
              </button>
            </div>

            <div className="p-3.5 rounded-lg bg-[var(--erp-surface-2)]/60 border border-[var(--erp-border)] space-y-1.5 text-xs">
              {bulkCompanyName && (
                <p className="text-[var(--erp-text)]">
                  <strong>Company:</strong> {bulkCompanyName}
                </p>
              )}
              {bulkSelectedProductIds.length > 0 && (
                <p className="text-[var(--erp-text)]">
                  <strong>Selected Products:</strong> {bulkSelectedProductIds.length} product(s)
                </p>
              )}
              <p className="text-[var(--erp-text)]">
                <strong>Target Villages:</strong>{' '}
                {bulkSelectedVillageKeys.length > 0
                  ? bulkSelectedVillageKeys
                      .map((vk) => summary.villages.find((v) => v.villageKey === vk)?.name)
                      .filter(Boolean)
                      .slice(0, 8)
                      .join(', ') +
                    (bulkSelectedVillageKeys.length > 8 ? ` (+${bulkSelectedVillageKeys.length - 8} more)` : '')
                  : 'All Villages with Hidden Rules'}
              </p>
              {bulkReason.trim() && (
                <p className="text-[var(--erp-text-muted)]">
                  <strong>Reason:</strong> {bulkReason.trim()}
                </p>
              )}
            </div>

            <p className="text-[11px] text-[var(--erp-text-muted)]">
              This applies immediately to browsing, search, and new order creation. Existing orders, historical bills,
              stock ledger, and payment records will remain untouched.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--erp-border)]">
              <button
                type="button"
                onClick={() => setConfirmBulkOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-[var(--erp-border)] text-[var(--erp-text)] font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmBulkApply}
                className={`px-4 py-2 rounded-lg font-semibold text-white cursor-pointer disabled:opacity-50 ${
                  bulkMeta.danger
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[var(--erp-primary,#13a89e)] hover:opacity-90'
                }`}
              >
                {saving ? 'Applying...' : 'Confirm & Apply'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restore History Confirmation Modal */}
      {restoreTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-[var(--erp-surface)] border border-[var(--erp-border)] rounded-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[var(--erp-text)]">Restore Previous Visibility Setting</h3>
                <p className="text-[11px] text-[var(--erp-text-muted)] mt-0.5">
                  Reverts this rule back to its previous visibility state and records a new audit entry.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRestoreTarget(null)}
                className="p-1 rounded hover:bg-[var(--erp-surface-2)] cursor-pointer"
              >
                <X className="w-4 h-4 text-[var(--erp-text-muted)]" />
              </button>
            </div>

            <div className="p-3.5 rounded-lg bg-[var(--erp-surface-2)]/60 border border-[var(--erp-border)] space-y-1 text-xs">
              <p className="text-[var(--erp-text)]">
                <strong>Target:</strong> {restoreTarget.productName || restoreTarget.companyName} (
                {restoreTarget.entityType})
              </p>
              <p className="text-[var(--erp-text)]">
                <strong>Village:</strong> {restoreTarget.villageName}
              </p>
              <p className="text-[var(--erp-text)]">
                <strong>Restore To:</strong>{' '}
                <span
                  className={
                    restoreTarget.previousVisibility === 'VISIBLE'
                      ? 'font-bold text-emerald-700 dark:text-emerald-400'
                      : 'font-bold text-rose-600 dark:text-rose-400'
                  }
                >
                  {restoreTarget.previousVisibility}
                </span>
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--erp-text-muted)] mb-1">
                Restore Note (Optional)
              </label>
              <input
                type="text"
                value={restoreReason}
                onChange={(e) => setRestoreReason(e.target.value)}
                placeholder="Reason for restoring previous visibility..."
                className="w-full px-3 py-2 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-text)]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--erp-border)]">
              <button
                type="button"
                onClick={() => setRestoreTarget(null)}
                className="px-3.5 py-2 rounded-lg border border-[var(--erp-border)] text-[var(--erp-text)] font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmRestore}
                className="px-4 py-2 rounded-lg bg-[var(--erp-primary,#13a89e)] hover:opacity-90 text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                {saving ? 'Restoring...' : 'Restore Setting'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

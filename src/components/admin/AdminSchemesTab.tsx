import React, { useCallback, useEffect, useState } from 'react';
import {
  Sparkles,
  Plus,
  Edit,
  Trash2,
  X,
  Save,
  AlertTriangle,
  ToggleLeft,
  ToggleRight,
  CheckCircle2,
  XCircle,
  Globe,
  Image as ImageIcon,
  Target,
  Award,
  Calculator,
  Download,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PromoScheme, SchemeStackMode, SchemeType } from '../../types';
import { erpApiFetch } from '../../utils/erpApi';

const SCHEME_TYPE_OPTIONS: { value: SchemeType; label: string }[] = [
  { value: 'BUY_X_GET_Y', label: 'Quantity Scheme (e.g. 12+1 / Buy X Get Y)' },
  { value: 'BUY_ONE_GET_ONE', label: 'Buy 1 Get 1 Free' },
  { value: 'QUANTITY_BASED', label: 'Quantity-Based Reward' },
  { value: 'CARTON_BASED', label: 'Slab-Based Carton Reward' },
  { value: 'COMBO_SCHEME', label: 'Combo Pack Offer' },
  { value: 'COMPANY_WISE', label: 'Company / Brand Scheme' },
  { value: 'CATEGORY_WISE', label: 'Category Offer' },
  { value: 'RETAILER_SPECIAL', label: 'Retailer Special Scheme' },
  { value: 'TARGET_GIFT', label: 'Target Slab Gift / Reward' },
  { value: 'LIMITED_TIME', label: 'Limited Time Scheme' },
  { value: 'FESTIVAL_SCHEME', label: 'Festival Scheme' },
];

interface TargetsSchemesOverview {
  targets: Array<{
    id: string;
    period_type: string;
    period_key: string;
    scope_type: string;
    target_entity_id: string;
    target_entity_name: string;
    target_amount: number;
    target_cases: number;
    target_new_shops: number;
    target_collection: number;
    achievedAmount: number;
    achievedCases: number;
    achievementPct: number;
    notes: string;
  }>;
  incentiveRules: Array<{
    id: string;
    name: string;
    rule_type: string;
    company_filter: string;
    min_threshold: number;
    max_threshold: number;
    rate_value: number;
    reward_type: string;
    is_active: number;
    effective_from: string;
    effective_to: string;
    notes: string;
  }>;
  incentivePayouts: Array<{
    id: string;
    user_id: string;
    user_name: string;
    month: string;
    rule_name: string;
    basis_amount: number;
    calculated_amount: number;
    status: string;
    remarks: string;
    approved_by_name: string | null;
  }>;
}

export const AdminSchemesTab: React.FC = () => {
  const {
    users,
    schemes,
    products,
    schemeTemplates,
    websiteBanners,
    addScheme,
    updateScheme,
    deleteScheme,
    toggleSchemeStatus,
    reviewSchemeTemplate,
    reviewWebsiteBanner,
  } = useApp();

  const [activeSubView, setActiveSubView] = useState<
    'TARGETS' | 'OPERATIONAL' | 'INCENTIVE_RULES' | 'REPORTS' | 'DESIGN_APPROVALS'
  >('TARGETS');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingScheme, setEditingScheme] = useState<PromoScheme | null>(null);
  const [deleteTargetScheme, setDeleteTargetScheme] = useState<PromoScheme | null>(null);
  const [reviewMsg, setReviewMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [tsData, setTsData] = useState<TargetsSchemesOverview | null>(null);
  const [calcMonth, setCalcMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [busy, setBusy] = useState(false);

  const companyOptions = Array.from(new Set(products.map((p) => p.company || p.brand).filter(Boolean))) as string[];
  const salesStaff = users.filter((u) => u.role === 'SALESMAN' || u.role === 'BILLER');

  // Target Form
  const [targetForm, setTargetForm] = useState({
    periodType: 'MONTHLY' as 'MONTHLY' | 'WEEKLY',
    periodKey: new Date().toISOString().slice(0, 7),
    scopeType: 'EMPLOYEE' as 'EMPLOYEE' | 'COMPANY' | 'PRODUCT',
    targetEntityId: salesStaff[0]?.id || '',
    targetEntityName: salesStaff[0]?.name || '',
    targetAmount: 250000,
    targetCases: 100,
    targetNewShops: 5,
    targetCollection: 200000,
    notes: '',
  });

  // Incentive Rule Form
  const [ruleForm, setRuleForm] = useState({
    name: '',
    ruleType: 'SLAB_SALES' as 'PERCENT_OF_SALES' | 'SLAB_SALES' | 'PER_CASE' | 'NEW_SHOP_BONUS' | 'COLLECTION_RECOVERY',
    companyFilter: '',
    minThreshold: 100000,
    maxThreshold: 0,
    rateValue: 1.5,
    rewardType: 'PERCENT' as 'PERCENT' | 'FLAT_INR',
    effectiveFrom: new Date().toISOString().slice(0, 10),
    effectiveTo: '2026-12-31',
    notes: '',
  });

  // Operational Scheme Form
  const [formData, setFormData] = useState({
    title: '',
    type: 'BUY_X_GET_Y' as SchemeType,
    description: '',
    company: '',
    buyQty: 12,
    freeQty: 1,
    freeProductName: '',
    minQty: 1,
    maxQty: 0,
    qtyBasis: 'CARTON' as 'CARTON' | 'PIECE',
    targetGiftName: '',
    stackMode: 'BEST_ONLY' as SchemeStackMode,
    showBenefitToRetailer: true,
    startDate: new Date().toISOString().split('T')[0],
    endDate: '2026-12-31',
    isActive: true,
  });

  const notify = (msg: string) => {
    setErrorMsg(null);
    setReviewMsg(msg);
    setTimeout(() => setReviewMsg(null), 4500);
  };

  const loadTargetsOverview = useCallback(async () => {
    try {
      const res = await erpApiFetch<TargetsSchemesOverview>('/api/targets-schemes/overview');
      setTsData(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load targets and incentive rules.');
    }
  }, []);

  useEffect(() => {
    void loadTargetsOverview();
  }, [loadTargetsOverview]);

  const handleScopeChange = (scope: 'EMPLOYEE' | 'COMPANY' | 'PRODUCT') => {
    if (scope === 'EMPLOYEE') {
      const first = salesStaff[0];
      setTargetForm((p) => ({
        ...p,
        scopeType: scope,
        targetEntityId: first?.id || '',
        targetEntityName: first?.name || '',
      }));
    } else if (scope === 'COMPANY') {
      const first = companyOptions[0] || '';
      setTargetForm((p) => ({
        ...p,
        scopeType: scope,
        targetEntityId: first,
        targetEntityName: first,
      }));
    } else {
      const first = products[0];
      setTargetForm((p) => ({
        ...p,
        scopeType: scope,
        targetEntityId: first?.id || '',
        targetEntityName: first?.name || '',
      }));
    }
  };

  const handleCreateTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await erpApiFetch('/api/targets-schemes/targets', {
        method: 'POST',
        body: JSON.stringify(targetForm),
      });
      notify(`Target saved for ${targetForm.targetEntityName} (${targetForm.periodKey}).`);
      await loadTargetsOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create target.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTarget = async (id: string) => {
    setBusy(true);
    try {
      await erpApiFetch(`/api/targets-schemes/targets/${encodeURIComponent(id)}`, { method: 'DELETE' });
      notify('Target deleted.');
      await loadTargetsOverview();
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await erpApiFetch('/api/targets-schemes/incentive-rules', {
        method: 'POST',
        body: JSON.stringify(ruleForm),
      });
      notify(`Incentive rule "${ruleForm.name}" created.`);
      setRuleForm((p) => ({ ...p, name: '', notes: '' }));
      await loadTargetsOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save rule.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRule = async (id: string) => {
    setBusy(true);
    try {
      await erpApiFetch(`/api/targets-schemes/incentive-rules/${encodeURIComponent(id)}`, { method: 'DELETE' });
      notify('Incentive rule removed.');
      await loadTargetsOverview();
    } finally {
      setBusy(false);
    }
  };

  const handleCalculateIncentives = async () => {
    setBusy(true);
    try {
      const res = await erpApiFetch<{ createdCount: number }>('/api/targets-schemes/incentive-payouts/calculate', {
        method: 'POST',
        body: JSON.stringify({ month: calcMonth }),
      });
      notify(`Calculated ${res.createdCount} rule-based incentive payout(s) for ${calcMonth} (Pending Admin Approval).`);
      await loadTargetsOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Incentive calculation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePayoutDecision = async (id: string, decision: 'APPROVED' | 'REJECTED' | 'PAID') => {
    setBusy(true);
    try {
      await erpApiFetch(`/api/targets-schemes/incentive-payouts/${encodeURIComponent(id)}/decision`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      notify(`Incentive payout marked ${decision}.`);
      await loadTargetsOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update payout.');
    } finally {
      setBusy(false);
    }
  };

  const openAddModal = () => {
    setFormData({
      title: '',
      type: 'BUY_X_GET_Y',
      description: '',
      company: '',
      buyQty: 12,
      freeQty: 1,
      freeProductName: '',
      minQty: 1,
      maxQty: 0,
      qtyBasis: 'CARTON',
      targetGiftName: '',
      stackMode: 'BEST_ONLY',
      showBenefitToRetailer: true,
      startDate: new Date().toISOString().split('T')[0],
      endDate: '2026-12-31',
      isActive: true,
    });
    setShowAddModal(true);
  };

  const openEditModal = (s: PromoScheme) => {
    setEditingScheme(s);
    setFormData({
      title: s.title,
      type: s.type,
      description: s.description,
      company: s.company || '',
      buyQty: s.buyQty || 0,
      freeQty: s.freeQty || 0,
      freeProductName: s.freeProductName || '',
      minQty: s.minQty || 0,
      maxQty: s.maxQty || 0,
      qtyBasis: s.qtyBasis || 'CARTON',
      targetGiftName: s.targetGiftName || '',
      stackMode: s.stackMode || 'BEST_ONLY',
      showBenefitToRetailer: s.showBenefitToRetailer ?? true,
      startDate: s.startDate,
      endDate: s.endDate,
      isActive: s.isActive,
    });
  };

  const buildSchemePayload = () => ({
    title: formData.title.trim(),
    type: formData.type,
    description: formData.description.trim(),
    company: formData.company.trim() || undefined,
    buyQty: Number(formData.buyQty) || undefined,
    freeQty: Number(formData.freeQty) || undefined,
    freeProductName: formData.freeProductName ? formData.freeProductName.trim() : undefined,
    minQty: Number(formData.minQty) || undefined,
    maxQty: Number(formData.maxQty) || undefined,
    qtyBasis: formData.qtyBasis,
    targetGiftName: formData.targetGiftName.trim() || undefined,
    stackMode: formData.stackMode,
    showBenefitToRetailer: formData.showBenefitToRetailer,
    eligibleCategories: ['RETAILER', 'WHOLESALER', 'SUPER_STOCKIST'] as PromoScheme['eligibleCategories'],
    startDate: formData.startDate,
    endDate: formData.endDate,
    isActive: formData.isActive,
  });

  const handleSaveNew = async (e: React.FormEvent) => {
    e.preventDefault();
    await addScheme(buildSchemePayload());
    setShowAddModal(false);
    notify('Trade scheme created.');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingScheme) return;
    await updateScheme(editingScheme.id, buildSchemePayload());
    setEditingScheme(null);
    notify('Trade scheme updated.');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTargetScheme) return;
    await deleteScheme(deleteTargetScheme.id);
    setDeleteTargetScheme(null);
    notify('Scheme removed.');
  };

  const exportTargetsSchemesCsv = () => {
    const rows = (tsData?.targets || []).map((t) => [
      t.period_type,
      t.period_key,
      t.scope_type,
      t.target_entity_name,
      t.target_amount,
      t.achievedAmount,
      `${t.achievementPct}%`,
      t.target_cases,
      t.achievedCases,
    ]);
    const csv = [
      ['Period Type', 'Period', 'Scope', 'Entity', 'Target Amount', 'Achieved Amount', 'Achievement %', 'Target Cases', 'Achieved Cases'].join(','),
      ...rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Targets_Achievement_${calcMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const pendingTemplatesCount = schemeTemplates.filter((s) => s.status === 'PENDING_APPROVAL').length;
  const pendingBannersCount = websiteBanners.filter((b) => b.approvalStatus === 'PENDING_APPROVAL').length;

  const renderSchemeFormFields = (isEdit: boolean) => (
    <>
      <div>
        <label className="block font-bold mb-1">Scheme Title *</label>
        <input
          type="text"
          required
          placeholder="e.g. Fortune 12+1 Carton Scheme"
          value={formData.title}
          onChange={(e) => setFormData((prev) => ({ ...prev, title: e.target.value }))}
          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block font-bold mb-1">Scheme Type</label>
          <select
            value={formData.type}
            onChange={(e) => setFormData((prev) => ({ ...prev, type: e.target.value as SchemeType }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            {SCHEME_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-bold mb-1">Company / Brand (Optional)</label>
          <input
            type="text"
            list="scheme-companies"
            value={formData.company}
            onChange={(e) => setFormData((prev) => ({ ...prev, company: e.target.value }))}
            placeholder="All companies or select"
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          />
          <datalist id="scheme-companies">
            {companyOptions.map((c) => <option key={c} value={c} />)}
          </datalist>
        </div>
      </div>
      <div>
        <label className="block font-bold mb-1">Description *</label>
        <textarea
          rows={2}
          required
          value={formData.description}
          onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
        />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div>
          <label className="block font-bold mb-1">Buy Qty</label>
          <input type="number" value={formData.buyQty} onChange={(e) => setFormData((p) => ({ ...p, buyQty: Number(e.target.value) || 0 }))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono" />
        </div>
        <div>
          <label className="block font-bold mb-1">Free Qty</label>
          <input type="number" value={formData.freeQty} onChange={(e) => setFormData((p) => ({ ...p, freeQty: Number(e.target.value) || 0 }))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono" />
        </div>
        <div>
          <label className="block font-bold mb-1">Min Slab Qty</label>
          <input type="number" value={formData.minQty} onChange={(e) => setFormData((p) => ({ ...p, minQty: Number(e.target.value) || 0 }))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono" />
        </div>
        <div>
          <label className="block font-bold mb-1">Basis</label>
          <select value={formData.qtyBasis} onChange={(e) => setFormData((p) => ({ ...p, qtyBasis: e.target.value as 'CARTON' | 'PIECE' }))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
            <option value="CARTON">CARTON</option>
            <option value="PIECE">PIECE</option>
          </select>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block font-bold mb-1">Free Item Name</label>
          <input type="text" value={formData.freeProductName} onChange={(e) => setFormData((p) => ({ ...p, freeProductName: e.target.value }))} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
        </div>
        <div>
          <label className="block font-bold mb-1">Slab Reward / Gift</label>
          <input type="text" value={formData.targetGiftName} onChange={(e) => setFormData((p) => ({ ...p, targetGiftName: e.target.value }))} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block font-bold mb-1">Start Date</label>
          <input type="date" value={formData.startDate} onChange={(e) => setFormData((p) => ({ ...p, startDate: e.target.value }))} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
        </div>
        <div>
          <label className="block font-bold mb-1">End Date</label>
          <input type="date" value={formData.endDate} onChange={(e) => setFormData((p) => ({ ...p, endDate: e.target.value }))} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
        </div>
      </div>
      <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
        <button type="button" onClick={() => (isEdit ? setEditingScheme(null) : setShowAddModal(false))} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer">
          Cancel
        </button>
        <button type="submit" className="px-5 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer">
          {isEdit ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          <span>{isEdit ? 'Save Scheme' : 'Create Scheme'}</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
            <Target className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <span>Sales Target, Retailer Scheme &amp; Staff Incentive Management</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Monthly/Weekly Employee, Company &amp; Product Targets · 12+1 &amp; Slab Retailer Schemes · Rule-Based Staff Incentives (Admin Approved)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeSubView === 'OPERATIONAL' && (
            <button
              type="button"
              onClick={openAddModal}
              className="px-3.5 py-1.5 bg-slate-900 dark:bg-blue-600 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> New Retailer Scheme
            </button>
          )}
          <button
            type="button"
            onClick={exportTargetsSchemesCsv}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export Report CSV
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
        {[
          { id: 'TARGETS', label: `Sales Targets (${tsData?.targets.length ?? 0})` },
          { id: 'OPERATIONAL', label: `Retailer & Qty Schemes (${schemes.length})` },
          { id: 'INCENTIVE_RULES', label: `Staff Incentive Rules & Approvals (${tsData?.incentivePayouts.filter((p) => p.status === 'PENDING_APPROVAL').length ?? 0} Pending)` },
          { id: 'REPORTS', label: 'Target & Scheme Reports' },
          { id: 'DESIGN_APPROVALS', label: `Creative Templates (${pendingTemplatesCount + pendingBannersCount} Pending)` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveSubView(t.id as typeof activeSubView)}
            className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
              activeSubView === t.id
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {reviewMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-semibold">
          {reviewMsg}
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-semibold">
          {errorMsg}
        </div>
      )}

      {/* VIEW 1: SALES TARGETS (MONTHLY/WEEKLY - EMPLOYEE / COMPANY / PRODUCT) */}
      {activeSubView === 'TARGETS' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form
            onSubmit={handleCreateTarget}
            className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs"
          >
            <h4 className="font-bold text-sm text-slate-900 dark:text-white">Create Sales Target</h4>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold mb-1">Period Type</label>
                <select
                  value={targetForm.periodType}
                  onChange={(e) => setTargetForm((p) => ({ ...p, periodType: e.target.value as 'MONTHLY' | 'WEEKLY' }))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="MONTHLY">Monthly</option>
                  <option value="WEEKLY">Weekly</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Period Key</label>
                <input
                  type={targetForm.periodType === 'MONTHLY' ? 'month' : 'text'}
                  value={targetForm.periodKey}
                  onChange={(e) => setTargetForm((p) => ({ ...p, periodKey: e.target.value }))}
                  placeholder="2026-12 or 2026-W50"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold mb-1">Target Scope</label>
              <select
                value={targetForm.scopeType}
                onChange={(e) => handleScopeChange(e.target.value as 'EMPLOYEE' | 'COMPANY' | 'PRODUCT')}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="EMPLOYEE">Employee-wise Target</option>
                <option value="COMPANY">Company-wise Target</option>
                <option value="PRODUCT">Product-wise Target</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold mb-1">Select {targetForm.scopeType}</label>
              {targetForm.scopeType === 'EMPLOYEE' && (
                <select
                  value={targetForm.targetEntityId}
                  onChange={(e) => {
                    const u = salesStaff.find((x) => x.id === e.target.value);
                    setTargetForm((p) => ({ ...p, targetEntityId: e.target.value, targetEntityName: u?.name || '' }));
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  {salesStaff.map((u) => (
                    <option key={u.id} value={u.id}>{u.name} ({u.role})</option>
                  ))}
                </select>
              )}
              {targetForm.scopeType === 'COMPANY' && (
                <select
                  value={targetForm.targetEntityId}
                  onChange={(e) => setTargetForm((p) => ({ ...p, targetEntityId: e.target.value, targetEntityName: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  {companyOptions.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              )}
              {targetForm.scopeType === 'PRODUCT' && (
                <select
                  value={targetForm.targetEntityId}
                  onChange={(e) => {
                    const pr = products.find((x) => x.id === e.target.value);
                    setTargetForm((p) => ({ ...p, targetEntityId: e.target.value, targetEntityName: pr?.name || '' }));
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  {products.map((pr) => (
                    <option key={pr.id} value={pr.id}>{pr.name}</option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold mb-1">Sales Target (₹) *</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={targetForm.targetAmount}
                  onChange={(e) => setTargetForm((p) => ({ ...p, targetAmount: Number(e.target.value) }))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Target Cases</label>
                <input
                  type="number"
                  min={0}
                  value={targetForm.targetCases}
                  onChange={(e) => setTargetForm((p) => ({ ...p, targetCases: Number(e.target.value) }))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">New Shops Goal</label>
                <input
                  type="number"
                  min={0}
                  value={targetForm.targetNewShops}
                  onChange={(e) => setTargetForm((p) => ({ ...p, targetNewShops: Number(e.target.value) }))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Collection Goal (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={targetForm.targetCollection}
                  onChange={(e) => setTargetForm((p) => ({ ...p, targetCollection: Number(e.target.value) }))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-semibold cursor-pointer"
            >
              Save Sales Target
            </button>
          </form>

          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                    <th className="p-3">Period / Scope</th>
                    <th className="p-3">Entity</th>
                    <th className="p-3 text-right">Target (₹)</th>
                    <th className="p-3 text-right">Achieved (₹)</th>
                    <th className="p-3 text-right">Achievement %</th>
                    <th className="p-3 text-right">Cases</th>
                    <th className="p-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(tsData?.targets || []).length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-slate-400">No sales targets configured yet. Create one on the left.</td>
                    </tr>
                  ) : (
                    (tsData?.targets || []).map((t) => (
                      <tr key={t.id}>
                        <td className="p-3 font-mono text-[11px]">
                          <div>{t.period_key}</div>
                          <div className="text-slate-400">{t.period_type} · {t.scope_type}</div>
                        </td>
                        <td className="p-3 font-semibold">{t.target_entity_name}</td>
                        <td className="p-3 text-right font-mono">₹{Number(t.target_amount).toLocaleString('en-IN')}</td>
                        <td className="p-3 text-right font-mono font-bold">₹{Number(t.achievedAmount).toLocaleString('en-IN')}</td>
                        <td className="p-3 text-right font-mono font-bold">
                          <span className={t.achievementPct >= 100 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700'}>
                            {t.achievementPct}%
                          </span>
                        </td>
                        <td className="p-3 text-right font-mono">{t.achievedCases} / {t.target_cases}</td>
                        <td className="p-3 text-right">
                          <button type="button" onClick={() => void handleDeleteTarget(t.id)} className="text-rose-600 hover:underline cursor-pointer">
                            Remove
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: RETAILER & QTY SCHEMES */}
      {activeSubView === 'OPERATIONAL' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {schemes.map((s) => (
            <div
              key={s.id}
              className={`p-4 rounded-xl border text-xs space-y-2.5 bg-white dark:bg-slate-900 ${
                s.isActive ? 'border-slate-200 dark:border-slate-700' : 'border-slate-200 dark:border-slate-800 opacity-65'
              }`}
            >
              <div className="flex justify-between items-start gap-2">
                <div>
                  <div className="text-[11px] text-slate-500">
                    {s.type.replace(/_/g, ' ')} {s.company ? `· ${s.company}` : ''}
                  </div>
                  <h4 className="font-bold text-slate-900 dark:text-white text-sm mt-0.5">{s.title}</h4>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button type="button" onClick={() => toggleSchemeStatus(s.id)} className="p-1 cursor-pointer">
                    {s.isActive ? <ToggleRight className="w-5 h-5 text-emerald-600" /> : <ToggleLeft className="w-5 h-5 text-slate-400" />}
                  </button>
                  <button type="button" onClick={() => openEditModal(s)} className="p-1.5 rounded border border-slate-200 dark:border-slate-700 cursor-pointer">
                    <Edit className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => setDeleteTargetScheme(s)} className="p-1.5 rounded border border-rose-200 text-rose-600 cursor-pointer">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <p className="text-slate-600 dark:text-slate-300">{s.description}</p>
              {(s.buyQty || s.targetGiftName) && (
                <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800 font-mono text-[11px]">
                  {s.buyQty && s.freeQty ? `Buy ${s.buyQty} ${s.qtyBasis || ''} + Free ${s.freeQty} ${s.freeProductName || ''}` : ''}
                  {s.targetGiftName ? ` · Reward: ${s.targetGiftName}` : ''}
                </div>
              )}
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>{s.startDate} → {s.endDate}</span>
                <span className={s.isActive ? 'text-emerald-600 font-semibold' : ''}>{s.isActive ? 'Active' : 'Inactive'}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* VIEW 3: STAFF INCENTIVE RULES & ADMIN PAYOUT APPROVALS */}
      {activeSubView === 'INCENTIVE_RULES' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <form
              onSubmit={handleCreateRule}
              className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs"
            >
              <h4 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                <Award className="w-4 h-4 text-blue-600" /> Configure Staff Incentive Rule
              </h4>
              <div>
                <label className="block font-semibold mb-1">Rule Name *</label>
                <input
                  type="text"
                  required
                  value={ruleForm.name}
                  onChange={(e) => setRuleForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Monthly Sales >= 1L gets 1.5% Incentive"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Rule Basis</label>
                  <select
                    value={ruleForm.ruleType}
                    onChange={(e) => setRuleForm((p) => ({ ...p, ruleType: e.target.value as typeof ruleForm.ruleType }))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  >
                    <option value="SLAB_SALES">Sales Slab (₹)</option>
                    <option value="PERCENT_OF_SALES">% of Total Sales</option>
                    <option value="PER_CASE">Per Case Sold</option>
                    <option value="NEW_SHOP_BONUS">Per New Shop Added</option>
                    <option value="COLLECTION_RECOVERY">Collection Recovery (₹)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Reward Type</label>
                  <select
                    value={ruleForm.rewardType}
                    onChange={(e) => setRuleForm((p) => ({ ...p, rewardType: e.target.value as 'PERCENT' | 'FLAT_INR' }))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  >
                    <option value="PERCENT">Percentage (%)</option>
                    <option value="FLAT_INR">Flat ₹ / Per Unit ₹</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Min Threshold</label>
                  <input type="number" min={0} value={ruleForm.minThreshold} onChange={(e) => setRuleForm((p) => ({ ...p, minThreshold: Number(e.target.value) }))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Max (0=None)</label>
                  <input type="number" min={0} value={ruleForm.maxThreshold} onChange={(e) => setRuleForm((p) => ({ ...p, maxThreshold: Number(e.target.value) }))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Rate / ₹ *</label>
                  <input type="number" step="0.1" min={0.1} required value={ruleForm.rateValue} onChange={(e) => setRuleForm((p) => ({ ...p, rateValue: Number(e.target.value) }))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold" />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Company Filter (Optional)</label>
                <select value={ruleForm.companyFilter} onChange={(e) => setRuleForm((p) => ({ ...p, companyFilter: e.target.value }))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                  <option value="">All Companies</option>
                  {companyOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <button type="submit" disabled={busy} className="w-full py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-semibold cursor-pointer">
                Save Incentive Rule
              </button>
            </form>

            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
                <div>
                  <h4 className="font-bold text-sm">Active Incentive Rules ({tsData?.incentiveRules.length ?? 0})</h4>
                  <p className="text-[11px] text-slate-500">Calculate incentives from actual monthly sales/collections. Never paid automatically — requires Admin approval.</p>
                </div>
                <div className="flex items-center gap-2">
                  <input type="month" value={calcMonth} onChange={(e) => setCalcMonth(e.target.value)} className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCalculateIncentives()}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Calculator className="w-3.5 h-3.5" /> Calculate {calcMonth}
                  </button>
                </div>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {(tsData?.incentiveRules || []).length === 0 ? (
                  <p className="py-4 text-slate-400 text-center">No incentive rules created yet.</p>
                ) : (
                  (tsData?.incentiveRules || []).map((r) => (
                    <div key={r.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">{r.name}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {r.rule_type} · Min {r.min_threshold} {r.max_threshold > 0 ? `to ${r.max_threshold}` : '+'} · Reward {r.rate_value} {r.reward_type === 'PERCENT' ? '%' : 'INR'} {r.company_filter ? `· ${r.company_filter}` : ''}
                        </div>
                      </div>
                      <button type="button" onClick={() => void handleDeleteRule(r.id)} className="text-rose-600 hover:underline cursor-pointer">
                        Delete
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Payout Approvals Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 text-xs font-bold">
              Calculated Staff Incentive Payouts — Admin Approval Queue ({tsData?.incentivePayouts.length ?? 0})
            </div>
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                  <th className="p-3">Employee / Month</th>
                  <th className="p-3">Rule</th>
                  <th className="p-3 text-right">Achieved Basis</th>
                  <th className="p-3 text-right">Calculated Incentive</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Admin Approval</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(tsData?.incentivePayouts || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-slate-400">Run "Calculate" above to evaluate staff eligibility against active rules.</td>
                  </tr>
                ) : (
                  (tsData?.incentivePayouts || []).map((p) => (
                    <tr key={p.id}>
                      <td className="p-3">
                        <div className="font-semibold">{p.user_name}</div>
                        <div className="text-[11px] text-slate-400">{p.month}</div>
                      </td>
                      <td className="p-3">{p.rule_name}</td>
                      <td className="p-3 text-right font-mono">{Number(p.basis_amount).toLocaleString('en-IN')}</td>
                      <td className="p-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        ₹{Number(p.calculated_amount).toLocaleString('en-IN')}
                      </td>
                      <td className="p-3 font-bold">{p.status}</td>
                      <td className="p-3 text-right">
                        {p.status === 'PENDING_APPROVAL' && (
                          <div className="inline-flex gap-1.5">
                            <button type="button" onClick={() => void handlePayoutDecision(p.id, 'APPROVED')} className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold cursor-pointer">
                              Approve
                            </button>
                            <button type="button" onClick={() => void handlePayoutDecision(p.id, 'REJECTED')} className="px-2.5 py-1 rounded bg-rose-600 text-white font-semibold cursor-pointer">
                              Reject
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 4: REPORTS */}
      {activeSubView === 'REPORTS' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs">
          <div className="flex justify-between items-center">
            <div>
              <h4 className="font-bold text-sm">Scheme &amp; Target Achievement Summary</h4>
              <p className="text-slate-500">Active Retailer Schemes: {schemes.filter((s) => s.isActive).length} · Configured Targets: {tsData?.targets.length ?? 0} · Incentive Rules: {tsData?.incentiveRules.length ?? 0}</p>
            </div>
            <button type="button" onClick={exportTargetsSchemesCsv} className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-semibold cursor-pointer">
              Download CSV
            </button>
          </div>
        </div>
      )}

      {/* VIEW 5: DESIGN MANAGER APPROVALS (PRESERVED) */}
      {activeSubView === 'DESIGN_APPROVALS' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-5 text-xs">
          <div className="space-y-3">
            <h4 className="font-bold text-sm flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-600" /> Design Manager Scheme Templates ({schemeTemplates.length})
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {schemeTemplates.map((tpl) => (
                <div key={tpl.id} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex justify-between">
                    <div className="font-bold">{tpl.titleEn}</div>
                    <span className="font-mono text-[11px]">{tpl.status}</span>
                  </div>
                  <p className="text-slate-500">{tpl.descriptionEn}</p>
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" onClick={async () => { const r = await reviewSchemeTemplate(tpl.id, { action: 'PUBLISH', publishToWebsite: true }); notify(r.success ? 'Published!' : r.error || 'Error'); }} className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold inline-flex items-center gap-1 cursor-pointer">
                      <Globe className="w-3 h-3" /> Publish
                    </button>
                    <button type="button" onClick={async () => { const r = await reviewSchemeTemplate(tpl.id, { action: 'APPROVE' }); notify(r.success ? 'Approved!' : r.error || 'Error'); }} className="px-2.5 py-1 rounded bg-blue-600 text-white font-semibold inline-flex items-center gap-1 cursor-pointer">
                      <CheckCircle2 className="w-3 h-3" /> Approve
                    </button>
                    <button type="button" onClick={async () => { const r = await reviewSchemeTemplate(tpl.id, { action: 'REJECT', reviewNote: 'Rejected by Admin' }); notify(r.success ? 'Rejected' : r.error || 'Error'); }} className="px-2.5 py-1 rounded bg-rose-600 text-white font-semibold inline-flex items-center gap-1 cursor-pointer">
                      <XCircle className="w-3 h-3" /> Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
            <h4 className="font-bold text-sm flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-amber-600" /> Website Promotional Banners ({websiteBanners.length})
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {websiteBanners.map((b) => (
                <div key={b.id} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex justify-between">
                    <div className="font-bold">{b.titleEn}</div>
                    <span className="font-mono text-[11px]">{b.approvalStatus}</span>
                  </div>
                  <div className="flex gap-1.5">
                    <button type="button" onClick={async () => { const r = await reviewWebsiteBanner(b.id, 'PUBLISH'); notify(r.success ? 'Published!' : r.error || 'Error'); }} className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold cursor-pointer">Publish</button>
                    <button type="button" onClick={async () => { const r = await reviewWebsiteBanner(b.id, 'REJECT', 'Rejected'); notify(r.success ? 'Rejected' : r.error || 'Error'); }} className="px-2.5 py-1 rounded bg-rose-600 text-white font-semibold cursor-pointer">Reject</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modals for Scheme Add / Edit / Delete */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900 text-white">
              <h3 className="font-bold text-sm">Add Retailer / Quantity Scheme</h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSaveNew} className="p-5 space-y-3 text-xs">{renderSchemeFormFields(false)}</form>
          </div>
        </div>
      )}

      {editingScheme && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900 text-white">
              <h3 className="font-bold text-sm">Edit Trade Scheme</h3>
              <button type="button" onClick={() => setEditingScheme(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-5 space-y-3 text-xs">{renderSchemeFormFields(true)}</form>
          </div>
        </div>
      )}

      {deleteTargetScheme && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-5 space-y-4 text-xs">
            <div className="flex items-center gap-2 text-rose-600 font-bold text-sm">
              <AlertTriangle className="w-5 h-5" /> Confirm Scheme Delete
            </div>
            <p>Remove trade scheme <strong>{deleteTargetScheme.title}</strong>?</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteTargetScheme(null)} className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer">Cancel</button>
              <button type="button" onClick={handleConfirmDelete} className="px-4 py-1.5 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

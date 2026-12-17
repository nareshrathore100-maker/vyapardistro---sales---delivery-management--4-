import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import { erpApiFetch } from '../../utils/erpApi';
import { ProfitAndLossPanel } from './ProfitAndLossPanel';

interface BusinessProfitResponse {
  calculationComplete: boolean;
  calculationStatusLabel: string;
  missingCostProducts: string[];
  summary: {
    totalGrossSales: number;
    totalSchemeDiscounts: number;
    netPurchases: number;
    totalPurchases: number;
    totalPurchaseReturns: number;
    salesWithKnownCost: number;
    salesWithMissingCost: number;
    totalCostKnown: number;
    knownGrossMargin: number;
    totalExpenses: number;
    estimatedNetAfterExpenses: number;
    totalCollections: number;
    totalOutstanding: number;
  };
  byCompany: Array<{ company: string; sales: number; cost: number; missingCostSales: number; margin: number; complete: boolean }>;
  byProduct: Array<{ productId: string; name: string; company: string; sales: number; cost: number | null; margin: number | null; marginPct: number | null; costComplete: boolean }>;
  byShop: Array<{ retailerId: string; shopName: string; sales: number; orders: number; collections: number; outstanding: number }>;
  byEmployee: Array<{ userId: string; name: string; sales: number; orders: number; collections: number }>;
  expenseBreakdown: Array<{ category: string; amount: number }>;
  monthlyGrowth: Array<{ month: string; sales: number; purchases: number; collections: number; expenses: number }>;
}

export const AdminBusinessAnalyticsPanel: React.FC = () => {
  const [subTab, setSubTab] = useState<'OVERVIEW' | 'COMPANY_PRODUCT' | 'SHOP_EMP' | 'GROWTH_EXPENSE' | 'PNL_STATEMENT'>('OVERVIEW');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [data, setData] = useState<BusinessProfitResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (fromDate) qs.set('from', fromDate);
      if (toDate) qs.set('to', toDate);
      const res = await erpApiFetch<BusinessProfitResponse>(`/api/analytics/business-profit?${qs.toString()}`);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const exportProfitCsv = () => {
    if (!data) return;
    const rows = data.byProduct.map((p) => [
      p.name,
      p.company,
      Math.round(p.sales),
      p.cost !== null ? Math.round(p.cost) : 'COST_MISSING',
      p.margin !== null ? Math.round(p.margin) : 'INCOMPLETE',
      p.marginPct !== null ? `${p.marginPct}%` : 'N/A',
      p.costComplete ? 'ACTUAL' : 'INCOMPLETE_COST',
    ]);
    const csv = [
      ['Product', 'Company', 'Sales (INR)', 'Purchase Cost', 'Margin', 'Margin %', 'Calculation Status'].join(','),
      ...rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Business_Profitability_${fromDate || 'ALL'}_${toDate || 'TODAY'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <span>Profit &amp; Business Analytics</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Transparent actual profit vs estimated margin · Company, Product, Shop &amp; Staff profitability · Purchase vs Sales · Collection vs Outstanding
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
          <button type="button" onClick={() => void loadData()} className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1 cursor-pointer">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button type="button" onClick={exportProfitCsv} className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-semibold inline-flex items-center gap-1 cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Export Profitability CSV
          </button>
        </div>
      </div>

      {/* Explicit Actual vs Estimated / Incomplete Cost Disclosure */}
      {data && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs flex items-start gap-2.5 ${
            data.calculationComplete
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
              : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
          }`}
        >
          {data.calculationComplete ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <div>
            <div className="font-bold">{data.calculationStatusLabel}</div>
            {!data.calculationComplete && data.missingCostProducts.length > 0 && (
              <div className="mt-0.5 opacity-90">
                Missing purchase cost on: {data.missingCostProducts.slice(0, 8).join(', ')}
                {data.missingCostProducts.length > 8 ? ` (+${data.missingCostProducts.length - 8} more)` : ''}. Update purchase rates in Product Master for exact actual profit.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sub Tabs */}
      <div className="flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
        {[
          { id: 'OVERVIEW', label: 'Purchase vs Sales & Financial Summary' },
          { id: 'COMPANY_PRODUCT', label: 'Company & Product Margins' },
          { id: 'SHOP_EMP', label: 'Shop & Employee Analysis' },
          { id: 'GROWTH_EXPENSE', label: 'Monthly Growth & Expenses' },
          { id: 'PNL_STATEMENT', label: 'Formal P&L Statement & PDF' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as typeof subTab)}
            className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
              subTab === t.id ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {data && subTab === 'OVERVIEW' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs tabular-nums">
          {[
            { label: 'Gross Sales', val: `₹${data.summary.totalGrossSales.toLocaleString('en-IN')}`, sub: `Scheme/Disc ₹${data.summary.totalSchemeDiscounts.toLocaleString('en-IN')}` },
            { label: 'Net Purchases', val: `₹${data.summary.netPurchases.toLocaleString('en-IN')}`, sub: `Returns ₹${data.summary.totalPurchaseReturns.toLocaleString('en-IN')}` },
            {
              label: data.calculationComplete ? 'Actual Gross Margin' : 'Estimated Margin (Known-Cost Items)',
              val: `₹${data.summary.knownGrossMargin.toLocaleString('en-IN')}`,
              sub: `Known Cost ₹${data.summary.totalCostKnown.toLocaleString('en-IN')}`,
            },
            { label: 'Operating Expenses', val: `₹${data.summary.totalExpenses.toLocaleString('en-IN')}`, sub: 'Approved/Pending staff expenses' },
            {
              label: data.calculationComplete ? 'Actual Net Profit (After Expenses)' : 'Estimated Net (Incomplete Cost)',
              val: `₹${data.summary.estimatedNetAfterExpenses.toLocaleString('en-IN')}`,
              sub: data.calculationComplete ? 'Complete cost basis' : `Excludes ₹${data.summary.salesWithMissingCost.toLocaleString('en-IN')} uncosted sales`,
            },
            { label: 'Total Collections', val: `₹${data.summary.totalCollections.toLocaleString('en-IN')}`, sub: 'Verified + recorded receipts' },
            { label: 'Market Outstanding', val: `₹${data.summary.totalOutstanding.toLocaleString('en-IN')}`, sub: 'Active shopkeeper dues' },
            {
              label: 'Collection vs Sales Ratio',
              val: data.summary.totalGrossSales > 0 ? `${Math.round((data.summary.totalCollections / data.summary.totalGrossSales) * 100)}%` : '0%',
              sub: 'Cash flow efficiency',
            },
          ].map((k) => (
            <div key={k.label} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
              <div className="text-[11px] text-slate-500">{k.label}</div>
              <div className="text-lg font-bold font-mono text-slate-900 dark:text-white mt-0.5">{k.val}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">{k.sub}</div>
            </div>
          ))}
        </div>
      )}

      {data && subTab === 'COMPANY_PRODUCT' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 text-xs font-bold">Company-wise Sales &amp; Margin</div>
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500">
                <tr><th className="p-2.5">Company</th><th className="p-2.5 text-right">Sales</th><th className="p-2.5 text-right">Known Margin</th><th className="p-2.5">Basis</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.byCompany.map((c) => (
                  <tr key={c.company}>
                    <td className="p-2.5 font-semibold">{c.company}</td>
                    <td className="p-2.5 text-right font-mono">₹{Math.round(c.sales).toLocaleString('en-IN')}</td>
                    <td className="p-2.5 text-right font-mono font-bold">₹{Math.round(c.margin).toLocaleString('en-IN')}</td>
                    <td className="p-2.5 text-[11px]">{c.complete ? 'Actual' : 'Incomplete Cost'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 text-xs font-bold">Product-wise Margin</div>
            <div className="max-h-96 overflow-y-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500">
                  <tr><th className="p-2.5">Product</th><th className="p-2.5 text-right">Sales</th><th className="p-2.5 text-right">Margin</th><th className="p-2.5 text-right">%</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.byProduct.map((p) => (
                    <tr key={p.productId}>
                      <td className="p-2.5 font-semibold">{p.name}</td>
                      <td className="p-2.5 text-right font-mono">₹{Math.round(p.sales).toLocaleString('en-IN')}</td>
                      <td className="p-2.5 text-right font-mono">{p.margin !== null ? `₹${Math.round(p.margin).toLocaleString('en-IN')}` : 'Incomplete'}</td>
                      <td className="p-2.5 text-right font-mono">{p.marginPct !== null ? `${p.marginPct}%` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {data && subTab === 'SHOP_EMP' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 text-xs font-bold">Shop-wise Sales &amp; Outstanding</div>
            <div className="max-h-96 overflow-y-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500">
                  <tr><th className="p-2.5">Shop</th><th className="p-2.5 text-right">Sales</th><th className="p-2.5 text-right">Collected</th><th className="p-2.5 text-right">Due</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.byShop.slice(0, 40).map((s) => (
                    <tr key={s.retailerId}>
                      <td className="p-2.5 font-semibold">{s.shopName}</td>
                      <td className="p-2.5 text-right font-mono font-bold">₹{Math.round(s.sales).toLocaleString('en-IN')}</td>
                      <td className="p-2.5 text-right font-mono text-emerald-700">₹{Math.round(s.collections).toLocaleString('en-IN')}</td>
                      <td className="p-2.5 text-right font-mono text-rose-600">₹{Math.round(s.outstanding).toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 text-xs font-bold">Employee-wise Sales &amp; Collections</div>
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500">
                <tr><th className="p-2.5">Employee</th><th className="p-2.5 text-right">Orders</th><th className="p-2.5 text-right">Sales</th><th className="p-2.5 text-right">Collections</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.byEmployee.map((e) => (
                  <tr key={e.userId}>
                    <td className="p-2.5 font-semibold">{e.name}</td>
                    <td className="p-2.5 text-right font-mono">{e.orders}</td>
                    <td className="p-2.5 text-right font-mono font-bold">₹{Math.round(e.sales).toLocaleString('en-IN')}</td>
                    <td className="p-2.5 text-right font-mono text-emerald-700">₹{Math.round(e.collections).toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {data && subTab === 'GROWTH_EXPENSE' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 text-xs font-bold flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-blue-600" /> Monthly Business Growth
            </div>
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500">
                <tr><th className="p-2.5">Month</th><th className="p-2.5 text-right">Sales</th><th className="p-2.5 text-right">Purchases</th><th className="p-2.5 text-right">Collections</th><th className="p-2.5 text-right">Expenses</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.monthlyGrowth.map((m) => (
                  <tr key={m.month}>
                    <td className="p-2.5 font-mono font-bold">{m.month}</td>
                    <td className="p-2.5 text-right font-mono">₹{Math.round(m.sales).toLocaleString('en-IN')}</td>
                    <td className="p-2.5 text-right font-mono">₹{Math.round(m.purchases).toLocaleString('en-IN')}</td>
                    <td className="p-2.5 text-right font-mono text-emerald-700">₹{Math.round(m.collections).toLocaleString('en-IN')}</td>
                    <td className="p-2.5 text-right font-mono text-rose-600">₹{Math.round(m.expenses).toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 text-xs font-bold">Expense Analysis by Category</div>
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500">
                <tr><th className="p-2.5">Category</th><th className="p-2.5 text-right">Amount</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.expenseBreakdown.length === 0 ? (
                  <tr><td colSpan={2} className="p-6 text-center text-slate-400">No expenses logged in selected period.</td></tr>
                ) : (
                  data.expenseBreakdown.map((ex) => (
                    <tr key={ex.category}>
                      <td className="p-2.5 font-semibold">{ex.category}</td>
                      <td className="p-2.5 text-right font-mono font-bold text-rose-600">₹{Math.round(ex.amount).toLocaleString('en-IN')}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'PNL_STATEMENT' && <ProfitAndLossPanel />}
    </div>
  );
};

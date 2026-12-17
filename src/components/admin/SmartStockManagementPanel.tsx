import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  Download,
  RefreshCw,
  Search,
  TrendingUp,
  History,
  CheckCircle2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { erpApiFetch } from '../../utils/erpApi';

interface SmartStockItem {
  id: string;
  name: string;
  company: string;
  category: string;
  stockCases: number;
  minStockCases: number;
  reservedCases: number;
  damagedCases: number;
  soldCases: number;
  dailyVelocityCases: number;
  daysOfCover: number | null;
  suggestedReorderCases: number;
  stockStatus: 'OUT_OF_STOCK' | 'LOW_STOCK' | 'HEALTHY';
  expiryDate: string | null;
  expiryStatus: 'EXPIRED' | 'NEAR_EXPIRY' | 'OK' | 'NOT_RECORDED';
}

interface SmartStockResponse {
  lookbackDays: number;
  summary: {
    totalActiveProducts: number;
    totalStockCases: number;
    outOfStockCount: number;
    lowStockCount: number;
    reorderNeededCount: number;
    expiryRecordedCount: number;
    nearOrExpiredCount: number;
  };
  items: SmartStockItem[];
  fastMoving: SmartStockItem[];
  slowMoving: SmartStockItem[];
  reorderSuggestions: SmartStockItem[];
  adjustmentHistory: Array<{
    id: string;
    productName: string;
    type: string;
    casesDelta: number;
    resultingStock: number;
    reason: string;
    actorName?: string;
    timestamp: string;
  }>;
}

export const SmartStockManagementPanel: React.FC = () => {
  const { updateProduct } = useApp();
  const [days, setDays] = useState<30 | 60 | 90>(30);
  const [tab, setTab] = useState<'ALERTS' | 'FAST_SLOW' | 'REORDER' | 'EXPIRY' | 'ADJUSTMENTS'>('ALERTS');
  const [searchQ, setSearchQ] = useState('');
  const [data, setData] = useState<SmartStockResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [editingMinId, setEditingMinId] = useState<string | null>(null);
  const [minDraft, setMinDraft] = useState<number>(10);
  const [toast, setToast] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await erpApiFetch<SmartStockResponse>(`/api/smart-stock/analytics?days=${days}`);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveMinStock = async (id: string) => {
    await updateProduct(id, { minStockCases: Math.max(0, minDraft) });
    setEditingMinId(null);
    setToast('Minimum stock level updated.');
    setTimeout(() => setToast(null), 3000);
    await loadData();
  };

  const exportCsv = () => {
    if (!data) return;
    const rows = data.items.map((i) => [
      i.name,
      i.company,
      i.stockCases,
      i.minStockCases,
      i.stockStatus,
      i.soldCases,
      i.dailyVelocityCases,
      i.daysOfCover ?? 'N/A',
      i.suggestedReorderCases,
      i.expiryDate || 'Not Recorded',
    ]);
    const csv = [
      ['Product', 'Company', 'Stock Cases', 'Min Level', 'Status', `Sold (${days}d)`, 'Daily Velocity', 'Days Cover', 'Suggested Reorder', 'Expiry Date'].join(','),
      ...rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SmartStock_Report_${days}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const q = searchQ.trim().toLowerCase();
  const filterItems = (list: SmartStockItem[]) =>
    list.filter((i) => !q || i.name.toLowerCase().includes(q) || i.company.toLowerCase().includes(q));

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Boxes className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <span>Smart Stock Management &amp; Velocity Intelligence</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Computed strictly from actual live inventory, sales orders, and stock ledger movements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {([30, 60, 90] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer ${
                days === d ? 'bg-slate-900 dark:bg-blue-600 text-white' : 'border border-slate-300 dark:border-slate-700'
              }`}
            >
              {d}D Velocity
            </button>
          ))}
          <button type="button" onClick={() => void loadData()} className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1 cursor-pointer">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button type="button" onClick={exportCsv} className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-semibold inline-flex items-center gap-1 cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Movement CSV
          </button>
        </div>
      </div>

      {toast && (
        <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {toast}
        </div>
      )}

      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 tabular-nums text-xs">
          {[
            { label: 'Active Products', val: data.summary.totalActiveProducts, tone: '' },
            { label: 'Total Stock Cases', val: data.summary.totalStockCases, tone: '' },
            { label: 'Out of Stock', val: data.summary.outOfStockCount, tone: 'text-rose-600' },
            { label: 'Low Stock Alerts', val: data.summary.lowStockCount, tone: 'text-amber-600' },
            { label: 'Reorder Needed', val: data.summary.reorderNeededCount, tone: 'text-blue-600' },
            { label: 'Expiry Tracked', val: `${data.summary.expiryRecordedCount} (${data.summary.nearOrExpiredCount} alert)`, tone: '' },
          ].map((k) => (
            <div key={k.label} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              <div className="text-[11px] text-slate-500">{k.label}</div>
              <div className={`text-lg font-bold font-mono mt-0.5 ${k.tone}`}>{k.val}</div>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
          {[
            { id: 'ALERTS', label: 'Min Level, Low & Out of Stock' },
            { id: 'FAST_SLOW', label: 'Fast & Slow Moving' },
            { id: 'REORDER', label: `Reorder Suggestions (${data?.reorderSuggestions.length ?? 0})` },
            { id: 'EXPIRY', label: 'Expiry / Near-Expiry' },
            { id: 'ADJUSTMENTS', label: 'Adjustment & Movement History' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                tab === t.id ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="relative min-w-[210px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Search product or company..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          />
        </div>
      </div>

      {data && tab === 'ALERTS' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                  <th className="p-3">Product / Company</th>
                  <th className="p-3 text-right">Live Stock</th>
                  <th className="p-3 text-right">Min Stock Level</th>
                  <th className="p-3">Stock Alert</th>
                  <th className="p-3 text-right">Sold ({days}d)</th>
                  <th className="p-3 text-right">Cover Days</th>
                  <th className="p-3 text-right">Set Min Level</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filterItems(data.items).map((i) => (
                  <tr key={i.id}>
                    <td className="p-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{i.name}</div>
                      <div className="text-[11px] text-slate-500">{i.company} · {i.category}</div>
                    </td>
                    <td className="p-3 text-right font-mono font-bold">{i.stockCases} cs</td>
                    <td className="p-3 text-right font-mono">{i.minStockCases} cs</td>
                    <td className="p-3 font-bold">
                      <span className={i.stockStatus === 'OUT_OF_STOCK' ? 'text-rose-600' : i.stockStatus === 'LOW_STOCK' ? 'text-amber-600' : 'text-emerald-700 dark:text-emerald-400'}>
                        {i.stockStatus.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="p-3 text-right font-mono">{i.soldCases} cs</td>
                    <td className="p-3 text-right font-mono">{i.daysOfCover !== null ? `${i.daysOfCover}d` : '—'}</td>
                    <td className="p-3 text-right">
                      {editingMinId === i.id ? (
                        <div className="inline-flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            value={minDraft}
                            onChange={(e) => setMinDraft(Number(e.target.value))}
                            className="w-16 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 font-mono"
                          />
                          <button type="button" onClick={() => void handleSaveMinStock(i.id)} className="px-2 py-1 rounded bg-emerald-600 text-white font-semibold cursor-pointer">Save</button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMinId(i.id);
                            setMinDraft(i.minStockCases);
                          }}
                          className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
                        >
                          Edit Min
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {data && tab === 'FAST_SLOW' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 text-xs font-bold flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-emerald-600" /> Fast Moving Products ({days}d)
            </div>
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500">
                <tr><th className="p-2.5">Product</th><th className="p-2.5 text-right">Sold</th><th className="p-2.5 text-right">Stock</th><th className="p-2.5 text-right">Vel/Day</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filterItems(data.fastMoving).map((i) => (
                  <tr key={i.id}><td className="p-2.5 font-semibold">{i.name}</td><td className="p-2.5 text-right font-mono font-bold text-emerald-700">{i.soldCases} cs</td><td className="p-2.5 text-right font-mono">{i.stockCases}</td><td className="p-2.5 text-right font-mono">{i.dailyVelocityCases}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 text-xs font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" /> Slow / Non-Moving Stock ({days}d)
            </div>
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500">
                <tr><th className="p-2.5">Product</th><th className="p-2.5 text-right">Sold</th><th className="p-2.5 text-right">On Hand</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filterItems(data.slowMoving).map((i) => (
                  <tr key={i.id}><td className="p-2.5 font-semibold">{i.name}</td><td className="p-2.5 text-right font-mono text-amber-600">{i.soldCases} cs</td><td className="p-2.5 text-right font-mono font-bold">{i.stockCases} cs</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {data && tab === 'REORDER' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                <th className="p-3">Product / Company</th>
                <th className="p-3 text-right">Current Stock</th>
                <th className="p-3 text-right">Min Level</th>
                <th className="p-3 text-right">Daily Velocity</th>
                <th className="p-3 text-right">Suggested Reorder Qty</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filterItems(data.reorderSuggestions).length === 0 ? (
                <tr><td colSpan={5} className="p-6 text-center text-slate-400">All products are above reorder thresholds.</td></tr>
              ) : (
                filterItems(data.reorderSuggestions).map((i) => (
                  <tr key={i.id}>
                    <td className="p-3 font-semibold">{i.name} <span className="text-slate-400 font-normal">· {i.company}</span></td>
                    <td className="p-3 text-right font-mono text-rose-600 font-bold">{i.stockCases} cs</td>
                    <td className="p-3 text-right font-mono">{i.minStockCases} cs</td>
                    <td className="p-3 text-right font-mono">{i.dailyVelocityCases}/day</td>
                    <td className="p-3 text-right font-mono font-bold text-blue-600">+{i.suggestedReorderCases} cs</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {data && tab === 'EXPIRY' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 text-xs space-y-2">
          <p className="text-slate-500">
            Showing expiry status only for products that have an actual expiry date recorded in inventory ({data.summary.expiryRecordedCount} of {data.summary.totalActiveProducts} products).
          </p>
          {data.summary.expiryRecordedCount === 0 ? (
            <div className="p-6 text-center text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
              No product batch expiry dates are currently recorded in inventory. Record batch expiry dates during Stock Inward to enable near-expiry alerts.
            </div>
          ) : (
            <table className="w-full text-left tabular-nums">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500">
                <tr><th className="p-2.5">Product</th><th className="p-2.5 text-right">Stock</th><th className="p-2.5">Expiry Date</th><th className="p-2.5">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.items.filter((i) => i.expiryDate).map((i) => (
                  <tr key={i.id}><td className="p-2.5 font-semibold">{i.name}</td><td className="p-2.5 text-right font-mono">{i.stockCases} cs</td><td className="p-2.5 font-mono">{i.expiryDate}</td><td className="p-2.5 font-bold">{i.expiryStatus}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {data && tab === 'ADJUSTMENTS' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 text-xs font-bold flex items-center gap-1.5">
            <History className="w-4 h-4 text-slate-500" /> Stock Adjustment &amp; Movement Ledger ({data.adjustmentHistory.length})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold">
                  <th className="p-2.5">Timestamp</th>
                  <th className="p-2.5">Product</th>
                  <th className="p-2.5">Movement Type</th>
                  <th className="p-2.5 text-right">Delta</th>
                  <th className="p-2.5 text-right">Resulting Stock</th>
                  <th className="p-2.5">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.adjustmentHistory.length === 0 ? (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-400">No stock adjustments logged yet.</td></tr>
                ) : (
                  data.adjustmentHistory.slice(0, 100).map((a) => (
                    <tr key={a.id}>
                      <td className="p-2.5 font-mono text-[11px] text-slate-500">{String(a.timestamp || '').slice(0, 16).replace('T', ' ')}</td>
                      <td className="p-2.5 font-semibold">{a.productName}</td>
                      <td className="p-2.5">{a.type}</td>
                      <td className={`p-2.5 text-right font-mono font-bold ${a.casesDelta >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                        {a.casesDelta >= 0 ? '+' : ''}{a.casesDelta}
                      </td>
                      <td className="p-2.5 text-right font-mono">{a.resultingStock} cs</td>
                      <td className="p-2.5 text-slate-500">{a.reason}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

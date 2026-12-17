import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertOctagon,
  ClipboardCheck,
  ClipboardList,
  Factory,
  FileEdit,
  Hash,
  History,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Search,
  ShoppingBag,
  Users,
  X,
} from 'lucide-react';
import { disposableFetch, formatNumber } from './api';
import {
  CartonLookupModal,
  CartonSalesView,
  CartonStockRegisterView,
  LoosePacketInventoryView,
} from './AccountantInventoryViews';
import {
  AuditHistoryView,
  CartonNumberingView,
  CorrectionsView,
  OperatorManagementView,
  PhotoLightboxModal,
  ProductionReportsView,
  WastageRegisterView,
} from './AccountantReportsAndAdminViews';
import { AccountantVerificationView } from './AccountantVerificationView';
import type { AccountantDashboardStats, DataScope, DisposableUser } from './types';

interface Props {
  user: DisposableUser;
  onLogout: () => void;
}

type SectionKey =
  | 'DASHBOARD'
  | 'VERIFICATION'
  | 'PRODUCTION_REPORTS'
  | 'CARTON_STOCK'
  | 'CARTON_SALES'
  | 'LOOSE_STOCK'
  | 'WASTAGE'
  | 'OPERATORS'
  | 'NUMBERING'
  | 'CORRECTIONS'
  | 'AUDIT';

export const AccountantPortal: React.FC<Props> = ({ user, onLogout }) => {
  const [section, setSection] = useState<SectionKey>('DASHBOARD');
  const [cartonBucketPreset, setCartonBucketPreset] = useState<string>('ALL');
  const [reportDatePreset, setReportDatePreset] = useState<string>('');
  const [scope, setScope] = useState<DataScope>('ALL');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [stats, setStats] = useState<AccountantDashboardStats | null>(null);
  const [operators, setOperators] = useState<DisposableUser[]>([]);
  const [quickCartonInput, setQuickCartonInput] = useState('');
  const [inspectCartonNumber, setInspectCartonNumber] = useState<string | null>(null);
  const [zoomPhotoFilename, setZoomPhotoFilename] = useState<string | null>(null);
  const [refreshCounter, setRefreshCounter] = useState(0);

  const loadCore = useCallback(async () => {
    const [dashRes, opRes] = await Promise.all([
      disposableFetch<{ stats: AccountantDashboardStats }>(`/accountant/dashboard?scope=${scope}`),
      disposableFetch<{ operators: DisposableUser[] }>('/accountant/operators'),
    ]);
    setStats(dashRes.stats);
    setOperators(opRes.operators);
  }, [scope]);

  useEffect(() => {
    loadCore();
  }, [loadCore, refreshCounter]);

  const triggerRefresh = () => setRefreshCounter((n) => n + 1);

  const goToCartonBucket = (bucket: string) => {
    setCartonBucketPreset(bucket);
    setSection('CARTON_STOCK');
  };

  const goToProductionReports = (dateFilter = '') => {
    setReportDatePreset(dateFilter);
    setSection('PRODUCTION_REPORTS');
  };

  const handleQuickCartonLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = quickCartonInput.trim();
    if (!cleaned) return;
    setInspectCartonNumber(cleaned);
  };

  const navItems: { key: SectionKey; label: string; icon: React.ReactNode; badge?: number }[] = [
    { key: 'DASHBOARD', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    {
      key: 'VERIFICATION',
      label: 'Verification & Carton #',
      icon: <ClipboardCheck className="w-4 h-4" />,
      badge: stats?.pendingVerificationReportsCount || 0,
    },
    { key: 'PRODUCTION_REPORTS', label: 'Production Reports', icon: <ClipboardList className="w-4 h-4" /> },
    { key: 'CARTON_STOCK', label: 'Carton Stock Register', icon: <Package className="w-4 h-4" /> },
    { key: 'CARTON_SALES', label: 'Carton Sales & Dispatch', icon: <ShoppingBag className="w-4 h-4" /> },
    { key: 'LOOSE_STOCK', label: 'Loose Packet Stock', icon: <Layers className="w-4 h-4" /> },
    { key: 'WASTAGE', label: 'Paper Wastage Register', icon: <AlertOctagon className="w-4 h-4" /> },
    { key: 'OPERATORS', label: 'Machine Operators', icon: <Users className="w-4 h-4" /> },
    { key: 'NUMBERING', label: 'Carton Numbering', icon: <Hash className="w-4 h-4" /> },
    {
      key: 'CORRECTIONS',
      label: 'Correction Requests',
      icon: <FileEdit className="w-4 h-4" />,
      badge: stats?.pendingCorrectionsCount || 0,
    },
    { key: 'AUDIT', label: 'Audit History', icon: <History className="w-4 h-4" /> },
  ];

  const activeNavLabel =
    section === 'VERIFICATION'
      ? 'Production Verification & Carton Number Assignment'
      : navItems.find((n) => n.key === section)?.label || 'Dashboard';

  return (
    <div
      className="min-h-screen bg-[#F4F5F3] text-[#14261C] flex"
      style={{ fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif" }}
    >
      {/* Left Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#14261C] text-white flex flex-col justify-between transition-transform lg:static lg:translate-x-0 print:hidden ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="h-16 px-4 border-b border-[#253D30] flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#253D30] flex items-center justify-center shrink-0">
                <Factory className="w-4 h-4 text-[#F59E0B]" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">Monika Paper Cup</div>
                <div className="text-[10px] font-mono text-[#A6B8AD] truncate">1 Pkt = 3 Cups &middot; Isolated</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="lg:hidden p-1 text-[#A6B8AD]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const active = section === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    if (item.key === 'CARTON_STOCK') setCartonBucketPreset('ALL');
                    if (item.key === 'PRODUCTION_REPORTS') setReportDatePreset('');
                    setSection(item.key);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full h-9 px-3 rounded-lg text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                    active ? 'bg-white text-[#14261C]' : 'text-[#C8D6CD] hover:bg-[#1F3A2B] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge && item.badge > 0 ? (
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
                        active ? 'bg-[#B45309] text-white' : 'bg-[#F59E0B] text-[#14261C]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-3 border-t border-[#253D30] space-y-2.5">
          <div className="px-2">
            <div className="text-xs font-semibold text-white truncate">{user.name}</div>
            <div className="text-[11px] font-mono text-[#A6B8AD] truncate">
              {user.userId} &middot; Accountant
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full h-9 px-3 rounded-lg border border-[#355343] text-xs font-semibold text-[#E2EAE5] hover:bg-[#1F3A2B] flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-[#DDE2DC] px-4 lg:px-6 flex items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-[#CFD7CE] text-[#14261C]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-xs text-[#5A6B60] truncate">
              <span>Disposable Manufacturing</span>
              <span className="mx-1.5">/</span>
              <span className="font-semibold text-[#14261C]">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <form onSubmit={handleQuickCartonLookup} className="hidden md:flex items-center relative">
              <Search className="w-3.5 h-3.5 text-[#6B7C71] absolute left-2.5" />
              <input
                type="text"
                value={quickCartonInput}
                onChange={(e) => setQuickCartonInput(e.target.value)}
                placeholder="Trace Carton # (e.g. MI-PC-26-27/0001)"
                className="w-60 h-9 pl-8 pr-2.5 rounded-lg border border-[#CFD7CE] text-xs font-mono focus:outline-none focus:border-[#14261C]"
              />
            </form>

            <div className="inline-flex rounded-lg border border-[#CFD7CE] bg-[#F8F9F7] p-0.5 text-[11px] font-semibold">
              {(
                [
                  ['ALL', 'All'],
                  ['REAL', 'Real Only'],
                  ['DEMO', 'Demo'],
                ] as const
              ).map(([s, lbl]) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setScope(s)}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                    scope === s ? 'bg-[#14261C] text-white' : 'text-[#435349] hover:text-[#14261C]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {section === 'DASHBOARD' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-xl font-bold text-[#14261C]">Disposable Manufacturing Dashboard</h1>
                  <p className="text-xs text-[#5A6B60]">
                    1 Packet = 3 Paper Cups &middot; Custom packets per carton &middot; Accountant assigns permanent Carton Numbers.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSection('VERIFICATION')}
                    className="h-9 px-4 rounded-lg bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Verify &amp; Assign Carton # ({stats?.pendingVerificationReportsCount || 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSection('CARTON_SALES')}
                    className="h-9 px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Record Carton Sale
                  </button>
                </div>
              </div>

              {!stats ? (
                <div className="bg-white border border-[#DDE2DC] rounded-xl p-8 text-center text-sm text-[#5A6B60]">
                  Loading plant manufacturing metrics...
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    <button
                      type="button"
                      onClick={() => setSection('VERIFICATION')}
                      className="text-left bg-white border border-[#F59E0B] hover:border-[#B45309] rounded-xl p-4 transition-colors cursor-pointer"
                    >
                      <div className="text-xs text-[#92400E] font-semibold">Pending Verification</div>
                      <div className="font-mono text-2xl font-bold text-[#B45309] tabular-nums mt-1">
                        {stats.pendingVerificationCartonsCount} cartons
                      </div>
                      <div className="text-[11px] font-mono text-[#5A6B60] mt-1">
                        {stats.pendingVerificationReportsCount} report(s) awaiting Carton #
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => goToProductionReports(stats.todayDate)}
                      className="text-left bg-white border border-[#DDE2DC] hover:border-[#14261C] rounded-xl p-4 transition-colors cursor-pointer"
                    >
                      <div className="text-xs text-[#5A6B60]">Today&apos;s Production</div>
                      <div className="font-mono text-2xl font-bold text-[#14261C] tabular-nums mt-1">
                        {formatNumber(stats.todayCupsProduced)} cups
                      </div>
                      <div className="text-[11px] font-mono text-[#5A6B60] mt-1">
                        {stats.todayCartonsProduced} cartons &middot; {formatNumber(stats.todayPacketsProduced)} pkts
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => goToCartonBucket('AVAILABLE_FOR_SALE')}
                      className="text-left bg-white border border-[#DDE2DC] hover:border-[#15803D] rounded-xl p-4 transition-colors cursor-pointer"
                    >
                      <div className="text-xs text-[#5A6B60]">Verified Available Stock</div>
                      <div className="font-mono text-2xl font-bold text-[#15803D] tabular-nums mt-1">
                        {formatNumber(stats.totalAvailableCartonPackets)} pkts
                      </div>
                      <div className="text-[11px] font-mono text-[#5A6B60] mt-1">
                        {formatNumber(stats.totalAvailableCartonCups)} cups &middot; {stats.totalCartonsAvailable} cartons
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => goToCartonBucket('SOLD')}
                      className="text-left bg-white border border-[#DDE2DC] hover:border-[#14261C] rounded-xl p-4 transition-colors cursor-pointer"
                    >
                      <div className="text-xs text-[#5A6B60]">Total Sold (Verified Cartons)</div>
                      <div className="font-mono text-2xl font-bold text-[#14261C] tabular-nums mt-1">
                        {formatNumber(stats.totalSoldCartonPackets)} pkts
                      </div>
                      <div className="text-[11px] font-mono text-[#5A6B60] mt-1">
                        {formatNumber(stats.totalSoldCartonCups)} cups &middot; {stats.totalCartonsSold} full sold
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => goToCartonBucket('PARTIAL')}
                      className="text-left bg-white border border-[#DDE2DC] hover:border-[#B45309] rounded-xl p-4 transition-colors cursor-pointer"
                    >
                      <div className="text-xs text-[#5A6B60]">Partial Cartons In Stock</div>
                      <div className="font-mono text-2xl font-bold text-[#B45309] tabular-nums mt-1">
                        {stats.partialCartonsCount}
                      </div>
                      <div className="text-[11px] text-[#5A6B60] mt-1">
                        {stats.fullCartonsAvailable} full cartons also available
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSection('LOOSE_STOCK')}
                      className="text-left bg-white border border-[#DDE2DC] hover:border-[#B45309] rounded-xl p-4 transition-colors cursor-pointer"
                    >
                      <div className="text-xs text-[#5A6B60]">Loose Stock (Separate)</div>
                      <div className="font-mono text-2xl font-bold text-[#B45309] tabular-nums mt-1">
                        {formatNumber(stats.remainingLoosePackets)} pkts
                      </div>
                      <div className="text-[11px] font-mono text-[#5A6B60] mt-1">
                        {formatNumber(stats.remainingLooseCups)} cups remaining
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSection('WASTAGE')}
                      className="text-left bg-white border border-[#DDE2DC] hover:border-[#B91C1C] rounded-xl p-4 transition-colors cursor-pointer"
                    >
                      <div className="text-xs text-[#5A6B60]">Total Paper Wastage</div>
                      <div className="font-mono text-2xl font-bold text-[#B91C1C] tabular-nums mt-1">
                        {stats.totalWastageKg} KG
                      </div>
                      <div className="text-[11px] font-mono text-[#5A6B60] mt-1">
                        {formatNumber(stats.totalWastagePieces)} waste pieces logged
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSection('OPERATORS')}
                      className="text-left bg-white border border-[#DDE2DC] hover:border-[#14261C] rounded-xl p-4 transition-colors cursor-pointer"
                    >
                      <div className="text-xs text-[#5A6B60]">Active Machine Operators</div>
                      <div className="font-mono text-2xl font-bold text-[#14261C] tabular-nums mt-1">
                        {stats.activeOperatorsCount}
                      </div>
                      <div className="text-[11px] font-mono text-[#5A6B60] mt-1">
                        {stats.pendingCorrectionsCount} pending correction req(s)
                      </div>
                    </button>
                  </div>

                  {/* Recent Production Entries Table */}
                  <div className="bg-white border border-[#DDE2DC] rounded-xl overflow-hidden">
                    <div className="px-4 py-3 border-b border-[#DDE2DC] flex items-center justify-between">
                      <h2 className="text-xs font-bold uppercase tracking-wider text-[#435349]">
                        Recent Production Reports
                      </h2>
                      <button
                        type="button"
                        onClick={() => goToProductionReports('')}
                        className="text-xs font-semibold text-[#14261C] underline cursor-pointer"
                      >
                        View All Reports
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-[#F8F9F7] text-[#435349] border-b border-[#DDE2DC]">
                          <tr>
                            <th className="text-left px-3.5 py-2.5 font-semibold">Report #</th>
                            <th className="text-left px-3.5 py-2.5 font-semibold">Date</th>
                            <th className="text-left px-3.5 py-2.5 font-semibold">Operator</th>
                            <th className="text-right px-3.5 py-2.5 font-semibold">Cartons</th>
                            <th className="text-right px-3.5 py-2.5 font-semibold">Packed Pkts / Cups</th>
                            <th className="text-right px-3.5 py-2.5 font-semibold">Loose Pkts / Cups</th>
                            <th className="text-left px-3.5 py-2.5 font-semibold">Verification</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFF2EE]">
                          {stats.recentProduction.length === 0 ? (
                            <tr>
                              <td colSpan={7} className="px-4 py-8 text-center text-[#5A6B60]">
                                No production entries in this scope yet.
                              </td>
                            </tr>
                          ) : (
                            stats.recentProduction.map((r) => (
                              <tr key={r.id} className="hover:bg-[#FAFBF9]">
                                <td className="px-3.5 py-2.5 font-mono font-bold text-[#14261C]">
                                  {r.reportNumber}
                                  {r.isDemo && (
                                    <span className="ml-1.5 font-sans text-[10px] text-[#B45309]">[DEMO]</span>
                                  )}
                                </td>
                                <td className="px-3.5 py-2.5 font-mono text-[#5A6B60]">{r.productionDate}</td>
                                <td className="px-3.5 py-2.5">{r.operatorName}</td>
                                <td className="px-3.5 py-2.5 text-right font-mono font-bold tabular-nums">
                                  {r.totalCartons}
                                </td>
                                <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                                  {formatNumber(r.totalPackedPackets)}p / {formatNumber(r.totalPackedCups)}c
                                </td>
                                <td className="px-3.5 py-2.5 text-right font-mono text-[#B45309] tabular-nums">
                                  {r.totalLoosePackets}p / {r.totalLooseCups}c
                                </td>
                                <td className="px-3.5 py-2.5 font-mono text-[11px] font-semibold">
                                  <button
                                    type="button"
                                    onClick={() => setSection('VERIFICATION')}
                                    className="hover:underline cursor-pointer text-[#14261C]"
                                  >
                                    {r.verificationStatus.replace(/_/g, ' ')}
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {section === 'VERIFICATION' && (
            <AccountantVerificationView
              scope={scope}
              onVerified={triggerRefresh}
              onOpenNumberingSettings={() => setSection('NUMBERING')}
              onInspectCarton={(num) => setInspectCartonNumber(num)}
            />
          )}

          {section === 'PRODUCTION_REPORTS' && (
            <ProductionReportsView
              scope={scope}
              operators={operators}
              initialDate={reportDatePreset}
              onInspectCarton={(num) => setInspectCartonNumber(num)}
              onZoomPhoto={(fn) => setZoomPhotoFilename(fn)}
            />
          )}

          {section === 'CARTON_STOCK' && (
            <CartonStockRegisterView
              scope={scope}
              operators={operators}
              initialBucket={cartonBucketPreset}
              onInspectCarton={(num) => setInspectCartonNumber(num)}
              refreshTrigger={refreshCounter}
            />
          )}

          {section === 'CARTON_SALES' && (
            <CartonSalesView
              scope={scope}
              onSaleRecorded={triggerRefresh}
              onInspectCarton={(num) => setInspectCartonNumber(num)}
            />
          )}

          {section === 'LOOSE_STOCK' && (
            <LoosePacketInventoryView scope={scope} onUpdated={triggerRefresh} />
          )}

          {section === 'WASTAGE' && (
            <WastageRegisterView
              scope={scope}
              operators={operators}
              onZoomPhoto={(fn) => setZoomPhotoFilename(fn)}
            />
          )}

          {section === 'OPERATORS' && <OperatorManagementView onOperatorsChanged={triggerRefresh} />}

          {section === 'NUMBERING' && <CartonNumberingView />}

          {section === 'CORRECTIONS' && <CorrectionsView onReviewed={triggerRefresh} />}

          {section === 'AUDIT' && <AuditHistoryView />}
        </main>
      </div>

      <CartonLookupModal
        cartonNumber={inspectCartonNumber}
        onClose={() => setInspectCartonNumber(null)}
        onUpdated={triggerRefresh}
      />

      <PhotoLightboxModal filename={zoomPhotoFilename} onClose={() => setZoomPhotoFilename(null)} />
    </div>
  );
};

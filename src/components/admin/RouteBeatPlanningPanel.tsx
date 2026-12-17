import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Download,
  History,
  MapPin,
  Route,
  Search,
  Store,
  Truck,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AdminBeatsTab } from './AdminBeatsTab';

type RouteTab = 'CALENDAR' | 'SALESMAN_ROUTES' | 'MISSED_ALERTS' | 'DELIVERY_ROUTES' | 'COVERAGE_HISTORY' | 'BEAT_MASTER';

const WEEK_DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
const PAGE_SIZE = 15;

export const RouteBeatPlanningPanel: React.FC = () => {
  const {
    villages = [],
    beats = [],
    salesmanAreaAssignments = [],
    shopVisits = [],
    missedVisits = [],
    orders = [],
    deliveryAssignmentHistory = [],
    retailers = [],
    users = [],
  } = useApp();

  const [activeTab, setActiveTab] = useState<RouteTab>('CALENDAR');
  const [selectedSalesmanId, setSelectedSalesmanId] = useState<string>('ALL');
  const [selectedDay, setSelectedDay] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [historyDateFrom, setHistoryDateFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [historyPage, setHistoryPage] = useState(1);

  const salesmen = useMemo(() => users.filter((u) => u.role === 'SALESMAN'), [users]);
  const deliveryBoys = useMemo(() => users.filter((u) => u.role === 'DELIVERY_BOY'), [users]);
  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const retailerMap = useMemo(() => new Map(retailers.map((r) => [r.id, r])), [retailers]);
  const beatMap = useMemo(() => new Map(beats.map((b) => [b.id, b])), [beats]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const todayDayName = WEEK_DAYS[(new Date().getDay() + 6) % 7];

  // Resolve ALL salesmen assigned to a beat (supports multi-beat assignments + primary assignedSalesmanId)
  const beatSalesmenMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const b of beats) {
      const set = new Set<string>();
      if (b.assignedSalesmanId) set.add(b.assignedSalesmanId);
      for (const a of salesmanAreaAssignments) {
        if (a.status === 'ACTIVE' && (a.beatIds || []).includes(b.id)) {
          set.add(a.salesmanId);
        }
      }
      map.set(b.id, Array.from(set));
    }
    return map;
  }, [beats, salesmanAreaAssignments]);

  // Village-wise Visit Calendar entries respecting multi-village beats
  const calendarRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const rows: Array<{
      key: string;
      dayOfWeek: string;
      beatId: string;
      beatName: string;
      villageName: string;
      salesmenNames: string[];
      salesmenIds: string[];
      shopCount: number;
      recentVisitsCount: number;
    }> = [];

    for (const b of beats) {
      const day = String(b.dayOfWeek || 'MONDAY').toUpperCase();
      if (selectedDay !== 'ALL' && day !== selectedDay) continue;
      const smIds = beatSalesmenMap.get(b.id) || [];
      if (selectedSalesmanId !== 'ALL' && !smIds.includes(selectedSalesmanId)) continue;

      const smNames = smIds.map((id) => userMap.get(id)?.name || id);
      const vList =
        b.villageList && b.villageList.length > 0 ? b.villageList : ['General Beat Area'];

      for (const vName of vList) {
        if (
          q &&
          !vName.toLowerCase().includes(q) &&
          !b.name.toLowerCase().includes(q) &&
          !smNames.some((n) => n.toLowerCase().includes(q))
        ) {
          continue;
        }
        const shopCount = retailers.filter(
          (r) => r.beatId === b.id || (r.village || '').toLowerCase() === vName.toLowerCase()
        ).length;
        const recentVisitsCount = shopVisits.filter((sv) => {
          const d = (sv.visitDate || '').slice(0, 10);
          if (d < historyDateFrom) return false;
          const ret = retailerMap.get(sv.retailerId);
          return ret && (ret.beatId === b.id || (ret.village || '').toLowerCase() === vName.toLowerCase());
        }).length;

        rows.push({
          key: `${b.id}-${vName}`,
          dayOfWeek: day,
          beatId: b.id,
          beatName: b.name,
          villageName: vName,
          salesmenNames: smNames,
          salesmenIds: smIds,
          shopCount,
          recentVisitsCount,
        });
      }
    }

    return rows.sort(
      (a, b) => WEEK_DAYS.indexOf(a.dayOfWeek) - WEEK_DAYS.indexOf(b.dayOfWeek) || a.beatName.localeCompare(b.beatName)
    );
  }, [beats, beatSalesmenMap, selectedDay, selectedSalesmanId, searchQuery, villages, retailers, shopVisits, historyDateFrom, retailerMap, userMap]);

  // Salesman Route Planning Cards (Multi-Beat + Multi-Village)
  const salesmanRoutes = useMemo(() => {
    return salesmen
      .filter((s) => selectedSalesmanId === 'ALL' || s.id === selectedSalesmanId)
      .map((sm) => {
        const assignedBeats = beats.filter((b) => (beatSalesmenMap.get(b.id) || []).includes(sm.id));
        const villageSet = new Set<string>();
        for (const b of assignedBeats) {
          for (const v of b.villageList || []) villageSet.add(v);
        }
        for (const v of villages) {
          if (v.assignedSalesmanId === sm.id) villageSet.add(v.name);
        }
        const assignedShops = retailers.filter(
          (r) =>
            r.assignedSalesmanId === sm.id ||
            assignedBeats.some((b) => b.id === r.beatId) ||
            villageSet.has(r.village)
        );
        const periodVisits = shopVisits.filter(
          (v) => v.salesmanId === sm.id && (v.visitDate || '').slice(0, 10) >= historyDateFrom
        );
        const uniqueVisitedShops = new Set(periodVisits.map((v) => v.retailerId)).size;
        const coveragePct = assignedShops.length > 0 ? Math.min(100, Math.round((uniqueVisitedShops / assignedShops.length) * 100)) : 0;

        return {
          salesman: sm,
          assignedBeats,
          villages: Array.from(villageSet),
          totalShops: assignedShops.length,
          periodVisitsCount: periodVisits.length,
          uniqueVisitedShops,
          coveragePct,
        };
      });
  }, [salesmen, selectedSalesmanId, beats, beatSalesmenMap, villages, retailers, shopVisits, historyDateFrom]);

  // Missed Visit Alerts: Recorded missedVisits + Unvisited shops on today's scheduled beats
  const unvisitedTodayAlerts = useMemo(() => {
    const todayBeats = beats.filter((b) => String(b.dayOfWeek || '').toUpperCase() === todayDayName);
    const visitedTodaySet = new Set(
      shopVisits.filter((v) => (v.visitDate || '').slice(0, 10) === todayIso).map((v) => v.retailerId)
    );
    const alerts: Array<{
      retailerId: string;
      shopName: string;
      village: string;
      beatName: string;
      salesmanName: string;
    }> = [];
    for (const b of todayBeats) {
      const smIds = beatSalesmenMap.get(b.id) || [];
      if (selectedSalesmanId !== 'ALL' && !smIds.includes(selectedSalesmanId)) continue;
      const smName = smIds.map((id) => userMap.get(id)?.name || id).join(', ') || 'Unassigned';
      const beatShops = retailers.filter((r) => r.beatId === b.id && r.status === 'APPROVED');
      for (const sh of beatShops) {
        if (!visitedTodaySet.has(sh.id)) {
          alerts.push({
            retailerId: sh.id,
            shopName: sh.shopName,
            village: sh.village,
            beatName: b.name,
            salesmanName: smName,
          });
        }
      }
    }
    return alerts;
  }, [beats, todayDayName, shopVisits, todayIso, beatSalesmenMap, selectedSalesmanId, userMap, retailers]);

  // Delivery Route Planning (Active Delivery Queue grouped by Village / Beat)
  const deliveryRouteGroups = useMemo(() => {
    const activeDeliveryOrders = orders.filter((o) =>
      ['BILLED_DISPATCHED', 'DELIVERY_SCHEDULED', 'OUT_FOR_DELIVERY', 'PARTIALLY_DELIVERED'].includes(o.status)
    );
    const groupMap = new Map<
      string,
      {
        village: string;
        beatName: string;
        ordersCount: number;
        totalValue: number;
        totalCases: number;
        deliveryBoys: Set<string>;
        orderIds: string[];
      }
    >();

    for (const o of activeDeliveryOrders) {
      const ret = retailerMap.get(o.retailerId);
      const village = ret?.village || 'Unspecified Village';
      const beatName = (ret?.beatId && beatMap.get(ret.beatId)?.name) || 'Unassigned Beat';
      const key = `${village}__${beatName}`;
      const cur = groupMap.get(key) || {
        village,
        beatName,
        ordersCount: 0,
        totalValue: 0,
        totalCases: 0,
        deliveryBoys: new Set<string>(),
        orderIds: [],
      };
      cur.ordersCount += 1;
      cur.totalValue += Number(o.totalAmount || 0);
      cur.totalCases += (o.items || []).reduce((s, it) => s + Number(it.cartons || 0), 0);
      if (o.deliveryBoyName) cur.deliveryBoys.add(o.deliveryBoyName);
      else if (o.deliveryBoyId) cur.deliveryBoys.add(userMap.get(o.deliveryBoyId)?.name || o.deliveryBoyId);
      cur.orderIds.push(o.id);
      groupMap.set(key, cur);
    }

    return Array.from(groupMap.values()).sort((a, b) => b.ordersCount - a.ordersCount);
  }, [orders, retailerMap, beatMap, userMap]);

  // Beat Coverage Report
  const beatCoverageRows = useMemo(() => {
    return beats.map((b) => {
      const smNames = (beatSalesmenMap.get(b.id) || []).map((id) => userMap.get(id)?.name || id);
      const beatShops = retailers.filter((r) => r.beatId === b.id);
      const beatShopIds = new Set(beatShops.map((r) => r.id));
      const visitsInPeriod = shopVisits.filter(
        (v) => beatShopIds.has(v.retailerId) && (v.visitDate || '').slice(0, 10) >= historyDateFrom
      );
      const visitedUnique = new Set(visitsInPeriod.map((v) => v.retailerId)).size;
      const ordersInPeriod = orders.filter(
        (o) =>
          beatShopIds.has(o.retailerId) &&
          o.status !== 'CANCELLED' &&
          (o.createdAt || '').slice(0, 10) >= historyDateFrom
      );
      const orderedUnique = new Set(ordersInPeriod.map((o) => o.retailerId)).size;
      const orderValue = ordersInPeriod.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
      const coveragePct = beatShops.length > 0 ? Math.min(100, Math.round((visitedUnique / beatShops.length) * 100)) : 0;

      return {
        beatId: b.id,
        beatName: b.name,
        dayOfWeek: b.dayOfWeek,
        villagesCount: (b.villageList || []).length,
        salesmenLabel: smNames.join(', ') || 'Unassigned',
        totalShops: beatShops.length,
        visitedUnique,
        orderedUnique,
        orderValue,
        coveragePct,
      };
    });
  }, [beats, beatSalesmenMap, userMap, retailers, shopVisits, orders, historyDateFrom]);

  // Employee-wise Route History (Salesman Visits + Delivery Assignments)
  const routeHistoryRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list: Array<{
      id: string;
      date: string;
      employeeName: string;
      role: 'SALESMAN' | 'DELIVERY_BOY';
      shopName: string;
      village: string;
      beatName: string;
      activity: string;
      outcome: string;
    }> = [];

    for (const v of shopVisits) {
      const d = (v.visitDate || '').slice(0, 10);
      if (d < historyDateFrom) continue;
      if (selectedSalesmanId !== 'ALL' && v.salesmanId !== selectedSalesmanId) continue;
      const ret = retailerMap.get(v.retailerId);
      const bName = (ret?.beatId && beatMap.get(ret.beatId)?.name) || '—';
      list.push({
        id: `sv-${v.id}`,
        date: d,
        employeeName: v.salesmanName || userMap.get(v.salesmanId)?.name || v.salesmanId,
        role: 'SALESMAN',
        shopName: v.retailerName || ret?.shopName || v.retailerId,
        village: ret?.village || '—',
        beatName: bName,
        activity: 'Shop Visit',
        outcome: v.result || 'VISITED',
      });
    }

    for (const dh of deliveryAssignmentHistory) {
      const d = (dh.timestamp || '').slice(0, 10);
      if (d < historyDateFrom) continue;
      const ord = orders.find((o) => o.id === dh.orderId);
      const ret = ord ? retailerMap.get(ord.retailerId) : undefined;
      list.push({
        id: `dh-${dh.id}`,
        date: d,
        employeeName:
          dh.newDeliveryBoyName ||
          (dh.newDeliveryBoyId ? userMap.get(dh.newDeliveryBoyId)?.name || dh.newDeliveryBoyId : dh.actorName),
        role: 'DELIVERY_BOY',
        shopName: ord?.retailerName || ret?.shopName || dh.orderId,
        village: ret?.village || '—',
        beatName: (ret?.beatId && beatMap.get(ret.beatId)?.name) || '—',
        activity: `Delivery Route (${dh.orderId})`,
        outcome: ord?.status || dh.action,
      });
    }

    return list
      .filter(
        (r) =>
          !q ||
          r.employeeName.toLowerCase().includes(q) ||
          r.shopName.toLowerCase().includes(q) ||
          r.village.toLowerCase().includes(q) ||
          r.beatName.toLowerCase().includes(q)
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [shopVisits, deliveryAssignmentHistory, historyDateFrom, selectedSalesmanId, retailerMap, beatMap, userMap, orders, searchQuery]);

  const historyTotalPages = Math.max(1, Math.ceil(routeHistoryRows.length / PAGE_SIZE));
  const pagedRouteHistory = routeHistoryRows.slice((historyPage - 1) * PAGE_SIZE, historyPage * PAGE_SIZE);

  const exportCoverageCsv = () => {
    const headers = ['Beat', 'Day', 'Villages', 'Salesmen', 'TotalShops', 'VisitedShops', 'OrderedShops', 'OrderValue', 'CoveragePct'];
    const rows = beatCoverageRows.map((r) => [
      r.beatName,
      r.dayOfWeek,
      String(r.villagesCount),
      r.salesmenLabel,
      String(r.totalShops),
      String(r.visitedUnique),
      String(r.orderedUnique),
      String(Math.round(r.orderValue)),
      `${r.coveragePct}%`,
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `monika-beat-coverage-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Route className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            Route &amp; Beat Planning Hub
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Village-wise visit calendar, multi-village beat schedules, missed visit alerts, delivery route grouping, and coverage analytics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedSalesmanId}
            onChange={(e) => {
              setSelectedSalesmanId(e.target.value);
              setHistoryPage(1);
            }}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          >
            <option value="ALL">All Salesmen ({salesmen.length})</option>
            {salesmen.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={historyDateFrom}
            onChange={(e) => setHistoryDateFrom(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            title="Analytics start date"
          />

          <button
            type="button"
            onClick={exportCoverageCsv}
            className="px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export Coverage
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-[11px] font-bold uppercase text-slate-500">Active Villages</div>
          <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-1">{villages.length}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-[11px] font-bold uppercase text-slate-500">Active Beats</div>
          <div className="text-xl font-extrabold text-indigo-600 dark:text-indigo-400 mt-1">{beats.length}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-[11px] font-bold uppercase text-slate-500">Today ({todayDayName.slice(0, 3)}) Unvisited</div>
          <div className="text-xl font-extrabold text-amber-600 dark:text-amber-400 mt-1">{unvisitedTodayAlerts.length}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-[11px] font-bold uppercase text-slate-500">Missed Visit Logs</div>
          <div className="text-xl font-extrabold text-rose-600 dark:text-rose-400 mt-1">{missedVisits.length}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-[11px] font-bold uppercase text-slate-500">Active Delivery Routes</div>
          <div className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">{deliveryRouteGroups.length}</div>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-bold">
        {[
          { id: 'CALENDAR', label: 'Village Visit Calendar', icon: Calendar },
          { id: 'SALESMAN_ROUTES', label: 'Salesman Route & Beat Schedule', icon: Users },
          {
            id: 'MISSED_ALERTS',
            label: `Missed Visit Alerts (${missedVisits.length + unvisitedTodayAlerts.length})`,
            icon: AlertTriangle,
          },
          { id: 'DELIVERY_ROUTES', label: `Delivery Route Planning (${deliveryRouteGroups.length})`, icon: Truck },
          { id: 'COVERAGE_HISTORY', label: 'Beat Coverage & Route History', icon: History },
          { id: 'BEAT_MASTER', label: 'Village & Beat Master', icon: MapPin },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as RouteTab)}
              className={`px-3.5 py-2 rounded-lg flex items-center gap-1.5 cursor-pointer transition ${
                active
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: VILLAGE VISIT CALENDAR */}
      {activeTab === 'CALENDAR' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1">
              {['ALL', ...WEEK_DAYS].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setSelectedDay(d)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    selectedDay === d
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {d === 'ALL' ? 'All Days' : d.slice(0, 3)}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search village, beat, salesman..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Visit Day</th>
                  <th className="px-4 py-3">Village</th>
                  <th className="px-4 py-3">Multi-Village Beat</th>
                  <th className="px-4 py-3">Assigned Salesman(s)</th>
                  <th className="px-4 py-3 text-right">Mapped Shops</th>
                  <th className="px-4 py-3 text-right">Visits Since {historyDateFrom}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {calendarRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      No village visit schedules match the selected filters.
                    </td>
                  </tr>
                ) : (
                  calendarRows.map((row) => (
                    <tr key={row.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                            row.dayOfWeek === todayDayName
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {row.dayOfWeek}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">{row.villageName}</td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{row.beatName}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {row.salesmenNames.length > 0 ? row.salesmenNames.join(', ') : 'Unassigned'}
                      </td>
                      <td className="px-4 py-3 text-right font-bold">{row.shopCount}</td>
                      <td className="px-4 py-3 text-right font-bold text-indigo-600 dark:text-indigo-400">
                        {row.recentVisitsCount}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: SALESMAN ROUTES */}
      {activeTab === 'SALESMAN_ROUTES' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {salesmanRoutes.length === 0 ? (
            <div className="col-span-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500">
              No salesman route assignments found.
            </div>
          ) : (
            salesmanRoutes.map((sr) => (
              <div
                key={sr.salesman.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">{sr.salesman.name}</h3>
                    <p className="text-[11px] text-slate-500">
                      {sr.salesman.phone} • {sr.assignedBeats.length} Beat(s) • {sr.villages.length} Village(s)
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg text-xs font-extrabold ${
                      sr.coveragePct >= 70
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    }`}
                  >
                    {sr.coveragePct}% Coverage
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 dark:bg-slate-800/60 rounded-lg p-2.5">
                  <div>
                    <div className="text-[10px] uppercase text-slate-500 font-bold">Shops</div>
                    <div className="text-sm font-extrabold text-slate-900 dark:text-white">{sr.totalShops}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-slate-500 font-bold">Unique Visited</div>
                    <div className="text-sm font-extrabold text-indigo-600 dark:text-indigo-400">
                      {sr.uniqueVisitedShops}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-slate-500 font-bold">Total Visits</div>
                    <div className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                      {sr.periodVisitsCount}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-bold uppercase text-slate-500 mb-1.5">Weekly Beat Schedule</div>
                  <div className="space-y-1.5">
                    {sr.assignedBeats.length === 0 ? (
                      <div className="text-xs text-slate-400">No beats assigned yet.</div>
                    ) : (
                      sr.assignedBeats.map((b) => (
                        <div
                          key={b.id}
                          className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800"
                        >
                          <span className="font-bold text-slate-800 dark:text-slate-200">{b.name}</span>
                          <span className="text-[11px] text-slate-500">
                            {b.dayOfWeek} • {(b.villageList || []).join(', ') || 'General'}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: MISSED VISIT ALERTS */}
      {activeTab === 'MISSED_ALERTS' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                  Today&apos;s Scheduled Beat Shops Not Yet Visited ({todayDayName})
                </h3>
                <p className="text-xs text-slate-500">
                  Live comparison of approved shops on {todayDayName} beats vs shop visits logged today ({todayIso}).
                </p>
              </div>
              <span className="text-xs font-extrabold text-amber-600">{unvisitedTodayAlerts.length} Pending</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Shop</th>
                    <th className="px-4 py-3">Village</th>
                    <th className="px-4 py-3">Beat</th>
                    <th className="px-4 py-3">Assigned Salesman</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {unvisitedTodayAlerts.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-emerald-600 font-bold">
                        <CheckCircle2 className="w-4 h-4 inline mr-1" /> All shops scheduled for today have been visited (or no beats scheduled today).
                      </td>
                    </tr>
                  ) : (
                    unvisitedTodayAlerts.map((a) => (
                      <tr key={a.retailerId}>
                        <td className="px-4 py-2.5 font-bold text-slate-900 dark:text-white">{a.shopName}</td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{a.village}</td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{a.beatName}</td>
                        <td className="px-4 py-2.5 font-semibold text-indigo-600 dark:text-indigo-400">{a.salesmanName}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Recorded Missed Visit Logs ({missedVisits.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Shop</th>
                    <th className="px-4 py-3">Salesman</th>
                    <th className="px-4 py-3">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {missedVisits.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                        No missed visit reports logged.
                      </td>
                    </tr>
                  ) : (
                    missedVisits.slice(0, 50).map((m) => (
                      <tr key={m.id}>
                        <td className="px-4 py-2.5 whitespace-nowrap">{m.date || (m.timestamp || '').slice(0, 10)}</td>
                        <td className="px-4 py-2.5 font-bold text-slate-900 dark:text-white">{m.retailerName}</td>
                        <td className="px-4 py-2.5">{m.salesmanName}</td>
                        <td className="px-4 py-2.5 text-rose-600 dark:text-rose-400">{m.reason}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: DELIVERY ROUTE PLANNING */}
      {activeTab === 'DELIVERY_ROUTES' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Truck className="w-4 h-4 text-emerald-600" />
                Active Delivery Route Grouping (By Village &amp; Beat)
              </h3>
              <p className="text-xs text-slate-500">
                Groups Billed/Dispatched, Scheduled, Out-for-Delivery, and Partial orders by village route. Active delivery boys: {deliveryBoys.length}.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Village</th>
                  <th className="px-4 py-3">Beat</th>
                  <th className="px-4 py-3">Assigned Delivery Boy(s)</th>
                  <th className="px-4 py-3 text-right">Orders</th>
                  <th className="px-4 py-3 text-right">Cases / Cartons</th>
                  <th className="px-4 py-3 text-right">Route Bill Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {deliveryRouteGroups.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      No active dispatched / scheduled orders pending delivery right now.
                    </td>
                  </tr>
                ) : (
                  deliveryRouteGroups.map((g) => (
                    <tr key={`${g.village}-${g.beatName}`}>
                      <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">{g.village}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{g.beatName}</td>
                      <td className="px-4 py-3">
                        {g.deliveryBoys.size > 0 ? Array.from(g.deliveryBoys).join(', ') : 'Unassigned'}
                      </td>
                      <td className="px-4 py-3 text-right font-bold">{g.ordersCount}</td>
                      <td className="px-4 py-3 text-right font-bold text-indigo-600 dark:text-indigo-400">
                        {g.totalCases}
                      </td>
                      <td className="px-4 py-3 text-right font-extrabold text-emerald-700 dark:text-emerald-400">
                        ₹{Math.round(g.totalValue).toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: COVERAGE & ROUTE HISTORY */}
      {activeTab === 'COVERAGE_HISTORY' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Store className="w-4 h-4 text-indigo-600" />
                Beat Coverage Report (Since {historyDateFrom})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Beat &amp; Day</th>
                    <th className="px-4 py-3">Salesman(s)</th>
                    <th className="px-4 py-3 text-right">Villages</th>
                    <th className="px-4 py-3 text-right">Shops</th>
                    <th className="px-4 py-3 text-right">Visited</th>
                    <th className="px-4 py-3 text-right">Ordered</th>
                    <th className="px-4 py-3 text-right">Order Value</th>
                    <th className="px-4 py-3 text-right">Coverage %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {beatCoverageRows.map((b) => (
                    <tr key={b.beatId}>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900 dark:text-white">{b.beatName}</div>
                        <div className="text-[11px] text-slate-500">{b.dayOfWeek}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{b.salesmenLabel}</td>
                      <td className="px-4 py-3 text-right">{b.villagesCount}</td>
                      <td className="px-4 py-3 text-right font-bold">{b.totalShops}</td>
                      <td className="px-4 py-3 text-right font-bold text-indigo-600 dark:text-indigo-400">
                        {b.visitedUnique}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                        {b.orderedUnique}
                      </td>
                      <td className="px-4 py-3 text-right font-bold">
                        ₹{Math.round(b.orderValue).toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[11px] ${
                            b.coveragePct >= 70
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          {b.coveragePct}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Employee-wise Route History ({routeHistoryRows.length} entries)
              </h3>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setHistoryPage(1);
                  }}
                  placeholder="Search employee, shop, village..."
                  className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Employee &amp; Role</th>
                    <th className="px-4 py-3">Shop</th>
                    <th className="px-4 py-3">Village &amp; Beat</th>
                    <th className="px-4 py-3">Activity &amp; Outcome</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedRouteHistory.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        No route activity recorded since {historyDateFrom}.
                      </td>
                    </tr>
                  ) : (
                    pagedRouteHistory.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-2.5 whitespace-nowrap font-mono">{r.date}</td>
                        <td className="px-4 py-2.5">
                          <div className="font-bold text-slate-900 dark:text-white">{r.employeeName}</div>
                          <div className="text-[10px] text-slate-500">{r.role}</div>
                        </td>
                        <td className="px-4 py-2.5 font-semibold">{r.shopName}</td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                          {r.village} • {r.beatName}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="font-semibold">{r.activity}</span>{' '}
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold">
                            {r.outcome}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {historyTotalPages > 1 && (
              <div className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-500">
                  Page {historyPage} of {historyTotalPages}
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={historyPage <= 1}
                    onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={historyPage >= historyTotalPages}
                    onClick={() => setHistoryPage((p) => Math.min(historyTotalPages, p + 1))}
                    className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: VILLAGE & BEAT MASTER */}
      {activeTab === 'BEAT_MASTER' && <AdminBeatsTab />}
    </div>
  );
};

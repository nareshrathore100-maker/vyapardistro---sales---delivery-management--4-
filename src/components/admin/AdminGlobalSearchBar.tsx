import React, { useEffect, useRef, useState } from 'react';
import {
  Search,
  X,
  Store,
  ShoppingCart,
  FileText,
  Users,
  Package,
  Building2,
  MapPin,
  Route,
  IndianRupee,
  MessageSquareWarning,
  Clock,
  ArrowUpRight,
} from 'lucide-react';
import { erpApiFetch } from '../../utils/erpApi';

export interface GlobalSearchMatch {
  id: string;
  type:
    | 'SHOP'
    | 'ORDER'
    | 'BILL'
    | 'EMPLOYEE'
    | 'PRODUCT'
    | 'COMPANY'
    | 'VILLAGE'
    | 'BEAT'
    | 'PAYMENT'
    | 'COMPLAINT';
  title: string;
  subtitle: string;
  badge?: string;
  targetSection: string;
  targetSubTab: string;
  recordId: string;
}

export interface RecentRecordEntry {
  id: string;
  type: GlobalSearchMatch['type'];
  title: string;
  subtitle: string;
  targetSection: string;
  targetSubTab: string;
  recordId: string;
  openedAt: string;
}

const RECENT_STORAGE_KEY = 'mi_admin_recent_records_v1';

export function loadRecentAdminRecords(): RecentRecordEntry[] {
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
  } catch {
    return [];
  }
}

export function pushRecentAdminRecord(entry: Omit<RecentRecordEntry, 'openedAt'>): RecentRecordEntry[] {
  const next: RecentRecordEntry[] = [
    { ...entry, openedAt: new Date().toISOString() },
    ...loadRecentAdminRecords().filter((r) => !(r.type === entry.type && r.recordId === entry.recordId)),
  ].slice(0, 12);
  try {
    window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return next;
}

const TYPE_META: Record<
  GlobalSearchMatch['type'],
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  SHOP: { label: 'Shop', icon: Store },
  ORDER: { label: 'Order', icon: ShoppingCart },
  BILL: { label: 'Bill', icon: FileText },
  EMPLOYEE: { label: 'Employee', icon: Users },
  PRODUCT: { label: 'Product', icon: Package },
  COMPANY: { label: 'Company', icon: Building2 },
  VILLAGE: { label: 'Village', icon: MapPin },
  BEAT: { label: 'Beat', icon: Route },
  PAYMENT: { label: 'Receipt', icon: IndianRupee },
  COMPLAINT: { label: 'Complaint', icon: MessageSquareWarning },
};

interface AdminGlobalSearchBarProps {
  onSelectMatch: (match: GlobalSearchMatch) => void;
}

export const AdminGlobalSearchBar: React.FC<AdminGlobalSearchBarProps> = ({ onSelectMatch }) => {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<GlobalSearchMatch[]>([]);
  const [recent, setRecent] = useState<RecentRecordEntry[]>(() => loadRecentAdminRecords());
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await erpApiFetch<{ results?: GlobalSearchMatch[] }>(
          `/api/admin/global-search?q=${encodeURIComponent(trimmed)}`
        );
        if (!cancelled) {
          setResults(Array.isArray(res.results) ? res.results : []);
        }
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const handleChoose = (item: GlobalSearchMatch) => {
    const updated = pushRecentAdminRecord({
      id: item.id,
      type: item.type,
      title: item.title,
      subtitle: item.subtitle,
      targetSection: item.targetSection,
      targetSubTab: item.targetSubTab,
      recordId: item.recordId,
    });
    setRecent(updated);
    setOpen(false);
    setQuery('');
    onSelectMatch(item);
  };

  return (
    <div ref={containerRef} className="relative flex-1 min-w-[220px] max-w-md">
      <div className="relative flex items-center">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => {
            setRecent(loadRecentAdminRecords());
            setOpen(true);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder="Search shop, order, bill, phone, product, village, receipt... (/)"
          aria-label="Global Admin Search"
          className="w-full pl-8 pr-8 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 transition"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setResults([]);
              inputRef.current?.focus();
            }}
            aria-label="Clear global search"
            className="absolute right-2 p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl overflow-hidden max-h-[420px] flex flex-col">
          {query.trim().length < 2 ? (
            <div className="p-3 space-y-2 overflow-y-auto">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" /> Recently Opened Records
                </span>
                <span>Type 2+ chars to search all modules</span>
              </div>
              {recent.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                  Search shops, owners, mobiles, orders, BUSY bills, staff, products, villages, beats, receipts, or complaints.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {recent.slice(0, 6).map((item) => {
                    const meta = TYPE_META[item.type] || TYPE_META.SHOP;
                    const Icon = meta.icon;
                    return (
                      <button
                        key={`${item.type}-${item.recordId}`}
                        type="button"
                        onClick={() => handleChoose(item)}
                        className="w-full py-2 px-2 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded-lg transition cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {item.title}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {meta.label} · {item.subtitle}
                            </div>
                          </div>
                        </div>
                        <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : loading ? (
            <div className="p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
              Searching Monika Industries records...
            </div>
          ) : results.length === 0 ? (
            <div className="p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
              No authorized records found matching "{query}".
            </div>
          ) : (
            <div className="overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              <div className="px-3 py-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60">
                {results.length} matching records across ERP modules
              </div>
              {results.map((item) => {
                const meta = TYPE_META[item.type] || TYPE_META.SHOP;
                const Icon = meta.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleChoose(item)}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2.5 text-left hover:bg-blue-50/70 dark:hover:bg-slate-800 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          <span className="font-medium text-slate-700 dark:text-slate-300">{meta.label}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{item.subtitle}</span>
                        </div>
                      </div>
                    </div>
                    <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  CreditCard,
  QrCode,
  Building2,
  Hash,
  Calendar,
  Receipt,
  FileText,
  History,
  Search,
  ChevronRight,
  ArrowLeft,
  Sliders,
} from 'lucide-react';
import { erpApiFetch } from '../../utils/erpApi';
import {
  BankAccountDisplayPanel,
  PaymentGatewaySettingsPanel,
  QrCodeManagementPanel,
} from './BusinessConfigPaymentPanels';
import {
  BusinessConfigHistoryPanel,
  DocumentNumberSeriesPanel,
  FinancialYearSettingsPanel,
  ReceiptAndInvoiceDisplayPanel,
} from './BusinessConfigSeriesAndDisplayPanels';

export type BusinessConfigView =
  | 'OVERVIEW'
  | 'GATEWAYS'
  | 'QR_CODES'
  | 'BANK_ACCOUNTS'
  | 'SERIES'
  | 'FINANCIAL_YEAR'
  | 'RECEIPT_SETTINGS'
  | 'INVOICE_SETTINGS'
  | 'HISTORY';

interface OverviewSummary {
  gatewaysTotal: number;
  activeGatewaysCount: number;
  defaultGatewayName: string;
  defaultGatewayReady: boolean;
  activeQrsCount: number;
  archivedQrsCount: number;
  activeBanksCount: number;
  totalBanksCount: number;
  seriesCount: number;
  activeFinancialYear: string;
  salesOrderPreview: string;
  receiptPreview: string;
  auditCount: number;
}

interface SearchableSettingItem {
  view: BusinessConfigView;
  title: string;
  description: string;
  keywords: string[];
}

const SEARCHABLE_SETTINGS: SearchableSettingItem[] = [
  {
    view: 'GATEWAYS',
    title: 'Payment Gateway Settings',
    description: 'Configure PhonePe, Razorpay, PayU, Cashfree, Manual UPI, default gateway, credentials & test connection',
    keywords: ['gateway', 'payment gateway', 'phonepe', 'razorpay', 'payu', 'cashfree', 'merchant', 'webhook', 'api key', 'secret'],
  },
  {
    view: 'QR_CODES',
    title: 'QR Code Management',
    description: 'Upload QR image, auto-generate UPI QR, replace QR with archive history, and control portal visibility',
    keywords: ['qr', 'qr code', 'upi', 'vpa', 'scan', 'replace qr', 'static qr', 'upload qr'],
  },
  {
    view: 'BANK_ACCOUNTS',
    title: 'Bank Account Settings',
    description: 'Manage firm bank accounts, IFSC, display order, placement toggles, and Full/Masked/Hidden account number rules',
    keywords: ['bank', 'bank account', 'ifsc', 'neft', 'rtgs', 'imps', 'masked', 'account number', 'branch'],
  },
  {
    view: 'SERIES',
    title: 'Document Number Series',
    description: 'Configure Sales Order (MI-SO-26-27/1), Receipt Number (MI-RN-26-27/1), PO, Challan, Return, and Expense prefixes',
    keywords: [
      'series',
      'number series',
      'document number',
      'sales order series',
      'receipt number',
      'purchase order',
      'challan',
      'prefix',
      'padding',
      'mi-so',
      'mi-rn',
    ],
  },
  {
    view: 'FINANCIAL_YEAR',
    title: 'Financial Year Settings',
    description: 'Switch active Financial Year (e.g. 26-27 to 27-28), April 1 rollover, and archived FY series history',
    keywords: ['financial year', 'fy', '26-27', '27-28', 'april', 'rollover', 'archive', 'year'],
  },
  {
    view: 'RECEIPT_SETTINGS',
    title: 'Receipt Settings',
    description: 'Control QR code, UPI ID, Bank details, header subtitle, and verification footer on payment receipts',
    keywords: ['receipt', 'receipt settings', 'receipt footer', 'receipt qr', 'payment receipt'],
  },
  {
    view: 'INVOICE_SETTINGS',
    title: 'Invoice Display Settings',
    description: 'Manage BUSY Enterprises 21 statutory numbering banner, ERP order ref, QR/Bank on invoice & terms',
    keywords: ['invoice', 'invoice display', 'busy', 'gst invoice', 'payment terms', 'credit note'],
  },
  {
    view: 'HISTORY',
    title: 'Configuration History',
    description: 'Audit trail of all Admin configuration changes with previous/new values, reasons, timestamps, and IP',
    keywords: ['history', 'audit', 'log', 'configuration history', 'changes', 'reason'],
  },
];

export const AdminBusinessConfigHub: React.FC<{
  initialView?: BusinessConfigView;
}> = ({ initialView = 'OVERVIEW' }) => {
  const [activeView, setActiveView] = useState<BusinessConfigView>(initialView);
  const [summary, setSummary] = useState<OverviewSummary | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    setActiveView(initialView);
  }, [initialView]);

  const loadOverview = async () => {
    try {
      const data = await erpApiFetch<{ summary: OverviewSummary }>('/api/admin/business-config/overview');
      setSummary(data.summary || null);
    } catch {
      // non-fatal
    }
  };

  useEffect(() => {
    void loadOverview();
  }, []);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return SEARCHABLE_SETTINGS.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.includes(q))
    );
  }, [searchQuery]);

  const cards: {
    view: BusinessConfigView;
    title: string;
    subtitle: string;
    stat: string;
    badge?: string;
    icon: React.ComponentType<{ className?: string }>;
    accent: string;
  }[] = [
    {
      view: 'GATEWAYS',
      title: 'Payment Gateway Settings',
      subtitle: 'PhonePe, Razorpay, PayU, Cashfree, Manual UPI',
      stat: summary ? `${summary.defaultGatewayName}` : 'Loading...',
      badge: summary ? `${summary.activeGatewaysCount}/${summary.gatewaysTotal} Active` : undefined,
      icon: CreditCard,
      accent: 'text-blue-600 bg-blue-50 dark:bg-blue-950/40',
    },
    {
      view: 'QR_CODES',
      title: 'QR Code Management',
      subtitle: 'Upload QR, UPI Auto-QR, Replace & Archive',
      stat: summary ? `${summary.activeQrsCount} Active QR(s)` : 'Loading...',
      badge: summary && summary.archivedQrsCount > 0 ? `${summary.archivedQrsCount} Archived` : undefined,
      icon: QrCode,
      accent: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40',
    },
    {
      view: 'BANK_ACCOUNTS',
      title: 'Bank Account Settings',
      subtitle: 'Display Placement & Full/Masked/Hidden Rules',
      stat: summary ? `${summary.activeBanksCount} of ${summary.totalBanksCount} Active` : 'Loading...',
      icon: Building2,
      accent: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40',
    },
    {
      view: 'SERIES',
      title: 'Document Number Series',
      subtitle: 'Sales Order, Receipt, PO, Challan, Return & Expense',
      stat: summary?.salesOrderPreview ? `SO: ${summary.salesOrderPreview}` : 'Configure Series',
      badge: summary ? `${summary.seriesCount} Types` : undefined,
      icon: Hash,
      accent: 'text-amber-600 bg-amber-50 dark:bg-amber-950/40',
    },
    {
      view: 'FINANCIAL_YEAR',
      title: 'Financial Year Settings',
      subtitle: 'Active FY Switch, April 1 Rollover & Archive',
      stat: summary ? `Active: FY ${summary.activeFinancialYear}` : 'Loading...',
      icon: Calendar,
      accent: 'text-violet-600 bg-violet-50 dark:bg-violet-950/40',
    },
    {
      view: 'RECEIPT_SETTINGS',
      title: 'Receipt Settings',
      subtitle: 'QR, Bank Details, Header & Disclaimer on Receipts',
      stat: summary?.receiptPreview ? `Next: ${summary.receiptPreview}` : 'Configure Receipt Display',
      icon: Receipt,
      accent: 'text-teal-600 bg-teal-50 dark:bg-teal-950/40',
    },
    {
      view: 'INVOICE_SETTINGS',
      title: 'Invoice Display Settings',
      subtitle: 'BUSY Statutory Notice, ERP Ref, QR & Bank Display',
      stat: 'BUSY Enterprises 21 Safe',
      icon: FileText,
      accent: 'text-sky-600 bg-sky-50 dark:bg-sky-950/40',
    },
    {
      view: 'HISTORY',
      title: 'Configuration History',
      subtitle: 'Full Audit Log with Previous/New Values & Reasons',
      stat: summary ? `${summary.auditCount} Logged Change(s)` : 'View Audit Trail',
      icon: History,
      accent: 'text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800',
    },
  ];

  const activeTitle = cards.find((c) => c.view === activeView)?.title || 'Business Configuration';

  return (
    <div className="space-y-4">
      {/* Header + Global Settings Search */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {activeView !== 'OVERVIEW' && (
              <button
                type="button"
                onClick={() => setActiveView('OVERVIEW')}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                title="Back to Configuration Dashboard"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                <Sliders className="w-3.5 h-3.5 text-blue-600" />
                <button
                  type="button"
                  onClick={() => setActiveView('OVERVIEW')}
                  className="hover:text-blue-600 cursor-pointer"
                >
                  Business Configuration &amp; Payment Settings
                </button>
                {activeView !== 'OVERVIEW' && (
                  <>
                    <ChevronRight className="w-3 h-3" />
                    <span className="text-slate-900 dark:text-slate-100">{activeTitle}</span>
                  </>
                )}
              </div>
              <h2 className="font-bold text-lg text-slate-900 dark:text-slate-100">
                {activeView === 'OVERVIEW' ? 'Central Business Configuration Dashboard' : activeTitle}
              </h2>
            </div>
          </div>

          {/* Global Settings Search */}
          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search settings: Gateway, QR, Bank, Receipt, FY..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {searchMatches.length > 0 && (
              <div className="absolute right-0 left-0 top-full mt-1.5 z-40 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
                {searchMatches.map((m) => (
                  <button
                    key={m.view}
                    type="button"
                    onClick={() => {
                      setActiveView(m.view);
                      setSearchQuery('');
                    }}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-blue-50 dark:hover:bg-blue-950/40 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div>
                      <div className="font-bold text-xs text-slate-900 dark:text-slate-100">{m.title}</div>
                      <div className="text-[11px] text-slate-500 line-clamp-1">{m.description}</div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Quick Navigation Tabs */}
        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800 text-xs">
          <button
            type="button"
            onClick={() => setActiveView('OVERVIEW')}
            className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
              activeView === 'OVERVIEW'
                ? 'bg-slate-900 dark:bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Dashboard
          </button>
          {cards.map((c) => (
            <button
              key={c.view}
              type="button"
              onClick={() => setActiveView(c.view)}
              className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                activeView === c.view
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {c.title.replace(' Settings', '').replace(' Management', '')}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content */}
      {activeView === 'OVERVIEW' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.view}
                type="button"
                onClick={() => setActiveView(card.view)}
                className="text-left bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 p-4 transition shadow-xs hover:shadow-md flex flex-col justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className={`p-2.5 rounded-xl ${card.accent}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  {card.badge && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                      {card.badge}
                    </span>
                  )}
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">{card.title}</h3>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{card.subtitle}</p>
                </div>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs font-semibold text-blue-700 dark:text-blue-400">
                  <span className="truncate">{card.stat}</span>
                  <ChevronRight className="w-4 h-4 shrink-0" />
                </div>
              </button>
            );
          })}
        </div>
      )}

      {activeView === 'GATEWAYS' && <PaymentGatewaySettingsPanel onChanged={loadOverview} />}
      {activeView === 'QR_CODES' && <QrCodeManagementPanel onChanged={loadOverview} />}
      {activeView === 'BANK_ACCOUNTS' && <BankAccountDisplayPanel onChanged={loadOverview} />}
      {activeView === 'SERIES' && <DocumentNumberSeriesPanel onChanged={loadOverview} />}
      {activeView === 'FINANCIAL_YEAR' && <FinancialYearSettingsPanel onChanged={loadOverview} />}
      {activeView === 'RECEIPT_SETTINGS' && <ReceiptAndInvoiceDisplayPanel mode="RECEIPT" onChanged={loadOverview} />}
      {activeView === 'INVOICE_SETTINGS' && <ReceiptAndInvoiceDisplayPanel mode="INVOICE" onChanged={loadOverview} />}
      {activeView === 'HISTORY' && <BusinessConfigHistoryPanel />}
    </div>
  );
};

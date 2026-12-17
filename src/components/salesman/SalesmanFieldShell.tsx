import React from 'react';
import {
  Bell,
  Briefcase,
  Building2,
  CalendarClock,
  ClipboardCheck,
  FileBarChart2,
  Globe,
  Home,
  IndianRupee,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Moon,
  PackageX,
  PhoneCall,
  ShieldCheck,
  ShoppingBag,
  Store,
  Sun,
  UserCheck,
  WifiOff,
  AlertTriangle,
  History,
  User as UserIcon,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { SalesmanPrimaryTab, SalesmanSubSection } from './salesmanNavTypes';

interface SalesmanFieldShellProps {
  primaryTab: SalesmanPrimaryTab;
  subSection: SalesmanSubSection;
  onSelectPrimary: (tab: SalesmanPrimaryTab) => void;
  onSelectSubSection: (sub: SalesmanSubSection) => void;
  onOpenNotifications: () => void;
  unreadCount: number;
  pendingCallbacksCount: number;
  pendingKycTasksCount: number;
  offlinePendingCount: number;
  children: React.ReactNode;
}

export const SalesmanFieldShell: React.FC<SalesmanFieldShellProps> = ({
  primaryTab,
  subSection,
  onSelectPrimary,
  onSelectSubSection,
  onOpenNotifications,
  unreadCount,
  pendingCallbacksCount,
  pendingKycTasksCount,
  offlinePendingCount,
  children,
}) => {
  const {
    currentUser,
    language,
    setLanguage,
    resolvedThemeMode,
    toggleUserTheme,
    logout,
    chatUnreadCount,
    offlineSync,
  } = useApp();

  const isHi = language === 'hi';

  const mobileTabs: Array<{
    key: SalesmanPrimaryTab;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
  }> = [
    { key: 'HOME', label: isHi ? 'होम' : 'Home', icon: Home },
    { key: 'MY_BEAT', label: isHi ? 'मेरी बीट' : 'My Beat', icon: MapPin, badge: pendingKycTasksCount || undefined },
    { key: 'ALL_SHOPS', label: isHi ? 'सभी दुकानें' : 'All Shops', icon: Store },
    { key: 'ORDERS', label: isHi ? 'ऑर्डर' : 'Orders', icon: ShoppingBag },
    {
      key: 'MORE',
      label: isHi ? 'अधिक' : 'More',
      icon: Menu,
      badge: pendingCallbacksCount + chatUnreadCount + offlinePendingCount || undefined,
    },
  ];

  const desktopNavGroups: Array<{
    title: string;
    items: Array<{
      label: string;
      icon: React.FC<{ className?: string }>;
      active: boolean;
      badge?: number;
      onClick: () => void;
    }>;
  }> = [
    {
      title: isHi ? 'फील्ड ऑपरेशन्स' : 'Field Operations',
      items: [
        {
          label: isHi ? 'होम डैशबोर्ड' : 'Home Dashboard',
          icon: Home,
          active: primaryTab === 'HOME' && subSection === 'NONE',
          onClick: () => onSelectPrimary('HOME'),
        },
        {
          label: isHi ? 'मेरी बीट (आज का रूट)' : 'My Beat',
          icon: MapPin,
          active: primaryTab === 'MY_BEAT' && subSection === 'NONE',
          onClick: () => onSelectPrimary('MY_BEAT'),
        },
        {
          label: isHi ? 'सभी दुकानें (आउटसाइड बीट)' : 'All Shops',
          icon: Store,
          active: primaryTab === 'ALL_SHOPS' && subSection === 'NONE',
          onClick: () => onSelectPrimary('ALL_SHOPS'),
        },
        {
          label: isHi ? 'ऑर्डर हब' : 'Orders Hub',
          icon: ShoppingBag,
          active: primaryTab === 'ORDERS' && subSection === 'NONE',
          onClick: () => onSelectPrimary('ORDERS'),
        },
        {
          label: isHi ? 'शॉप KYC व प्रोफ़ाइल' : 'Shop KYC & Profile',
          icon: UserCheck,
          active: subSection === 'SHOP_KYC_LIST',
          badge: pendingKycTasksCount || undefined,
          onClick: () => onSelectSubSection('SHOP_KYC_LIST'),
        },
      ],
    },
    {
      title: isHi ? 'कलेक्शन, विज़िट व क्लोज़िंग' : 'Collection, Visits & Closing',
      items: [
        {
          label: isHi ? 'भुगतान वसूली' : 'Payments & Collection',
          icon: IndianRupee,
          active: subSection === 'PAYMENTS',
          onClick: () => onSelectSubSection('PAYMENTS'),
        },
        {
          label: isHi ? 'कॉलबैक व फॉलो-अप' : 'Callbacks & Follow-ups',
          icon: PhoneCall,
          active: subSection === 'FOLLOW_UPS',
          badge: pendingCallbacksCount || undefined,
          onClick: () => onSelectSubSection('FOLLOW_UPS'),
        },
        {
          label: isHi ? 'विज़िट इतिहास' : 'Visit History',
          icon: History,
          active: subSection === 'VISIT_HISTORY',
          onClick: () => onSelectSubSection('VISIT_HISTORY'),
        },
        {
          label: isHi ? 'उत्पाद समस्या रिपोर्ट' : 'Product Issues',
          icon: AlertTriangle,
          active: subSection === 'PRODUCT_ISSUES',
          onClick: () => onSelectSubSection('PRODUCT_ISSUES'),
        },
        {
          label: isHi ? 'एक्सपायरी रिपोर्ट' : 'Expiry Reports',
          icon: PackageX,
          active: subSection === 'EXPIRY_REPORTS',
          onClick: () => onSelectSubSection('EXPIRY_REPORTS'),
        },
        {
          label: isHi ? 'डे क्लोज़िंग' : 'Day Closing',
          icon: ClipboardCheck,
          active: subSection === 'DAY_CLOSING',
          onClick: () => onSelectSubSection('DAY_CLOSING'),
        },
        {
          label: isHi ? 'PDF व Excel रिपोर्ट्स' : 'PDF & Excel Reports',
          icon: FileBarChart2,
          active: subSection === 'REPORTS',
          onClick: () => onSelectSubSection('REPORTS'),
        },
      ],
    },
    {
      title: isHi ? 'कार्य, संवाद व खाता' : 'Work, Chat & Account',
      items: [
        {
          label: isHi ? 'ऑफ़लाइन सिंक हब' : 'Offline Sync Hub',
          icon: WifiOff,
          active: subSection === 'OFFLINE_SYNC',
          badge: offlinePendingCount || undefined,
          onClick: () => onSelectSubSection('OFFLINE_SYNC'),
        },
        {
          label: isHi ? 'असाइन कार्य व खर्चे' : 'Tasks & Expenses',
          icon: Briefcase,
          active: subSection === 'EXPENSES' || subSection === 'ASSIGNED_TASKS',
          onClick: () => onSelectSubSection('EXPENSES'),
        },
        {
          label: isHi ? 'टीम चैट' : 'Team Chat',
          icon: MessageSquare,
          active: subSection === 'TEAM_CHAT',
          badge: chatUnreadCount || undefined,
          onClick: () => onSelectSubSection('TEAM_CHAT'),
        },
        {
          label: isHi ? 'HR, सैलरी व प्रोफ़ाइल' : 'HR, Salary & Profile',
          icon: UserIcon,
          active: subSection === 'HR_ACCOUNT',
          onClick: () => onSelectSubSection('HR_ACCOUNT'),
        },
        {
          label: isHi ? 'अनुमतियाँ व गोपनीयता' : 'Permissions & Privacy',
          icon: ShieldCheck,
          active: subSection === 'PERMISSIONS',
          onClick: () => onSelectSubSection('PERMISSIONS'),
        },
      ],
    },
  ];

  return (
    <div className="min-h-screen bg-[#F5F7FB] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Sidebar (lg+) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 xl:w-72 bg-[#0B1F3A] text-white border-r border-white/10 shrink-0 sticky top-0 h-screen overflow-y-auto">
        <div className="px-5 py-4 border-b border-white/10 flex items-center gap-3">
          <img
            src="/icon.svg"
            alt="Monika Industries"
            className="w-9 h-9 rounded-xl bg-white/10 p-1 shrink-0"
          />
          <div className="min-w-0">
            <p className="text-sm font-bold tracking-tight text-white truncate">Monika Industries</p>
            <p className="text-[11px] text-teal-300 truncate">
              {isHi ? 'फील्ड सेल्स ऐप' : 'Field Sales App'}
            </p>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
          {desktopNavGroups.map((group) => (
            <div key={group.title} className="space-y-1">
              <p className="px-3 text-[11px] font-semibold text-slate-400 tracking-wide">
                {group.title}
              </p>
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.onClick}
                    className={`w-full min-h-[42px] px-3 py-2 rounded-xl text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      item.active
                        ? 'bg-[#1D4ED8] text-white shadow-sm'
                        : 'text-slate-200 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge ? (
                      <span className="px-1.5 py-0.5 rounded-md bg-[#0D9488] text-white text-[10px] font-bold tabular-nums shrink-0">
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-2">
          <div className="flex items-center gap-2 px-2 py-1.5">
            <div className="w-8 h-8 rounded-full bg-[#0D9488] text-white font-bold text-xs flex items-center justify-center shrink-0">
              {(currentUser.name || 'S').slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">{currentUser.name}</p>
              <p className="text-[11px] text-slate-300 truncate font-mono">
                {currentUser.employeeId || currentUser.username}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setLanguage(language === 'hi' ? 'en' : 'hi')}
              className="min-h-[38px] rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
              title="Switch Language"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{language === 'hi' ? 'EN' : 'हि'}</span>
            </button>
            <button
              type="button"
              onClick={toggleUserTheme}
              className="min-h-[38px] rounded-lg bg-white/10 hover:bg-white/15 flex items-center justify-center cursor-pointer"
              title="Toggle Theme"
            >
              {resolvedThemeMode === 'DARK' ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="min-h-[38px] rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 flex items-center justify-center cursor-pointer"
              title="Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Mobile & Tablet Top App Bar (56px, single row) */}
        <header className="sticky top-0 z-30 h-14 bg-[#0B1F3A] text-white border-b border-white/10 px-3 sm:px-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/icon.svg"
              alt="Monika Industries"
              className="w-8 h-8 rounded-lg bg-white/10 p-1 lg:hidden shrink-0"
            />
            <div className="min-w-0">
              <p className="text-sm font-bold tracking-tight text-white truncate whitespace-nowrap">
                {subSection !== 'NONE'
                  ? subSection.replace(/_/g, ' ')
                  : primaryTab === 'HOME'
                  ? 'Monika Field Sales'
                  : primaryTab === 'MY_BEAT'
                  ? isHi
                    ? 'मेरी बीट'
                    : 'My Beat'
                  : primaryTab === 'ALL_SHOPS'
                  ? isHi
                    ? 'सभी दुकानें'
                    : 'All Shops'
                  : primaryTab === 'ORDERS'
                  ? isHi
                    ? 'ऑर्डर हब'
                    : 'Orders Hub'
                  : isHi
                  ? 'अधिक विकल्प'
                  : 'More Hub'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!offlineSync.isOnline && (
              <button
                type="button"
                onClick={() => onSelectSubSection('OFFLINE_SYNC')}
                className="min-h-[38px] px-2.5 rounded-lg bg-amber-500/20 text-amber-200 text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <WifiOff className="w-3.5 h-3.5" />
                <span>Offline</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setLanguage(language === 'hi' ? 'en' : 'hi')}
              className="lg:hidden min-h-[40px] min-w-[40px] rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold flex items-center justify-center cursor-pointer"
              aria-label="Toggle Language"
            >
              {language === 'hi' ? 'EN' : 'हि'}
            </button>
            <button
              type="button"
              onClick={toggleUserTheme}
              className="lg:hidden min-h-[40px] min-w-[40px] rounded-xl bg-white/10 hover:bg-white/15 flex items-center justify-center cursor-pointer"
              aria-label="Toggle Theme"
            >
              {resolvedThemeMode === 'DARK' ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onOpenNotifications}
              className="relative min-h-[40px] min-w-[40px] rounded-xl bg-white/10 hover:bg-white/15 flex items-center justify-center cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => onSelectSubSection('DAY_CLOSING')}
              className="hidden sm:inline-flex min-h-[38px] px-3 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-semibold items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>{isHi ? 'डे क्लोज़िंग' : 'Day Closing'}</span>
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-5 lg:px-6 pt-4 pb-24 lg:pb-8 min-w-0">
          {children}
        </main>
      </div>

      {/* Mobile & Tablet 5-Tab Bottom Navigation (< lg) */}
      <nav
        aria-label="Salesman Bottom Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 shadow-[0_-4px_20px_rgba(11,31,58,0.08)]"
      >
        <div className="grid grid-cols-5 h-16 max-w-2xl mx-auto">
          {mobileTabs.map((tab) => {
            const Icon = tab.icon;
            const active =
              tab.key === 'MORE'
                ? primaryTab === 'MORE' || subSection !== 'NONE'
                : primaryTab === tab.key && subSection === 'NONE';
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => onSelectPrimary(tab.key)}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[56px] transition-colors cursor-pointer ${
                  active
                    ? 'text-[#1D4ED8] dark:text-sky-400 font-semibold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {active && (
                  <span className="absolute top-0 left-3 right-3 h-0.5 rounded-b-full bg-[#1D4ED8] dark:bg-sky-400" />
                )}
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {tab.badge ? (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#0D9488] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                      {tab.badge > 99 ? '99+' : tab.badge}
                    </span>
                  ) : null}
                </div>
                <span className="text-[11px] leading-tight truncate max-w-full px-1 whitespace-nowrap">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};

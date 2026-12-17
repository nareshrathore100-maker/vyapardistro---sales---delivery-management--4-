import React, { useMemo, useState } from 'react';
import {
  Sparkles,
  Globe,
  Sun,
  Moon,
  Monitor,
  Bell,
  Shield,
  FileText,
  Tag,
  MessageSquare,
  RotateCcw,
  Camera,
  Download,
  LogOut,
  ChevronRight,
  Check,
  Store,
  MapPin,
  Phone,
  Edit3,
  BookOpen,
  WifiOff,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import type {
  CataloguePdfItem,
  CompanySettings,
  ContactSettings,
  Order,
  Retailer,
  ShopkeeperNotificationPreferences,
  SmartNotification,
  TermsVersion,
} from '../../types';
import { AppPermissionsPrivacyPanel } from '../common/AppPermissionsPrivacyPanel';
import {
  DEFAULT_SHOPKEEPER_NOTIF_PREFS,
  type ShopkeeperTab,
  formatShortDate,
  getShopInitials,
} from './shopkeeperNavTypes';

interface ShopkeeperMoreAndSettingsViewProps {
  mode: 'more' | 'settings' | 'notifications' | 'permissions';
  language: 'hi' | 'en';
  onSetLanguage: (lang: 'hi' | 'en') => void;
  themePreference: 'LIGHT' | 'DARK' | 'SYSTEM';
  onSetTheme: (theme: 'LIGHT' | 'DARK' | 'SYSTEM') => void;
  isEasyMode: boolean;
  easyModeAvailable: boolean;
  onChangeUiMode: (mode: 'EASY' | 'STANDARD') => Promise<{ ok: boolean; error?: string }>;
  notifPrefs: ShopkeeperNotificationPreferences;
  onUpdateNotifPrefs: (patch: Partial<ShopkeeperNotificationPreferences>) => Promise<{ ok: boolean; error?: string }>;
  retailer?: Retailer;
  ownerName: string;
  companySettings: CompanySettings;
  contactSettings: ContactSettings;
  catalogues: CataloguePdfItem[];
  notifications: SmartNotification[];
  readNotifIds: Set<string>;
  onMarkNotifRead: (id: string) => void;
  onNavigateFromNotification: (n: SmartNotification) => void;
  orders: Order[];
  activeTerms?: TermsVersion;
  offlinePendingCount: number;
  onNavigate: (tab: ShopkeeperTab) => void;
  onOpenProfileEdit: () => void;
  onOpenPhotoOrder: () => void;
  onOpenCataloguePdf: (cat: CataloguePdfItem) => void;
  onLogout: () => void;
}

type NotifCategoryFilter =
  | 'ALL'
  | 'ORDERS'
  | 'PACKING'
  | 'BILLING'
  | 'DELIVERY'
  | 'PAYMENTS'
  | 'SCHEMES'
  | 'NOTICES'
  | 'COMPLAINTS';

function classifyNotification(n: SmartNotification): Exclude<NotifCategoryFilter, 'ALL'> {
  const hay = `${n.category || ''} ${n.titleEn || ''} ${n.titleHi || ''} ${n.contentEn || ''}`.toUpperCase();
  if (hay.includes('PACK')) return 'PACKING';
  if (hay.includes('BILL') || hay.includes('INVOICE')) return 'BILLING';
  if (hay.includes('DELIVER') || hay.includes('OTP') || hay.includes('DISPATCH')) return 'DELIVERY';
  if (hay.includes('PAY') || hay.includes('UPI') || hay.includes('RECEIPT') || hay.includes('DUE')) return 'PAYMENTS';
  if (hay.includes('SCHEME') || hay.includes('OFFER') || hay.includes('DISCOUNT')) return 'SCHEMES';
  if (hay.includes('COMPLAINT') || hay.includes('QUERY') || hay.includes('SUPPORT')) return 'COMPLAINTS';
  if (hay.includes('ORDER')) return 'ORDERS';
  return 'NOTICES';
}

export const ShopkeeperMoreAndSettingsView: React.FC<ShopkeeperMoreAndSettingsViewProps> = ({
  mode,
  language,
  onSetLanguage,
  themePreference,
  onSetTheme,
  isEasyMode,
  easyModeAvailable,
  onChangeUiMode,
  notifPrefs,
  onUpdateNotifPrefs,
  retailer,
  ownerName,
  companySettings,
  contactSettings,
  catalogues,
  notifications,
  readNotifIds,
  onMarkNotifRead,
  onNavigateFromNotification,
  activeTerms,
  offlinePendingCount,
  onNavigate,
  onOpenProfileEdit,
  onOpenPhotoOrder,
  onOpenCataloguePdf,
  onLogout,
}) => {
  const isHi = language === 'hi';
  const [savingMode, setSavingMode] = useState(false);
  const [modeFeedback, setModeFeedback] = useState('');
  const [notifCategory, setNotifCategory] = useState<NotifCategoryFilter>('ALL');
  const [showTermsModal, setShowTermsModal] = useState(false);

  const effectivePrefs = { ...DEFAULT_SHOPKEEPER_NOTIF_PREFS, ...notifPrefs };

  // Deduplicate notifications cleanly by title + message + date
  const dedupedNotifications = useMemo(() => {
    const seen = new Set<string>();
    const list: SmartNotification[] = [];
    for (const n of notifications) {
      const key = `${n.titleEn}|${n.contentEn}|${(n.createdAt || '').slice(0, 16)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(n);
    }
    return list;
  }, [notifications]);

  const filteredNotifications = useMemo(() => {
    if (notifCategory === 'ALL') return dedupedNotifications;
    return dedupedNotifications.filter((n) => classifyNotification(n) === notifCategory);
  }, [dedupedNotifications, notifCategory]);

  const handleSwitchMode = async (next: 'EASY' | 'STANDARD') => {
    setSavingMode(true);
    setModeFeedback('');
    const res = await onChangeUiMode(next);
    setSavingMode(false);
    if (!res.ok) {
      setModeFeedback(res.error || (isHi ? 'मोड नहीं बदला जा सका।' : 'Could not change mode.'));
    } else {
      setModeFeedback(
        next === 'EASY'
          ? isHi
            ? 'सरल मोड चालू हो गया और आपके खाते में सेव हो गया है।'
            : 'Easy Mode is now active and saved to your account.'
          : isHi
          ? 'स्टैंडर्ड मोड चालू हो गया और आपके खाते में सेव हो गया है।'
          : 'Standard Mode is now active and saved to your account.'
      );
    }
  };

  /* ========================================================================= */
  /* APP PERMISSIONS & PRIVACY VIEW                                            */
  /* ========================================================================= */
  if (mode === 'permissions') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-[#0B1B34] dark:text-white">
              {isHi ? 'ऐप अनुमतियाँ और गोपनीयता' : 'App Permissions & Privacy'}
            </h1>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
              {isHi
                ? 'कैमरा, फ़ोटो, लोकेशन और नोटिफिकेशन अनुमतियों को यहाँ से नियंत्रित करें।'
                : 'Manage camera, photo picker, location, and notification permissions.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="h-9 px-3.5 rounded-lg border border-[#CBD5E1] dark:border-[#243957] text-xs font-semibold cursor-pointer"
          >
            {isHi ? 'सेटिंग्स पर वापस' : 'Back to Settings'}
          </button>
        </div>
        <AppPermissionsPrivacyPanel />
      </div>
    );
  }

  /* ========================================================================= */
  /* SMART NOTIFICATIONS CENTRE                                                */
  /* ========================================================================= */
  if (mode === 'notifications') {
    const categories: Array<{ id: NotifCategoryFilter; label: string }> = [
      { id: 'ALL', label: isHi ? 'सभी' : 'All' },
      { id: 'ORDERS', label: isHi ? 'ऑर्डर' : 'Orders' },
      { id: 'PACKING', label: isHi ? 'पैकिंग' : 'Packing' },
      { id: 'BILLING', label: isHi ? 'बिलिंग' : 'Billing' },
      { id: 'DELIVERY', label: isHi ? 'डिलीवरी' : 'Delivery' },
      { id: 'PAYMENTS', label: isHi ? 'पेमेंट' : 'Payments' },
      { id: 'SCHEMES', label: isHi ? 'स्कीम' : 'Schemes' },
      { id: 'NOTICES', label: isHi ? 'सूचनाएँ' : 'Notices' },
      { id: 'COMPLAINTS', label: isHi ? 'शिकायतें' : 'Complaints' },
    ];

    return (
      <div className="space-y-4">
        <div className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h1 className="text-lg sm:text-xl font-bold text-[#0B1B34] dark:text-white">
                {isHi ? 'सूचना केंद्र' : 'Notifications Centre'}
              </h1>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                {isHi
                  ? 'ऑर्डर, पैकिंग, डिलीवरी, पेमेंट और स्कीम के ताज़ा अपडेट्स'
                  : 'Tap any alert to open the related order, payment, scheme, or notice'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="h-9 px-3 rounded-lg border border-[#CBD5E1] dark:border-[#243957] text-xs font-semibold cursor-pointer"
            >
              {isHi ? 'नोटिफिकेशन सेटिंग्स' : 'Preferences'}
            </button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setNotifCategory(cat.id)}
                className={`h-8 px-3 rounded-lg text-xs font-semibold shrink-0 cursor-pointer ${
                  notifCategory === cat.id
                    ? 'bg-[#0B1B34] text-white dark:bg-[#1D4ED8]'
                    : 'bg-[#F1F5F9] dark:bg-[#13233C] text-[#475569] dark:text-[#CBD5E1]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {filteredNotifications.length === 0 ? (
          <div className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl p-10 text-center space-y-2">
            <Bell className="w-9 h-9 text-[#94A3B8] mx-auto" />
            <p className="text-sm font-bold text-[#0B1B34] dark:text-white">
              {isHi ? 'कोई नई सूचना नहीं है' : 'No notifications in this category'}
            </p>
          </div>
        ) : (
          <div className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl divide-y divide-[#F1F5F9] dark:divide-[#1A2C47]">
            {filteredNotifications.map((n) => {
              const unread = !readNotifIds.has(n.id);
              const cat = classifyNotification(n);
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    onMarkNotifRead(n.id);
                    onNavigateFromNotification(n);
                  }}
                  className={`w-full p-4 text-left flex items-start justify-between gap-3 hover:bg-[#F8FAFC] dark:hover:bg-[#13233C] transition-colors cursor-pointer ${
                    unread ? 'bg-[#EFF6FF]/45 dark:bg-[#1D4ED8]/10' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {unread && <span className="w-2 h-2 rounded-full bg-[#1D4ED8] shrink-0" />}
                      <p className="text-sm font-bold text-[#0B1B34] dark:text-white">
                        {isHi ? n.titleHi || n.titleEn : n.titleEn || n.titleHi}
                      </p>
                      <span className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                        · {cat}
                      </span>
                    </div>
                    <p className="text-xs text-[#475569] dark:text-[#CBD5E1] mt-1">
                      {isHi ? n.contentHi || n.contentEn : n.contentEn || n.contentHi}
                    </p>
                    <p className="text-[11px] text-[#94A3B8] mt-1.5">{formatShortDate(n.createdAt, language)}</p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#94A3B8] shrink-0 mt-1" />
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  /* ========================================================================= */
  /* MORE HUB (Mobile 5th Tab & Desktop Secondary Shortcuts)                   */
  /* ========================================================================= */
  if (mode === 'more') {
    const shortcuts: Array<{
      title: string;
      subtitle: string;
      icon: React.ReactNode;
      onClick: () => void;
      badge?: string;
    }> = [
      {
        title: isHi ? 'पिछला ऑर्डर दोहराएँ' : 'Repeat Previous Order',
        subtitle: isHi ? 'पुराने ऑर्डर से तुरंत नया ऑर्डर बनाएँ' : 'Re-order from past purchases',
        icon: <RotateCcw className="w-5 h-5 text-[#D97706]" />,
        onClick: () => onNavigate('repeat_order'),
      },
      {
        title: isHi ? 'पर्ची फोटो ऑर्डर' : 'Upload Order Image',
        subtitle: isHi ? 'हाथ से लिखी ऑर्डर पर्ची अपलोड करें' : 'Camera or gallery photo order',
        icon: <Camera className="w-5 h-5 text-[#0F9D8A]" />,
        onClick: onOpenPhotoOrder,
      },
      {
        title: isHi ? 'स्कीम और ऑफ़र' : 'Schemes & Offers',
        subtitle: isHi ? 'मोनिका इंडस्ट्रीज की चालू स्कीम देखें' : 'Active retailer offers from Admin',
        icon: <Tag className="w-5 h-5 text-[#0F766E]" />,
        onClick: () => onNavigate('schemes'),
      },
      {
        title: isHi ? 'बिल और इनवॉइस' : 'My Bills & Invoices',
        subtitle: isHi ? 'BUSY बिल और पेमेंट रसीद देखें' : 'View & download official BUSY bills',
        icon: <FileText className="w-5 h-5 text-[#1D4ED8]" />,
        onClick: () => onNavigate('invoices'),
      },
      {
        title: isHi ? 'शिकायत, क्वेरी व सहायता' : 'Complaints & Support',
        subtitle: isHi ? '48-घंटे की डिलीवरी क्वेरी और संपर्क' : '48h delivery queries & office contact',
        icon: <MessageSquare className="w-5 h-5 text-[#2563EB]" />,
        onClick: () => onNavigate('complaints'),
      },
      {
        title: isHi ? 'सूचना केंद्र' : 'Notifications Centre',
        subtitle: isHi ? 'ऑर्डर, पैकिंग और पेमेंट अलर्ट' : 'Categorized alerts & notices',
        icon: <Bell className="w-5 h-5 text-[#1D4ED8]" />,
        onClick: () => onNavigate('notifications'),
      },
      {
        title: isHi ? 'शॉप प्रोफ़ाइल और सेटिंग्स' : 'Shop Profile & Settings',
        subtitle: isHi ? 'सरल मोड, भाषा, थीम, KYC व नोटिफिकेशन' : 'Easy Mode, Language, Theme, KYC',
        icon: <Sparkles className="w-5 h-5 text-[#0F9D8A]" />,
        onClick: () => onNavigate('settings'),
        badge: isEasyMode ? (isHi ? 'सरल मोड' : 'Easy') : undefined,
      },
      {
        title: isHi ? 'ऐप अनुमतियाँ और गोपनीयता' : 'App Permissions & Privacy',
        subtitle: isHi ? 'कैमरा, फ़ोटो, लोकेशन व प्राइवेसी कंट्रोल' : 'Camera, gallery, GPS & privacy',
        icon: <Shield className="w-5 h-5 text-[#0F766E]" />,
        onClick: () => onNavigate('permissions'),
      },
      ...(offlinePendingCount > 0
        ? [
            {
              title: isHi ? 'ऑफ़लाइन ऑर्डर कतार' : 'Offline Order Queue',
              subtitle: isHi ? `${offlinePendingCount} ऑर्डर सिंक लंबित` : `${offlinePendingCount} pending sync`,
              icon: <WifiOff className="w-5 h-5 text-[#D97706]" />,
              onClick: () => onNavigate('offline'),
            },
          ]
        : []),
    ];

    return (
      <div className="space-y-5">
        {/* Compact Shop Card */}
        <div className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {retailer?.photoUrl ? (
              <img
                src={retailer.photoUrl}
                alt={retailer.shopName}
                className="w-12 h-12 rounded-xl object-cover border border-[#E2E8F0] dark:border-[#243957]"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-[#0B1B34] dark:bg-[#1D4ED8] text-white font-bold flex items-center justify-center shrink-0">
                {getShopInitials(retailer?.shopName, ownerName)}
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-base font-bold text-[#0B1B34] dark:text-white truncate">
                {retailer?.shopName || ownerName}
              </h1>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] truncate">
                {ownerName}
                {retailer?.village ? ` · ${retailer.village}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="h-9 px-3.5 rounded-lg bg-[#0B1B34] dark:bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer shrink-0"
          >
            {isHi ? 'सेटिंग्स' : 'Settings'}
          </button>
        </div>

        {/* Grouped Shortcuts Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {shortcuts.map((sc) => (
            <button
              key={sc.title}
              type="button"
              onClick={sc.onClick}
              className="p-4 rounded-2xl bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] hover:border-[#1D4ED8]/50 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-[#F8FAFC] dark:bg-[#13233C] flex items-center justify-center shrink-0">
                  {sc.icon}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold text-[#0B1B34] dark:text-white truncate">{sc.title}</p>
                    {sc.badge && (
                      <span className="text-[11px] font-semibold text-[#0F766E] dark:text-[#2DD4BF]">
                        · {sc.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] truncate mt-0.5">{sc.subtitle}</p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#94A3B8] shrink-0" />
            </button>
          ))}
        </div>

        {/* Downloadable Official Catalogues (if any configured by Admin) */}
        {catalogues.length > 0 && (
          <section className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl p-4 sm:p-5">
            <h2 className="text-sm font-bold text-[#0B1B34] dark:text-white mb-3 flex items-center gap-2">
              <Download className="w-4 h-4 text-[#0F9D8A]" />
              <span>{isHi ? 'कंपनी कैटलॉग डाउनलोड करें' : 'Download Product Catalogues'}</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {catalogues.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onOpenCataloguePdf(cat)}
                  className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#13233C] hover:bg-[#EFF6FF] dark:hover:bg-[#1A3052] flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#0B1B34] dark:text-white truncate">{cat.title}</p>
                    <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] truncate">
                      {cat.brand || cat.category || 'Monika Industries'}
                    </p>
                  </div>
                  <Download className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Logout Bar */}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onLogout}
            className="h-11 px-5 rounded-xl border border-[#FCA5A5] dark:border-[#7F1D1D] text-[#DC2626] dark:text-[#FCA5A5] text-xs font-bold inline-flex items-center gap-2 hover:bg-[#FEF2F2] dark:hover:bg-[#3B1219] cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{isHi ? 'खाते से लॉगआउट करें' : 'Logout Account'}</span>
          </button>
        </div>
      </div>
    );
  }

  /* ========================================================================= */
  /* CLEANLY GROUPED SHOP PROFILE & SETTINGS VIEW                              */
  /* ========================================================================= */
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg sm:text-xl font-bold text-[#0B1B34] dark:text-white">
          {isHi ? 'शॉप प्रोफ़ाइल और सेटिंग्स' : 'Shop Profile & Settings'}
        </h1>
        <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
          {isHi
            ? 'सरल मोड, भाषा, थीम, शॉप विवरण, KYC, नोटिफिकेशन और गोपनीयता सेटिंग्स'
            : 'Manage Easy Mode, Language, Theme, Shop Profile, KYC, Notifications & Privacy'}
        </p>
      </div>

      {/* Group 1: Easy Mode / Standard Mode Switcher (Persisted in Backend DB) */}
      <section className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#0B1B34] dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#0F9D8A]" />
              <span>{isHi ? 'ऐप उपयोग मोड (सरल मोड / स्टैंडर्ड मोड)' : 'Shopkeeper Mode (Easy Mode / Standard Mode)'}</span>
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
              {isHi
                ? 'आपकी पसंद आपके खाते में सुरक्षित रहती है और हर डिवाइस पर वही मोड खुलता है।'
                : 'Your preference is saved to your account and stays active across logins and devices.'}
            </p>
          </div>
        </div>

        {!easyModeAvailable ? (
          <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#13233C] border border-[#E2E8F0] dark:border-[#243957] text-xs text-[#475569] dark:text-[#94A3B8] flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              {isHi
                ? 'सरल मोड अभी मोनिका इंडस्ट्रीज एडमिन द्वारा बंद है। आपका पोर्टल स्टैंडर्ड मोड में चल रहा है।'
                : 'Easy Mode is currently disabled by Monika Industries Admin. Your portal is running in Standard Mode.'}
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={savingMode}
              onClick={() => handleSwitchMode('EASY')}
              className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                isEasyMode
                  ? 'border-[#0F9D8A] bg-[#ECFDF5]/70 dark:bg-[#0F2F2A]'
                  : 'border-[#E2E8F0] dark:border-[#1E2F49] hover:border-[#CBD5E1]'
              }`}
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold text-[#0B1B34] dark:text-white">
                  {isHi ? 'सरल मोड (Easy Mode)' : 'Easy Mode'}
                </p>
                {isEasyMode && <CheckCircle2 className="w-4 h-4 text-[#0F9D8A]" />}
              </div>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
                {isHi
                  ? 'बड़े स्पष्ट बटन, कम विकल्प, आसान हिन्दी लेबल, तुरंत ऑर्डर और पेमेंट।'
                  : 'Large clear action tiles, fewer distractions, simple search and fastest ordering.'}
              </p>
            </button>

            <button
              type="button"
              disabled={savingMode}
              onClick={() => handleSwitchMode('STANDARD')}
              className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                !isEasyMode
                  ? 'border-[#1D4ED8] bg-[#EFF6FF]/70 dark:bg-[#172C4D]'
                  : 'border-[#E2E8F0] dark:border-[#1E2F49] hover:border-[#CBD5E1]'
              }`}
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold text-[#0B1B34] dark:text-white">
                  {isHi ? 'स्टैंडर्ड मोड (Standard Mode)' : 'Standard Mode'}
                </p>
                {!isEasyMode && <CheckCircle2 className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" />}
              </div>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
                {isHi
                  ? 'पूरा डैशबोर्ड, सभी ऑर्डर फ़िल्टर, स्कीम, ब्रांड फ़िल्टर और विस्तृत खाता जानकारी।'
                  : 'Complete retailer dashboard, full order filters, brand filters, schemes & insights.'}
              </p>
            </button>
          </div>
        )}

        {modeFeedback && (
          <p className="text-xs font-semibold text-[#0F766E] dark:text-[#2DD4BF]">{modeFeedback}</p>
        )}
      </section>

      {/* Group 2: Language & Theme */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#0B1B34] dark:text-white flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
            <span>{isHi ? 'भाषा चुनें' : 'Display Language'}</span>
          </h2>
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { id: 'hi' as const, label: 'हिन्दी (Hindi)' },
              { id: 'en' as const, label: 'English' },
            ].map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => onSetLanguage(l.id)}
                className={`h-11 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                  language === l.id
                    ? 'bg-[#0B1B34] text-white border-[#0B1B34] dark:bg-[#1D4ED8] dark:border-[#1D4ED8]'
                    : 'border-[#CBD5E1] dark:border-[#243957] text-[#334155] dark:text-[#CBD5E1]'
                }`}
              >
                {language === l.id && <Check className="w-3.5 h-3.5" />}
                <span>{l.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#0B1B34] dark:text-white flex items-center gap-2">
            <Sun className="w-4 h-4 text-[#D97706]" />
            <span>{isHi ? 'थीम (लाइट / डार्क)' : 'Appearance Theme'}</span>
          </h2>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'LIGHT' as const, label: isHi ? 'लाइट' : 'Light', icon: <Sun className="w-3.5 h-3.5" /> },
              { id: 'DARK' as const, label: isHi ? 'डार्क' : 'Dark', icon: <Moon className="w-3.5 h-3.5" /> },
              { id: 'SYSTEM' as const, label: isHi ? 'ऑटो' : 'Auto', icon: <Monitor className="w-3.5 h-3.5" /> },
            ].map((th) => (
              <button
                key={th.id}
                type="button"
                onClick={() => onSetTheme(th.id)}
                className={`h-11 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                  themePreference === th.id
                    ? 'bg-[#0B1B34] text-white border-[#0B1B34] dark:bg-[#1D4ED8] dark:border-[#1D4ED8]'
                    : 'border-[#CBD5E1] dark:border-[#243957] text-[#334155] dark:text-[#CBD5E1]'
                }`}
              >
                {th.icon}
                <span>{th.label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Group 3: My Shop Profile, Address, Village/Area & KYC (Protected Fields Read-Only) */}
      <section className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm sm:text-base font-bold text-[#0B1B34] dark:text-white flex items-center gap-2">
            <Store className="w-4 h-4 text-[#0F9D8A]" />
            <span>{isHi ? 'मेरी दुकान प्रोफ़ाइल और KYC विवरण' : 'My Shop Profile & KYC Details'}</span>
          </h2>
          <button
            type="button"
            onClick={onOpenProfileEdit}
            className="h-9 px-3.5 rounded-xl bg-[#0B1B34] dark:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>{isHi ? 'प्रोफ़ाइल बदलाव अनुरोध' : 'Request Profile Edit'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#13233C]">
            <p className="text-[#64748B] dark:text-[#94A3B8]">{isHi ? 'दुकान का नाम' : 'Shop Name'}</p>
            <p className="font-bold text-[#0B1B34] dark:text-white mt-0.5">{retailer?.shopName || '—'}</p>
          </div>
          <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#13233C]">
            <p className="text-[#64748B] dark:text-[#94A3B8]">{isHi ? 'मालिक का नाम' : 'Owner Name'}</p>
            <p className="font-bold text-[#0B1B34] dark:text-white mt-0.5">{retailer?.ownerName || ownerName}</p>
          </div>
          <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#13233C]">
            <p className="text-[#64748B] dark:text-[#94A3B8] flex items-center gap-1">
              <Phone className="w-3 h-3" />
              <span>{isHi ? 'मोबाइल नंबर' : 'Mobile Number'}</span>
            </p>
            <p className="font-bold text-[#0B1B34] dark:text-white mt-0.5">{retailer?.phone || '—'}</p>
          </div>
          <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#13233C]">
            <p className="text-[#64748B] dark:text-[#94A3B8] flex items-center gap-1">
              <MapPin className="w-3 h-3" />
              <span>{isHi ? 'गाँव / क्षेत्र (एडमिन नियंत्रित)' : 'Village / Area (Admin Locked)'}</span>
            </p>
            <p className="font-bold text-[#0B1B34] dark:text-white mt-0.5">
              {retailer?.village || '—'}
              {retailer?.areaName ? ` · ${retailer.areaName}` : ''}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#13233C]">
            <p className="text-[#64748B] dark:text-[#94A3B8]">{isHi ? 'पता' : 'Shop Address'}</p>
            <p className="font-bold text-[#0B1B34] dark:text-white mt-0.5">{retailer?.address || '—'}</p>
          </div>
          <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#13233C]">
            <p className="text-[#64748B] dark:text-[#94A3B8]">{isHi ? 'KYC / अनुमोदन स्थिति' : 'KYC & Approval Status'}</p>
            <p className="font-bold text-[#0F766E] dark:text-[#2DD4BF] mt-0.5">
              {retailer?.status || 'APPROVED'}
              {retailer?.gstNumber ? ` · GST: ${retailer.gstNumber}` : ''}
            </p>
          </div>
        </div>
        <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
          {isHi
            ? 'गाँव/क्षेत्र, बकाया राशि और खाता स्थिति सुरक्षित फ़ील्ड हैं। अन्य प्रोफ़ाइल बदलाव एडमिन अनुमोदन के बाद लागू होते हैं।'
            : 'Village/Area, outstanding balance, and approval status are Admin-protected. Permitted profile updates go through Admin approval.'}
        </p>
      </section>

      {/* Group 4: Notification Preferences (Persisted in Backend DB) */}
      <section className="bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl p-4 sm:p-5 space-y-3">
        <h2 className="text-sm sm:text-base font-bold text-[#0B1B34] dark:text-white flex items-center gap-2">
          <Bell className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
          <span>{isHi ? 'नोटिफिकेशन प्राथमिकताएँ' : 'Notification Preferences'}</span>
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {(
            [
              { key: 'orders', hi: 'नए ऑर्डर अपडेट', en: 'Order Updates' },
              { key: 'packing', hi: 'पैकिंग स्थिति', en: 'Packing Status' },
              { key: 'billing', hi: 'बिल / इनवॉइस', en: 'Billing & Invoices' },
              { key: 'delivery', hi: 'डिलीवरी व OTP', en: 'Delivery & OTP' },
              { key: 'payments', hi: 'पेमेंट सत्यापन', en: 'Payment Alerts' },
              { key: 'schemes', hi: 'स्कीम और ऑफ़र', en: 'Schemes & Offers' },
              { key: 'notices', hi: 'ज़रूरी सूचनाएँ', en: 'Company Notices' },
              { key: 'complaints', hi: 'शिकायत अपडेट', en: 'Complaint Updates' },
            ] as const
          ).map((item) => {
            const on = effectivePrefs[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => void onUpdateNotifPrefs({ [item.key]: !on })}
                className={`p-3 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  on
                    ? 'border-[#0F9D8A]/40 bg-[#ECFDF5]/50 dark:bg-[#0F2F2A]/60'
                    : 'border-[#E2E8F0] dark:border-[#1E2F49]'
                }`}
              >
                <span className="text-xs font-semibold text-[#0B1B34] dark:text-white">
                  {isHi ? item.hi : item.en}
                </span>
                <span
                  className={`w-5 h-5 rounded-md flex items-center justify-center ${
                    on ? 'bg-[#0F9D8A] text-white' : 'bg-[#E2E8F0] dark:bg-[#1E2F49] text-transparent'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Group 5: Privacy, Support, Terms & Logout */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('permissions')}
          className="p-4 rounded-2xl bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] hover:border-[#0F9D8A] text-left flex items-center justify-between gap-2 cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <Shield className="w-5 h-5 text-[#0F9D8A]" />
            <div>
              <p className="text-xs font-bold text-[#0B1B34] dark:text-white">
                {isHi ? 'ऐप अनुमतियाँ व गोपनीयता' : 'Permissions & Privacy'}
              </p>
              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                {isHi ? 'कैमरा, फ़ोटो, लोकेशन' : 'Camera, Photos, GPS'}
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-[#94A3B8]" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('complaints')}
          className="p-4 rounded-2xl bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] hover:border-[#1D4ED8] text-left flex items-center justify-between gap-2 cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <MessageSquare className="w-5 h-5 text-[#1D4ED8] dark:text-[#60A5FA]" />
            <div>
              <p className="text-xs font-bold text-[#0B1B34] dark:text-white">
                {isHi ? 'सहायता और संपर्क' : 'Help & Support'}
              </p>
              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                {contactSettings.callButtonNumber || contactSettings.companyPhone || 'Monika Office'}
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-[#94A3B8]" />
        </button>

        <button
          type="button"
          onClick={() => setShowTermsModal(true)}
          className="p-4 rounded-2xl bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] hover:border-[#1D4ED8] text-left flex items-center justify-between gap-2 cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <BookOpen className="w-5 h-5 text-[#475569] dark:text-[#CBD5E1]" />
            <div>
              <p className="text-xs font-bold text-[#0B1B34] dark:text-white">
                {isHi ? 'नियम और शर्तें' : 'Terms & Conditions'}
              </p>
              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                {activeTerms?.versionNumber || 'Official Policy'}
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-[#94A3B8]" />
        </button>

        <button
          type="button"
          onClick={onLogout}
          className="p-4 rounded-2xl bg-white dark:bg-[#0F1D32] border border-[#FCA5A5]/60 dark:border-[#7F1D1D] hover:bg-[#FEF2F2] dark:hover:bg-[#3B1219] text-left flex items-center justify-between gap-2 cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <LogOut className="w-5 h-5 text-[#DC2626]" />
            <div>
              <p className="text-xs font-bold text-[#DC2626] dark:text-[#FCA5A5]">
                {isHi ? 'लॉगआउट' : 'Logout'}
              </p>
              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                {isHi ? 'सुरक्षित बाहर निकलें' : 'Sign out safely'}
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-[#DC2626]" />
        </button>
      </section>

      {/* Terms Modal */}
      {showTermsModal && (
        <div className="fixed inset-0 z-50 bg-[#07111F]/65 flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[82vh] bg-white dark:bg-[#0F1D32] border border-[#E2E8F0] dark:border-[#1E2F49] rounded-2xl flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-[#1E2F49] flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0B1B34] dark:text-white">
                {activeTerms?.title || (isHi ? 'नियम और शर्तें — मोनिका इंडस्ट्रीज' : 'Terms & Conditions — Monika Industries')}
              </h3>
              <button
                type="button"
                onClick={() => setShowTermsModal(false)}
                className="text-xs font-semibold text-[#1D4ED8] cursor-pointer"
              >
                {isHi ? 'बंद करें' : 'Close'}
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-2.5 text-xs text-[#334155] dark:text-[#CBD5E1] leading-relaxed">
              {activeTerms?.content ? (
                <p className="whitespace-pre-line">{activeTerms.content}</p>
              ) : (
                (companySettings.termsAndConditions || []).map((line, i) => (
                  <p key={i}>
                    {i + 1}. {line}
                  </p>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React from 'react';
import {
  Home,
  LayoutGrid,
  Package,
  CreditCard,
  Menu,
  Bell,
  Sun,
  Moon,
  ShoppingCart,
  Camera,
  RotateCcw,
  Settings,
  Sparkles,
  LogOut,
  Headphones,
} from 'lucide-react';
import type { ShopkeeperTab } from './shopkeeperNavTypes';
import { getShopInitials } from './shopkeeperNavTypes';

interface ShopkeeperShellProps {
  activeTab: ShopkeeperTab;
  onSelectTab: (tab: ShopkeeperTab) => void;
  shopName: string;
  ownerName: string;
  village: string;
  shopPhotoUrl?: string;
  language: 'hi' | 'en';
  onToggleLanguage: () => void;
  resolvedThemeMode: 'LIGHT' | 'DARK';
  onToggleTheme: () => void;
  isEasyMode: boolean;
  easyModeAvailable: boolean;
  unreadNotifications: number;
  cartItemCount: number;
  pendingOrdersCount: number;
  onOpenCart: () => void;
  onOpenPhotoOrder: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export const ShopkeeperShell: React.FC<ShopkeeperShellProps> = ({
  activeTab,
  onSelectTab,
  shopName,
  ownerName,
  village,
  shopPhotoUrl,
  language,
  onToggleLanguage,
  resolvedThemeMode,
  onToggleTheme,
  isEasyMode,
  easyModeAvailable,
  unreadNotifications,
  cartItemCount,
  pendingOrdersCount,
  onOpenCart,
  onOpenPhotoOrder,
  onLogout,
  children,
}) => {
  const isHi = language === 'hi';

  const desktopPrimaryNav: Array<{
    id: ShopkeeperTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = isEasyMode
    ? [
        { id: 'home', label: isHi ? 'होम' : 'Home', icon: <Home className="w-4 h-4" /> },
        { id: 'catalogue', label: isHi ? 'नया ऑर्डर' : 'Order Stock', icon: <LayoutGrid className="w-4 h-4" /> },
        {
          id: 'orders',
          label: isHi ? 'मेरे ऑर्डर' : 'My Orders',
          icon: <Package className="w-4 h-4" />,
          badge: pendingOrdersCount > 0 ? pendingOrdersCount : undefined,
        },
        { id: 'payments', label: isHi ? 'पेमेंट' : 'Payments', icon: <CreditCard className="w-4 h-4" /> },
        { id: 'more', label: isHi ? 'अन्य विकल्प' : 'More', icon: <Menu className="w-4 h-4" /> },
      ]
    : [
        { id: 'home', label: isHi ? 'होम' : 'Home', icon: <Home className="w-4 h-4" /> },
        { id: 'catalogue', label: isHi ? 'कैटलॉग' : 'Products', icon: <LayoutGrid className="w-4 h-4" /> },
        {
          id: 'orders',
          label: isHi ? 'मेरे ऑर्डर' : 'My Orders',
          icon: <Package className="w-4 h-4" />,
          badge: pendingOrdersCount > 0 ? pendingOrdersCount : undefined,
        },
        { id: 'payments', label: isHi ? 'पेमेंट' : 'Payments', icon: <CreditCard className="w-4 h-4" /> },
        { id: 'repeat_order', label: isHi ? 'रिपीट ऑर्डर' : 'Repeat Order', icon: <RotateCcw className="w-4 h-4" /> },
        { id: 'complaints', label: isHi ? 'सहायता' : 'Support', icon: <Headphones className="w-4 h-4" /> },
        { id: 'more', label: isHi ? 'अन्य' : 'Account', icon: <Menu className="w-4 h-4" /> },
      ];

  // Strictly 5 primary bottom destinations on mobile (Dark Chocolate + Champagne Gold active state)
  const mobileBottomNav: Array<{
    id: ShopkeeperTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
    isActive: boolean;
  }> = [
    {
      id: 'home',
      label: isHi ? 'होम' : 'Home',
      icon: <Home className="w-5 h-5" />,
      isActive: activeTab === 'home',
    },
    {
      id: 'catalogue',
      label: isHi ? (isEasyMode ? 'ऑर्डर करें' : 'उत्पाद') : isEasyMode ? 'Order' : 'Products',
      icon: <LayoutGrid className="w-5 h-5" />,
      isActive: activeTab === 'catalogue',
    },
    {
      id: 'orders',
      label: isHi ? 'ऑर्डर' : 'Orders',
      icon: <Package className="w-5 h-5" />,
      badge: pendingOrdersCount > 0 ? pendingOrdersCount : undefined,
      isActive: activeTab === 'orders' || activeTab === 'image_orders' || activeTab === 'repeat_order',
    },
    {
      id: 'payments',
      label: isHi ? 'पेमेंट' : 'Payments',
      icon: <CreditCard className="w-5 h-5" />,
      isActive: activeTab === 'payments',
    },
    {
      id: 'more',
      label: isHi ? 'खाता' : 'Account',
      icon: <Menu className="w-5 h-5" />,
      badge: unreadNotifications > 0 ? unreadNotifications : undefined,
      isActive:
        activeTab === 'more' ||
        activeTab === 'settings' ||
        activeTab === 'notifications' ||
        activeTab === 'schemes' ||
        activeTab === 'complaints' ||
        activeTab === 'invoices' ||
        activeTab === 'permissions' ||
        activeTab === 'offline',
    },
  ];

  const isNavItemActive = (id: ShopkeeperTab) => {
    if (id === 'more') {
      return (
        activeTab === 'more' ||
        activeTab === 'settings' ||
        activeTab === 'notifications' ||
        activeTab === 'schemes' ||
        activeTab === 'invoices' ||
        activeTab === 'permissions' ||
        activeTab === 'offline' ||
        (isEasyMode && (activeTab === 'complaints' || activeTab === 'repeat_order'))
      );
    }
    if (id === 'orders') {
      return activeTab === 'orders' || activeTab === 'image_orders';
    }
    return activeTab === id;
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F1E8] dark:bg-[#1A120E] text-[#29221E] dark:text-[#F6F1E8] transition-colors">
      {/* Compact Sticky Dark Chocolate Luxury Header */}
      <header className="sticky top-0 z-40 h-14 lg:h-16 bg-[#3B241B] dark:bg-[#291810] text-[#F6F1E8] border-b border-[#C9A06A]/30 shadow-sm">
        <div className="max-w-[1440px] h-full mx-auto px-3 sm:px-5 lg:px-8 flex items-center justify-between gap-3">
          {/* Brand Identity */}
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
          >
            <img
              src="/icon.svg"
              alt="Monika Industries"
              className="w-8 h-8 lg:w-9 lg:h-9 rounded-lg shrink-0 object-contain border border-[#C9A06A]/45 bg-[#291810] p-0.5"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-editorial text-sm lg:text-[15px] font-semibold tracking-tight text-[#F6F1E8] truncate">
                  MONIKA INDUSTRIES
                </span>
                {easyModeAvailable && isEasyMode && (
                  <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-[#E5C493]">
                    <Sparkles className="w-3 h-3 text-[#C9A06A]" />
                    {isHi ? 'सरल मोड' : 'Easy Mode'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#E8D5BD] truncate">
                {shopName || ownerName}
                {village ? ` · ${village}` : ''}
              </p>
            </div>
          </button>

          {/* Desktop Center Navigation Links */}
          <nav className="hidden lg:flex items-center gap-1" aria-label="Shopkeeper Navigation">
            {desktopPrimaryNav.map((item) => {
              const active = isNavItemActive(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative px-3.5 py-2 rounded-lg text-[13px] font-semibold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#C9A06A] text-[#291810] shadow-xs'
                      : 'text-[#F6F1E8]/85 hover:bg-white/10 hover:text-[#E5C493]'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`text-[10px] font-bold min-w-[18px] h-[18px] px-1 rounded-full inline-flex items-center justify-center ${
                        active
                          ? 'bg-[#291810] text-[#E5C493]'
                          : 'bg-[#C9A06A]/25 text-[#E5C493]'
                      }`}
                    >
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Utilities */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Desktop Quick Photo Order Button */}
            <button
              type="button"
              onClick={onOpenPhotoOrder}
              className="hidden xl:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#C9A06A]/45 text-xs font-semibold text-[#F6F1E8] hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
              title={isHi ? 'पर्ची फोटो से ऑर्डर' : 'Upload Order Image'}
            >
              <Camera className="w-3.5 h-3.5 text-[#C9A06A]" />
              <span>{isHi ? 'फोटो ऑर्डर' : 'Photo Order'}</span>
            </button>

            {/* Cart Button */}
            <button
              type="button"
              onClick={onOpenCart}
              aria-label={isHi ? 'ऑर्डर कार्ट खोलें' : 'Open Order Cart'}
              className={`relative min-w-[40px] h-10 px-2.5 rounded-lg inline-flex items-center justify-center gap-1.5 text-xs font-bold transition-colors cursor-pointer ${
                cartItemCount > 0
                  ? 'bg-[#C9A06A] text-[#291810] hover:bg-[#E5C493]'
                  : 'text-[#E8D5BD] hover:bg-white/10 hover:text-white'
              }`}
            >
              <ShoppingCart className="w-4 h-4" />
              {cartItemCount > 0 && (
                <span className="font-bold tabular-nums">{cartItemCount}</span>
              )}
            </button>

            {/* Notifications Bell */}
            <button
              type="button"
              onClick={() => onSelectTab('notifications')}
              aria-label={isHi ? 'सूचनाएँ' : 'Notifications'}
              className={`relative w-10 h-10 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer ${
                activeTab === 'notifications'
                  ? 'bg-[#C9A06A]/25 text-[#E5C493]'
                  : 'text-[#E8D5BD] hover:bg-white/10 hover:text-white'
              }`}
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#C9A06A] text-[#291810] text-[10px] font-bold flex items-center justify-center">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>

            {/* Language Toggle */}
            <button
              type="button"
              onClick={onToggleLanguage}
              className="h-10 px-2.5 rounded-lg text-xs font-bold text-[#E8D5BD] hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              title={isHi ? 'Switch to English' : 'हिन्दी में बदलें'}
            >
              {isHi ? 'EN' : 'हिं'}
            </button>

            {/* Compact Theme Toggle */}
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={resolvedThemeMode === 'DARK' ? 'Light Mode' : 'Dark Mode'}
              className="w-10 h-10 rounded-lg inline-flex items-center justify-center text-[#E8D5BD] hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              {resolvedThemeMode === 'DARK' ? <Sun className="w-4 h-4 text-[#E5C493]" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Desktop Settings & Profile Avatar */}
            <button
              type="button"
              onClick={() => onSelectTab('settings')}
              className="hidden sm:inline-flex items-center gap-2 pl-1 pr-2.5 h-10 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              title={isHi ? 'प्रोफ़ाइल और सेटिंग्स' : 'Shop Profile & Settings'}
            >
              {shopPhotoUrl ? (
                <img
                  src={shopPhotoUrl}
                  alt={shopName}
                  className="w-7 h-7 rounded-full object-cover border border-[#C9A06A]/50"
                />
              ) : (
                <span className="w-7 h-7 rounded-full bg-[#C9A06A] text-[#291810] text-[11px] font-bold flex items-center justify-center">
                  {getShopInitials(shopName, ownerName)}
                </span>
              )}
              <Settings className="w-3.5 h-3.5 text-[#E8D5BD] hidden md:block" />
            </button>

            {/* Desktop Logout */}
            <button
              type="button"
              onClick={onLogout}
              aria-label={isHi ? 'लॉगआउट' : 'Logout'}
              title={isHi ? 'लॉगआउट' : 'Logout'}
              className="hidden lg:inline-flex w-10 h-10 rounded-lg items-center justify-center text-[#E8D5BD] hover:text-white hover:bg-rose-500/20 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-8 pt-4 sm:pt-6 pb-24 lg:pb-10 min-w-0">
        {children}
      </main>

      {/* Subtle Dark Chocolate Desktop Footer */}
      <footer className="hidden lg:block border-t border-[#C9A06A]/25 bg-[#291810] py-4 px-8 text-xs text-[#E8D5BD]">
        <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-4">
          <span>
            <strong className="font-editorial text-[#F6F1E8] font-semibold">MONIKA INDUSTRIES</strong> ·{' '}
            {isHi
              ? 'सोजत सिटी, राजस्थान · अधिकृत FMCG रिटेलर पोर्टल'
              : 'Sojat City, Rajasthan · Official FMCG Retailer Portal'}
          </span>
          <span className="text-[#E5C493]">
            {isHi
              ? 'सुरक्षित ऑर्डर, लाइव ट्रैकिंग और सत्यापित खाते'
              : 'Verified Ordering, Live Tracking & Official Ledger'}
          </span>
        </div>
      </footer>

      {/* Mobile Fixed 5-Tab Dark Chocolate Bottom Navigation (≥44px touch targets, Champagne Gold active state) */}
      <nav
        aria-label="Mobile Shopkeeper Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-[62px] bg-[#291810]/98 backdrop-blur-md border-t border-[#C9A06A]/35 px-1 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-full max-w-lg mx-auto">
          {mobileBottomNav.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[11px] font-semibold transition-colors cursor-pointer ${
                item.isActive
                  ? 'text-[#E5C493]'
                  : 'text-[#F6F1E8]/70 hover:text-[#F6F1E8]'
              }`}
            >
              {item.isActive && (
                <span className="absolute top-0 left-1/2 -translate-x-1/2 w-9 h-[2.5px] rounded-b-full bg-[#C9A06A]" />
              )}
              <span className="relative" style={{ color: item.isActive ? '#C9A06A' : undefined }}>
                {item.icon}
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#C9A06A] text-[#291810] text-[9px] font-bold flex items-center justify-center">
                    {item.badge > 9 ? '9+' : item.badge}
                  </span>
                )}
              </span>
              <span className="truncate max-w-full px-1">{item.label}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
};

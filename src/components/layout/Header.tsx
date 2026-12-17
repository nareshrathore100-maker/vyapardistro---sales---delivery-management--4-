import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldAlert,
  Building2,
  Briefcase,
  Truck,
  Bell,
  Tag,
  RotateCcw,
  LogOut,
  ChevronDown,
  FileText,
  Store,
  KeyRound,
  Package,
  Search,
  UserCheck,
  Globe,
  Sun,
  Moon,
  Monitor,
  HelpCircle,
  MessageSquare,
  ShieldCheck,
  BookOpen,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { UserRole } from '../../types';
import { generateFeaturesPdf } from '../../utils/generateFeaturesPdf';
import { SafeImage } from '../common/SafeImage';
import { CatalogueViewerModal } from '../common/CatalogueViewerModal';
import { ForcePasswordChangeModal } from '../auth/ForcePasswordChangeModal';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { PWAInstallButton } from '../../pwa/PWAInstallButton';
import { LanguageIconMenu, ThemeIconMenu } from '../common/HeaderUtilityControls';
import { AppPermissionsPrivacyPanel } from '../common/AppPermissionsPrivacyPanel';
import { t, tx } from '../../utils/i18n';

interface HeaderProps {
  onOpenLogin: () => void;
  onOpenNotifications: () => void;
  onOpenSchemes: () => void;
  onOpenGlobalSearch: () => void;
  activeView: string;
  setActiveView: (view: string) => void;
}

export const Header: React.FC<HeaderProps> = ({
  onOpenNotifications,
  onOpenSchemes,
  onOpenGlobalSearch,
  activeView,
  setActiveView,
}) => {
  const {
    currentUser,
    impersonationSession,
    switchRole,
    chatUnreadCount,
    unreadNotifCount,
    schemes,
    resetDemoData,
    logout,
    language,
    setLanguage,
    companySettings,
    cataloguePdfs,
    themePreference,
    setUserThemePreference,
  } = useApp();
  const [showRoleMenu, setShowRoleMenu] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showCatalogueModal, setShowCatalogueModal] = useState(false);
  const [confirmResetModal, setConfirmResetModal] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [permissionsModalOpen, setPermissionsModalOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showRoleMenu) return;
    const onOutside = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowRoleMenu(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowRoleMenu(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [showRoleMenu]);

  const isHindi = language === 'hi';
  const activeSchemesCount = schemes.filter((s) => s.isActive).length;

  const roleMeta: Record<UserRole, { label: string; hindi: string; icon: React.ComponentType<{ className?: string }> }> = {
    ADMIN: { label: t('en', 'roles.ADMIN'), hindi: t('hi', 'roles.ADMIN'), icon: ShieldAlert },
    BILLER: { label: t('en', 'roles.BILLER'), hindi: t('hi', 'roles.BILLER'), icon: Building2 },
    PACKER: { label: t('en', 'roles.PACKER'), hindi: t('hi', 'roles.PACKER'), icon: Package },
    SALESMAN: { label: t('en', 'roles.SALESMAN'), hindi: t('hi', 'roles.SALESMAN'), icon: Briefcase },
    DELIVERY_BOY: { label: t('en', 'roles.DELIVERY_BOY'), hindi: t('hi', 'roles.DELIVERY_BOY'), icon: Truck },
    DESIGN_MANAGER: { label: t('en', 'roles.DESIGN_MANAGER'), hindi: t('hi', 'roles.DESIGN_MANAGER'), icon: Building2 },
    CUSTOM_EMPLOYEE: { label: t('en', 'roles.CUSTOM_EMPLOYEE'), hindi: t('hi', 'roles.CUSTOM_EMPLOYEE'), icon: UserCheck },
    RETAILER: { label: t('en', 'roles.RETAILER'), hindi: t('hi', 'roles.RETAILER'), icon: Store },
  };

  const defaultDeskForRole = (r: UserRole): string => {
    if (r === 'ADMIN') return 'admin';
    if (r === 'BILLER') return 'biller';
    if (r === 'SALESMAN') return 'salesman';
    if (r === 'DELIVERY_BOY') return 'delivery';
    if (r === 'PACKER') return 'packer';
    if (r === 'DESIGN_MANAGER') return 'design_manager';
    if (r === 'RETAILER') return 'retailer';
    return 'staff_portal';
  };

  const isStaffMember = currentUser.role !== 'RETAILER';
  const showReturnToAdmin =
    Boolean(impersonationSession) &&
    impersonationSession?.originalRole === 'ADMIN' &&
    currentUser.role !== 'ADMIN';

  return (
    <>
      <header
        data-role={currentUser.role}
        className="mi-app-header sticky top-0 z-40 bg-[var(--erp-surface)]/95 backdrop-blur-md text-[var(--erp-text)] pt-[env(safe-area-inset-top)] border-b border-[var(--erp-border)]"
      >
        <div className="max-w-[1680px] mx-auto px-3 sm:px-5 lg:px-6 h-14 flex items-center justify-between gap-2 sm:gap-4">
          {/* Brand Lockup */}
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/icon.svg"
              alt="Monika Industries Logo"
              className="w-8 h-8 rounded-lg object-cover border border-[var(--erp-border)] bg-[#0f172a] shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight text-[var(--erp-text)] leading-none truncate whitespace-nowrap">
                  {companySettings.companyName || 'Monika Industries'}
                </span>
              </div>
              <p className="text-[11px] text-[var(--erp-muted)] mt-0.5 truncate">
                {isHindi ? roleMeta[currentUser.role]?.hindi : roleMeta[currentUser.role]?.label}
              </p>
            </div>
          </div>

          {/* Center Global Quick Search */}
          <button
            type="button"
            onClick={onOpenGlobalSearch}
            className="hidden md:flex items-center justify-between gap-4 px-3.5 h-9 w-64 lg:w-80 rounded-xl bg-[var(--erp-surface-2)] hover:border-[var(--erp-role-accent)] border border-[var(--erp-border)] text-xs text-[var(--erp-muted)] transition cursor-pointer"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="w-3.5 h-3.5 text-[var(--erp-role-accent)] shrink-0" />
              <span className="truncate">{t(language, 'common.searchPlaceholder')}</span>
            </span>
            <kbd className="px-1.5 py-0.5 rounded bg-[var(--erp-surface)] text-[10px] font-mono text-[var(--erp-muted)] border border-[var(--erp-border)]">
              Ctrl K
            </kbd>
          </button>

          {/* Right Action Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenGlobalSearch}
              className="md:hidden w-9 h-9 rounded-lg bg-[var(--erp-surface-2)] border border-[var(--erp-border)] text-[var(--erp-text)] cursor-pointer flex items-center justify-center"
              title={isHindi ? 'खोजें' : 'Search'}
              aria-label="Quick search"
            >
              <Search className="w-4 h-4 text-[var(--erp-role-accent)]" />
            </button>

            <div className="hidden xl:flex items-center">
              <PWAInstallButton compact />
            </div>

            {showReturnToAdmin && (
              <button
                type="button"
                onClick={async () => {
                  await switchRole('ADMIN');
                }}
                className="px-2.5 sm:px-3 h-9 rounded-lg bg-[var(--erp-role-accent)] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition hover:opacity-90"
                title={t(language, 'common.returnToAdmin')}
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">{t(language, 'common.returnToAdmin')}</span>
                <span className="sm:hidden">Admin</span>
              </button>
            )}

            {isStaffMember && (
              <button
                type="button"
                onClick={() =>
                  setActiveView(activeView === 'team_chat' ? defaultDeskForRole(currentUser.role) : 'team_chat')
                }
                className={`relative px-2.5 h-9 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition ${
                  activeView === 'team_chat'
                    ? 'bg-[var(--erp-role-accent)] text-white border-[var(--erp-role-accent)]'
                    : 'bg-[var(--erp-surface)] border-[var(--erp-border)] text-[var(--erp-text)] hover:bg-[var(--erp-surface-2)]'
                }`}
                title="Monika Team Chat"
              >
                <MessageSquare
                  className={`w-4 h-4 shrink-0 ${activeView === 'team_chat' ? 'text-white' : 'text-[var(--erp-role-accent)]'}`}
                />
                <span className="hidden lg:inline">
                  {activeView === 'team_chat'
                    ? isHindi
                      ? 'डेस्क पर लौटें'
                      : 'Back to Desk'
                    : isHindi
                    ? 'टीम चैट'
                    : 'Team Chat'}
                </span>
                {chatUnreadCount > 0 && (
                  <span className="min-w-[18px] h-4 px-1 rounded-md bg-[var(--erp-danger)] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {chatUnreadCount}
                  </span>
                )}
              </button>
            )}

            {isStaffMember && currentUser.role !== 'ADMIN' && (
              <button
                type="button"
                onClick={() =>
                  setActiveView(activeView === 'staff_portal' ? defaultDeskForRole(currentUser.role) : 'staff_portal')
                }
                className={`hidden sm:flex px-2.5 h-9 rounded-lg border text-xs font-semibold items-center gap-1.5 cursor-pointer whitespace-nowrap transition ${
                  activeView === 'staff_portal'
                    ? 'bg-[var(--erp-role-accent)] text-white border-[var(--erp-role-accent)]'
                    : 'bg-[var(--erp-surface)] border-[var(--erp-border)] text-[var(--erp-text)] hover:bg-[var(--erp-surface-2)]'
                }`}
              >
                <UserCheck
                  className={`w-3.5 h-3.5 ${activeView === 'staff_portal' ? 'text-white' : 'text-[var(--erp-role-accent)]'}`}
                />
                <span>
                  {activeView === 'staff_portal'
                    ? t(language, 'common.backToWorkDesk')
                    : t(language, 'common.myHrSalary')}
                </span>
              </button>
            )}

            {/* Compact Language & Theme Icon Controls */}
            <LanguageIconMenu tone="surface" />
            <ThemeIconMenu tone="surface" />

            {currentUser.role !== 'RETAILER' && (
              <button
                type="button"
                onClick={onOpenSchemes}
                className="hidden sm:flex px-2.5 h-9 rounded-lg bg-[var(--erp-surface)] border border-[var(--erp-border)] hover:border-[var(--erp-role-accent)] text-[var(--erp-text)] text-xs font-semibold items-center gap-1.5 cursor-pointer whitespace-nowrap transition"
              >
                <Tag className="w-3.5 h-3.5 text-[var(--erp-gold)]" />
                <span className="hidden lg:inline">{isHindi ? 'स्कीम्स' : 'Schemes'}</span>
                <span className="tabular-nums text-[11px] font-mono text-[var(--erp-muted)]">
                  {activeSchemesCount}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowHelpModal(true)}
              className="hidden lg:flex w-9 h-9 rounded-lg bg-[var(--erp-surface)] hover:bg-[var(--erp-surface-2)] border border-[var(--erp-border)] text-[var(--erp-muted)] hover:text-[var(--erp-text)] cursor-pointer items-center justify-center transition"
              title={isHindi ? 'सहायता और गाइड' : 'Help & Support'}
              aria-label="Help & Support"
            >
              <HelpCircle className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenNotifications}
              className="relative w-9 h-9 rounded-lg bg-[var(--erp-surface)] hover:bg-[var(--erp-surface-2)] border border-[var(--erp-border)] text-[var(--erp-text)] cursor-pointer flex items-center justify-center transition"
              title={isHindi ? 'सूचनाएँ' : 'Notifications'}
              aria-label="Open notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[17px] h-4 px-1 rounded-full bg-[var(--erp-danger)] text-white text-[10px] font-bold flex items-center justify-center tabular-nums shadow-xs">
                  {unreadNotifCount}
                </span>
              )}
            </button>

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setShowRoleMenu((prev) => !prev)}
                className="flex items-center gap-1.5 sm:gap-2 p-1 pr-2 h-9 rounded-lg bg-[var(--erp-surface)] hover:bg-[var(--erp-surface-2)] border border-[var(--erp-border)] text-left cursor-pointer transition"
                aria-expanded={showRoleMenu}
                aria-label="User profile and quick actions"
              >
                <SafeImage
                  src={currentUser.avatar}
                  alt={currentUser.name}
                  fallbackText={currentUser.name}
                  className="w-7 h-7 rounded-md object-cover border border-[var(--erp-border)]"
                />
                <div className="hidden md:block">
                  <p className="text-xs font-semibold leading-none text-[var(--erp-text)] truncate max-w-[104px]">
                    {currentUser.name.split(' ')[0]}
                  </p>
                  <p className="text-[10px] text-[var(--erp-muted)] mt-0.5 truncate max-w-[104px]">
                    {isHindi ? roleMeta[currentUser.role]?.hindi : roleMeta[currentUser.role]?.label}
                  </p>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-[var(--erp-muted)]" />
              </button>

              {showRoleMenu && (
                <div className="absolute right-0 mt-2 w-72 max-w-[90vw] rounded-xl bg-[var(--erp-surface)] text-[var(--erp-text)] shadow-xl border border-[var(--erp-border)] p-2 z-50 mi-animate-in">
                  <div className="px-3 py-2.5 border-b border-[var(--erp-border)]">
                    <p className="text-xs font-bold text-[var(--erp-text)] truncate">{currentUser.name}</p>
                    <p className="text-[11px] text-[var(--erp-muted)] truncate mt-0.5">
                      {currentUser.username || currentUser.phone} · {roleMeta[currentUser.role]?.label}
                    </p>
                  </div>

                  {/* Theme 3-Mode Quick Selector */}
                  <div className="px-2 pt-2 pb-2 space-y-2 border-b border-[var(--erp-border)]">
                    <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[var(--erp-surface-2)] border border-[var(--erp-border)]">
                      {([
                        { key: 'LIGHT', label: t(language, 'theme.light'), icon: Sun },
                        { key: 'DARK', label: t(language, 'theme.dark'), icon: Moon },
                        { key: 'SYSTEM', label: isHindi ? 'ऑटो' : 'Auto', icon: Monitor },
                      ] as const).map((opt) => {
                        const Icon = opt.icon;
                        const active = themePreference === opt.key;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => setUserThemePreference(opt.key)}
                            className={`px-2 py-1.5 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer transition ${
                              active
                                ? 'bg-[var(--erp-role-accent)] text-white shadow-xs'
                                : 'text-[var(--erp-muted)] hover:text-[var(--erp-text)]'
                            }`}
                          >
                            <Icon className="w-3 h-3 shrink-0" />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Mobile-only Language + Install controls */}
                    <div className="sm:hidden space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[var(--erp-muted)] flex items-center gap-1.5">
                          <Globe className="w-3.5 h-3.5" /> {t(language, 'common.language')}
                        </span>
                        <div className="flex items-center bg-[var(--erp-surface-2)] rounded-lg p-0.5 border border-[var(--erp-border)] text-xs">
                          <button
                            type="button"
                            onClick={() => setLanguage('hi')}
                            className={`px-2.5 py-1 rounded-md font-bold text-[11px] cursor-pointer ${
                              language === 'hi' ? 'bg-[var(--erp-role-accent)] text-white' : 'text-[var(--erp-muted)]'
                            }`}
                          >
                            हिन्दी
                          </button>
                          <button
                            type="button"
                            onClick={() => setLanguage('en')}
                            className={`px-2.5 py-1 rounded-md font-bold text-[11px] cursor-pointer ${
                              language === 'en' ? 'bg-[var(--erp-role-accent)] text-white' : 'text-[var(--erp-muted)]'
                            }`}
                          >
                            EN
                          </button>
                        </div>
                      </div>
                      <PWAInstallButton className="w-full flex items-center justify-center gap-2 rounded-lg bg-[var(--erp-role-accent)] text-white font-semibold text-xs py-2.5 min-h-[40px]" />
                    </div>
                  </div>

                  <div className="pt-1.5 space-y-1">
                    {isStaffMember && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowRoleMenu(false);
                          setActiveView(
                            activeView === 'staff_portal' ? defaultDeskForRole(currentUser.role) : 'staff_portal'
                          );
                        }}
                        className="w-full px-3 py-2 min-h-[40px] rounded-lg text-left text-xs font-medium text-[var(--erp-text)] hover:bg-[var(--erp-surface-2)] flex items-center gap-2 cursor-pointer"
                      >
                        <UserCheck className="w-3.5 h-3.5 text-[var(--erp-role-accent)]" />
                        <span>
                          {activeView === 'staff_portal'
                            ? t(language, 'common.backToWorkDesk')
                            : t(language, 'common.myHrSalary')}
                        </span>
                      </button>
                    )}

                    {currentUser.role !== 'RETAILER' && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowRoleMenu(false);
                          onOpenSchemes();
                        }}
                        className="sm:hidden w-full px-3 py-2 min-h-[40px] rounded-lg text-left text-xs font-medium text-[var(--erp-text)] hover:bg-[var(--erp-surface-2)] flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <Tag className="w-3.5 h-3.5 text-[var(--erp-gold)]" />
                          <span>{isHindi ? 'ट्रेड स्कीम्स' : 'Trade Schemes'}</span>
                        </span>
                        <span className="font-mono font-semibold text-[11px] tabular-nums">{activeSchemesCount}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setShowRoleMenu(false);
                        setShowHelpModal(true);
                      }}
                      className="w-full px-3 py-2 min-h-[40px] rounded-lg text-left text-xs font-medium text-[var(--erp-text)] hover:bg-[var(--erp-surface-2)] flex items-center gap-2 cursor-pointer"
                    >
                      <HelpCircle className="w-3.5 h-3.5 text-[var(--erp-role-accent)]" />
                      <span>{isHindi ? 'सहायता और सपोर्ट' : 'Help & Support'}</span>
                    </button>

                    {currentUser.role === 'RETAILER' || currentUser.role === 'SALESMAN' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setShowRoleMenu(false);
                          setShowCatalogueModal(true);
                        }}
                        className="w-full px-3 py-2 min-h-[40px] rounded-lg text-left text-xs font-medium text-[var(--erp-text)] hover:bg-[var(--erp-surface-2)] flex items-center gap-2 cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5 text-[var(--erp-role-accent)]" />
                        <span>{t(language, 'common.catalogue')}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setShowRoleMenu(false);
                          generateFeaturesPdf();
                        }}
                        className="w-full px-3 py-2 min-h-[40px] rounded-lg text-left text-xs font-medium text-[var(--erp-text)] hover:bg-[var(--erp-surface-2)] flex items-center gap-2 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5 text-[var(--erp-success)]" />
                        <span>{t(language, 'common.featuresPdf')}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setShowRoleMenu(false);
                        setPermissionsModalOpen(true);
                      }}
                      className="w-full px-3 py-2 min-h-[40px] rounded-lg text-left text-xs font-medium text-[var(--erp-text)] hover:bg-[var(--erp-surface-2)] flex items-center gap-2 cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-[var(--erp-role-accent)]" />
                      <span>{isHindi ? 'ऐप अनुमतियाँ और गोपनीयता' : 'App Permissions & Privacy'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowRoleMenu(false);
                        setPasswordModalOpen(true);
                      }}
                      className="w-full px-3 py-2 min-h-[40px] rounded-lg text-left text-xs font-medium text-[var(--erp-text)] hover:bg-[var(--erp-surface-2)] flex items-center gap-2 cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-[var(--erp-role-accent)]" />
                      <span>{isHindi ? 'पासवर्ड बदलें' : 'Change Password'}</span>
                    </button>

                    {/* Unified Admin factory reset with confirmation dialog */}
                    {currentUser.role === 'ADMIN' && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowRoleMenu(false);
                          setConfirmResetModal(true);
                        }}
                        className="w-full px-3 py-2 min-h-[40px] rounded-lg text-left text-xs font-medium text-[var(--erp-warning)] hover:bg-amber-500/10 flex items-center gap-2 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{isHindi ? 'डेटाबेस फैक्टरी रीसेट' : 'Reset Demo DB'}</span>
                      </button>
                    )}

                    <div className="my-1 border-t border-[var(--erp-border)]" />

                    <button
                      type="button"
                      onClick={() => {
                        setShowRoleMenu(false);
                        logout();
                      }}
                      className="w-full px-3 py-2 min-h-[40px] rounded-lg text-left text-xs font-semibold text-[var(--erp-danger)] hover:bg-rose-500/10 flex items-center gap-2 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{isHindi ? 'लॉगआउट' : 'Sign Out'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {showHelpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl bg-[var(--erp-surface)] border border-[var(--erp-border)] shadow-2xl overflow-hidden text-xs mi-animate-in">
            <div className="px-5 py-4 border-b border-[var(--erp-border)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[var(--erp-role-soft)] text-[var(--erp-role-accent)] flex items-center justify-center">
                  <HelpCircle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-[var(--erp-text)]">
                    {isHindi ? 'मोनिका इंडस्ट्रीज सहायता केंद्र' : 'Monika Industries Support'}
                  </h3>
                  <p className="text-[11px] text-[var(--erp-muted)]">Sojat City, Pali (Rajasthan)</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="px-2.5 py-1.5 rounded-lg bg-[var(--erp-surface-2)] text-[var(--erp-text)] border border-[var(--erp-border)] font-semibold cursor-pointer hover:border-[var(--erp-role-accent)] transition"
              >
                {isHindi ? 'बंद करें' : 'Close'}
              </button>
            </div>
            <div className="p-5 space-y-3 text-[var(--erp-text)]">
              <div className="p-3 rounded-lg bg-[var(--erp-surface-2)] border border-[var(--erp-border)]">
                <p className="font-semibold text-xs">
                  {isHindi ? 'एडमिन / ऑर्डर सहायता डेस्क' : 'Admin & Order Support Desk'}
                </p>
                <p className="text-[var(--erp-muted)] mt-0.5 tabular-nums">
                  {companySettings.ownerName} · +91 {companySettings.adminPhone}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[var(--erp-surface-2)] border border-[var(--erp-border)]">
                <p className="font-semibold text-xs">
                  {isHindi ? 'BUSY बिलिंग एवं इनवॉइस सहायता' : 'BUSY Billing & Invoice Helpdesk'}
                </p>
                <p className="text-[var(--erp-muted)] mt-0.5 tabular-nums">
                  {companySettings.billerName} · +91 {companySettings.billerPhone}
                </p>
              </div>
              <p className="text-[11px] text-[var(--erp-muted)] leading-relaxed">
                {tx(
                  language,
                  'Tip: Press Ctrl + K anywhere to jump directly to orders, shops, or products. Final GST accounting & invoices remain synced with BUSY Enterprises 21.',
                  'सुझाव: ऑर्डर, दुकान या उत्पाद तुरंत खोजने के लिए Ctrl + K दबाएं। आधिकारिक GST चालान और लेखा रिकॉर्ड BUSY Enterprises 21 से सिंक रहते हैं।'
                )}
              </p>
              <div className="flex justify-end gap-2 pt-1">
                {currentUser.role === 'RETAILER' || currentUser.role === 'SALESMAN' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setShowHelpModal(false);
                      setShowCatalogueModal(true);
                    }}
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-[var(--erp-role-accent)] text-white font-semibold cursor-pointer inline-flex items-center gap-1.5 hover:opacity-90 transition"
                  >
                    <BookOpen className="w-4 h-4" />
                    {t(language, 'common.openCatalogue')}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setShowHelpModal(false);
                      generateFeaturesPdf();
                    }}
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-[var(--erp-role-accent)] text-white font-semibold cursor-pointer inline-flex items-center gap-1.5 hover:opacity-90 transition"
                  >
                    <FileText className="w-4 h-4" />
                    {t(language, 'common.erpGuidePdf')}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <CatalogueViewerModal
        isOpen={showCatalogueModal}
        onClose={() => setShowCatalogueModal(false)}
        catalogues={cataloguePdfs || []}
        language={language}
      />

      <ForcePasswordChangeModal
        isOpen={passwordModalOpen || Boolean(currentUser.mustChangePassword)}
        isForced={Boolean(currentUser.mustChangePassword)}
        onClose={() => setPasswordModalOpen(false)}
      />

      <AppPermissionsPrivacyPanel
        asModal
        isOpen={permissionsModalOpen}
        onClose={() => setPermissionsModalOpen(false)}
      />

      <ConfirmDialog
        isOpen={confirmResetModal}
        title={isHindi ? 'डेटाबेस फैक्टरी रीसेट की पुष्टि' : 'Confirm Factory Reset'}
        message={
          isHindi
            ? 'क्या आप वाकई डेटाबेस को शुरुआती रिकॉर्ड्स पर रीसेट करना चाहते हैं? पहले एक ऑटो-बैकअप सुरक्षित किया जाएगा।'
            : 'Are you sure you want to reset the database to initial seed data? A safety backup will be created automatically first.'
        }
        confirmLabel={isHindi ? 'हाँ, रीसेट करें' : 'Yes, Reset Database'}
        cancelLabel={isHindi ? 'रद्द करें' : 'Cancel'}
        tone="danger"
        onConfirm={async () => {
          setConfirmResetModal(false);
          await resetDemoData();
        }}
        onCancel={() => setConfirmResetModal(false)}
      />
    </>
  );
};

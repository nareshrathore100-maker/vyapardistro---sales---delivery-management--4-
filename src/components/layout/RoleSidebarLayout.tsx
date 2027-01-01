import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Menu,
  Search,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  LayoutGrid,
} from 'lucide-react';
import type { MainMenuDef } from '../../utils/menuRegistry';
import { hasClientMenuAccess } from '../../utils/rbac';
import { useApp } from '../../context/AppContext';

import { SafeImage } from '../common/SafeImage';

export interface SidebarMenuNode extends MainMenuDef {
  icon?: React.ReactNode;
  badgeCount?: number;
  subBadges?: Record<string, number>;
}

export interface BottomNavQuickItem {
  key: string;
  label: string;
  hindi: string;
  menuKey: string;
  submenuKey: string;
  icon?: React.ReactNode;
  badgeCount?: number;
}

interface RoleSidebarLayoutProps {
  roleTitle: string;
  roleTitleHi?: string;
  userName?: string;
  employeeId?: string;
  menus: SidebarMenuNode[];
  activeMenuKey: string;
  activeSubmenuKey: string;
  onSelect: (menuKey: string, submenuKey: string) => void;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
  hideRestricted?: boolean;
  bottomNavOverride?: BottomNavQuickItem[];
  sidebarTheme?: 'default' | 'navy';
}

export const RoleSidebarLayout: React.FC<RoleSidebarLayoutProps> = ({
  roleTitle,
  roleTitleHi,
  userName,
  employeeId,
  menus,
  activeMenuKey,
  activeSubmenuKey,
  onSelect,
  headerActions,
  children,
  hideRestricted = true,
  bottomNavOverride,
  sidebarTheme = 'default',
}) => {
  const { currentUser, effectivePermissions, language, companySettings } = useApp();
  const isNavy = sidebarTheme === 'navy';
  const [expandedMenus, setExpandedMenus] = useState<Record<string, boolean>>({
    [activeMenuKey]: true,
  });
  const [sidebarQuery, setSidebarQuery] = useState('');
  const [collapsedDesktop, setCollapsedDesktop] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mi_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);

  const toggleDesktopSidebar = () => {
    setCollapsedDesktop((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('mi_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  useEffect(() => {
    setExpandedMenus((prev) => ({ ...prev, [activeMenuKey]: true }));
  }, [activeMenuKey]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [mobileOpen]);

  const filteredMenus = useMemo(() => {
    const q = sidebarQuery.trim().toLowerCase();
    return menus
      .map((menu) => {
        const menuAllowed = hasClientMenuAccess(effectivePermissions, currentUser.role, menu.key);
        if (hideRestricted && !menuAllowed) return null;
        const visibleSubs = menu.submenus.filter((sub) => {
          const subAllowed = hasClientMenuAccess(effectivePermissions, currentUser.role, menu.key, sub.key);
          if (hideRestricted && !subAllowed) return false;
          if (!q) return true;
          return (
            menu.label.toLowerCase().includes(q) ||
            menu.hindi.toLowerCase().includes(q) ||
            sub.label.toLowerCase().includes(q) ||
            sub.hindi.toLowerCase().includes(q)
          );
        });
        if (visibleSubs.length === 0 && q) return null;
        return {
          ...menu,
          submenus: visibleSubs,
          allowed: menuAllowed,
        };
      })
      .filter((m): m is SidebarMenuNode & { allowed: boolean } => Boolean(m));
  }, [menus, effectivePermissions, currentUser.role, hideRestricted, sidebarQuery]);

  const activeMenuObj =
    filteredMenus.find((m) => m.key === activeMenuKey) ||
    menus.find((m) => m.key === activeMenuKey) ||
    menus[0];
  const activeSubObj =
    activeMenuObj?.submenus.find((s) => s.key === activeSubmenuKey) || activeMenuObj?.submenus[0];

  const handleMainClick = (menu: SidebarMenuNode) => {
    const isAlreadyActive = activeMenuKey === menu.key;
    const isExpanded = Boolean(expandedMenus[menu.key]);
    if (menu.submenus.length <= 1) {
      const targetSub = menu.submenus[0]?.key || '';
      onSelect(menu.key, targetSub);
      setMobileOpen(false);
      return;
    }
    setExpandedMenus((prev) => ({
      ...prev,
      [menu.key]: isAlreadyActive ? !isExpanded : true,
    }));
    if (!isAlreadyActive && menu.submenus[0]) {
      onSelect(menu.key, menu.submenus[0].key);
    }
  };

  const bottomQuickItems: BottomNavQuickItem[] = useMemo(() => {
    if (bottomNavOverride && bottomNavOverride.length > 0) {
      return bottomNavOverride;
    }
    return filteredMenus.slice(0, 4).map((m) => ({
      key: m.key,
      label: (m.label || '').split(/[\s/]+/)[0],
      hindi: (m.hindi || '').split(/[\s/]+/)[0],
      menuKey: m.key,
      submenuKey: m.submenus[0]?.key || '',
      icon: m.icon,
      badgeCount: m.badgeCount,
    }));
  }, [bottomNavOverride, filteredMenus]);

  const renderSidebarBody = (isMobile = false) => {
    const isExpandedView = !collapsedDesktop || isMobile;
    return (
      <div
        className={`flex h-full flex-col ${
          isNavy
            ? 'bg-[#3B241B] dark:bg-[#291810] text-[#F7F3ED] border-r border-white/[0.10]'
            : 'bg-[var(--erp-sidebar-bg)] text-[var(--erp-sidebar-text)] border-r border-[var(--erp-sidebar-border)]'
        }`}
      >
        {/* Sidebar Header: Brand Logo + Collapse / Close */}
        {isNavy ? (
          <div className="px-3.5 py-3.5 border-b border-white/[0.08] space-y-3 pt-[max(0.875rem,env(safe-area-inset-top))]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/icon.svg"
                  alt="Monika Industries Logo"
                  className="w-8 h-8 rounded-lg object-cover border border-white/15 bg-white/5 shrink-0"
                />
                {isExpandedView && (
                  <div className="min-w-0">
                    <p className="text-[13px] font-bold tracking-tight text-white truncate leading-tight">
                      {companySettings.companyName || 'Monika Industries'}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                      {language === 'hi' && roleTitleHi ? roleTitleHi : roleTitle}
                    </p>
                  </div>
                )}
              </div>
              {isMobile ? (
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="min-w-[40px] min-h-[40px] p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer transition"
                  aria-label="Close navigation menu"
                >
                  <X className="w-5 h-5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={toggleDesktopSidebar}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 shrink-0 cursor-pointer transition"
                  title={
                    collapsedDesktop
                      ? language === 'hi'
                        ? 'साइडबार खोलें'
                        : 'Expand sidebar'
                      : language === 'hi'
                      ? 'साइडबार छोटा करें'
                      : 'Collapse sidebar'
                  }
                  aria-label={collapsedDesktop ? 'Expand sidebar' : 'Collapse sidebar'}
                >
                  {collapsedDesktop ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
                </button>
              )}
            </div>

            {/* Biller Profile & Online Status */}
            {isExpandedView && (
              <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-white/[0.05] border border-white/[0.07]">
                <SafeImage
                  src={currentUser.avatar}
                  alt={userName || currentUser.name}
                  fallbackText={userName || currentUser.name}
                  className="w-8 h-8 rounded-lg object-cover border border-white/15 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-white truncate leading-tight">
                    {userName || currentUser.name}
                  </p>
                  <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mt-0.5 truncate">
                    {(employeeId || currentUser.employeeId) && (
                      <span className="font-mono tabular-nums text-slate-300">
                        {employeeId || currentUser.employeeId}
                      </span>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="text-[#E8D0A8] font-medium">
                      {language === 'hi' ? 'ऑनलाइन' : 'Online'}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="px-3.5 py-3 border-b border-[var(--erp-sidebar-border)] flex items-center justify-between gap-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
            {isExpandedView && (
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-[var(--erp-role-accent)] truncate">
                  {language === 'hi' && roleTitleHi ? roleTitleHi : roleTitle}
                </p>
                <p className="text-sm font-bold text-[var(--erp-sidebar-text)] truncate mt-0.5">
                  {userName || currentUser.name}
                </p>
                {(employeeId || currentUser.employeeId) && (
                  <p className="text-[11px] font-mono tabular-nums text-[var(--erp-sidebar-muted)] truncate">
                    {employeeId || currentUser.employeeId}
                  </p>
                )}
              </div>
            )}
            {isMobile ? (
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="min-w-[40px] min-h-[40px] p-2 rounded-lg text-[var(--erp-sidebar-muted)] hover:text-[var(--erp-sidebar-text)] hover:bg-[var(--erp-sidebar-surface)] flex items-center justify-center cursor-pointer transition"
                aria-label="Close navigation menu"
              >
                <X className="w-5 h-5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={toggleDesktopSidebar}
                className="p-2 rounded-lg text-[var(--erp-sidebar-muted)] hover:text-[var(--erp-sidebar-text)] hover:bg-[var(--erp-sidebar-surface)] shrink-0 cursor-pointer transition"
                title={
                  collapsedDesktop
                    ? language === 'hi'
                      ? 'साइडबार खोलें'
                      : 'Expand sidebar'
                    : language === 'hi'
                    ? 'साइडबार छोटा करें'
                    : 'Collapse sidebar'
                }
                aria-label={collapsedDesktop ? 'Expand sidebar' : 'Collapse sidebar'}
              >
                {collapsedDesktop ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
              </button>
            )}
          </div>
        )}

        {/* Menu Quick Filter */}
        {isExpandedView && (
          <div className={`px-3 py-2.5 border-b ${isNavy ? 'border-white/[0.08]' : 'border-[var(--erp-sidebar-border)]'}`}>
            <div className="relative">
              <Search
                className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${
                  isNavy ? 'text-slate-400' : 'text-[var(--erp-sidebar-muted)]'
                }`}
              />
              <input
                type="text"
                value={sidebarQuery}
                onChange={(e) => setSidebarQuery(e.target.value)}
                placeholder={language === 'hi' ? 'मेनू खोजें...' : 'Search menu...'}
                className={
                  isNavy
                    ? 'w-full pl-8 pr-3 py-1.5 rounded-lg border border-white/15 !bg-white/[0.08] text-xs !text-white placeholder:!text-[#E8D0A8]/65 focus:outline-none focus:border-[#C49A5A]'
                    : 'w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--erp-sidebar-border)] bg-[var(--erp-sidebar-surface)] text-xs text-[var(--erp-sidebar-text)] placeholder:text-[var(--erp-sidebar-muted)] focus:outline-none focus:border-[var(--erp-role-accent)]'
                }
              />
            </div>
          </div>
        )}

        {/* Navigation Tree */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-2.5 space-y-0.5 no-scrollbar" aria-label={roleTitle}>
          {filteredMenus.map((menu, idx) => {
            const prevGroup = idx > 0 ? filteredMenus[idx - 1]?.group : undefined;
            const showGroupHeader = Boolean(menu.group && menu.group !== prevGroup && isExpandedView);
            const isMainActive = activeMenuKey === menu.key;
            const isExpanded = Boolean(expandedMenus[menu.key]) || Boolean(sidebarQuery.trim());
            const hasSubs = menu.submenus.length > 0;
            const menuLabel = language === 'hi' ? menu.hindi : menu.label;

            return (
              <div key={menu.key} className="space-y-0.5">
                {showGroupHeader && (
                  <div
                    className={`${
                      idx > 0
                        ? isNavy
                          ? 'pt-3 mt-2.5 border-t border-white/[0.08]'
                          : 'pt-3 mt-2 border-t border-[var(--erp-sidebar-border)]'
                        : 'pt-1'
                    } px-2.5 pb-1`}
                  >
                    <p
                      className={`text-[10px] font-semibold tracking-wider ${
                        isNavy ? 'text-slate-400/90' : 'text-[var(--erp-sidebar-muted)]'
                      }`}
                    >
                      {language === 'hi' && menu.groupHi ? menu.groupHi : menu.group}
                    </p>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => handleMainClick(menu)}
                  title={collapsedDesktop && !isMobile ? menuLabel : undefined}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 min-h-[40px] lg:min-h-[36px] py-1.5 rounded-lg text-left text-[13px] transition-colors duration-150 cursor-pointer ${
                    isMainActive
                      ? isNavy
                        ? 'bg-[#C49A5A] text-[#291810] font-bold shadow-sm'
                        : 'bg-[var(--erp-role-accent)] text-white font-semibold shadow-xs'
                      : isNavy
                      ? 'text-[#F3EEE6]/85 hover:bg-white/[0.08] hover:text-white font-medium'
                      : 'text-[var(--erp-sidebar-text)]/85 hover:bg-[var(--erp-sidebar-surface)] hover:text-[var(--erp-sidebar-text)] font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {menu.icon && (
                      <span
                        className={`shrink-0 ${
                          isMainActive
                            ? isNavy
                              ? 'text-[#291810]'
                              : 'text-white'
                            : isNavy
                            ? 'text-[#E8D0A8]/80'
                            : 'text-[var(--erp-sidebar-muted)]'
                        }`}
                      >
                        {menu.icon}
                      </span>
                    )}
                    {isExpandedView && <span className="truncate">{menuLabel}</span>}
                  </span>
                  {isExpandedView && (
                    <span className="flex items-center gap-1.5 shrink-0">
                      {typeof menu.badgeCount === 'number' && menu.badgeCount > 0 && (
                        <span
                          className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md ${
                            isMainActive
                              ? isNavy
                                ? 'bg-[#291810]/20 text-[#291810] font-bold'
                                : 'bg-white/20 text-white'
                              : isNavy
                              ? 'bg-[#C49A5A]/25 text-[#E8D0A8] font-semibold'
                              : 'bg-[var(--erp-role-soft)] text-[var(--erp-role-accent)] font-semibold'
                          }`}
                        >
                          {menu.badgeCount}
                        </span>
                      )}
                      {menu.submenus.length > 1 &&
                        (isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5 opacity-80" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 opacity-80" />
                        ))}
                    </span>
                  )}
                </button>

                {isExpandedView && hasSubs && (isExpanded || (menu.submenus.length === 1 && isMainActive)) && (
                  <div
                    className={`pl-3 pr-1 py-0.5 space-y-0.5 border-l ml-4 ${
                      isNavy ? 'border-white/10' : 'border-[var(--erp-sidebar-border)]'
                    }`}
                  >
                    {menu.submenus.map((sub) => {
                      const isSubActive = isMainActive && activeSubmenuKey === sub.key;
                      const subBadge = menu.subBadges?.[sub.key];
                      return (
                        <button
                          key={sub.key}
                          type="button"
                          onClick={() => {
                            onSelect(menu.key, sub.key);
                            setMobileOpen(false);
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-2.5 min-h-[36px] lg:min-h-[32px] py-1.5 rounded-lg text-left text-xs transition-colors duration-150 cursor-pointer ${
                            isSubActive
                              ? isNavy
                                ? 'bg-[#5A3828] text-white font-semibold'
                                : 'bg-[var(--erp-role-soft)] text-[var(--erp-role-accent)] font-semibold'
                              : isNavy
                              ? 'text-[#E8D0A8]/80 hover:text-white hover:bg-white/[0.07]'
                              : 'text-[var(--erp-sidebar-muted)] hover:text-[var(--erp-sidebar-text)] hover:bg-[var(--erp-sidebar-surface)]'
                          }`}
                        >
                          <span className="truncate">{language === 'hi' ? sub.hindi : sub.label}</span>
                          {typeof subBadge === 'number' && subBadge > 0 && (
                            <span
                              className={`text-[11px] font-mono tabular-nums font-semibold shrink-0 ${
                                isNavy ? 'text-[#E8D0A8]' : 'text-[var(--erp-role-accent)]'
                              }`}
                            >
                              {subBadge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {filteredMenus.length === 0 && (
            <div className={`px-3 py-6 text-center text-xs ${isNavy ? 'text-slate-400' : 'text-[var(--erp-sidebar-muted)]'}`}>
              {language === 'hi' ? 'कोई मेनू नहीं मिला' : 'No matching menus'}
            </div>
          )}
        </nav>

        {/* Quiet Footer Attribution */}
        {isExpandedView && (
          <div
            className={`px-3.5 py-2.5 border-t text-[11px] flex items-center justify-between gap-2 ${
              isNavy
                ? 'border-white/[0.08] text-slate-400'
                : 'border-[var(--erp-sidebar-border)] text-[var(--erp-sidebar-muted)]'
            }`}
          >
            <span className={`font-semibold truncate ${isNavy ? 'text-slate-200' : 'text-[var(--erp-sidebar-text)]'}`}>
              Monika Industries
            </span>
            <span className="shrink-0">Sojat City</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      data-role={currentUser.role}
      className="min-h-[calc(100vh-3.5rem)] flex flex-col lg:flex-row bg-[var(--erp-bg)]"
    >
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-150 ${
          collapsedDesktop ? 'w-[68px]' : 'w-64'
        }`}
      >
        <div className="sticky top-14 h-[calc(100vh-3.5rem)]">{renderSidebarBody(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex" role="dialog" aria-modal="true" aria-label="Role Navigation">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-80 max-w-[88vw] h-full shadow-2xl">{renderSidebarBody(true)}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Contextual Workspace Breadcrumb Bar */}
        <div className="bg-[var(--erp-surface)] border-b border-[var(--erp-border)] px-3 sm:px-6 py-2.5 sm:py-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden min-w-[40px] min-h-[40px] p-2 rounded-lg border border-[var(--erp-border)] text-[var(--erp-text)] hover:bg-[var(--erp-surface-2)] flex items-center justify-center shrink-0 cursor-pointer"
                aria-label="Open navigation menu"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-[var(--erp-muted)] truncate">
                  <span className="truncate font-semibold text-[var(--erp-role-accent)]">
                    {language === 'hi' && roleTitleHi ? roleTitleHi : roleTitle}
                  </span>
                  {activeMenuObj?.group && (
                    <>
                      <span aria-hidden="true">/</span>
                      <span className="truncate hidden sm:inline">
                        {language === 'hi' && activeMenuObj.groupHi ? activeMenuObj.groupHi : activeMenuObj.group}
                      </span>
                    </>
                  )}
                  {activeMenuObj && (
                    <>
                      <span aria-hidden="true">/</span>
                      <span className="truncate">{language === 'hi' ? activeMenuObj.hindi : activeMenuObj.label}</span>
                    </>
                  )}
                </div>
                <h1 className="text-sm sm:text-base font-bold text-[var(--erp-text)] truncate tracking-tight">
                  {activeSubObj
                    ? language === 'hi'
                      ? activeSubObj.hindi
                      : activeSubObj.label
                    : activeMenuObj
                    ? language === 'hi'
                      ? activeMenuObj.hindi
                      : activeMenuObj.label
                    : roleTitle}
                </h1>
              </div>
            </div>

            {headerActions && (
              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap justify-end max-w-full">
                {headerActions}
              </div>
            )}
          </div>

          {/* Mobile Quick Submenu Switcher */}
          {activeMenuObj && activeMenuObj.submenus.length > 1 && (
            <div className="lg:hidden -mx-1 px-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {activeMenuObj.submenus.map((sub) => {
                const isSubActive = activeSubmenuKey === sub.key;
                const subBadge = activeMenuObj.subBadges?.[sub.key];
                return (
                  <button
                    key={sub.key}
                    type="button"
                    onClick={() => onSelect(activeMenuObj.key, sub.key)}
                    className={`shrink-0 px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold border transition cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                      isSubActive
                        ? 'bg-[var(--erp-role-accent)] text-white border-[var(--erp-role-accent)]'
                        : 'bg-[var(--erp-surface-2)] text-[var(--erp-text)] border-[var(--erp-border)]'
                    }`}
                  >
                    <span>{language === 'hi' ? sub.hindi : sub.label}</span>
                    {typeof subBadge === 'number' && subBadge > 0 && (
                      <span className="font-mono text-[10px] opacity-90 tabular-nums">({subBadge})</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex-1 p-3 sm:p-5 lg:p-6 pb-20 lg:pb-6 max-w-[1680px] w-full mx-auto min-w-0">
          {children}
        </div>
      </div>

      {/* Mobile Bottom Thumb-Zone Navigation Bar */}
      <nav
        aria-label="Quick Role Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--erp-surface)]/95 backdrop-blur-md border-t border-[var(--erp-border)] pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(15,23,42,0.06)]"
      >
        <div
          className="grid gap-0.5 px-1 py-1"
          style={{
            gridTemplateColumns: `repeat(${bottomNavOverride ? bottomQuickItems.length : bottomQuickItems.length + 1}, minmax(0, 1fr))`,
          }}
        >
          {bottomQuickItems.map((item) => {
            const active =
              activeMenuKey === item.menuKey &&
              (!item.submenuKey || activeSubmenuKey === item.submenuKey || !bottomNavOverride);
            const label = language === 'hi' ? item.hindi : item.label;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onSelect(item.menuKey, item.submenuKey)}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[46px] px-1 py-1 rounded-lg transition cursor-pointer ${
                  active
                    ? 'text-[var(--erp-role-accent)] bg-[var(--erp-role-soft)] font-bold'
                    : 'text-[var(--erp-muted)] hover:text-[var(--erp-text)] font-medium'
                }`}
              >
                <span className="relative">
                  {item.icon || <LayoutGrid className="w-4 h-4" />}
                  {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                    <span className="absolute -top-1.5 -right-2 min-w-[14px] h-3.5 px-1 rounded-full bg-[var(--erp-danger)] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                      {item.badgeCount > 99 ? '99+' : item.badgeCount}
                    </span>
                  )}
                </span>
                <span className="text-[10px] leading-tight truncate max-w-full">{label}</span>
              </button>
            );
          })}

          {!bottomNavOverride && (
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="flex flex-col items-center justify-center gap-0.5 min-h-[46px] px-1 py-1 rounded-lg text-[var(--erp-muted)] hover:text-[var(--erp-text)] font-medium cursor-pointer"
            >
              <Menu className="w-4 h-4" />
              <span className="text-[10px] leading-tight">{language === 'hi' ? 'मेनू' : 'More'}</span>
            </button>
          )}
        </div>
      </nav>
    </div>
  );
};

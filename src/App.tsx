import React, { useState, useEffect } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Header } from './components/layout/Header';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { BillerModule } from './components/biller/BillerModule';
import { SalesmanModule } from './components/salesman/SalesmanModule';
import { DeliveryModule } from './components/delivery/DeliveryModule';
import { RetailerPortal } from './components/retailer/RetailerPortal';
import { PackingModule } from './components/packing/PackingModule';
import { StaffPortal } from './components/staff/StaffPortal';
import { DesignManagerPortal } from './components/design/DesignManagerPortal';
import { SchemeManager } from './components/schemes/SchemeManager';
import { NotificationDrawer } from './components/notifications/NotificationDrawer';
import { GlobalSearchModal } from './components/common/GlobalSearchModal';
import { LoginModal } from './components/auth/LoginModal';
import { LoginScreen } from './components/auth/LoginScreen';
import { AuthPortalPage, type AuthPortalMode } from './components/auth/AuthPortalPage';
import { RetailerRegisterModal } from './components/retailer/RetailerRegisterModal';
import { ForcePasswordChangeModal } from './components/auth/ForcePasswordChangeModal';
import { EmployeeTermsGateModal } from './components/common/EmployeeTermsGateModal';
import { OfflineBanner } from './pwa/OfflineBanner';
import { PWAUpdateBanner } from './pwa/PWAUpdateBanner';
import { TeamChatModule, OrderDiscussionModal } from './components/chat/TeamChatModule';
import { OrderDiscussionPickerModal } from './components/chat/OrderDiscussionPickerModal';
import { GlobalSearchResult, isAdminRole } from './types';
import { hasClientModulePermission } from './utils/rbac';
import { t } from './utils/i18n';

const MainContent: React.FC = () => {
  const { currentUser, effectivePermissions, isAuthenticated, isLoadingAuth, language, offlineSync } = useApp();
  const [activeView, setActiveViewRaw] = useState<string>('admin');

  const canAccessPortalView = (view: string): boolean => {
    const role = currentUser.role;
    if (isAdminRole(role)) return true;
    if (view === 'team_chat') return role !== 'RETAILER';
    if (view === 'staff_portal') return role !== 'RETAILER';
    if (role === 'BILLER') return view === 'biller';
    if (role === 'SALESMAN') return view === 'salesman';
    if (role === 'DELIVERY_BOY') return view === 'delivery';
    if (role === 'RETAILER') return view === 'retailer';
    if (role === 'PACKER') return view === 'packer';
    if (role === 'DESIGN_MANAGER') return view === 'design_manager';
    if (role === 'CUSTOM_EMPLOYEE') {
      if (view === 'biller') return hasClientModulePermission(effectivePermissions, role, 'BILLING', 'VIEW');
      if (view === 'packer') return hasClientModulePermission(effectivePermissions, role, 'PACKING', 'VIEW');
      if (view === 'delivery') return hasClientModulePermission(effectivePermissions, role, 'DELIVERY', 'VIEW');
      if (view === 'admin') return hasClientModulePermission(effectivePermissions, role, 'ORDERS', 'VIEW');
      return view === 'staff_portal';
    }
    return false;
  };

  const setActiveView = (nextView: string) => {
    if (canAccessPortalView(nextView)) {
      setActiveViewRaw(nextView);
    }
  };
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [schemesOpen, setSchemesOpen] = useState(false);
  const [registerModalOpen, setRegisterModalOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [discussionOrderId, setDiscussionOrderId] = useState<string | null>(null);
  const [discussionPickerOrderId, setDiscussionPickerOrderId] = useState<string | null>(null);

  const [urlResetToken, setUrlResetToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const tok = params.get('resetToken') || params.get('setupToken');
    return tok && tok.trim() ? tok.trim() : null;
  });

  const [publicView, setPublicView] = useState<'HOME' | 'AUTH'>(() => {
    if (typeof window === 'undefined') return 'HOME';
    const params = new URLSearchParams(window.location.search);
    if (params.get('resetToken') || params.get('setupToken') || params.get('auth')) return 'AUTH';
    return 'HOME';
  });

  const [authPortalMode, setAuthPortalMode] = useState<AuthPortalMode>(() => {
    if (typeof window === 'undefined') return 'PASSWORD';
    const params = new URLSearchParams(window.location.search);
    if (params.get('resetToken') || params.get('setupToken')) return 'RESET_TOKEN';
    if (params.get('auth') === 'register') return 'REGISTER';
    return 'PASSWORD';
  });

  const openPublicAuthPortal = (mode: AuthPortalMode = 'PASSWORD') => {
    setAuthPortalMode(mode);
    setPublicView('AUTH');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      try {
        window.history.pushState({ miPublicView: 'AUTH', mode }, '');
      } catch {
        // ignore sandboxed history errors
      }
    }
  };

  const closePublicAuthPortal = () => {
    setPublicView('HOME');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  };

  useEffect(() => {
    const onPopState = (ev: PopStateEvent) => {
      if (isAuthenticated) return;
      if (ev.state && ev.state.miPublicView === 'AUTH') {
        setAuthPortalMode((ev.state.mode as AuthPortalMode) || 'PASSWORD');
        setPublicView('AUTH');
      } else {
        setPublicView('HOME');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [isAuthenticated]);

  useEffect(() => {
    const onQuota = () => setGmpQuotaExceeded(true);
    const onOpenOrderChat = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      const oid = detail?.orderId;
      if (oid && currentUser.role !== 'RETAILER') {
        if (detail?.mode === 'PICKER') {
          setDiscussionOrderId(null);
          setDiscussionPickerOrderId(String(oid));
        } else {
          setDiscussionPickerOrderId(null);
          setDiscussionOrderId(String(oid));
        }
      }
    };
    window.addEventListener('gmp-quota-exceeded', onQuota);
    window.addEventListener('erp:open-order-chat', onOpenOrderChat);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', onQuota);
      window.removeEventListener('erp:open-order-chat', onOpenOrderChat);
    };
  }, [currentUser.role]);

  // Sync activeView with user role and RBAC profile when user changes
  useEffect(() => {
    if (isAdminRole(currentUser.role)) setActiveViewRaw('admin');
    else if (currentUser.role === 'BILLER') setActiveViewRaw('biller');
    else if (currentUser.role === 'SALESMAN') setActiveViewRaw('salesman');
    else if (currentUser.role === 'DELIVERY_BOY') setActiveViewRaw('delivery');
    else if (currentUser.role === 'RETAILER') setActiveViewRaw('retailer');
    else if (currentUser.role === 'PACKER') setActiveViewRaw('packer');
    else if (currentUser.role === 'DESIGN_MANAGER') setActiveViewRaw('design_manager');
    else if (currentUser.role === 'CUSTOM_EMPLOYEE') {
      if (hasClientModulePermission(effectivePermissions, currentUser.role, 'BILLING', 'VIEW')) {
        setActiveViewRaw('biller');
      } else if (hasClientModulePermission(effectivePermissions, currentUser.role, 'PACKING', 'VIEW')) {
        setActiveViewRaw('packer');
      } else if (hasClientModulePermission(effectivePermissions, currentUser.role, 'DELIVERY', 'VIEW')) {
        setActiveViewRaw('delivery');
      } else if (hasClientModulePermission(effectivePermissions, currentUser.role, 'ORDERS', 'VIEW')) {
        setActiveViewRaw('admin');
      } else {
        setActiveViewRaw('staff_portal');
      }
    }
  }, [currentUser.role, currentUser.id, effectivePermissions]);

  // Global Ctrl+K / Cmd+K Quick Search Shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isAuthenticated) {
          setSearchOpen(prev => !prev);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAuthenticated]);

  const handleGlobalNavigate = (result: GlobalSearchResult) => {
    const t = result.targetTab;
    let nextView = activeView;
    if (t === 'staff_portal') {
      nextView = 'staff_portal';
    } else if (currentUser.role === 'RETAILER') {
      nextView = 'retailer';
    } else if (currentUser.role === 'SALESMAN') {
      nextView = 'salesman';
    } else if (currentUser.role === 'PACKER') {
      nextView = 'packer';
    } else if (currentUser.role === 'BILLER') {
      nextView = 'biller';
    } else if (currentUser.role === 'DELIVERY_BOY') {
      nextView = 'delivery';
    } else if (currentUser.role === 'DESIGN_MANAGER') {
      nextView = 'design_manager';
    } else if (isAdminRole(currentUser.role)) {
      nextView = 'admin';
    }
    setActiveView(nextView);
    setTimeout(() => {
      window.dispatchEvent(
        new CustomEvent('erp:navigate', {
          detail: { targetTab: result.targetTab, entityId: result.entityId },
        })
      );
    }, 40);
  };

  if (isLoadingAuth) {
    return (
      <div className="min-h-screen bg-[var(--erp-bg)] flex flex-col items-center justify-center p-6 text-center">
        <OfflineBanner />
        <div className="w-10 h-10 rounded-full border-3 border-[var(--erp-border)] border-t-[var(--erp-teal)] animate-spin mb-3" />
        <p className="text-sm font-bold text-[var(--erp-text)]">{t(language, 'common.loadingErp')}</p>
        <p className="text-xs text-[var(--erp-muted)] mt-1">{t(language, 'common.verifyingSession')}</p>
      </div>
    );
  }

  // Unauthenticated visitors land on the Royal Monika Industries Public Homepage or Full-Page Auth Portal
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen overflow-x-clip">
        <OfflineBanner />
        {publicView === 'AUTH' ? (
          <AuthPortalPage
            initialMode={urlResetToken ? 'RESET_TOKEN' : authPortalMode}
            initialResetToken={urlResetToken}
            onResetTokenConsumed={() => {
              setUrlResetToken(null);
              if (typeof window !== 'undefined') {
                const url = new URL(window.location.href);
                url.searchParams.delete('resetToken');
                url.searchParams.delete('setupToken');
                window.history.replaceState({}, '', url.toString());
              }
            }}
            onBackToWebsite={closePublicAuthPortal}
          />
        ) : (
          <LoginScreen
            onOpenLogin={() => openPublicAuthPortal('PASSWORD')}
            onOpenSelfRegister={() => openPublicAuthPortal('REGISTER')}
          />
        )}
        <PWAUpdateBanner />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--erp-bg)] text-[var(--erp-text)] flex flex-col font-sans selection:bg-[var(--erp-teal)] selection:text-white transition-colors overflow-x-clip">
      {currentUser.mustChangePassword && (
        <ForcePasswordChangeModal isOpen={true} isForced={true} />
      )}

      <OfflineBanner
        language={language}
        role={currentUser.role}
        pendingCount={offlineSync.pendingCount}
        conflictCount={offlineSync.conflictOrders.length}
        isSyncing={offlineSync.isSyncing}
        lastSyncedAt={offlineSync.lastSyncedAt}
        onSyncNow={() => {
          void offlineSync.syncPendingOrders();
        }}
      />
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm flex items-center justify-center gap-3">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
          <button
            type="button"
            onClick={() => setGmpQuotaExceeded(false)}
            className="text-amber-900/70 hover:text-amber-950 font-bold px-1.5 cursor-pointer"
            aria-label="Dismiss Maps Quota Alert"
          >
            ✕
          </button>
        </div>
      )}

      {/* Top Application Header (Non-Shopkeeper/Non-Salesman roles; Shopkeeper & Salesman use dedicated mobile-first shells) */}
      {!(currentUser.role === 'RETAILER' && activeView === 'retailer') &&
        !(currentUser.role === 'SALESMAN' && activeView === 'salesman') && (
        <Header
          activeView={activeView}
          setActiveView={setActiveView}
          onOpenNotifications={() => setNotificationOpen(true)}
          onOpenLogin={() => setLoginModalOpen(true)}
          onOpenSchemes={() => setSchemesOpen(true)}
          onOpenGlobalSearch={() => setSearchOpen(true)}
        />
      )}

      {/* Main View Area — strictly guarded by authenticated role */}
      <main className="flex-1 w-full mx-auto min-w-0">
        {activeView === 'admin' && canAccessPortalView('admin') && <AdminDashboard />}
        {activeView === 'biller' && canAccessPortalView('biller') && <BillerModule />}
        {activeView === 'salesman' && canAccessPortalView('salesman') && <SalesmanModule />}
        {activeView === 'delivery' && canAccessPortalView('delivery') && <DeliveryModule />}
        {activeView === 'retailer' && canAccessPortalView('retailer') && <RetailerPortal />}
        {activeView === 'packer' && canAccessPortalView('packer') && <PackingModule />}
        {activeView === 'staff_portal' && canAccessPortalView('staff_portal') && <StaffPortal />}
        {activeView === 'design_manager' && canAccessPortalView('design_manager') && <DesignManagerPortal />}
        {activeView === 'team_chat' && canAccessPortalView('team_chat') && (
          <div className="max-w-[1680px] mx-auto p-3 sm:p-5">
            <TeamChatModule />
          </div>
        )}
      </main>

      {/* Footer (Non-Shopkeeper/Non-Salesman roles) */}
      {!(currentUser.role === 'RETAILER' && activeView === 'retailer') &&
        !(currentUser.role === 'SALESMAN' && activeView === 'salesman') && (
        <footer className="bg-[#0B1528] border-t border-[#C8A258]/15 pt-4 pb-20 lg:pb-4 px-4 sm:px-6 text-xs text-[#9FB0CC]">
          <div className="max-w-[1680px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
              <span className="font-bold text-[#FAF8F4] tracking-wide">© {new Date().getFullYear()} MONIKA INDUSTRIES</span>
              <span>· FMCG Distribution &amp; Paper Cup Manufacturing · Sojat City, Rajasthan</span>
            </div>
            <div className="flex items-center gap-4 text-[#9FB0CC] text-[11px]">
              <span>BUSY Enterprises 21 Sync</span>
              <span className="text-[#C8A258]">Official B2B ERP</span>
            </div>
          </div>
        </footer>
      )}

      {/* Global Search Modal */}
      <GlobalSearchModal
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={handleGlobalNavigate}
      />

      {/* Promo Schemes Manager Modal */}
      <SchemeManager
        isOpen={schemesOpen}
        onClose={() => setSchemesOpen(false)}
      />

      {/* Notification Drawer with WhatsApp/SMS preview */}
      <NotificationDrawer
        isOpen={notificationOpen}
        onClose={() => setNotificationOpen(false)}
      />

      {/* Login with ID/Password & OTP Modal */}
      <LoginModal
        isOpen={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
        onOpenSelfRegister={() => setRegisterModalOpen(true)}
      />

      {/* Retailer Self-Registration Modal */}
      <RetailerRegisterModal
        isOpen={registerModalOpen}
        onClose={() => setRegisterModalOpen(false)}
      />

      {/* Blocking Role-Based Employee Terms & Privacy Acceptance Gate */}
      <EmployeeTermsGateModal />

      {/* Order Discussion Target Picker & Thread Modal (Internal Staff Only) */}
      {currentUser.role !== 'RETAILER' && (
        <>
          <OrderDiscussionPickerModal
            orderId={discussionPickerOrderId}
            onClose={() => setDiscussionPickerOrderId(null)}
            onProceedToThread={(oid) => {
              setDiscussionPickerOrderId(null);
              setDiscussionOrderId(oid);
            }}
          />
          <OrderDiscussionModal
            orderId={discussionOrderId}
            onClose={() => setDiscussionOrderId(null)}
          />
        </>
      )}

      <PWAUpdateBanner />
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <MainContent />
    </AppProvider>
  );
}

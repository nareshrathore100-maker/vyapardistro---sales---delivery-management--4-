import React, { useEffect, useMemo, useState } from 'react';
import {
  Package,
  Users,
  Truck,
  AlertTriangle,
  MapPin,
  Store,
  ShieldCheck,
  Save,
  FileText,
  History,
  Globe,
  Lock,
  Search,
  CheckCircle2,
  XCircle,
  Menu,
  X,
  ShoppingCart,
  WalletCards,
  BarChart3,
  RotateCcw,
  LayoutDashboard,
  Bell,
  PanelLeftClose,
  PanelLeftOpen,
  MessageSquareWarning,
  ChevronDown,
  ChevronRight,
  Plus,
  Sun,
  Moon,
  ArrowRight,
  Building2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Order, PaymentCollection, PermissionModule, UserRole } from '../../types';
import { hasClientModulePermission } from '../../utils/rbac';
import { InvoiceViewModal } from '../common/InvoiceViewModal';
import { AdminRetailersTab } from './AdminRetailersTab';
import { AdminProductsTab } from './AdminProductsTab';
import { AdminStaffTab } from './AdminStaffTab';
import { AdminBeatsTab } from './AdminBeatsTab';
import { AdminSchemesTab } from './AdminSchemesTab';
import { AdminOrdersTab } from './AdminOrdersTab';
import { AdminLiveOperationsTab } from './AdminLiveOperationsTab';
import { AdminOutstandingAgingTab } from './AdminOutstandingAgingTab';
import { AdminFrontPageCmsTab } from './AdminFrontPageCmsTab';
import { AdminAuditHistoryTab } from './AdminAuditHistoryTab';
import { AdminMasterRolesTab } from './AdminMasterRolesTab';
import { AdminApprovalsTab } from './AdminApprovalsTab';
import { AdminRightsTab } from './AdminRightsTab';
import { AdminRolePermissionsTab } from './AdminRolePermissionsTab';
import { AdminComplaintsTab } from './AdminComplaintsTab';
import { AdminPurchaseTab } from './AdminPurchaseTab';
import { AdminInventoryTab } from './AdminInventoryTab';
import { AdminManufacturingTab } from './AdminManufacturingTab';
import { AdminHrExpensesTab } from './AdminHrExpensesTab';
import { AdminReportsTab } from './AdminReportsTab';
import { BillerDailyClosingPanel } from '../biller/BillerDailyClosingPanel';
import { AdminSalesmanManagementTab } from './AdminSalesmanManagementTab';
import { AdminAttendanceTab } from './AdminAttendanceTab';
import { AdminLeaveHolidayTab } from './AdminLeaveHolidayTab';
import { AdminPayrollTab } from './AdminPayrollTab';
import { AdminGlobalSettingsTab } from './AdminGlobalSettingsTab';
import { AdminUsersDirectoryTab } from './AdminUsersDirectoryTab';
import { AdminGranularPermissionsTab } from './AdminGranularPermissionsTab';
import { AdminBillingFinanceTab } from './AdminBillingFinanceTab';
import { AdminMonitoringDelayTab } from './AdminMonitoringDelayTab';
import { AdminWarehouseBranchTab } from './AdminWarehouseBranchTab';
import { AdminSystemSecurityTab } from './AdminSystemSecurityTab';
import { AdminNotificationsControlTab } from './AdminNotificationsControlTab';
import { AdminBillerPermissionsTab } from './AdminBillerPermissionsTab';
import { AdminDeliveryControlTab } from './AdminDeliveryControlTab';
import { AdminProductVisibilityTab } from './AdminProductVisibilityTab';
import { AdminSalesCollectionControlTab } from './AdminSalesCollectionControlTab';
import { AdminMenuPermissionsTab } from './AdminMenuPermissionsTab';
import { AdminWorkflowSettingsSections } from './AdminWorkflowSettingsSections';
import { AdminRestrictedCorrectionModal } from './AdminRestrictedCorrectionModal';
import { AdminBankingUpiTab } from './AdminBankingUpiTab';
import { AdminCataloguePdfTab } from './AdminCataloguePdfTab';
import { AccountCenterPanel } from '../common/AccountCenterPanel';
import { AreaBeatVillageManager } from '../common/AreaBeatVillageManager';
import { SalesmanAreaAssignmentManager } from '../common/SalesmanAreaAssignmentManager';
import { DeliveryBoyManagementPanel } from '../common/DeliveryBoyManagementPanel';
import { DeliveryClosingMonitor } from '../common/DeliveryClosingMonitor';
import { GoogleMapLiveTracking } from './GoogleMapLiveTracking';
import { LiveTrackingAndActivityPanel } from '../common/LiveTrackingAndActivityPanel';
import { ShopkeeperKycVerificationPanel } from '../common/ShopkeeperKycVerificationPanel';
import { ShopkeeperAccountLoginManager } from './ShopkeeperAccountLoginManager';
import { PaymentControlCentre } from '../common/PaymentControlCentre';
import { EmployeeKycVerificationPanel } from './EmployeeKycVerificationPanel';
import { generateFeaturesPdf } from '../../utils/generateFeaturesPdf';
import { StockInwardPanel } from '../common/StockInwardPanel';
import { ProfitAndLossPanel } from './ProfitAndLossPanel';
import { BillerDayBookPanel } from '../biller/BillerDayBookPanel';
import { EmployeeCashHandoverCentre } from '../biller/EmployeeCashHandoverCentre';
import { AppPermissionsPrivacyPanel } from '../common/AppPermissionsPrivacyPanel';
import { DailyOfficeClosingPanel } from '../biller/DailyOfficeClosingPanel';
import { ReportHistoryPanel } from '../common/ReportHistoryPanel';
import { TeamChatModule } from '../chat/TeamChatModule';
import { DailyPackingReportPanel } from '../packing/DailyPackingReportPanel';
import { DeliveryDailyReportsPanel } from '../reports/DeliveryDailyReportsPanel';
import { AdminNumberingSeriesTab } from './AdminNumberingSeriesTab';
import { ProductAreaVisibilityPanel } from '../common/ProductAreaVisibilityPanel';
import { AdminPackerControlTab } from './AdminPackerControlTab';
import { ExpenseWorkspace } from '../common/ExpenseWorkspace';
import { BillerCreateOrderModal } from '../biller/BillerCreateOrderModal';
import { ShopkeeperRestrictionCentre } from '../biller/ShopkeeperRestrictionCentre';
import { BillerAccountAdjustmentPanel } from '../biller/BillerAccountAdjustmentPanel';
import { AdminGlobalSearchBar, type GlobalSearchMatch } from './AdminGlobalSearchBar';
import { AdminSmartInsightsPanel } from './AdminSmartInsightsPanel';
import { AdminSmartOverview, type AdminModuleKey } from './AdminSmartOverview';
import { StaffSalaryManagementPanel } from '../common/StaffSalaryManagementPanel';
import { StaffSalesManagementPanel } from '../common/StaffSalesManagementPanel';
import { SmartStockManagementPanel } from './SmartStockManagementPanel';
import { AdminBusinessAnalyticsPanel } from './AdminBusinessAnalyticsPanel';
import { AdminCommunicationCentrePanel } from './AdminCommunicationCentrePanel';
import { RouteBeatPlanningPanel } from './RouteBeatPlanningPanel';
import { AdminMasterControlPanel } from './AdminMasterControlPanel';
import { AdminBusinessConfigHub } from './AdminBusinessConfigHub';
import { AdminAlertWorkCentrePanel } from './AdminAlertWorkCentrePanel';
import { AdminHistoricalSearchPanel } from './AdminHistoricalSearchPanel';
import { AdminOrderTimelinePanel } from './AdminOrderTimelinePanel';
import { AdminEmployeeHistoryCentrePanel } from './AdminEmployeeHistoryCentrePanel';

interface SubTabDef {
  id: string;
  label: string;
}

interface SidebarModuleDef {
  key: AdminModuleKey;
  code: string;
  title: string;
  subtitle: string;
  module: PermissionModule;
  icon: React.ComponentType<{ className?: string }>;
  badgeCount?: number;
  alert?: boolean;
  subTabs: SubTabDef[];
}

export const AdminDashboard: React.FC = () => {
  const {
    currentUser,
    effectivePermissions,
    orders,
    payments,
    returns,
    complaints,
    products,
    staffExpenses,
    dayClosings,
    employeeCollectionClosings,
    cashHandoverRecords,
    retailers,
    users,
    beats,
    villages,
    schemes,
    packingRequests,
    warehouseDamageReports,
    attendance,
    leaveRequests,
    customerEnquiries,
    auditLogs,
    companySettings,
    profileUpdateRequests,
    schemeTemplates,
    websiteBanners,
    genericApprovalRequests,
    cataloguePdfs,
    verifyDayClosing,
    approvePayment,
    rejectPayment,
    reversePayment,
    updateCompanySettings,
    updateDesignPermissions,
    integrationSettings,
    updateIntegrationSettings,
    switchRole,
    chatUnreadCount,
    resolvedThemeMode,
    toggleUserTheme,
    refreshBootstrap,
  } = useApp();

  const [activeSection, setActiveSection] = useState<AdminModuleKey>('SEC_DASHBOARD');
  const [subTabBySection, setSubTabBySection] = useState<Record<AdminModuleKey, string>>({
    SEC_DASHBOARD: 'OVERVIEW',
    SEC_ORDERS: 'ALL_ORDERS',
    SEC_SHOPS: 'ALL_SHOPS',
    SEC_EMPLOYEES: 'DIRECTORY',
    SEC_SALESMAN_BEAT: 'VILLAGES_BEATS',
    SEC_DELIVERY: 'DELIVERY_BOYS',
    SEC_PRODUCTS: 'PRODUCTS',
    SEC_ACCOUNTS: 'PAYMENT_CONTROL',
    SEC_COMPLAINTS: 'ALL_COMPLAINTS',
    SEC_REPORTS: 'MASTER_REPORTS',
    SEC_WEBSITE: 'CMS_POLICIES',
    SEC_SYSTEM: 'ROLE_PERMISSIONS',
  });

  // Expandable sidebar groups
  const [expandedGroups, setExpandedGroups] = useState<Record<AdminModuleKey, boolean>>({
    SEC_DASHBOARD: true,
    SEC_ORDERS: false,
    SEC_SHOPS: false,
    SEC_EMPLOYEES: false,
    SEC_SALESMAN_BEAT: false,
    SEC_DELIVERY: false,
    SEC_PRODUCTS: false,
    SEC_ACCOUNTS: false,
    SEC_COMPLAINTS: false,
    SEC_REPORTS: false,
    SEC_WEBSITE: false,
    SEC_SYSTEM: false,
  });

  // Inner workspace sub-views for consolidated screens (preventing duplicate pages)
  const [permConsoleTab, setPermConsoleTab] = useState<
    'MENU_TREE' | 'ROLE_DEFAULTS' | 'BILLER_PERMS' | 'DESIGN_MANAGER_PERMS' | 'GRANULAR_USER' | 'MASTER_ROLES' | 'ADMIN_RIGHTS'
  >('MENU_TREE');
  const [cashDeskTab, setCashDeskTab] = useState<'DAY_BOOK' | 'HANDOVERS' | 'CLOSING_DESK' | 'OFFICE_CLOSING' | 'RULES'>('DAY_BOOK');
  const [expenseViewMode, setExpenseViewMode] = useState<'CLAIMS' | 'HIERARCHY'>('CLAIMS');
  const [inventoryViewMode, setInventoryViewMode] = useState<'SMART' | 'CLASSIC'>('SMART');
  const [gatewaySubTab, setGatewaySubTab] = useState<'GATEWAY' | 'BANKS'>('GATEWAY');
  const [sysSettingsSubTab, setSysSettingsSubTab] = useState<'GLOBAL' | 'NUMBERING' | 'FIRM_PROFILE'>('GLOBAL');

  const [approvalInitialSubTab, setApprovalInitialSubTab] = useState<
    'CENTRAL_QUEUE' | 'APPROVAL_RULES' | 'RETAILERS' | 'EDITS' | 'PACKING' | 'RETURNS' | 'ORDERS' | 'PAYMENTS' | 'CLOSINGS'
  >('CENTRAL_QUEUE');
  const [orderListFilter, setOrderListFilter] = useState<{
    status?: string;
    source?: 'ALL' | 'RETAILER' | 'SALESMAN' | 'PHONE_ADMIN';
  }>({});
  const [selectedPermissionUserId, setSelectedPermissionUserId] = useState<string | undefined>(undefined);

  // Header & shell UI state
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [createOrderModalOpen, setCreateOrderModalOpen] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; msg: string } | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mi_admin_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [selectedInvoiceOrder, setSelectedInvoiceOrder] = useState<Order | null>(null);

  // Payments Ledger state
  const [paymentSearch, setPaymentSearch] = useState('');
  const [reverseTargetPayment, setReverseTargetPayment] = useState<PaymentCollection | null>(null);
  const [reversalReason, setReversalReason] = useState('');

  // Company Profile & Integrations form state
  const [companyForm, setCompanyForm] = useState({ ...companySettings });
  const [settingsSavedMsg, setSettingsSavedMsg] = useState(false);
  const [intForm, setIntForm] = useState({
    busyIntegrationMode: (integrationSettings?.busyIntegrationMode || 'MANUAL_CSV_AND_PDF') as 'MANUAL_CSV_AND_PDF' | 'API_READY',
    busyCompanyCode: integrationSettings?.busyCompanyCode || 'MI-SOJAT-01',
    busyApiEndpoint: integrationSettings?.busyApiEndpoint || '',
    whatsappRelayMode: (integrationSettings?.whatsappRelayMode || 'DEEP_LINK') as 'DEEP_LINK' | 'API_READY',
    smsGatewayMode: (integrationSettings?.smsGatewayMode || 'LOCAL_LOG') as 'LOCAL_LOG' | 'API_READY',
  });
  const [intFeedback, setIntFeedback] = useState<string | null>(null);

  useEffect(() => {
    setCompanyForm({ ...companySettings });
  }, [companySettings]);

  useEffect(() => {
    if (integrationSettings) {
      setIntForm({
        busyIntegrationMode: integrationSettings.busyIntegrationMode || 'MANUAL_CSV_AND_PDF',
        busyCompanyCode: integrationSettings.busyCompanyCode || 'MI-SOJAT-01',
        busyApiEndpoint: integrationSettings.busyApiEndpoint || '',
        whatsappRelayMode: integrationSettings.whatsappRelayMode || 'DEEP_LINK',
        smsGatewayMode: integrationSettings.smsGatewayMode || 'LOCAL_LOG',
      });
    }
  }, [integrationSettings]);

  const showToast = (msg: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ ok: type === 'ok', msg });
    window.setTimeout(() => setToast(null), 3500);
  };

  const toggleAdminSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('mi_admin_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const openSection = (
    section: AdminModuleKey,
    subTab?: string,
    opts?: {
      orderStatus?: string;
      approvalTab?: 'CENTRAL_QUEUE' | 'RETAILERS' | 'PAYMENTS' | 'RETURNS' | 'CLOSINGS';
    }
  ) => {
    setActiveSection(section);
    if (subTab) {
      setSubTabBySection((prev) => ({ ...prev, [section]: subTab }));
    }
    if (opts?.orderStatus !== undefined) {
      setOrderListFilter({ status: opts.orderStatus, source: 'ALL' });
    }
    if (opts?.approvalTab) {
      setApprovalInitialSubTab(opts.approvalTab);
    }
    setExpandedGroups((prev) => ({ ...prev, [section]: true }));
    setMobileMenuOpen(false);
    setQuickCreateOpen(false);
  };

  useEffect(() => {
    const onGlobalNav = (ev: Event) => {
      const detail = (ev as CustomEvent<{ targetTab?: string }>).detail;
      if (!detail?.targetTab) return;
      const map: Record<string, { sec: AdminModuleKey; sub?: string }> = {
        orders: { sec: 'SEC_ORDERS', sub: 'ALL_ORDERS' },
        retailers: { sec: 'SEC_SHOPS', sub: 'ALL_SHOPS' },
        salesmen: { sec: 'SEC_SALESMAN_BEAT', sub: 'SALESMAN_DASH' },
        users: { sec: 'SEC_EMPLOYEES', sub: 'DIRECTORY' },
        inventory: { sec: 'SEC_PRODUCTS', sub: 'INVENTORY' },
        finance: { sec: 'SEC_ACCOUNTS', sub: 'PAYMENTS_LEDGER' },
        expenses: { sec: 'SEC_ACCOUNTS', sub: 'EXPENSES' },
        purchases: { sec: 'SEC_PRODUCTS', sub: 'PURCHASE' },
        leaves: { sec: 'SEC_EMPLOYEES', sub: 'LEAVES' },
      };
      const target = map[detail.targetTab];
      if (target) openSection(target.sec, target.sub);
    };
    window.addEventListener('erp:navigate', onGlobalNav);
    return () => window.removeEventListener('erp:navigate', onGlobalNav);
  }, []);

  // =========================================================================
  // LIVE COUNTERS FOR 12-MODULE SIDEBAR (REAL SQLITE STATE ONLY)
  // =========================================================================
  const todayIso = new Date().toISOString().slice(0, 10);
  const pendingOrdersCount = orders.filter((o) => o.status === 'PENDING_APPROVAL').length;
  const pendingBillingCount = orders.filter(
    (o) =>
      o.status === 'PENDING_BILLING' ||
      o.status === 'PACKED' ||
      (o.status === 'BILLED_DISPATCHED' && !o.busyInvoiceNumber)
  ).length;
  const pendingPackingCount = orders.filter(
    (o) =>
      o.status === 'PENDING_PACKING' ||
      o.status === 'PACKING_IN_PROGRESS' ||
      o.status === 'PACKING_CORRECTION_PENDING'
  ).length;
  const pendingDeliveryCount = orders.filter(
    (o) =>
      o.status === 'BILLED_DISPATCHED' ||
      o.status === 'DELIVERY_SCHEDULED' ||
      o.status === 'OUT_FOR_DELIVERY'
  ).length;

  const validPayments = useMemo(
    () => payments.filter((p) => p.status !== 'REJECTED' && p.status !== 'REVERSED'),
    [payments]
  );
  const totalPaymentsCollected = validPayments.reduce((s, p) => s + (p.amount || 0), 0);
  const pendingVerificationPaymentsCount = payments.filter((p) => {
    const st = p.verificationStatus || p.status;
    return st === 'PENDING_APPROVAL' || st === 'UNDER_VERIFICATION' || st === 'INFO_REQUESTED';
  }).length;
  const cashHandoverPendingCount =
    cashHandoverRecords.filter((h) => h.status === 'SUBMITTED').length +
    employeeCollectionClosings.filter(
      (c) => c.status === 'SUBMITTED_BY_SALESMAN' || c.status === 'PENDING_BILLER_VERIFICATION'
    ).length +
    dayClosings.filter((c) => c.status !== 'VERIFIED_BY_ADMIN').length;

  const shopsOnHoldCount = retailers.filter((r) => r.holdMode && r.holdMode !== 'ACTIVE').length;
  const newRegistrationsCount = retailers.filter((r) => r.status === 'PENDING_APPROVAL').length;
  const staffList = useMemo(() => users.filter((u) => u.role !== 'RETAILER'), [users]);
  const todayAttendanceCount = attendance.filter((a) => a.date === todayIso).length;
  const pendingLeavesCount = leaveRequests.filter((l) => l.status === 'PENDING').length;
  const openComplaintsCount = complaints.filter(
    (c) => c.status !== 'RESOLVED' && c.status !== 'REJECTED' && c.status !== 'CLOSED'
  ).length;
  const lowStockCount = products.filter((p) => (p.stockCases ?? 0) <= (p.minStockCases ?? 10)).length;
  const activeQuarantinesCount = warehouseDamageReports.filter((w) => w.quarantineStatus === 'QUARANTINED').length;
  const pendingExpensesCount = staffExpenses.filter((e) => e.status === 'PENDING').length;

  const pendingApprovalsTotal =
    genericApprovalRequests.filter(
      (g) => g.status === 'PENDING' || g.status === 'UNDER_REVIEW' || g.status === 'CORRECTION_REQUESTED'
    ).length +
    returns.filter((r) => r.status === 'PENDING_APPROVAL').length +
    retailers.filter((r) => r.status === 'PENDING_APPROVAL').length +
    retailers.filter((r) => r.pendingEditRequest !== undefined).length +
    packingRequests.filter((r) => r.status === 'PENDING').length +
    payments.filter((p) => p.status === 'PENDING_APPROVAL').length +
    dayClosings.filter((c) => c.status !== 'VERIFIED_BY_ADMIN').length;

  const websitePendingCount =
    cataloguePdfs.filter((c) => c.approvalStatus === 'PENDING_APPROVAL').length +
    websiteBanners.filter((b) => b.approvalStatus === 'PENDING_APPROVAL').length +
    schemeTemplates.filter((s) => s.status === 'PENDING_APPROVAL').length +
    customerEnquiries.filter((e) => e.status === 'NEW').length;

  // =========================================================================
  // FINAL 12-MODULE ERP SIDEBAR STRUCTURE (A through L — ZERO DUPLICATES)
  // =========================================================================
  const sidebarModules: SidebarModuleDef[] = [
    {
      key: 'SEC_DASHBOARD',
      code: 'A',
      title: 'Dashboard',
      subtitle: 'Admin Overview, Live Operations, Pending Approvals & Alerts',
      module: 'DASHBOARD',
      icon: LayoutDashboard,
      badgeCount: pendingApprovalsTotal > 0 ? pendingApprovalsTotal : undefined,
      alert: pendingApprovalsTotal > 0,
      subTabs: [
        { id: 'OVERVIEW', label: 'Admin Overview' },
        { id: 'MASTER_CONTROL', label: 'Master Control (7 Portals)' },
        { id: 'ALERTS_CENTRE', label: 'Alerts & Pending Work (15)' },
        { id: 'HISTORICAL_SEARCH', label: 'Global Historical Search' },
        { id: 'PENDING_WORK', label: `Pending Approvals (${pendingApprovalsTotal})` },
        { id: 'BULK_ACTIONS', label: 'Bulk Actions' },
      ],
    },
    {
      key: 'SEC_ORDERS',
      code: 'B',
      title: 'Order & Operations',
      subtitle: 'All Sales Orders, 12-Step Timeline, Packing Management, Ready to Bill & Billing Sync',
      module: 'ORDERS',
      icon: ShoppingCart,
      badgeCount: pendingOrdersCount + pendingPackingCount + pendingBillingCount || orders.length,
      alert: pendingOrdersCount > 0,
      subTabs: [
        { id: 'ALL_ORDERS', label: `All Sales Orders (${orders.length})` },
        { id: 'ORDER_TIMELINE', label: '12-Step Order Timeline' },
        { id: 'LIVE_OPS', label: 'Order Tracking & Live Ops' },
        { id: 'PACKER_CONTROL', label: `Packing Management (${pendingPackingCount})` },
        { id: 'BILLING_SYNC', label: `Ready to Bill & Billing (${pendingBillingCount})` },
        { id: 'LOCKED_UNLOCK', label: 'Locked Order Unlock' },
        { id: 'ORDER_WORKFLOW_RULES', label: 'Order & Packing Rules' },
      ],
    },
    {
      key: 'SEC_SHOPS',
      code: 'C',
      title: 'Shop & Customer',
      subtitle: 'All Shops, KYC, Accounts, Restrictions, Notices & Adjustments',
      module: 'SHOPKEEPERS',
      icon: Store,
      badgeCount: newRegistrationsCount + shopsOnHoldCount > 0 ? newRegistrationsCount + shopsOnHoldCount : retailers.length,
      alert: newRegistrationsCount > 0,
      subTabs: [
        { id: 'ALL_SHOPS', label: `All Shops (${retailers.length})` },
        { id: 'KYC_VERIFICATION', label: `Shop KYC & Re-KYC (${newRegistrationsCount})` },
        { id: 'ACCOUNT_LOGINS', label: 'Shopkeeper Accounts' },
        { id: 'SHOP_RESTRICTIONS', label: 'Restrictions & Notices' },
        { id: 'SHOP_ADJUSTMENTS', label: 'Account Adjustments' },
        { id: 'BLOCKED_HOLD', label: `Blocked / Hold (${shopsOnHoldCount})` },
        { id: 'CREDIT_POLICY', label: 'Credit Policy' },
      ],
    },
    {
      key: 'SEC_EMPLOYEES',
      code: 'D',
      title: 'Employee & Workforce',
      subtitle: 'All Employees, Historical Reports, Attendance, Leave, Salary, KYC Docs & Live Activity',
      module: 'USERS',
      icon: Users,
      badgeCount: pendingLeavesCount > 0 ? pendingLeavesCount : staffList.length,
      alert: pendingLeavesCount > 0,
      subTabs: [
        { id: 'DIRECTORY', label: `All Employees (${staffList.length})` },
        { id: 'EMPLOYEE_HISTORY', label: 'Employee Reports & History' },
        { id: 'STAFF_ROSTER', label: 'Duty Roster & Targets' },
        { id: 'ATTENDANCE', label: `Attendance (${todayAttendanceCount})` },
        { id: 'LEAVES', label: `Leave Management (${pendingLeavesCount})` },
        { id: 'PAYROLL', label: 'Staff Salary Management' },
        { id: 'EMP_KYC', label: 'Employee KYC & Docs' },
        { id: 'LIVE_ACTIVITY', label: 'Employee Activity & Live Map' },
      ],
    },
    {
      key: 'SEC_SALESMAN_BEAT',
      code: 'E',
      title: 'Salesman & Beat',
      subtitle: 'Staff Sales Analytics, Shared Village & Multi-Village Beat Master, Route Planning',
      module: 'ORDERS',
      icon: MapPin,
      badgeCount: beats.length || villages.length,
      subTabs: [
        { id: 'STAFF_SALES', label: 'Staff Sales Management' },
        { id: 'VILLAGES_BEATS', label: `Village & Beat Master (${beats.length})` },
        { id: 'MULTI_BEAT_ASSIGN', label: 'Salesman Multi-Beat Assign' },
        { id: 'BEAT_COVERAGE', label: 'Route & Beat Planning' },
        { id: 'SALESMAN_DASH', label: 'Salesman Transfer & Roster' },
        { id: 'FIELD_GPS', label: 'Salesman Visits & GPS' },
      ],
    },
    {
      key: 'SEC_DELIVERY',
      code: 'F',
      title: 'Delivery Management',
      subtitle: 'Delivery Boys, Route Assignment, Out for Delivery, Partial/Failed & Closing',
      module: 'ORDERS',
      icon: Truck,
      badgeCount: pendingDeliveryCount > 0 ? pendingDeliveryCount : undefined,
      subTabs: [
        { id: 'DELIVERY_BOYS', label: 'Delivery Boys & Assignment' },
        { id: 'DELIVERY_CONTROL', label: `Tracking & Status (${pendingDeliveryCount})` },
        { id: 'DELIVERY_CLOSING', label: 'Delivery Boy Daily Closing' },
        { id: 'DELIVERY_RULES', label: 'Delivery & OTP Rules' },
      ],
    },
    {
      key: 'SEC_PRODUCTS',
      code: 'G',
      title: 'Product & Inventory',
      subtitle: 'Company Master, Product Master, Pricing, Stock Overview, Visibility & Warehouses',
      module: 'BILLING',
      icon: Package,
      badgeCount: lowStockCount + activeQuarantinesCount > 0 ? lowStockCount + activeQuarantinesCount : products.length,
      alert: lowStockCount > 0,
      subTabs: [
        { id: 'PRODUCTS', label: `Product & Company Master (${products.length})` },
        { id: 'INVENTORY', label: `Smart Stock & Alerts (${lowStockCount} Low)` },
        { id: 'STOCK_INWARD', label: 'Stock Inward & Valuation' },
        { id: 'AREA_VISIBILITY', label: 'Product & Area Visibility' },
        { id: 'PRODUCT_VISIBILITY', label: 'Price & Stock Visibility' },
        { id: 'SCHEMES', label: `Targets, Schemes & Incentives (${schemes.length})` },
        { id: 'WAREHOUSE_BRANCH', label: 'Warehouses & Transfers' },
        { id: 'PURCHASE', label: 'Purchases & Suppliers' },
        { id: 'MANUFACTURING', label: 'Paper Cup Unit' },
      ],
    },
    {
      key: 'SEC_ACCOUNTS',
      code: 'H',
      title: 'Accounts & Finance',
      subtitle: 'Payment In, Verification, Outstanding, Expenses, Day Book & Cash Closing',
      module: 'FINANCE',
      icon: WalletCards,
      badgeCount:
        pendingVerificationPaymentsCount + cashHandoverPendingCount + pendingExpensesCount > 0
          ? pendingVerificationPaymentsCount + cashHandoverPendingCount + pendingExpensesCount
          : undefined,
      alert: pendingVerificationPaymentsCount > 0 || cashHandoverPendingCount > 0,
      subTabs: [
        { id: 'PAYMENT_CONTROL', label: 'Payment In & Collection Centre' },
        { id: 'PAYMENT_VERIFICATION', label: `UTR / Cheque Verify (${pendingVerificationPaymentsCount})` },
        { id: 'PAYMENTS_LEDGER', label: `Payment History (${payments.length})` },
        { id: 'OUTSTANDING', label: 'Outstanding Management' },
        { id: 'EXPENSES', label: `Employee Expenses (${pendingExpensesCount})` },
        { id: 'CASH_HANDOVER_CLOSING', label: `Day Book & Cash Closing (${cashHandoverPendingCount})` },
        { id: 'CREDIT_DEBIT_NOTES', label: 'Adjustments & Reconciliation' },
      ],
    },
    {
      key: 'SEC_COMPLAINTS',
      code: 'I',
      title: 'Complaint & Support',
      subtitle: 'All Shopkeeper Complaints, Delivery Queries, Returns & Internal Team Chat',
      module: 'SHOPKEEPERS',
      icon: MessageSquareWarning,
      badgeCount: openComplaintsCount + chatUnreadCount > 0 ? openComplaintsCount + chatUnreadCount : undefined,
      alert: openComplaintsCount > 0,
      subTabs: [
        { id: 'ALL_COMPLAINTS', label: `Complaint Centre (${openComplaintsCount})` },
        { id: 'TEAM_CHAT', label: `Team & Order Chat (${chatUnreadCount})` },
      ],
    },
    {
      key: 'SEC_REPORTS',
      code: 'J',
      title: 'Reports & Analytics',
      subtitle: 'Sales, Operations, Finance, Employee, KYC, Stock & Saved Report Filters',
      module: 'REPORTS',
      icon: BarChart3,
      subTabs: [
        { id: 'MASTER_REPORTS', label: 'Central Reports Hub' },
        { id: 'PROFIT_LOSS', label: 'Profit & Business Analytics' },
        { id: 'DAILY_PACKING_REPORT', label: 'Packer Performance Report' },
        { id: 'DELIVERY_DAILY_REPORTS', label: 'Delivery Performance Report' },
        { id: 'REPORT_HISTORY', label: 'Saved Report History' },
      ],
    },
    {
      key: 'SEC_WEBSITE',
      code: 'K',
      title: 'Website & App',
      subtitle: 'Homepage CMS, Banners, Public Catalogue PDFs, Communication Centre & App Settings',
      module: 'SETTINGS',
      icon: Globe,
      badgeCount: websitePendingCount > 0 ? websitePendingCount : undefined,
      alert: websitePendingCount > 0,
      subTabs: [
        { id: 'CMS_POLICIES', label: 'Website CMS, Banners & Policies' },
        { id: 'CATALOGUE_PDFS', label: `Catalogue PDFs (${cataloguePdfs.length})` },
        { id: 'NOTIFICATIONS', label: 'Communication Centre' },
        { id: 'APP_PERMISSIONS', label: 'App Permissions & Privacy' },
      ],
    },
    {
      key: 'SEC_SYSTEM',
      code: 'L',
      title: 'System & Security',
      subtitle: 'Unified Admin, Role & Permission Matrix, Audit Logs, System Health & Backups',
      module: 'SETTINGS',
      icon: Lock,
      subTabs: [
        { id: 'ROLE_PERMISSIONS', label: 'Role & Permission Matrix' },
        { id: 'LOGIN_SECURITY', label: 'Unified Admin & Login Activity' },
        { id: 'AUDIT_TIMELINE', label: `Audit Logs (${auditLogs.length})` },
        { id: 'SYSTEM_HEALTH', label: 'System Health & Duplicates' },
        { id: 'BACKUPS', label: 'Backup & Restore' },
        { id: 'INTEGRATIONS', label: 'BUSY & Integrations' },
        { id: 'BUSINESS_CONFIG', label: 'Business Config (Gateway, QR, Bank, Series, FY)' },
        { id: 'PAYMENT_GATEWAY', label: 'Payment Gateway Settings' },
        { id: 'SYSTEM_SETTINGS', label: 'System Settings & Firm Profile' },
        { id: 'MY_ACCOUNT', label: 'My Admin Account' },
      ],
    },
  ];

  const visibleModules = useMemo(() => {
    const q = sidebarSearch.trim().toLowerCase();
    return sidebarModules
      .filter((item) => hasClientModulePermission(effectivePermissions, currentUser?.role, item.module, 'VIEW'))
      .filter(
        (item) =>
          !q ||
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.subTabs.some((st) => st.label.toLowerCase().includes(q))
      );
  }, [sidebarModules, effectivePermissions, currentUser?.role, sidebarSearch]);

  const activeModule = sidebarModules.find((m) => m.key === activeSection) || sidebarModules[0];
  const currentSubTab = subTabBySection[activeSection] || activeModule.subTabs[0]?.id || '';
  const activeSubTabLabel = activeModule.subTabs.find((st) => st.id === currentSubTab)?.label || '';

  const mapGlobalTab = (tabKey: string) => {
    if (tabKey === 'ROLE_PERMISSIONS') {
      setPermConsoleTab('ROLE_DEFAULTS');
      openSection('SEC_SYSTEM', 'ROLE_PERMISSIONS');
    } else if (tabKey === 'GRANULAR_PERMISSIONS') {
      setPermConsoleTab('GRANULAR_USER');
      openSection('SEC_SYSTEM', 'ROLE_PERMISSIONS');
    } else if (tabKey === 'PAYROLL') openSection('SEC_EMPLOYEES', 'PAYROLL');
    else if (tabKey === 'ATTENDANCE') openSection('SEC_EMPLOYEES', 'ATTENDANCE');
    else if (tabKey === 'LEAVE_HOLIDAY') openSection('SEC_EMPLOYEES', 'LEAVES');
    else if (tabKey === 'SYSTEM_SECURITY') openSection('SEC_SYSTEM', 'BACKUPS');
    else if (tabKey === 'REPORTS') openSection('SEC_REPORTS', 'MASTER_REPORTS');
    else if (tabKey === 'FRONT_PAGE_CMS') openSection('SEC_WEBSITE', 'CMS_POLICIES');
    else if (tabKey === 'SETTINGS') {
      setSysSettingsSubTab('FIRM_PROFILE');
      openSection('SEC_SYSTEM', 'SYSTEM_SETTINGS');
    }
  };

  const handleGlobalSearchSelect = (match: GlobalSearchMatch) => {
    openSection(match.targetSection as AdminModuleKey, match.targetSubTab);
    if (match.type === 'ORDER' || match.type === 'BILL') {
      const ord = orders.find((o) => o.id === match.recordId);
      if (ord && match.type === 'BILL') {
        setSelectedInvoiceOrder(ord);
      }
    }
  };

  const formattedDate = useMemo(
    () =>
      new Date().toLocaleDateString('en-IN', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
    []
  );

  // =========================================================================
  // MIDNIGHT NAVY COMPACT EXPANDABLE ERP SIDEBAR
  // =========================================================================
  const renderSidebarNav = (onSelectClose?: () => void) => (
    <nav className="flex-1 overflow-y-auto space-y-0.5 pr-0.5" aria-label="Admin Portal Navigation">
      {visibleModules.map((item) => {
        const Icon = item.icon;
        const isActive = activeSection === item.key;
        const isExpanded = Boolean(expandedGroups[item.key]) || Boolean(sidebarSearch.trim());
        return (
          <div key={item.key}>
            <div className="flex items-center">
              <button
                type="button"
                onClick={() => {
                  openSection(item.key);
                  onSelectClose?.();
                }}
                title={sidebarCollapsed ? `${item.code}. ${item.title}` : undefined}
                className={`flex-1 min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center justify-between gap-2 transition cursor-pointer ${
                  isActive
                    ? 'bg-blue-600 text-white font-semibold'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-white' : item.alert ? 'text-amber-400' : 'text-slate-400'
                    }`}
                  />
                  {!sidebarCollapsed && (
                    <span className="truncate">
                      <span className="font-mono text-[10px] opacity-65 mr-1">{item.code}.</span>
                      {item.title}
                    </span>
                  )}
                </span>
                {!sidebarCollapsed && (
                  <span className="flex items-center gap-1 shrink-0">
                    {item.badgeCount !== undefined && (
                      <span
                        className={`font-mono text-[10px] tabular-nums ${
                          isActive
                            ? 'text-blue-100'
                            : item.alert
                            ? 'text-amber-400 font-bold'
                            : 'text-slate-400'
                        }`}
                      >
                        {item.badgeCount}
                      </span>
                    )}
                    {item.subTabs.length > 1 && (
                      <span
                        role="button"
                        tabIndex={0}
                        aria-label={`Toggle ${item.title} submenu`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedGroups((prev) => ({ ...prev, [item.key]: !prev[item.key] }));
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            setExpandedGroups((prev) => ({ ...prev, [item.key]: !prev[item.key] }));
                          }
                        }}
                        className="p-0.5 rounded hover:bg-white/10"
                      >
                        {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                      </span>
                    )}
                  </span>
                )}
              </button>
            </div>

            {!sidebarCollapsed && isExpanded && item.subTabs.length > 1 && (
              <div className="ml-6 mt-0.5 mb-1 pl-2.5 border-l border-slate-700/80 space-y-0.5">
                {item.subTabs.map((st) => {
                  const subActive = isActive && currentSubTab === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => {
                        openSection(item.key, st.id);
                        onSelectClose?.();
                      }}
                      className={`w-full text-left px-2 py-1.5 rounded-md text-[11px] transition cursor-pointer truncate ${
                        subActive
                          ? 'bg-slate-800 text-white font-semibold'
                          : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
                      }`}
                    >
                      {st.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div
      data-role="ADMIN"
      className="min-h-[calc(100vh-56px)] bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
    >
      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 px-4 py-2.5 rounded-lg border shadow-lg text-xs font-semibold flex items-center gap-2 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700">
          {toast.ok ? (
            <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}

      <div className="max-w-[1720px] mx-auto flex items-start">
        {/* Desktop Midnight Navy Sidebar */}
        <aside
          className={`hidden lg:flex flex-col shrink-0 sticky top-14 h-[calc(100vh-56px)] bg-[#0F172A] text-slate-100 border-r border-slate-800 transition-all duration-150 ${
            sidebarCollapsed ? 'w-16 p-2' : 'w-64 p-3'
          }`}
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 mb-2 border-b border-slate-800">
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">Admin ERP Console</div>
                <div className="text-[10px] text-slate-400 truncate">Unified Admin · 12 Modules</div>
              </div>
            )}
            <button
              type="button"
              onClick={toggleAdminSidebar}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer shrink-0"
            >
              {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
          </div>

          {!sidebarCollapsed && (
            <div className="relative mb-2.5">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                placeholder="Filter menu..."
                className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-slate-800/90 border border-slate-700 text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
              />
            </div>
          )}

          {renderSidebarNav()}
        </aside>

        {/* Mobile Drawer Sidebar */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-slate-950/60"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative w-72 max-w-[85vw] h-full bg-[#0F172A] text-slate-100 p-3 flex flex-col z-10 shadow-2xl">
              <div className="flex items-center justify-between pb-3 mb-2 border-b border-slate-800">
                <div>
                  <div className="text-xs font-bold text-white">Monika Industries Admin</div>
                  <div className="text-[10px] text-slate-400">Unified Admin · 12 Modules</div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-300 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="relative mb-2.5">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={sidebarSearch}
                  onChange={(e) => setSidebarSearch(e.target.value)}
                  placeholder="Filter menu..."
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-100 placeholder:text-slate-400"
                />
              </div>
              {renderSidebarNav(() => setMobileMenuOpen(false))}
            </aside>
          </div>
        )}

        {/* Main Operations Workspace */}
        <main className="flex-1 min-w-0 px-3 sm:px-5 lg:px-6 py-4 space-y-4">
          {/* Top Operations Bar: Breadcrumb + Date + Global Search + Quick Create + Alerts + Theme */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open Admin navigation"
                className="lg:hidden p-2 rounded-lg bg-[#0F172A] text-white cursor-pointer shrink-0"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
                  <span>Admin</span>
                  <span aria-hidden="true">/</span>
                  <span className="font-semibold text-blue-600 dark:text-blue-400 truncate">
                    {activeModule.code}. {activeModule.title}
                  </span>
                  {activeSubTabLabel && (
                    <>
                      <span aria-hidden="true">/</span>
                      <span className="truncate">{activeSubTabLabel}</span>
                    </>
                  )}
                </div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2 mt-0.5">
                  <span className="truncate">{currentUser?.name?.split('(')[0]?.trim() || 'Admin'}</span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {formattedDate}
                  </span>
                </div>
              </div>
            </div>

            {/* Global Search across all authorized records */}
            <AdminGlobalSearchBar onSelectMatch={handleGlobalSearchSelect} />

            {/* Right Utility Controls */}
            <div className="flex items-center gap-1.5 shrink-0">
              {/* Quick Create Menu */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setQuickCreateOpen((p) => !p)}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Quick Create</span>
                </button>
                {quickCreateOpen && (
                  <div className="absolute right-0 top-full mt-1.5 w-52 z-40 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setQuickCreateOpen(false);
                        setCreateOrderModalOpen(true);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 font-medium cursor-pointer"
                    >
                      Create New Sales Order
                    </button>
                    <button
                      type="button"
                      onClick={() => openSection('SEC_SHOPS', 'ALL_SHOPS')}
                      className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 font-medium cursor-pointer"
                    >
                      Register / Manage Shop
                    </button>
                    <button
                      type="button"
                      onClick={() => openSection('SEC_EMPLOYEES', 'DIRECTORY')}
                      className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 font-medium cursor-pointer"
                    >
                      Add New Employee
                    </button>
                    <button
                      type="button"
                      onClick={() => openSection('SEC_ACCOUNTS', 'PAYMENT_CONTROL')}
                      className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 font-medium cursor-pointer"
                    >
                      Record Payment In
                    </button>
                    <button
                      type="button"
                      onClick={() => openSection('SEC_WEBSITE', 'NOTIFICATIONS')}
                      className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 font-medium cursor-pointer"
                    >
                      Publish Notice / Alert
                    </button>
                  </div>
                )}
              </div>

              {/* Pending Approvals / Alerts shortcut */}
              <button
                type="button"
                onClick={() => openSection('SEC_DASHBOARD', 'PENDING_WORK', { approvalTab: 'CENTRAL_QUEUE' })}
                title="Pending Approvals & Alerts"
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                  pendingApprovalsTotal > 0
                    ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Bell className="w-3.5 h-3.5" />
                <span className="font-mono tabular-nums">{pendingApprovalsTotal}</span>
              </button>

              {/* Compact Light / Dark Theme Toggle */}
              <button
                type="button"
                onClick={toggleUserTheme}
                title={resolvedThemeMode === 'DARK' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                aria-label="Toggle Light/Dark Theme"
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                {resolvedThemeMode === 'DARK' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
              </button>

              {/* Preview Role Desk Switcher */}
              <select
                aria-label="Preview Another Role Desk"
                value=""
                onChange={(e) => {
                  const val = e.target.value as UserRole;
                  if (val) void switchRole(val);
                }}
                className="hidden sm:block px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium cursor-pointer"
              >
                <option value="">Switch Desk...</option>
                <option value="BILLER">Biller Desk</option>
                <option value="SALESMAN">Salesman Desk</option>
                <option value="PACKER">Packer Desk</option>
                <option value="DELIVERY_BOY">Delivery Desk</option>
                <option value="RETAILER">Shopkeeper Portal</option>
                <option value="DESIGN_MANAGER">Design Manager</option>
              </select>
            </div>
          </div>

          {/* Horizontal Sub-Module Tabs (Single-Line Clean Segmented Bar) */}
          {activeModule.subTabs.length > 1 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 flex items-center gap-1.5 overflow-x-auto">
              {activeModule.subTabs.map((st) => {
                const isSubActive = currentSubTab === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => openSection(activeSection, st.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      isSubActive
                        ? 'bg-[#0F172A] dark:bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {st.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* =============================================================== */}
          {/* A. DASHBOARD                                                    */}
          {/* =============================================================== */}
          {activeSection === 'SEC_DASHBOARD' && (
            <>
              {currentSubTab === 'OVERVIEW' && (
                <AdminSmartOverview
                  onNavigate={openSection}
                  onOpenCreateOrder={() => setCreateOrderModalOpen(true)}
                />
              )}
              {currentSubTab === 'MASTER_CONTROL' && (
                <AdminMasterControlPanel onNavigate={(s, sub) => openSection(s as AdminModuleKey, sub)} />
              )}
              {currentSubTab === 'ALERTS_CENTRE' && (
                <AdminAlertWorkCentrePanel onNavigate={(s, sub) => openSection(s as AdminModuleKey, sub)} />
              )}
              {currentSubTab === 'HISTORICAL_SEARCH' && (
                <AdminHistoricalSearchPanel onNavigate={(s, sub) => openSection(s as AdminModuleKey, sub)} />
              )}
              {currentSubTab === 'PENDING_WORK' && (
                <AdminApprovalsTab
                  initialSubTab={approvalInitialSubTab}
                  onViewOrderInvoice={setSelectedInvoiceOrder}
                />
              )}
              {currentSubTab === 'BULK_ACTIONS' && (
                <AdminSmartInsightsPanel mode="BULK_ACTIONS" onNavigate={(s, sub) => openSection(s as AdminModuleKey, sub)} />
              )}
            </>
          )}

          {/* =============================================================== */}
          {/* B. ORDER & OPERATIONS                                           */}
          {/* =============================================================== */}
          {activeSection === 'SEC_ORDERS' && (
            <>
              {currentSubTab === 'ALL_ORDERS' && (
                <div className="space-y-3">
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { label: 'All Orders', status: undefined, source: 'ALL' as const },
                        { label: 'Pending Approval', status: 'PENDING_APPROVAL', source: 'ALL' as const },
                        { label: 'Pending Packing', status: 'PENDING_PACKING', source: 'ALL' as const },
                        { label: 'Packed / Ready to Bill', status: 'PACKED', source: 'ALL' as const },
                        { label: 'Out for Delivery', status: 'OUT_FOR_DELIVERY', source: 'ALL' as const },
                        { label: 'Delivered', status: 'DELIVERED', source: 'ALL' as const },
                        { label: 'Failed / Returned', status: 'DELIVERY_FAILED', source: 'ALL' as const },
                        { label: 'Cancelled', status: 'CANCELLED', source: 'ALL' as const },
                        { label: 'Shopkeeper Self', status: undefined, source: 'RETAILER' as const },
                        { label: 'Salesman', status: undefined, source: 'SALESMAN' as const },
                        { label: 'Biller / Phone', status: undefined, source: 'PHONE_ADMIN' as const },
                      ].map((chip) => {
                        const active =
                          orderListFilter.status === chip.status &&
                          (orderListFilter.source || 'ALL') === chip.source;
                        return (
                          <button
                            key={chip.label}
                            type="button"
                            onClick={() => setOrderListFilter({ status: chip.status, source: chip.source })}
                            className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                            }`}
                          >
                            {chip.label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openSection('SEC_DELIVERY', 'DELIVERY_BOYS')}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                      >
                        <Truck className="w-3.5 h-3.5 text-blue-600" />
                        <span>Delivery Assignment</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreateOrderModalOpen(true)}
                        className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Create New Order</span>
                      </button>
                    </div>
                  </div>
                  <AdminOrdersTab
                    key={`${orderListFilter.status || 'ALL'}-${orderListFilter.source || 'ALL'}`}
                    initialStatusFilter={orderListFilter.status}
                    initialSourceFilter={orderListFilter.source}
                    onViewOrderInvoice={setSelectedInvoiceOrder}
                  />
                </div>
              )}
              {currentSubTab === 'ORDER_TIMELINE' && <AdminOrderTimelinePanel />}
              {currentSubTab === 'LIVE_OPS' && (
                <div className="space-y-5">
                  <AdminLiveOperationsTab onOpenOrderInvoice={setSelectedInvoiceOrder} onSimulateRole={switchRole} />
                  <AdminMonitoringDelayTab initialView="MONITORING" />
                </div>
              )}
              {currentSubTab === 'PACKER_CONTROL' && <AdminPackerControlTab />}
              {currentSubTab === 'BILLING_SYNC' && (
                <AdminBillingFinanceTab initialView="BILLING" onViewOrderInvoice={setSelectedInvoiceOrder} />
              )}
              {currentSubTab === 'LOCKED_UNLOCK' && <AdminRestrictedCorrectionModal />}
              {currentSubTab === 'ORDER_WORKFLOW_RULES' && (
                <div className="space-y-5">
                  <AdminWorkflowSettingsSections mode="ORDER" />
                  <AdminWorkflowSettingsSections mode="PACKING" />
                </div>
              )}
            </>
          )}

          {/* =============================================================== */}
          {/* C. SHOP & CUSTOMER MANAGEMENT                                   */}
          {/* =============================================================== */}
          {activeSection === 'SEC_SHOPS' && (
            <>
              <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => openSection('SEC_ACCOUNTS', 'OUTSTANDING')}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-500 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Shop Outstanding &amp; Ageing</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => openSection('SEC_ACCOUNTS', 'PAYMENT_CONTROL')}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-500 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Record Shop Payment</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => openSection('SEC_COMPLAINTS', 'ALL_COMPLAINTS')}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-500 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Shop Complaints</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
              {currentSubTab === 'ALL_SHOPS' && (
                <AdminRetailersTab key="RET_ALL" initialFilter="ALL" onViewOrderInvoice={setSelectedInvoiceOrder} />
              )}
              {currentSubTab === 'KYC_VERIFICATION' && <ShopkeeperKycVerificationPanel />}
              {currentSubTab === 'ACCOUNT_LOGINS' && <ShopkeeperAccountLoginManager />}
              {currentSubTab === 'SHOP_RESTRICTIONS' && (
                <ShopkeeperRestrictionCentre onNotify={(msg, t) => showToast(msg, t)} />
              )}
              {currentSubTab === 'SHOP_ADJUSTMENTS' && (
                <BillerAccountAdjustmentPanel onNotify={(msg, t) => showToast(msg, t)} />
              )}
              {currentSubTab === 'BLOCKED_HOLD' && (
                <AdminRetailersTab key="RET_HOLD" initialFilter="HOLD" onViewOrderInvoice={setSelectedInvoiceOrder} />
              )}
              {currentSubTab === 'CREDIT_POLICY' && (
                <AdminWorkflowSettingsSections mode="SHOPKEEPER_CREDIT" />
              )}
            </>
          )}

          {/* =============================================================== */}
          {/* D. EMPLOYEE & WORKFORCE MANAGEMENT                              */}
          {/* =============================================================== */}
          {activeSection === 'SEC_EMPLOYEES' && (
            <>
              {currentSubTab === 'DIRECTORY' && (
                <AdminUsersDirectoryTab
                  key="EMP_DIR"
                  onOpenPermissionsForUser={(userId) => {
                    setSelectedPermissionUserId(userId);
                    setPermConsoleTab('GRANULAR_USER');
                    openSection('SEC_SYSTEM', 'ROLE_PERMISSIONS');
                  }}
                />
              )}
              {currentSubTab === 'EMPLOYEE_HISTORY' && <AdminEmployeeHistoryCentrePanel />}
              {currentSubTab === 'STAFF_ROSTER' && <AdminStaffTab />}
              {currentSubTab === 'ATTENDANCE' && <AdminAttendanceTab />}
              {currentSubTab === 'LEAVES' && <AdminLeaveHolidayTab />}
              {currentSubTab === 'PAYROLL' && <StaffSalaryManagementPanel mode="ADMIN" />}
              {currentSubTab === 'EMP_KYC' && <EmployeeKycVerificationPanel />}
              {currentSubTab === 'LIVE_ACTIVITY' && <LiveTrackingAndActivityPanel />}
            </>
          )}

          {/* =============================================================== */}
          {/* E. SALESMAN & BEAT MANAGEMENT (SHARED SINGLE VILLAGE/BEAT MASTER) */}
          {/* =============================================================== */}
          {activeSection === 'SEC_SALESMAN_BEAT' && (
            <>
              <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setCashDeskTab('CLOSING_DESK');
                    openSection('SEC_ACCOUNTS', 'CASH_HANDOVER_CLOSING');
                  }}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-500 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Salesman Daily Closing</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
              {currentSubTab === 'STAFF_SALES' && <StaffSalesManagementPanel mode="ADMIN" />}
              {currentSubTab === 'VILLAGES_BEATS' && <AreaBeatVillageManager />}
              {currentSubTab === 'MULTI_BEAT_ASSIGN' && <SalesmanAreaAssignmentManager />}
              {currentSubTab === 'BEAT_COVERAGE' && <RouteBeatPlanningPanel />}
              {currentSubTab === 'SALESMAN_DASH' && <AdminSalesmanManagementTab />}
              {currentSubTab === 'FIELD_GPS' && <GoogleMapLiveTracking />}
            </>
          )}

          {/* =============================================================== */}
          {/* F. DELIVERY MANAGEMENT                                          */}
          {/* =============================================================== */}
          {activeSection === 'SEC_DELIVERY' && (
            <>
              <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => openSection('SEC_REPORTS', 'DELIVERY_DAILY_REPORTS')}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-500 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Delivery Performance Reports</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
              {currentSubTab === 'DELIVERY_BOYS' && <DeliveryBoyManagementPanel />}
              {currentSubTab === 'DELIVERY_CONTROL' && <AdminDeliveryControlTab />}
              {currentSubTab === 'DELIVERY_CLOSING' && <DeliveryClosingMonitor />}
              {currentSubTab === 'DELIVERY_RULES' && <AdminWorkflowSettingsSections mode="DELIVERY" />}
            </>
          )}

          {/* =============================================================== */}
          {/* G. PRODUCT & INVENTORY MANAGEMENT                               */}
          {/* =============================================================== */}
          {activeSection === 'SEC_PRODUCTS' && (
            <>
              {currentSubTab === 'PRODUCTS' && <AdminProductsTab />}
              {currentSubTab === 'INVENTORY' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
                    <button
                      type="button"
                      onClick={() => setInventoryViewMode('SMART')}
                      className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                        inventoryViewMode === 'SMART'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      Smart Stock Alerts, Velocity &amp; Reorder
                    </button>
                    <button
                      type="button"
                      onClick={() => setInventoryViewMode('CLASSIC')}
                      className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                        inventoryViewMode === 'CLASSIC'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      Direct Stock Adjustments &amp; Damage Log
                    </button>
                  </div>
                  {inventoryViewMode === 'SMART' ? <SmartStockManagementPanel /> : <AdminInventoryTab />}
                </div>
              )}
              {currentSubTab === 'STOCK_INWARD' && <StockInwardPanel mode="ADMIN" />}
              {currentSubTab === 'AREA_VISIBILITY' && <ProductAreaVisibilityPanel portalMode="ADMIN" />}
              {currentSubTab === 'PRODUCT_VISIBILITY' && <AdminProductVisibilityTab />}
              {currentSubTab === 'SCHEMES' && <AdminSchemesTab />}
              {currentSubTab === 'WAREHOUSE_BRANCH' && <AdminWarehouseBranchTab />}
              {currentSubTab === 'PURCHASE' && <AdminPurchaseTab />}
              {currentSubTab === 'MANUFACTURING' && <AdminManufacturingTab />}
            </>
          )}

          {/* =============================================================== */}
          {/* H. ACCOUNTS & FINANCE                                           */}
          {/* =============================================================== */}
          {activeSection === 'SEC_ACCOUNTS' && (
            <>
              {currentSubTab === 'PAYMENT_CONTROL' && <PaymentControlCentre />}
              {currentSubTab === 'PAYMENT_VERIFICATION' && (
                <AdminBankingUpiTab key="VERIFY_TAB" initialTab="RECONCILIATION" />
              )}
              {currentSubTab === 'OUTSTANDING' && <AdminOutstandingAgingTab />}
              {currentSubTab === 'EXPENSES' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
                    <button
                      type="button"
                      onClick={() => setExpenseViewMode('CLAIMS')}
                      className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                        expenseViewMode === 'CLAIMS'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      Expense Claims &amp; Approvals ({pendingExpensesCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpenseViewMode('HIERARCHY')}
                      className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                        expenseViewMode === 'HIERARCHY'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      Expense Policy, Limits &amp; Reimbursement Desk
                    </button>
                  </div>
                  {expenseViewMode === 'CLAIMS' ? (
                    <AdminHrExpensesTab />
                  ) : (
                    <ExpenseWorkspace initialTab="CONFIG" />
                  )}
                </div>
              )}

              {currentSubTab === 'CASH_HANDOVER_CLOSING' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          { id: 'DAY_BOOK', label: 'Office Day Book' },
                          { id: 'HANDOVERS', label: 'Cash Handover Desk' },
                          { id: 'CLOSING_DESK', label: `Daily Closing & Denominations (${cashHandoverPendingCount})` },
                          { id: 'OFFICE_CLOSING', label: 'Daily Office Closing' },
                          { id: 'RULES', label: 'Closing Rules' },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setCashDeskTab(t.id)}
                          className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer whitespace-nowrap ${
                            cashDeskTab === t.id
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => openSection('SEC_ORDERS', 'LOCKED_UNLOCK')}
                      className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer px-2"
                    >
                      Reopen Closed Account →
                    </button>
                  </div>

                  {cashDeskTab === 'DAY_BOOK' && <BillerDayBookPanel />}
                  {cashDeskTab === 'HANDOVERS' && <EmployeeCashHandoverCentre />}
                  {cashDeskTab === 'OFFICE_CLOSING' && <DailyOfficeClosingPanel isAdminView={true} />}
                  {cashDeskTab === 'RULES' && <AdminWorkflowSettingsSections mode="COLLECTION" />}
                  {cashDeskTab === 'CLOSING_DESK' && (
                    <div className="space-y-4">
                      {dayClosings.length > 0 && (
                        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
                          <h3 className="font-bold text-sm">Field Salesman Day Closing Handovers</h3>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {dayClosings.map((c) => (
                              <div
                                key={c.id}
                                className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 space-y-2"
                              >
                                <div className="flex justify-between items-start">
                                  <div>
                                    <div className="font-bold">{c.salesmanName}</div>
                                    <div className="text-[11px] text-slate-500">{c.beatName}</div>
                                  </div>
                                  <span
                                    className={`text-[11px] font-bold ${
                                      c.status === 'VERIFIED_BY_ADMIN' ? 'text-teal-600' : 'text-amber-600'
                                    }`}
                                  >
                                    {c.status === 'VERIFIED_BY_ADMIN' ? 'Verified' : 'Pending Verification'}
                                  </span>
                                </div>
                                <div className="grid grid-cols-3 gap-2 py-1.5 border-y border-slate-200 dark:border-slate-700 font-mono tabular-nums text-[11px]">
                                  <div>Visits: <strong>{c.visitedShops}/{c.totalAssignedShops}</strong></div>
                                  <div>Orders: <strong>{c.ordersCount}</strong></div>
                                  <div>Cash: <strong className="text-teal-700 dark:text-teal-400">₹{c.cashCollected.toLocaleString('en-IN')}</strong></div>
                                </div>
                                {c.status !== 'VERIFIED_BY_ADMIN' && (
                                  <button
                                    type="button"
                                    onClick={() => verifyDayClosing(c.id)}
                                    className="px-3 py-1 bg-teal-600 hover:bg-teal-700 text-white rounded-md font-semibold cursor-pointer"
                                  >
                                    Verify Handover
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      <BillerDailyClosingPanel isAdminView={true} />
                    </div>
                  )}
                </div>
              )}

              {currentSubTab === 'CREDIT_DEBIT_NOTES' && (
                <div className="space-y-5">
                  <AdminBillingFinanceTab initialView="CREDIT_NOTES" onViewOrderInvoice={setSelectedInvoiceOrder} />
                  <AdminBillingFinanceTab initialView="RECONCILIATION" onViewOrderInvoice={setSelectedInvoiceOrder} />
                  <AdminSalesCollectionControlTab />
                </div>
              )}

              {currentSubTab === 'PAYMENTS_LEDGER' && (
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                    <div>
                      <h2 className="font-bold text-sm">Central Payment History &amp; Ledger</h2>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Approve, reject, or execute audited payment reversals (original entries are always preserved)
                      </p>
                    </div>
                    <span className="font-mono font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                      Total Collected: ₹{totalPaymentsCollected.toLocaleString('en-IN')}
                    </span>
                  </div>

                  <div className="relative w-full sm:w-80">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search receipt #, shop, collector..."
                      value={paymentSearch}
                      onChange={(e) => setPaymentSearch(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                    />
                  </div>

                  <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="py-2.5 px-3">Receipt #</th>
                          <th className="py-2.5 px-3">Shop</th>
                          <th className="py-2.5 px-3">Collector</th>
                          <th className="py-2.5 px-3">Mode / Ref</th>
                          <th className="py-2.5 px-3 text-right">Amount (₹)</th>
                          <th className="py-2.5 px-3 text-center">Status</th>
                          <th className="py-2.5 px-3 text-center">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {payments
                          .filter(
                            (p) =>
                              (p.receiptNumber || '').toLowerCase().includes(paymentSearch.toLowerCase()) ||
                              (p.retailerName || '').toLowerCase().includes(paymentSearch.toLowerCase()) ||
                              (p.collectorName || '').toLowerCase().includes(paymentSearch.toLowerCase())
                          )
                          .map((p) => (
                            <tr key={p.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                              <td className="py-2.5 px-3 font-mono font-semibold">{p.receiptNumber}</td>
                              <td className="py-2.5 px-3">
                                <div className="font-semibold">{p.retailerName}</div>
                                <div className="text-[11px] text-slate-500">{p.village}</div>
                              </td>
                              <td className="py-2.5 px-3">
                                {p.collectorName}{' '}
                                <span className="text-[10px] text-slate-500">({p.collectedByRole})</span>
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="font-semibold">{p.mode}</div>
                                <div className="text-[11px] text-slate-500 font-mono">
                                  {p.upiTxnId || (p.chequeNumber ? `Chq: ${p.chequeNumber}` : 'Cash / Direct')}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                                ₹{(p.amount || 0).toLocaleString('en-IN')}
                              </td>
                              <td className="py-2.5 px-3 text-center font-semibold text-[11px]">
                                <span
                                  className={
                                    p.status === 'VERIFIED'
                                      ? 'text-teal-600 dark:text-teal-400'
                                      : p.status === 'REJECTED' || p.status === 'REVERSED'
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : 'text-amber-600 dark:text-amber-400'
                                  }
                                >
                                  {p.status}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <div className="flex items-center justify-center gap-1">
                                  {p.status === 'PENDING_APPROVAL' && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => approvePayment(p.id)}
                                        className="p-1.5 rounded-md bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 cursor-pointer"
                                        title="Approve Payment"
                                      >
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => rejectPayment(p.id)}
                                        className="p-1.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 cursor-pointer"
                                        title="Reject Payment"
                                      >
                                        <XCircle className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}
                                  <button
                                    type="button"
                                    disabled={p.status === 'REVERSED'}
                                    onClick={() => {
                                      setReverseTargetPayment(p);
                                      setReversalReason('');
                                    }}
                                    className="p-1.5 rounded-md bg-rose-50 dark:bg-rose-950/40 disabled:opacity-40 text-rose-600 dark:text-rose-400 cursor-pointer"
                                    title="Reverse Payment"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>

                  {reverseTargetPayment && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
                      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 p-5 space-y-4">
                        <div className="flex items-center gap-2 text-rose-600">
                          <AlertTriangle className="w-5 h-5" />
                          <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">Confirm Payment Reversal</h3>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          Receipt <strong>{reverseTargetPayment.receiptNumber}</strong> ({reverseTargetPayment.retailerName} · ₹
                          {reverseTargetPayment.amount.toLocaleString('en-IN')}) will be marked <strong>REVERSED</strong> and outstanding will be restored.
                        </p>
                        <input
                          type="text"
                          required
                          placeholder="Mandatory reason (e.g. Cheque bounce / Wrong entry)"
                          value={reversalReason}
                          onChange={(e) => setReversalReason(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setReverseTargetPayment(null)}
                            className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={!reversalReason.trim()}
                            onClick={async () => {
                              if (!reversalReason.trim()) return;
                              await reversePayment(reverseTargetPayment.id, reversalReason.trim());
                              setReverseTargetPayment(null);
                            }}
                            className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-semibold cursor-pointer"
                          >
                            Confirm Reversal
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* =============================================================== */}
          {/* I. COMPLAINT & SUPPORT CENTRE                                   */}
          {/* =============================================================== */}
          {activeSection === 'SEC_COMPLAINTS' && (
            <>
              {currentSubTab === 'ALL_COMPLAINTS' && <AdminComplaintsTab />}
              {currentSubTab === 'TEAM_CHAT' && <TeamChatModule />}
            </>
          )}

          {/* =============================================================== */}
          {/* J. REPORTS & ANALYTICS                                          */}
          {/* =============================================================== */}
          {activeSection === 'SEC_REPORTS' && (
            <>
              {currentSubTab === 'MASTER_REPORTS' && (
                <div className="space-y-4">
                  {/* Quick Report Links (no duplicate pages — links directly to single-source modules) */}
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-500 dark:text-slate-400">Quick Report Shortcuts:</span>
                      <button
                        type="button"
                        onClick={() => openSection('SEC_EMPLOYEES', 'ATTENDANCE')}
                        className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-blue-600 hover:text-white font-semibold cursor-pointer"
                      >
                        Attendance Report
                      </button>
                      <button
                        type="button"
                        onClick={() => openSection('SEC_EMPLOYEES', 'PAYROLL')}
                        className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-blue-600 hover:text-white font-semibold cursor-pointer"
                      >
                        Salary Report
                      </button>
                      <button
                        type="button"
                        onClick={() => openSection('SEC_SHOPS', 'KYC_VERIFICATION')}
                        className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-blue-600 hover:text-white font-semibold cursor-pointer"
                      >
                        KYC Report
                      </button>
                      <button
                        type="button"
                        onClick={() => openSection('SEC_SYSTEM', 'AUDIT_TIMELINE')}
                        className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-blue-600 hover:text-white font-semibold cursor-pointer"
                      >
                        Audit Log Export
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => generateFeaturesPdf()}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-blue-600" />
                      <span>Download ERP Guide PDF</span>
                    </button>
                  </div>

                  <AdminSmartInsightsPanel
                    mode="SAVED_FILTERS"
                    onApplySavedFilter={(sf) => {
                      if (sf.moduleKey === 'AUDIT_LOGS') openSection('SEC_SYSTEM', 'AUDIT_TIMELINE');
                      else if (sf.moduleKey === 'FINANCE_REPORTS') openSection('SEC_ACCOUNTS', 'OUTSTANDING');
                      else showToast(`Applied saved preset "${sf.name}"`);
                    }}
                  />
                  <AdminReportsTab />
                </div>
              )}
              {currentSubTab === 'PROFIT_LOSS' && <AdminBusinessAnalyticsPanel />}
              {currentSubTab === 'DAILY_PACKING_REPORT' && <DailyPackingReportPanel />}
              {currentSubTab === 'DELIVERY_DAILY_REPORTS' && <DeliveryDailyReportsPanel />}
              {currentSubTab === 'REPORT_HISTORY' && <ReportHistoryPanel />}
            </>
          )}

          {/* =============================================================== */}
          {/* K. WEBSITE & APP MANAGEMENT                                     */}
          {/* =============================================================== */}
          {activeSection === 'SEC_WEBSITE' && (
            <>
              {currentSubTab === 'CMS_POLICIES' && <AdminFrontPageCmsTab />}
              {currentSubTab === 'CATALOGUE_PDFS' && <AdminCataloguePdfTab />}
              {currentSubTab === 'NOTIFICATIONS' && <AdminCommunicationCentrePanel />}
              {currentSubTab === 'APP_PERMISSIONS' && <AppPermissionsPrivacyPanel />}
            </>
          )}

          {/* =============================================================== */}
          {/* L. SYSTEM & SECURITY (UNIFIED ADMIN GOVERNANCE)                 */}
          {/* =============================================================== */}
          {activeSection === 'SEC_SYSTEM' && (
            <>
              {currentSubTab === 'ROLE_PERMISSIONS' && (
                <div className="space-y-4">
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-2 flex flex-wrap gap-1 text-xs">
                    {(
                      [
                        { id: 'MENU_TREE', label: 'Menu & Action Tree' },
                        { id: 'ROLE_DEFAULTS', label: 'Role Matrix' },
                        { id: 'BILLER_PERMS', label: 'Biller Rights (30)' },
                        { id: 'DESIGN_MANAGER_PERMS', label: 'Design Manager (12)' },
                        { id: 'GRANULAR_USER', label: 'User Overrides' },
                        { id: 'MASTER_ROLES', label: 'Role Simulator' },
                        { id: 'ADMIN_RIGHTS', label: 'Admin Commands' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setPermConsoleTab(t.id)}
                        className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer whitespace-nowrap ${
                          permConsoleTab === t.id
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {permConsoleTab === 'MENU_TREE' && <AdminMenuPermissionsTab />}
                  {permConsoleTab === 'ROLE_DEFAULTS' && <AdminRolePermissionsTab />}
                  {permConsoleTab === 'BILLER_PERMS' && <AdminBillerPermissionsTab />}
                  {permConsoleTab === 'GRANULAR_USER' && (
                    <AdminGranularPermissionsTab
                      key={selectedPermissionUserId || 'GRANULAR'}
                      initialUserId={selectedPermissionUserId}
                    />
                  )}
                  {permConsoleTab === 'MASTER_ROLES' && <AdminMasterRolesTab onSimulateRole={switchRole} />}
                  {permConsoleTab === 'ADMIN_RIGHTS' && <AdminRightsTab />}
                  {permConsoleTab === 'DESIGN_MANAGER_PERMS' && (
                    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                        <div>
                          <h3 className="font-bold text-sm">Website Design Manager Permissions (12 Controls)</h3>
                          <p className="text-[11px] text-slate-500">
                            Control website layout, banners, scheme templates, non-financial shop edits, and direct publishing. Financial modules remain locked.
                          </p>
                        </div>
                        <span className="font-mono text-[11px] text-slate-500">
                          Pending: {profileUpdateRequests.filter((r) => r.status === 'PENDING').length} profiles · {schemeTemplates.filter((s) => s.status === 'PENDING_APPROVAL').length} schemes · {websiteBanners.filter((b) => b.approvalStatus === 'PENDING_APPROVAL').length} banners
                        </span>
                      </div>
                      {users.filter((u) => u.role === 'DESIGN_MANAGER').map((dm) => {
                        const dp = dm.designPermissions || {
                          editWebsiteLayout: true,
                          manageBanners: true,
                          createSchemeTemplates: true,
                          editSchemeTemplates: true,
                          submitSchemesForApproval: true,
                          uploadWebsiteMedia: true,
                          editShopkeeperProfileInfo: true,
                          createPromoContent: true,
                          viewContentAnalytics: true,
                          manageCategoriesShowcase: true,
                          publishContent: false,
                          editContactFooterInfo: true,
                        };
                        const permKeys: Array<{ key: keyof typeof dp; label: string }> = [
                          { key: 'editWebsiteLayout', label: 'Edit Website Layout & Hero' },
                          { key: 'manageBanners', label: 'Manage Website Banners' },
                          { key: 'createSchemeTemplates', label: 'Create Scheme Templates' },
                          { key: 'editSchemeTemplates', label: 'Edit Scheme Templates' },
                          { key: 'submitSchemesForApproval', label: 'Submit Schemes for Approval' },
                          { key: 'uploadWebsiteMedia', label: 'Upload Logos & Media' },
                          { key: 'editShopkeeperProfileInfo', label: 'Edit Shopkeeper Profile Info' },
                          { key: 'createPromoContent', label: 'Create Promotional Notices' },
                          { key: 'viewContentAnalytics', label: 'View Content Analytics' },
                          { key: 'manageCategoriesShowcase', label: 'Manage Categories & Showcase' },
                          { key: 'publishContent', label: 'Direct Publish Live (No Queue)' },
                          { key: 'editContactFooterInfo', label: 'Edit Contact & Footer Info' },
                        ];
                        return (
                          <div key={dm.id} className="space-y-3">
                            <div className="font-semibold">
                              {dm.name} <span className="font-mono text-slate-500">· {dm.employeeId || dm.username}</span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                              {permKeys.map((pk) => {
                                const val = Boolean(dp[pk.key]);
                                return (
                                  <button
                                    key={String(pk.key)}
                                    type="button"
                                    onClick={() => updateDesignPermissions(dm.id, { [pk.key]: !val })}
                                    className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-blue-500 text-left cursor-pointer"
                                  >
                                    <span className="font-medium pr-2">{pk.label}</span>
                                    <span className={`font-mono font-bold ${val ? 'text-teal-600 dark:text-teal-400' : 'text-slate-400'}`}>
                                      {val ? 'ON' : 'OFF'}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {currentSubTab === 'LOGIN_SECURITY' && (
                <AdminUsersDirectoryTab
                  key="SYS_LOGIN_SEC"
                  initialSubView="LOGIN_SECURITY"
                  onOpenPermissionsForUser={(userId) => {
                    setSelectedPermissionUserId(userId);
                    setPermConsoleTab('GRANULAR_USER');
                    openSection('SEC_SYSTEM', 'ROLE_PERMISSIONS');
                  }}
                />
              )}

              {currentSubTab === 'AUDIT_TIMELINE' && <AdminAuditHistoryTab />}

              {currentSubTab === 'SYSTEM_HEALTH' && (
                <AdminSmartInsightsPanel
                  mode="HEALTH_AND_DUPLICATES"
                  onNavigate={(s, sub) => openSection(s as AdminModuleKey, sub)}
                />
              )}

              {currentSubTab === 'BACKUPS' && <AdminSystemSecurityTab />}

              {currentSubTab === 'INTEGRATIONS' && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs max-w-4xl">
                  <div>
                    <h2 className="text-sm font-bold">BUSY Enterprises 21 &amp; Notification Integrations</h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      BUSY Enterprises 21 remains the official GST and accounting ledger. Configure export/sync mode and relay channels below.
                    </p>
                  </div>
                  {intFeedback && (
                    <div className="p-3 rounded-lg bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-300 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{intFeedback}</span>
                    </div>
                  )}
                  <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      Current Status:{' '}
                      <strong>
                        {intForm.busyIntegrationMode === 'API_READY' && intForm.busyApiEndpoint
                          ? 'External BUSY Connector Configured'
                          : 'Manual CSV/JSON Export + PDF Invoice Link (No live BUSY API configured)'}
                      </strong>
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="font-semibold block mb-1">BUSY Accounting Mode</label>
                      <select
                        value={intForm.busyIntegrationMode}
                        onChange={(e) =>
                          setIntForm((f) => ({
                            ...f,
                            busyIntegrationMode: e.target.value as 'MANUAL_CSV_AND_PDF' | 'API_READY',
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      >
                        <option value="MANUAL_CSV_AND_PDF">Structured CSV/JSON Export + Manual PDF Link</option>
                        <option value="API_READY">External BUSY Connector Endpoint Ready</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">BUSY Company Code</label>
                      <input
                        type="text"
                        value={intForm.busyCompanyCode}
                        onChange={(e) => setIntForm((f) => ({ ...f, busyCompanyCode: e.target.value }))}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">WhatsApp Notification Relay</label>
                      <select
                        value={intForm.whatsappRelayMode}
                        onChange={(e) =>
                          setIntForm((f) => ({
                            ...f,
                            whatsappRelayMode: e.target.value as 'DEEP_LINK' | 'API_READY',
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      >
                        <option value="DEEP_LINK">Direct WhatsApp Deep-Link</option>
                        <option value="API_READY">WhatsApp Business API Ready</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">SMS Gateway Mode</label>
                      <select
                        value={intForm.smsGatewayMode}
                        onChange={(e) =>
                          setIntForm((f) => ({
                            ...f,
                            smsGatewayMode: e.target.value as 'LOCAL_LOG' | 'API_READY',
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      >
                        <option value="LOCAL_LOG">Local Audit Log (Default)</option>
                        <option value="API_READY">SMS Gateway API Ready</option>
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <label className="font-semibold block mb-1">BUSY API Endpoint (Optional)</label>
                      <input
                        type="url"
                        placeholder="https://busy-connector.local/api"
                        value={intForm.busyApiEndpoint}
                        onChange={(e) => setIntForm((f) => ({ ...f, busyApiEndpoint: e.target.value }))}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await updateIntegrationSettings(intForm);
                      setIntFeedback(res.success ? 'Integration preferences saved.' : res.error || 'Failed to save');
                    }}
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
                  >
                    Save Integration Settings
                  </button>
                </div>
              )}

              {currentSubTab === 'BUSINESS_CONFIG' && (
                <AdminBusinessConfigHub key="BIZ_CFG_OVERVIEW" initialView="OVERVIEW" />
              )}

              {currentSubTab === 'PAYMENT_GATEWAY' && (
                <AdminBusinessConfigHub key="BIZ_CFG_GATEWAYS" initialView="GATEWAYS" />
              )}

              {currentSubTab === 'SYSTEM_SETTINGS' && (
                <div className="space-y-4">
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-2 flex flex-wrap gap-1 text-xs">
                    {(
                      [
                        { id: 'GLOBAL', label: 'Global Settings & Themes' },
                        { id: 'NUMBERING', label: 'Document Number Series & FY' },
                        { id: 'FIRM_PROFILE', label: 'Company Firm Profile' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSysSettingsSubTab(t.id)}
                        className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                          sysSettingsSubTab === t.id ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  {sysSettingsSubTab === 'GLOBAL' && <AdminGlobalSettingsTab onNavigateTab={mapGlobalTab} />}
                  {sysSettingsSubTab === 'NUMBERING' && (
                    <AdminBusinessConfigHub key="BIZ_CFG_SERIES" initialView="SERIES" />
                  )}
                  {sysSettingsSubTab === 'FIRM_PROFILE' && (
                    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-5 max-w-4xl text-xs">
                      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                        <div className="flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-blue-600" />
                          <div>
                            <h3 className="font-bold text-sm">Company Firm Profile</h3>
                            <p className="text-[11px] text-slate-500">Update firm name, owner, biller phone, GSTIN, and head office address</p>
                          </div>
                        </div>
                        {settingsSavedMsg && <span className="font-semibold text-teal-600">Saved successfully</span>}
                      </div>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          updateCompanySettings(companyForm);
                          setSettingsSavedMsg(true);
                          setTimeout(() => setSettingsSavedMsg(false), 2500);
                        }}
                        className="space-y-4"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block font-semibold mb-1">Firm / Agency Name</label>
                            <input
                              type="text"
                              value={companyForm.companyName}
                              onChange={(e) => setCompanyForm((prev) => ({ ...prev, companyName: e.target.value }))}
                              required
                              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold mb-1">Tagline</label>
                            <input
                              type="text"
                              value={companyForm.tagline}
                              onChange={(e) => setCompanyForm((prev) => ({ ...prev, tagline: e.target.value }))}
                              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold mb-1">Owner Name</label>
                            <input
                              type="text"
                              value={companyForm.ownerName}
                              onChange={(e) => setCompanyForm((prev) => ({ ...prev, ownerName: e.target.value }))}
                              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold mb-1">GSTIN</label>
                            <input
                              type="text"
                              value={companyForm.gstNumber}
                              onChange={(e) => setCompanyForm((prev) => ({ ...prev, gstNumber: e.target.value }))}
                              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold mb-1">Admin / Owner Phone</label>
                            <input
                              type="text"
                              value={companyForm.adminPhone}
                              onChange={(e) => setCompanyForm((prev) => ({ ...prev, adminPhone: e.target.value }))}
                              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold mb-1">Biller Desk Phone</label>
                            <input
                              type="text"
                              value={companyForm.billerPhone}
                              onChange={(e) => setCompanyForm((prev) => ({ ...prev, billerPhone: e.target.value }))}
                              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block font-semibold mb-1">Head Office Address</label>
                            <input
                              type="text"
                              value={companyForm.address}
                              onChange={(e) => setCompanyForm((prev) => ({ ...prev, address: e.target.value }))}
                              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                            />
                          </div>
                        </div>
                        <button
                          type="submit"
                          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>Save Firm Profile</span>
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              )}

              {currentSubTab === 'MY_ACCOUNT' && <AccountCenterPanel />}
            </>
          )}
        </main>
      </div>

      {/* Create New Order Modal (Single shared order creation component) */}
      <BillerCreateOrderModal
        open={createOrderModalOpen}
        onClose={() => setCreateOrderModalOpen(false)}
        onOrderCreated={(ord) => {
          setCreateOrderModalOpen(false);
          showToast(`Order ${ord.id} created successfully.`);
          void refreshBootstrap();
          openSection('SEC_ORDERS', 'ALL_ORDERS');
        }}
      />

      {/* Invoice Preview Modal */}
      {selectedInvoiceOrder && (
        <InvoiceViewModal isOpen={true} order={selectedInvoiceOrder} onClose={() => setSelectedInvoiceOrder(null)} />
      )}
    </div>
  );
};
